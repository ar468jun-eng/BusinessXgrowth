// ====================================================================
// Supabase Edge Function: create-razorpay-order (Production LIVE Only)
// Purpose: Authenticates user via Supabase Auth, creates order with
//          Razorpay LIVE API, and records order in payment_orders table.
// ====================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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
    const businessCode = (body.businessCode || '').toUpperCase().trim();
    if (!businessCode) {
      return new Response(
        JSON.stringify({ success: false, error: 'Workspace businessCode is required.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: settings } = await supabase
      .from('razorpay_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();

    const keyId = (settings?.live_key_id || Deno.env.get('RAZORPAY_LIVE_KEY_ID') || '').trim();
    const keySecret = (settings?.live_key_secret || Deno.env.get('RAZORPAY_LIVE_KEY_SECRET') || '').trim();

    if (!keyId || !keyId.startsWith('rzp_live_') || !keySecret) {
      return new Response(
        JSON.stringify({
          success: false,
          code: 'PAYMENT_CONFIGURATION_REQUIRED',
          error: 'Razorpay LIVE production credentials (rzp_live_...) are not configured on the server.',
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const clientCountry = req.headers.get('cf-ipcountry') || 'IN';
    const amountInPaise = clientCountry === 'IN' ? 9900 : 99900;
    const amountInRupees = amountInPaise / 100;
    const currency = 'INR';
    const receipt = `rcpt_${businessCode}_${Date.now()}`;

    const authBasic = 'Basic ' + btoa(`${keyId}:${keySecret}`);
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authBasic,
      },
      body: JSON.stringify({
        amount: amountInPaise,
        currency,
        receipt,
        notes: {
          businessCode,
          userId: user.id,
          environment: 'LIVE',
        },
      }),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok || !rzpData?.id) {
      return new Response(
        JSON.stringify({ success: false, error: rzpData?.error?.description || 'Failed to create Razorpay LIVE order.' }),
        { status: rzpRes.status || 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    await supabase.from('payment_orders').insert({
      order_id: rzpData.id,
      business_code: businessCode,
      amount: amountInPaise,
      amount_in_rupees: amountInRupees,
      currency,
      environment: 'LIVE',
      status: 'CREATED',
      receipt,
      customer_email: user.email || null,
      notes: { businessCode, userId: user.id },
      created_at: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({
        success: true,
        order_id: rzpData.id,
        id: rzpData.id,
        amount: rzpData.amount,
        amountInRupees,
        currency: rzpData.currency,
        receipt: rzpData.receipt,
        key_id: keyId,
        environment: 'LIVE',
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
