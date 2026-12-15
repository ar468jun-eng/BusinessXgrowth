// Comprehensive Verification Suite for Business Subscriptions
import fetch from 'node-fetch';

async function runAllTests() {
  console.log('====================================================');
  console.log('STARTING BUSINESS SUBSCRIPTION COMPREHENSIVE TEST SUITE');
  console.log('====================================================');

  const baseUrl = 'http://localhost:3000';

  async function req(path, opts = {}) {
    const res = await fetch(baseUrl + path, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...(opts.headers || {})
      }
    });
    const text = await res.text();
    try {
      return { status: res.status, ok: res.ok, data: JSON.parse(text) };
    } catch {
      return { status: res.status, ok: res.ok, raw: text };
    }
  }

  // 1. Regional Pricing Test
  console.log('\n--- TEST 1: Server-Enforced Regional Pricing ---');
  let res = await req('/api/pricing/detect');
  console.log('Default detection:', res.data.country, res.data.amount, res.data.currency, res.data.formattedPrice);
  
  let resIndia = await req('/api/pricing/detect?test_country=IN');
  console.log('India detection (test_country=IN):', resIndia.data.amount === 99, resIndia.data.formattedPrice);
  if (resIndia.data.amount !== 99) throw new Error('India pricing should be 99');

  let resUS = await req('/api/pricing/detect?test_country=US');
  console.log('US detection (test_country=US):', resUS.data.amount === 999, resUS.data.currency === 'INR', resUS.data.formattedPrice);
  if (resUS.data.amount !== 999) throw new Error('US pricing should be 999 INR');

  // 2. Price Tampering & USD Rejection Test
  console.log('\n--- TEST 2: Price Tampering and USD Rejection ---');
  let tamperRes = await req('/api/payments/cashfree/create-order', {
    method: 'POST',
    body: JSON.stringify({
      businessCode: 'TEJASTR01',
      clientAmount: 1, // Tampering attempt: ₹1 instead of ₹99 or ₹999
    })
  });
  console.log('Tamper response status:', tamperRes.status, tamperRes.data.error);
  if (tamperRes.ok) throw new Error('Tampered price was not rejected');

  let usdRes = await req('/api/payments/cashfree/create-order', {
    method: 'POST',
    body: JSON.stringify({
      businessCode: 'TEJASTR01',
      clientCurrency: 'USD',
    })
  });
  console.log('USD response status:', usdRes.status, usdRes.data.error);
  if (usdRes.ok) throw new Error('USD currency was not rejected');

  // 3. Tenant Isolation Test
  console.log('\n--- TEST 3: Tenant Isolation & Workspace Authorization ---');
  let crossAccessRes = await req('/api/business/subscription/ARC001', {
    headers: {
      'x-business-code': 'TEJASTR01',
      'x-user-email': 'owner@tejas.com',
      'x-user-role': 'admin'
    }
  });
  console.log('Cross-workspace read status:', crossAccessRes.status, crossAccessRes.data.error);
  if (crossAccessRes.status !== 403) throw new Error('Cross-workspace subscription access was not forbidden (expected 403)');

  let crossOrderRes = await req('/api/payments/cashfree/create-order', {
    method: 'POST',
    headers: {
      'x-business-code': 'TEJASTR01',
      'x-user-email': 'owner@tejas.com',
      'x-user-role': 'admin'
    },
    body: JSON.stringify({
      businessCode: 'ARC001'
    })
  });
  console.log('Cross-workspace order status:', crossOrderRes.status, crossOrderRes.data.error);
  if (crossOrderRes.status !== 403) throw new Error('Cross-workspace order initiation was not forbidden (expected 403)');

  // 4. Authorized Subscription Retrieval Test
  console.log('\n--- TEST 4: Authorized Workspace Subscription Retrieval ---');
  let subRes = await req('/api/business/subscription/TEJASTR01', {
    headers: {
      'x-business-code': 'TEJASTR01',
      'x-user-email': 'owner@tejas.com',
      'x-user-role': 'admin'
    }
  });
  console.log('TEJASTR01 subscription:', subRes.data.subscription.status, 'days remaining:', subRes.data.subscription.daysRemaining, 'plan:', subRes.data.subscription.planName);
  const initialExpiry = new Date(subRes.data.subscription.expiresAt).getTime();

  // 5. Active Subscription Renewal Test (Extending existing expiry, not shortening)
  console.log('\n--- TEST 5: Active Subscription Renewal (+30 Days from current expiry) ---');
  let orderRes = await req('/api/payments/cashfree/create-order', {
    method: 'POST',
    headers: {
      'x-business-code': 'TEJASTR01',
      'x-user-email': 'owner@tejas.com',
      'x-user-role': 'admin'
    },
    body: JSON.stringify({
      businessCode: 'TEJASTR01'
    })
  });
  console.log('Order created:', orderRes.data.orderId, 'Amount:', orderRes.data.amount);

  let verifyRes = await req('/api/payments/cashfree/verify-order/' + encodeURIComponent(orderRes.data.orderId), {
    headers: {
      'x-business-code': 'TEJASTR01',
      'x-user-email': 'owner@tejas.com',
      'x-user-role': 'admin'
    }
  });
  console.log('Verify order success:', verifyRes.data.success, 'New expiry:', verifyRes.data.subscription.expiresAt);
  const renewedExpiry = new Date(verifyRes.data.subscription.expiresAt).getTime();
  const addedDays = Math.round((renewedExpiry - initialExpiry) / (1000 * 60 * 60 * 24));
  console.log('Days added to current expiry:', addedDays);
  if (addedDays !== 30) throw new Error(`Expected exactly 30 days added to existing expiry, got ${addedDays}`);

  // 6. Idempotency Test (Repeating verify or webhook does not double-extend)
  console.log('\n--- TEST 6: Webhook / Verification Idempotency ---');
  let repeatVerify = await req('/api/payments/cashfree/verify-order/' + encodeURIComponent(orderRes.data.orderId), {
    headers: {
      'x-business-code': 'TEJASTR01',
      'x-user-email': 'owner@tejas.com',
      'x-user-role': 'admin'
    }
  });
  const repeatExpiry = new Date(repeatVerify.data.subscription.expiresAt).getTime();
  console.log('Repeat verify success:', repeatVerify.data.success, 'Expiry unchanged:', repeatExpiry === renewedExpiry);
  if (repeatExpiry !== renewedExpiry) throw new Error('Duplicate verification altered expiration date!');

  // 7. Expired Subscription Renewal Test
  console.log('\n--- TEST 7: Expired Subscription Renewal ---');
  const testBizCode = 'EXPBIZ_' + Date.now();
  let newOrder = await req('/api/payments/cashfree/create-order', {
    method: 'POST',
    headers: {
      'x-business-code': testBizCode,
      'x-user-role': 'admin'
    },
    body: JSON.stringify({
      businessCode: testBizCode
    })
  });
  console.log('Expired test biz order:', newOrder.data.orderId);
  let newVerify = await req('/api/payments/cashfree/verify-order/' + encodeURIComponent(newOrder.data.orderId), {
    headers: {
      'x-business-code': testBizCode,
      'x-user-role': 'admin'
    }
  });
  console.log('New biz verified status:', newVerify.data.subscription.status, 'Days remaining:', newVerify.data.subscription.daysRemaining);
  if (newVerify.data.subscription.status !== 'ACTIVE' || newVerify.data.subscription.daysRemaining < 29) {
    throw new Error('Failed to grant 30 days for new/expired workspace');
  }

  // 8. Restricted Operations Enforcement on Expired Workspace
  console.log('\n--- TEST 8: Restricted Operations Blocked on Expired Workspace ---');
  const masterHeaders = {
    'x-master-email': 'business.wages@gmail.com',
    'x-master-auth': 'true'
  };
  await req('/api/admin/system/subscriptions/' + testBizCode + '/action', {
    method: 'POST',
    headers: masterHeaders,
    body: JSON.stringify({
      action: 'REVOKE',
      reason: 'Testing expired operations block'
    })
  });

  // Check subscription status is EXPIRED
  let expCheck = await req('/api/business/subscription/' + testBizCode, {
    headers: {
      'x-business-code': testBizCode,
      'x-user-role': 'admin'
    }
  });
  console.log('Workspace revoked status:', expCheck.data.subscription.status, 'days:', expCheck.data.subscription.daysRemaining);

  // Now attempt a restricted operation: employee invitation
  let inviteRes = await req('/api/email/employee-invitation', {
    method: 'POST',
    headers: {
      'x-business-code': testBizCode,
      'x-user-role': 'admin'
    },
    body: JSON.stringify({
      employeeName: 'John Doe',
      businessName: 'Expired Co',
      email: 'john@example.com'
    })
  });
  console.log('Restricted operation on expired workspace status:', inviteRes.status, inviteRes.data.error);
  if (inviteRes.status !== 403 || !inviteRes.data.subscriptionExpired) {
    throw new Error('Restricted operation was not blocked on expired subscription');
  }

  // But billing and subscription retrieval MUST still work!
  let billingAllowed = await req('/api/business/subscription/history/' + testBizCode, {
    headers: {
      'x-business-code': testBizCode,
      'x-user-role': 'admin'
    }
  });
  console.log('Billing history access for expired workspace status:', billingAllowed.status, 'history records:', billingAllowed.data.history.length);
  if (!billingAllowed.ok) throw new Error('Expired workspace could not access its billing history');

  console.log('\n====================================================');
  console.log('ALL TESTS PASSED SUCCESSFULLY!');
  console.log('====================================================');
}

runAllTests().catch(err => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
