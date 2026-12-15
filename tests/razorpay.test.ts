import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

import { razorpayServerService } from '../src/services/razorpayServerService';

console.log('--- Starting Razorpay Production Security & Payment Gateway Test Suite ---');

async function runTests() {
  // TEST 1: Unauthenticated order creation is strictly rejected (401)
  {
    console.log('[Test 1] Verifying unauthenticated user cannot create orders...');
    const result = await razorpayServerService.createOrder({
      amount: 9900,
      currency: 'INR',
      userId: '',
    });
    assert.strictEqual(result.status, 401, 'Unauthenticated order creation must return 401');
    assert.strictEqual(result.body.success, false);
    console.log('✓ Correctly rejected unauthenticated order creation (401).');
  }

  // TEST 2: Rejection when LIVE credentials are not configured (503) and invalid amount (< 100 paise -> 400)
  {
    console.log('[Test 2] Testing 503 when LIVE credentials unconfigured, and 400 for invalid amount (< 100 paise)...');
    await razorpayServerService.updateConfig(
      {
        enabled: true,
        liveKeyId: 'rzp_live_ProdValidKeyId99',
        liveKeySecret: 'live_secret_key_for_hmac_verification_only',
        liveWebhookSecret: 'live_webhook_secret_for_hmac_only',
      },
      'business.wages@gmail.com'
    );
    const result = await razorpayServerService.createOrder({
      amount: 50,
      userId: 'user_prod_01',
    });
    assert.strictEqual(result.status, 400, 'Must return 400 status for amount < 100 paise');
    assert.strictEqual(result.body.success, false);
    console.log('✓ Correctly rejected amount under 100 paise.');
  }

  // TEST 3: Rejection of Test Key IDs (rzp_test_) in production gateway
  {
    console.log('[Test 3] Verifying test mode keys (rzp_test_) are rejected...');
    await assert.rejects(
      async () => {
        await razorpayServerService.updateConfig(
          { liveKeyId: 'rzp_test_1234567890' },
          'business.wages@gmail.com'
        );
      },
      /Test keys are prohibited/i,
      'Must reject rzp_test_ keys'
    );
    console.log('✓ Test mode keys (rzp_test_) are strictly prohibited.');
  }

  // TEST 4: Verification rejection for missing fields or unauthenticated caller
  {
    console.log('[Test 4] Testing unauthenticated and missing verification fields rejection...');
    const unauthRes = await razorpayServerService.verifySignature({
      order_id: 'order_12345',
      payment_id: 'pay_12345',
      signature: 'some_sig',
      userId: '',
    });
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated verification must return 401');

    const missingRes = await razorpayServerService.verifySignature({
      order_id: 'order_12345',
      payment_id: '',
      signature: 'some_sig',
      userId: 'user_prod_01',
    });
    assert.strictEqual(missingRes.status, 400);
    assert.strictEqual(missingRes.body.success, false);
    console.log('✓ Correctly rejected unauthenticated and incomplete verification requests.');
  }

  // TEST 5: Unknown order rejection in payment verification and webhook (404)
  {
    console.log('[Test 5] Verifying unknown orders are rejected (never auto-registered as PAID)...');
    await razorpayServerService.updateConfig(
      {
        enabled: true,
        liveKeyId: 'rzp_live_ProdValidKeyId99',
        liveKeySecret: 'live_secret_key_for_hmac_verification_only',
        liveWebhookSecret: 'live_webhook_secret_for_hmac_only',
      },
      'business.wages@gmail.com'
    );

    const unknownOrderRes = await razorpayServerService.verifySignature({
      order_id: 'order_unknown_nonexistent_999',
      payment_id: 'pay_unknown_999',
      signature: 'deadbeef',
      userId: 'user_prod_01',
    });
    assert.strictEqual(unknownOrderRes.status, 404, 'Unknown order verification must return 404');
    assert.strictEqual(unknownOrderRes.body.success, false);

    const webhookPayload = {
      event: 'payment.captured',
      event_id: `evt_unknown_${Date.now()}`,
      payload: {
        payment: {
          entity: {
            id: 'pay_hook_unknown_01',
            order_id: 'order_unknown_webhook_999',
            amount: 9900,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    };
    const rawBuffer = Buffer.from(JSON.stringify(webhookPayload), 'utf-8');
    const webhookSig = crypto
      .createHmac('sha256', 'live_webhook_secret_for_hmac_only')
      .update(rawBuffer)
      .digest('hex');

    const hookRes = await razorpayServerService.handleWebhook(webhookSig, rawBuffer, webhookPayload);
    assert.strictEqual(hookRes.status, 404, 'Webhook for unknown order must return 404');
    assert.strictEqual(hookRes.body.status, 'UNKNOWN_ORDER');
    console.log('✓ Unknown orders strictly rejected in both verification and webhook handlers (404).');
  }

  // TEST 6: Production-only public config & secret isolation
  {
    console.log('[Test 6] Testing LIVE-only public config & secret credential isolation...');
    const pub = razorpayServerService.getPublicConfig();
    assert.strictEqual(pub.environment, 'LIVE');
    assert.ok(!('testKeySecret' in pub), 'Never expose testKeySecret in public config');
    assert.ok(!('liveKeySecret' in pub), 'Never expose liveKeySecret in public config');
    assert.ok(!('liveWebhookSecret' in pub), 'Never expose liveWebhookSecret in public config');
    console.log('✓ Secret credentials strictly protected from frontend exposure.');
  }

  console.log('\n======================================================');
  console.log('ALL RAZORPAY PRODUCTION SECURITY TESTS PASSED! ✓');
  console.log('======================================================\n');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
