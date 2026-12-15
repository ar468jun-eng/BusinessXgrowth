// ====================================================================
// Supabase Edge Function: razorpay-webhook
// Configuration: verify_jwt = false
// Purpose: Authenticates incoming Razorpay webhook notifications using
//          HMAC-SHA256 over raw request body, provides idempotent event
//          processing, and manages the complete subscription lifecycle.
// ====================================================================

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { HmacSha256 } from 'https://deno.land/std@0.160.0/crypto/sha256.ts';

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
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Independent Webhook Authentication
    const signature = req.headers.get('x-razorpay-signature') || req.headers.get('X-Razorpay-Signature');
    if (!signature) {
      return new Response(JSON.stringify({ error: 'Missing x-razorpay-signature header.' }), { status: 400 });
    }

    // Read raw body directly without parsing/re-serializing
    const rawBody = await req.text();

    // Fetch Webhook Secret securely from environment
    const isLive = Deno.env.get('RAZORPAY_ENVIRONMENT') === 'LIVE';
    const webhookSecret = isLive
      ? (Deno.env.get('RAZORPAY_LIVE_WEBHOOK_SECRET') || Deno.env.get('RAZORPAY_WEBHOOK_SECRET'))
      : (Deno.env.get('RAZORPAY_WEBHOOK_SECRET') || Deno.env.get('RAZORPAY_KEY_SECRET'));

    if (!webhookSecret) {
      return new Response(JSON.stringify({ error: 'Webhook secret not configured on server.' }), { status: 500 });
    }

    // Verify HMAC-SHA256 signature
    const hmac = new HmacSha256(webhookSecret);
    hmac.update(rawBody);
    const expectedSig = hmac.hex();

    if (!timingSafeEqual(expectedSig.toLowerCase(), signature.toLowerCase())) {
      console.warn('[razorpay-webhook] Webhook signature mismatch.');
      return new Response(JSON.stringify({ error: 'Invalid webhook signature.' }), { status: 400 });
    }

    // 2. Parse verified payload
    const payload = JSON.parse(rawBody);
    const event = payload.event;
    const eventId = payload.event_id || payload.id || `${event}_${Date.now()}`;
    const eventCreatedAt = payload.created_at ? new Date(payload.created_at * 1000).toISOString() : new Date().toISOString();

    // 3. Idempotency Check via razorpay_webhook_events table
    const { data: existingEvent } = await supabase
      .from('razorpay_webhook_events')
      .select('id, processed')
      .eq('event_id', eventId)
      .maybeSingle();

    if (existingEvent && existingEvent.processed) {
      return new Response(JSON.stringify({ status: 'ALREADY_PROCESSED', event_id: eventId }), { status: 200 });
    }

    // Record incoming event in event ledger
    await supabase.from('razorpay_webhook_events').upsert({
      event_id: eventId,
      event_type: event,
      payload,
      processed: false,
      created_at: new Date().toISOString(),
    }, { onConflict: 'event_id' });

    // 4. Extract entities
    const subEntity = payload?.payload?.subscription?.entity;
    const paymentEntity = payload?.payload?.payment?.entity;
    const subscriptionId = subEntity?.id || paymentEntity?.subscription_id;

    if (subscriptionId) {
      // Find subscription in user_subscriptions
      const { data: userSub } = await supabase
        .from('user_subscriptions')
        .select('*')
        .eq('razorpay_subscription_id', subscriptionId)
        .maybeSingle();

      if (userSub) {
        // Event ordering safeguard: ensure we do not overwrite with an older event
        const isEventNewer = !userSub.last_webhook_at || new Date(eventCreatedAt) >= new Date(userSub.last_webhook_at);

        if (isEventNewer) {
          const updateData: Record<string, any> = {
            last_webhook_event_id: eventId,
            last_webhook_at: eventCreatedAt,
            updated_at: new Date().toISOString(),
          };

          switch (event) {
            case 'subscription.authenticated':
              if (userSub.status === 'created') {
                updateData.status = 'authenticated';
              }
              break;

            case 'subscription.activated':
              updateData.status = 'active';
              if (subEntity?.current_start) updateData.current_cycle_start = new Date(subEntity.current_start * 1000).toISOString();
              if (subEntity?.current_end) updateData.current_cycle_end = new Date(subEntity.current_end * 1000).toISOString();
              if (subEntity?.charge_at) updateData.next_billing_at = new Date(subEntity.charge_at * 1000).toISOString();
              break;

            case 'subscription.charged':
              updateData.status = 'active';
              updateData.cycles_completed = (userSub.cycles_completed || 0) + 1;
              if (subEntity?.current_start) updateData.current_cycle_start = new Date(subEntity.current_start * 1000).toISOString();
              if (subEntity?.current_end) updateData.current_cycle_end = new Date(subEntity.current_end * 1000).toISOString();
              if (subEntity?.charge_at) updateData.next_billing_at = new Date(subEntity.charge_at * 1000).toISOString();

              if (paymentEntity?.id) {
                updateData.last_payment_id = paymentEntity.id;
                updateData.last_payment_amount = paymentEntity.amount ? paymentEntity.amount / 100 : userSub.last_payment_amount;
                updateData.last_payment_at = new Date().toISOString();

                // Record cycle payment in subscription_payments
                await supabase.from('subscription_payments').upsert({
                  user_subscription_id: userSub.id,
                  user_id: userSub.user_id,
                  razorpay_payment_id: paymentEntity.id,
                  razorpay_order_id: paymentEntity.order_id,
                  amount: paymentEntity.amount ? paymentEntity.amount / 100 : 99,
                  amount_in_paise: paymentEntity.amount || 9900,
                  currency: paymentEntity.currency || 'INR',
                  status: 'captured',
                  cycle_number: updateData.cycles_completed,
                  invoice_id: paymentEntity.invoice_id,
                  payment_method: paymentEntity.method,
                  paid_at: new Date().toISOString(),
                }, { onConflict: 'razorpay_payment_id' });
              }
              break;

            case 'subscription.completed':
              updateData.status = 'completed';
              break;

            case 'subscription.updated':
              if (subEntity?.current_end) updateData.current_cycle_end = new Date(subEntity.current_end * 1000).toISOString();
              if (subEntity?.charge_at) updateData.next_billing_at = new Date(subEntity.charge_at * 1000).toISOString();
              break;

            case 'subscription.pending':
              // Payment attempt is pending / undergoing bank authorization
              updateData.status = 'pending';
              break;

            case 'subscription.halted':
              // Failed recurring charges after all retry attempts exhausted
              updateData.status = 'halted';
              break;

            case 'subscription.cancelled':
              updateData.status = 'cancelled';
              updateData.cancelled_at = new Date().toISOString();
              updateData.cancellation_reason = 'Cancelled via Razorpay subscription lifecycle event';
              break;

            case 'subscription.paused':
              updateData.status = 'paused';
              break;

            case 'subscription.resumed':
              updateData.status = 'active';
              break;

            case 'payment.failed':
              // Failed payment attempt: record in payments table for audit without updating status to active
              if (paymentEntity?.id) {
                await supabase.from('subscription_payments').upsert({
                  user_subscription_id: userSub.id,
                  user_id: userSub.user_id,
                  razorpay_payment_id: paymentEntity.id,
                  razorpay_order_id: paymentEntity.order_id,
                  amount: paymentEntity.amount ? paymentEntity.amount / 100 : 99,
                  amount_in_paise: paymentEntity.amount || 9900,
                  currency: paymentEntity.currency || 'INR',
                  status: 'failed',
                  error_code: paymentEntity.error_code,
                  error_description: paymentEntity.error_description,
                  created_at: new Date().toISOString(),
                }, { onConflict: 'razorpay_payment_id' });
              }
              break;
          }

          // Apply state update
          await supabase
            .from('user_subscriptions')
            .update(updateData)
            .eq('id', userSub.id);
        }
      }
    }

    // 5. Mark webhook event as processed
    await supabase
      .from('razorpay_webhook_events')
      .update({ processed: true, processed_at: new Date().toISOString() })
      .eq('event_id', eventId);

    return new Response(JSON.stringify({ status: 'OK', event, event_id: eventId }), { status: 200 });
  } catch (err: any) {
    console.error('[razorpay-webhook] Error processing webhook:', err);
    return new Response(JSON.stringify({ error: err?.message || 'Webhook processing error.' }), { status: 500 });
  }
});
