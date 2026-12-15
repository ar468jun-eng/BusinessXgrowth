// ====================================================================
// Supabase Edge Function: create-subscription
// Purpose: Authenticates user, validates plan from billing_plans,
//          prevents duplicate subscriptions, creates Razorpay subscription,
//          and stores subscription record in user_subscriptions.
// ====================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-business-code',
};

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

    // 1. Authenticate the caller using Supabase Auth
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Missing or invalid authentication token.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const token = authHeader.replace('Bearer ', '').trim();
    // Use anon client with user token to verify JWT identity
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
    const requestedPlanCode = body.plan_code || 'monthly_standard_in';
    const businessCode = (body.business_code || req.headers.get('x-business-code') || '').toUpperCase().trim();

    // 2. Fetch plan strictly from server-authoritative billing_plans table
    // NEVER trust a plan_id or price sent by the client browser!
    const { data: plan, error: planError } = await adminClient
      .from('billing_plans')
      .select('*')
      .eq('plan_code', requestedPlanCode)
      .eq('is_active', true)
      .single();

    if (planError || !plan) {
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid or inactive subscription plan requested.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Prevent duplicate active or pending subscriptions
    const { data: existingActiveSub } = await adminClient
      .from('user_subscriptions')
      .select('id, razorpay_subscription_id, status')
      .eq('user_id', user.id)
      .in('status', ['active', 'authenticated', 'pending'])
      .maybeSingle();

    if (existingActiveSub) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'An active or pending subscription already exists for this account.',
          existingSubscriptionId: existingActiveSub.razorpay_subscription_id,
        }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 4. Retrieve Razorpay credentials from secure environment
    const isLive = Deno.env.get('RAZORPAY_ENVIRONMENT') === 'LIVE';
    const keyId = isLive
      ? Deno.env.get('RAZORPAY_LIVE_KEY_ID')
      : Deno.env.get('RAZORPAY_KEY_ID');
    const keySecret = isLive
      ? Deno.env.get('RAZORPAY_LIVE_KEY_SECRET')
      : Deno.env.get('RAZORPAY_KEY_SECRET');

    if (!keyId || !keySecret) {
      return new Response(
        JSON.stringify({ success: false, error: 'Razorpay payment gateway credentials are not configured.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 5. Create Razorpay subscription via POST /v1/subscriptions
    // Razorpay Subscriptions API requires plan_id, total_count, quantity, customer_notify
    const rzpAuth = 'Basic ' + btoa(`${keyId}:${keySecret}`);
    const rzpSubPayload = {
      plan_id: plan.razorpay_plan_id,
      total_count: 12, // 12 monthly billing cycles
      quantity: 1,
      customer_notify: 1,
      notes: {
        user_id: user.id,
        customer_email: user.email || '',
        business_code: businessCode,
        plan_code: plan.plan_code,
        internal_plan_id: plan.id,
      },
    };

    const rzpRes = await fetch('https://api.razorpay.com/v1/subscriptions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: rzpAuth,
      },
      body: JSON.stringify(rzpSubPayload),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      console.error('[create-subscription] Razorpay API error:', rzpData);
      return new Response(
        JSON.stringify({
          success: false,
          error: rzpData?.error?.description || 'Failed to create subscription with Razorpay.',
        }),
        { status: rzpRes.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 6. Record created subscription in database
    const { error: insertError } = await adminClient.from('user_subscriptions').insert({
      user_id: user.id,
      customer_email: user.email || '',
      business_code: businessCode || null,
      plan_id: plan.id,
      razorpay_subscription_id: rzpData.id,
      status: 'created',
      total_cycles: 12,
      cycles_completed: 0,
      cancel_at_cycle_end: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    if (insertError) {
      console.error('[create-subscription] DB insert error:', insertError);
      return new Response(
        JSON.stringify({ success: false, error: 'Failed to record subscription in database.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Return only necessary checkout parameters (never secrets!)
    return new Response(
      JSON.stringify({
        success: true,
        subscription_id: rzpData.id,
        key_id: keyId,
        plan: {
          name: plan.name,
          amount: plan.amount,
          currency: plan.currency,
          interval: plan.billing_interval,
        },
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[create-subscription] Unexpected error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
