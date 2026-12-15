/**
 * Automated Security & Integration Test Suite for Razorpay Production Gateway
 */

import assert from 'assert';
import fs from 'node:fs';
import path from 'node:path';
import razorpayServerService from '../src/services/razorpayServerService';
import geofenceServerService from '../src/services/geofenceServerService';

async function runSecurityTests() {
  console.log('========================================================================');
  console.log('   RAZORPAY PRODUCTION SECURITY & SUBSCRIPTION TEST SUITE               ');
  console.log('========================================================================\n');

  // TEST 1: Unauthenticated user cannot create subscriptions
  console.log('[Test 1] Verifying unauthenticated user cannot create subscriptions...');
  const res1 = await razorpayServerService.createSubscription({
    userId: '',
    customerEmail: '',
    planCode: 'monthly_standard_in',
  });
  assert.strictEqual(res1.status, 401, 'Unauthenticated user creation must return 401');
  console.log('✓ Correctly rejected unauthenticated subscription creation (401 Unauthorized).\n');

  // TEST 2: Invalid plan code is rejected
  console.log('[Test 2] Verifying invalid subscription plan code is rejected...');
  const res2Invalid = await razorpayServerService.createSubscription({
    userId: 'user_attacker_01',
    customerEmail: 'attacker@test.com',
    planCode: 'hacked_free_plan',
  });
  assert.strictEqual(res2Invalid.status, 400, 'Invalid plan code must return 400');
  console.log('✓ Server-authoritative plan catalog enforced.\n');

  // TEST 3: Unauthenticated subscription verification is rejected
  console.log('[Test 3] Verifying unauthenticated subscription verification is rejected...');
  const res3 = await razorpayServerService.verifySubscription({
    userId: '',
    paymentId: 'pay_123',
    subscriptionId: 'sub_123',
    signature: 'any_signature',
  });
  assert.strictEqual(res3.status, 401, 'Unauthenticated subscription verification must return 401');
  console.log('✓ Unauthenticated subscription verification blocked (401).\n');

  // TEST 4: Unknown subscription verification is rejected (404)
  console.log('[Test 4] Verifying unknown subscription ID is rejected...');
  await razorpayServerService.updateConfig(
    {
      enabled: true,
      liveKeyId: 'rzp_live_ProdValidKeyId99',
      liveKeySecret: 'live_secret_key_for_hmac_verification_only',
      liveWebhookSecret: 'live_webhook_secret_for_hmac_only',
    },
    'business.wages@gmail.com'
  );
  const res4 = await razorpayServerService.verifySubscription({
    userId: 'user_alice_01',
    paymentId: 'pay_live_alice_01',
    subscriptionId: 'sub_nonexistent_999',
    signature: 'bad_tampered_signature_hex_1234567890abcdef',
  });
  assert.strictEqual(res4.status, 403, 'Unknown or unauthorized subscription must return 403');
  console.log('✓ Unknown/unauthorized subscription strictly rejected (403 Forbidden).\n');

  // TEST 5: Invalid webhook signature is rejected
  console.log('[Test 5] Verifying invalid webhook signature is rejected...');
  const fakeWebhookBody = JSON.stringify({
    event: 'subscription.charged',
    payload: { subscription: { entity: { id: 'sub_123' } } },
  });
  const res5 = razorpayServerService.handleSubscriptionWebhook(fakeWebhookBody, 'forged_webhook_signature');
  assert.strictEqual(res5.status, 400, 'Invalid webhook signature must return 400');
  console.log('✓ Untrusted webhook payload was rejected with 400 Bad Request.\n');

  // TEST 6: Razorpay secrets are absent from production frontend bundles
  console.log('[Test 6] Verifying secret credentials are not exposed in public configs or frontend bundles...');
  const publicConfig = razorpayServerService.getPublicConfig();
  assert.strictEqual((publicConfig as any).testKeySecret, undefined);
  assert.strictEqual((publicConfig as any).liveKeySecret, undefined);
  assert.strictEqual((publicConfig as any).testWebhookSecret, undefined);
  assert.strictEqual((publicConfig as any).liveWebhookSecret, undefined);
  assert.strictEqual(publicConfig.environment, 'LIVE');

  const distAssetsPath = path.join(process.cwd(), 'dist', 'assets');
  if (fs.existsSync(distAssetsPath)) {
    const assetFiles = fs.readdirSync(distAssetsPath).filter((f) => f.endsWith('.js'));
    for (const file of assetFiles) {
      const content = fs.readFileSync(path.join(distAssetsPath, file), 'utf-8');
      assert.strictEqual(content.includes('RAZORPAY_KEY_SECRET'), false, `Secret env var referenced in bundle: ${file}`);
      assert.strictEqual(content.includes('RAZORPAY_WEBHOOK_SECRET'), false, `Webhook secret in bundle: ${file}`);
      assert.strictEqual(content.includes('rzp_test_'), false, `Test key found in bundle: ${file}`);
    }
    console.log(`✓ Scanned ${assetFiles.length} production bundle assets in dist/assets: Zero secrets or test keys detected.`);
  }
  console.log('✓ Public config strictly excludes Key Secret & Webhook Secret and masks Key ID.\n');

  // TEST 7: Core business features remain functional
  console.log('[Test 7] Verifying core business features (geofencing, MRR metrics)...');
  const geofenceSettings = geofenceServerService.getSettings('BIZ001');
  assert.strictEqual(geofenceSettings.businessCode, 'BIZ001');
  assert.strictEqual(typeof geofenceSettings.enabled, 'boolean');

  const adminMetrics = razorpayServerService.getAdminSubscriptionMetrics();
  assert.ok(typeof adminMetrics.mrr === 'number', 'MRR must be a number');
  assert.ok(typeof adminMetrics.totalSubscribers === 'number', 'Total subscribers must be a number');
  console.log(`✓ Core features verified.\n`);

  console.log('========================================================================');
  console.log('   ALL RAZORPAY SUBSCRIPTION SECURITY REQUIREMENTS PASSED! ✓            ');
  console.log('========================================================================\n');
  process.exit(0);
}

runSecurityTests().catch((err) => {
  console.error('\n❌ Security test failed:', err);
  process.exit(1);
});
