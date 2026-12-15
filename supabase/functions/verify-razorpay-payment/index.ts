// ====================================================================
// Supabase Edge Function: verify-razorpay-payment (Production LIVE Only)
// Purpose: Authenticates user, verifies order ownership and existence,
//          cryptographically verifies HMAC-SHA256 signature, fetches
//          authoritative payment info from Razorpay API, and marks order PAID.
// ====================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { HmacSha256 } from 'https://deno.land/std@0.160.0/crypto/sha256.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Valid authentication token required.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const authClient = createClient(supabaseUrl, supabaseAnonKey || supabaseServiceKey);
    const { data: { user }, error: authErr } = await authClient.auth.getUser(token);
    if (authErr || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Invalid authentication credentials.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const body = await req.json().catch(() => ({}));
    const order_id = body.order_id || body.razorpay_order_id;
    const payment_id = body.payment_id || body.razorpay_payment_id;
    const signature = body.signature || body.razorpay_signature;

    if (!order_id || !payment_id || !signature) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing required parameters: order_id, payment_id, and signature' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Look up existing order in payment_orders (reject unknown orders!)
    const { data: orderRecord } = await supabase
      .from('payment_orders')
      .select('*')
      .eq('order_id', order_id)
      .maybeSingle();

    if (!orderRecord) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unknown order_id. Order was not created by this server.' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (orderRecord.notes?.userId && orderRecord.notes.userId !== user.id) {
      return new Response(
        JSON.stringify({ success: false, error: 'Forbidden: Order does not belong to the authenticated user.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 2. Idempotency check
    const { data: existingVerification } = await supabase
      .from('payment_verifications')
      .select('id, order_id, status')
      .eq('payment_id', payment_id)
      .maybeSingle();

    if (existingVerification && existingVerification.status === 'VERIFIED') {
      if (existingVerification.order_id === order_id) {
        return new Response(
          JSON.stringify({ success: true, verified: true, alreadyProcessed: true, message: 'Payment was already verified and processed.' }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ success: false, error: 'Duplicate payment_id already used for another order.' }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Fetch Razorpay LIVE credentials
    const { data: settings } = await supabase
      .from('razorpay_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    const keyId = (settings?.live_key_id || Deno.env.get('RAZORPAY_LIVE_KEY_ID') || '').trim();
    const keySecret = (settings?.live_key_secret || Deno.env.get('RAZORPAY_LIVE_KEY_SECRET') || '').trim();

    if (!keyId || !keyId.startsWith('rzp_live_') || !keySecret) {
      return new Response(
        JSON.stringify({ success: false, error: 'Razorpay LIVE production credentials are not configured.' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Verify HMAC-SHA256 signature
    const hmac = new HmacSha256(keySecret);
    hmac.update(`${order_id}|${payment_id}`);
    const expectedSignature = hmac.hex();

    if (!timingSafeEqual(expectedSignature.toLowerCase(), signature.toLowerCase())) {
      await supabase.from('payment_verifications').insert({
        order_id,
        payment_id,
        signature,
        status: 'FAILED',
        error_message: 'HMAC signature mismatch',
      });

      return new Response(
        JSON.stringify({ success: false, error: 'Signature verification failed: invalid payment signature.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 5. Fetch authoritative payment details from Razorpay API
    const authBasic = 'Basic ' + btoa(`${keyId}:${keySecret}`);
    const payRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(payment_id)}`, {
      method: 'GET',
      headers: { Authorization: authBasic },
    });

    const paymentInfo = await payRes.json();
    if (!payRes.ok || !paymentInfo) {
      return new Response(
        JSON.stringify({ success: false, error: 'Failed to verify payment with Razorpay LIVE API.' }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (paymentInfo.order_id !== order_id) {
      return new Response(
        JSON.stringify({ success: false, error: 'Payment order_id mismatch.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (Number(paymentInfo.amount) !== Number(orderRecord.amount)) {
      return new Response(
        JSON.stringify({ success: false, error: 'Payment amount mismatch.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (String(paymentInfo.currency || '').toUpperCase() !== String(orderRecord.currency || 'INR').toUpperCase()) {
      return new Response(
        JSON.stringify({ success: false, error: 'Payment currency mismatch.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (paymentInfo.status !== 'captured' && paymentInfo.status !== 'authorized') {
      return new Response(
        JSON.stringify({ success: false, error: `Invalid payment status: ${paymentInfo.status}` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 6. Mark order as PAID
    await supabase
      .from('payment_orders')
      .update({
        status: 'PAID',
        paid_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('order_id', order_id);

    await supabase.from('payment_verifications').insert({
      order_id,
      payment_id,
      signature,
      status: 'VERIFIED',
      verified_at: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({
        success: true,
        verified: true,
        message: 'Payment verified against Razorpay LIVE API.',
        order_id,
        payment_id,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
