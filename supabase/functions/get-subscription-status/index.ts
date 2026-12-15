// ====================================================================
// Supabase Edge Function: get-subscription-status
// Purpose: Authenticates user and returns their verified subscription
//          status, billing period dates, plan details, and payment history.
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

    // 1. Authenticate caller
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Missing authentication token.' }),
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

    // 2. Fetch authenticated user's active or latest subscription
    const { data: sub, error: subError } = await adminClient
      .from('user_subscriptions')
      .select('*, billing_plans(*)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (subError) {
      console.error('[get-subscription-status] DB query error:', subError);
      return new Response(
        JSON.stringify({ success: false, error: 'Failed to retrieve subscription status.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!sub) {
      return new Response(
        JSON.stringify({
          success: true,
          hasSubscription: false,
          subscription: null,
          payments: [],
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Fetch payment history for this subscription
    const { data: payments } = await adminClient
      .from('subscription_payments')
      .select('id, razorpay_payment_id, amount, currency, status, cycle_number, paid_at, created_at')
      .eq('user_subscription_id', sub.id)
      .order('created_at', { ascending: false })
      .limit(20);

    const plan = sub.billing_plans;
    const now = Date.now();
    const cycleEnd = sub.current_cycle_end ? new Date(sub.current_cycle_end).getTime() : 0;
    const daysRemaining = cycleEnd > now ? Math.ceil((cycleEnd - now) / (1000 * 60 * 60 * 24)) : 0;

    // Return sanitized response (never expose server secrets!)
    return new Response(
      JSON.stringify({
        success: true,
        hasSubscription: true,
        subscription: {
          id: sub.id,
          subscription_id: sub.razorpay_subscription_id,
          status: sub.status,
          planName: plan?.name || 'Standard Business Monthly',
          planCode: plan?.plan_code || 'monthly_standard_in',
          amount: plan?.amount || 99,
          currency: plan?.currency || 'INR',
          billingInterval: plan?.billing_interval || 'monthly',
          currentCycleStart: sub.current_cycle_start,
          currentCycleEnd: sub.current_cycle_end,
          nextBillingAt: sub.next_billing_at,
          daysRemaining,
          cancelAtCycleEnd: sub.cancel_at_cycle_end,
          cancelledAt: sub.cancelled_at,
          cancellationReason: sub.cancellation_reason,
          cyclesCompleted: sub.cycles_completed,
          lastPaymentAt: sub.last_payment_at,
          lastPaymentAmount: sub.last_payment_amount,
        },
        payments: payments || [],
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[get-subscription-status] Unexpected error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
