// ====================================================================
// Supabase Edge Function: verify-subscription
// Purpose: Cryptographically verifies Razorpay subscription signature,
//          fetches live subscription from Razorpay API, validates ownership,
//          updates user_subscriptions, and records payment transaction.
// ====================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { HmacSha256 } from 'https://deno.land/std@0.160.0/crypto/sha256.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Constant-time string comparison to defend against timing attacks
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

    // 1. Authenticate caller using Supabase Auth
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Missing or invalid authentication token.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace('Bearer ', '').trim();
    const authClient = createClient(supabaseUrl, supabaseAnonKey || supabaseServiceKey);
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);

    if (authError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Invalid authentication credentials.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const body = await req.json().catch(() => ({}));
    const paymentId = body.razorpay_payment_id || body.payment_id;
    const subscriptionId = body.razorpay_subscription_id || body.subscription_id;
    const signature = body.razorpay_signature || body.signature;

    if (!paymentId || !subscriptionId || !signature) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Missing required parameters: razorpay_payment_id, razorpay_subscription_id, and razorpay_signature are required.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 2. Fetch expected subscription from database owned by this user
    // Never trust client-supplied subscription ID as the sole source of truth!
    const { data: storedSub, error: subQueryError } = await adminClient
      .from('user_subscriptions')
      .select('*, billing_plans(*)')
      .eq('razorpay_subscription_id', subscriptionId)
      .eq('user_id', user.id)
      .single();

    if (subQueryError || !storedSub) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Subscription record not found or does not belong to the authenticated user.',
        }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Retrieve Razorpay Key Secret securely from environment
    const isLive = Deno.env.get('RAZORPAY_ENVIRONMENT') === 'LIVE';
    const keyId = isLive
      ? Deno.env.get('RAZORPAY_LIVE_KEY_ID')
      : Deno.env.get('RAZORPAY_KEY_ID');
    const keySecret = isLive
      ? Deno.env.get('RAZORPAY_LIVE_KEY_SECRET')
      : Deno.env.get('RAZORPAY_KEY_SECRET');

    if (!keySecret) {
      return new Response(
        JSON.stringify({ success: false, error: 'Razorpay secret key not configured.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Cryptographic HMAC-SHA256 signature verification
    // For Razorpay Subscriptions, signature is: HMAC_SHA256(razorpay_payment_id + "|" + razorpay_subscription_id, secret)
    const hmac = new HmacSha256(keySecret);
    hmac.update(`${paymentId}|${subscriptionId}`);
    const expectedSignature = hmac.hex();

    if (!timingSafeEqual(expectedSignature.toLowerCase(), signature.toLowerCase())) {
      console.warn(`[verify-subscription] Signature mismatch for sub ${subscriptionId}`);
      return new Response(
        JSON.stringify({ success: false, error: 'Signature verification failed: invalid subscription signature.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 5. Fetch subscription details from Razorpay server-side to verify status and plan mapping
    const rzpAuth = 'Basic ' + btoa(`${keyId}:${keySecret}`);
    const rzpRes = await fetch(`https://api.razorpay.com/v1/subscriptions/${subscriptionId}`, {
      method: 'GET',
      headers: {
        Authorization: rzpAuth,
      },
    });

    const rzpSub = await rzpRes.json();
    if (!rzpRes.ok) {
      console.error('[verify-subscription] Failed to fetch subscription from Razorpay:', rzpSub);
      return new Response(
        JSON.stringify({ success: false, error: 'Failed to verify subscription with Razorpay API.' }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 6. Verify plan and ownership mapping
    const plan = storedSub.billing_plans;
    if (rzpSub.plan_id !== plan.razorpay_plan_id) {
      return new Response(
        JSON.stringify({ success: false, error: 'Plan mismatch between database and payment provider.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const now = new Date();
    const cycleStart = rzpSub.current_start ? new Date(rzpSub.current_start * 1000).toISOString() : now.toISOString();
    const cycleEnd = rzpSub.current_end ? new Date(rzpSub.current_end * 1000).toISOString() : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const nextBilling = rzpSub.charge_at ? new Date(rzpSub.charge_at * 1000).toISOString() : cycleEnd;

    // 7. Update user_subscriptions status to 'active'
    const { data: updatedSub, error: updateError } = await adminClient
      .from('user_subscriptions')
      .update({
        status: 'active',
        razorpay_customer_id: rzpSub.customer_id || null,
        current_cycle_start: cycleStart,
        current_cycle_end: cycleEnd,
        next_billing_at: nextBilling,
        cycles_completed: Math.max(1, rzpSub.paid_count || 1),
        last_payment_id: paymentId,
        last_payment_amount: plan.amount,
        last_payment_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq('id', storedSub.id)
      .select()
      .single();

    if (updateError) {
      console.error('[verify-subscription] Failed to update subscription status:', updateError);
    }

    // 8. Record transaction in subscription_payments (Idempotent via unique payment_id constraint)
    const { error: paymentInsertError } = await adminClient
      .from('subscription_payments')
      .upsert({
        user_subscription_id: storedSub.id,
        user_id: user.id,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        amount: plan.amount,
        amount_in_paise: plan.amount_in_paise,
        currency: plan.currency,
        status: 'captured',
        cycle_number: rzpSub.paid_count || 1,
        paid_at: now.toISOString(),
      }, { onConflict: 'razorpay_payment_id' });

    if (paymentInsertError) {
      console.error('[verify-subscription] Error recording payment transaction:', paymentInsertError);
    }

    return new Response(
      JSON.stringify({
        success: true,
        verified: true,
        message: 'Subscription successfully verified and activated.',
        subscription: {
          id: storedSub.id,
          subscription_id: subscriptionId,
          status: 'active',
          planName: plan.name,
          amount: plan.amount,
          currency: plan.currency,
          current_cycle_end: cycleEnd,
          next_billing_at: nextBilling,
        },
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[verify-subscription] Unexpected error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
