// ====================================================================
// Supabase Edge Function: cancel-subscription
// Purpose: Authenticates user, verifies subscription ownership, calls
//          Razorpay's cancellation API, and updates local entitlement.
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

    const body = await req.json().catch(() => ({}));
    const cancelAtCycleEnd = body.cancel_at_cycle_end !== false; // Default: cancel at cycle end (safer for customer)
    const reason = body.reason || 'Customer requested subscription cancellation';

    // 2. Verify subscription ownership: strictly fetch subscription belonging to user.id
    const { data: sub, error: subError } = await adminClient
      .from('user_subscriptions')
      .select('*')
      .eq('user_id', user.id)
      .in('status', ['active', 'authenticated', 'pending'])
      .maybeSingle();

    if (subError || !sub) {
      return new Response(
        JSON.stringify({ success: false, error: 'No active subscription found for this account.' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 3. Retrieve Razorpay credentials securely
    const isLive = Deno.env.get('RAZORPAY_ENVIRONMENT') === 'LIVE';
    const keyId = isLive
      ? Deno.env.get('RAZORPAY_LIVE_KEY_ID')
      : Deno.env.get('RAZORPAY_KEY_ID');
    const keySecret = isLive
      ? Deno.env.get('RAZORPAY_LIVE_KEY_SECRET')
      : Deno.env.get('RAZORPAY_KEY_SECRET');

    // 4. Call Razorpay's server-side cancellation API
    const rzpAuth = 'Basic ' + btoa(`${keyId}:${keySecret}`);
    const rzpRes = await fetch(
      `https://api.razorpay.com/v1/subscriptions/${sub.razorpay_subscription_id}/cancel`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: rzpAuth,
        },
        body: JSON.stringify({
          cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0,
        }),
      }
    );

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok) {
      console.error('[cancel-subscription] Razorpay cancel API error:', rzpData);
      return new Response(
        JSON.stringify({
          success: false,
          error: rzpData?.error?.description || 'Failed to cancel subscription with Razorpay.',
        }),
        { status: rzpRes.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 5. Update local database record according to cancellation policy
    // If cancel_at_cycle_end = true: remains active until current_cycle_end, with cancel_at_cycle_end = true
    // If immediate: status changes to 'cancelled' immediately
    const updatePayload: Record<string, any> = {
      cancel_at_cycle_end: cancelAtCycleEnd,
      cancellation_reason: reason,
      updated_at: new Date().toISOString(),
    };

    if (!cancelAtCycleEnd) {
      updatePayload.status = 'cancelled';
      updatePayload.cancelled_at = new Date().toISOString();
    } else {
      updatePayload.cancelled_at = new Date().toISOString();
    }

    const { data: updatedSub, error: updateError } = await adminClient
      .from('user_subscriptions')
      .update(updatePayload)
      .eq('id', sub.id)
      .select()
      .single();

    if (updateError) {
      console.error('[cancel-subscription] DB update error:', updateError);
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: cancelAtCycleEnd
          ? 'Subscription will cancel automatically at the end of the current billing cycle. You maintain full access until then.'
          : 'Subscription has been cancelled immediately.',
        subscription: {
          id: sub.id,
          subscription_id: sub.razorpay_subscription_id,
          status: updatedSub?.status || sub.status,
          cancelAtCycleEnd: updatedSub?.cancel_at_cycle_end,
          currentCycleEnd: sub.current_cycle_end,
        },
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[cancel-subscription] Unexpected error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
