import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { WiseSubscriptionServerService } from '../src/services/wiseSubscriptionServerService';
import {
  WisePaymentLinkServerService,
  WISE_HOSTED_PAYMENT_URL,
  WISE_AUTHORIZED_APPROVER_EMAIL,
  WISE_SUBSCRIPTION_AMOUNT_USD,
  WISE_SUBSCRIPTION_CURRENCY,
  isValidUuid,
} from '../src/services/wisePaymentLinkServerService';

const DAY_MS = 24 * 60 * 60 * 1000;
const OWNER_USER_UUID = crypto.randomUUID();
const ATTACKER_USER_UUID = crypto.randomUUID();
const AUTHORIZED_ADMIN_UUID = crypto.randomUUID();
const UNAUTHORIZED_ADMIN_UUID = crypto.randomUUID();

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-wise-link-test-'));
  const subStorePath = path.join(tmpDir, 'subs.json');
  const wiseRecordsPath = path.join(tmpDir, 'wise-records.json');

  const subService = new WiseSubscriptionServerService(subStorePath);
  const wiseService = new WisePaymentLinkServerService(wiseRecordsPath, subService);

  console.log('--- Starting Wise Hosted Payment Link & Production Schema Compatibility Test Suite ---');

  try {
    // =========================================================================
    // TEST 1: Existing 7-Day Free Trial Preserved + Transition to payment_required
    // =========================================================================
    console.log('[Test 1] Verifying 7-day free trial preservation and post-trial payment gate...');
    const tDay1 = new Date('2026-06-01T10:00:00.000Z');
    const trialRes = await subService.startTrialForNewBusiness({
      businessCode: 'WISE01',
      businessName: 'Wise Test Corp',
      ownerEmail: 'owner@wisetest.com',
      now: tDay1,
    });
    assert.strictEqual(trialRes.granted, true, 'New eligible business must receive 7-day trial');
    assert.strictEqual(trialRes.subscription.status, 'trialing');
    assert.strictEqual(trialRes.subscription.isAccessAllowed, true);
    assert.strictEqual(isValidUuid(trialRes.subscription.id), true, 'Subscription id must be a valid UUID');

    const tAfterTrial = new Date(tDay1.getTime() + 7 * DAY_MS + 60_000);
    const expiredTrialSub = subService.getSubscription('WISE01', { now: tAfterTrial });
    assert.strictEqual(expiredTrialSub.status, 'payment_required', 'After 7 days, status must be payment_required');
    assert.strictEqual(expiredTrialSub.isAccessAllowed, false, 'Paid access must be blocked after trial until verified payment');
    console.log('✓ Test 1 passed: 7-day free trial and post-trial payment gate preserved.');

    // =========================================================================
    // TEST 2: Customer Wise Checkout Initiation NEVER Activates or Extends
    // =========================================================================
    console.log('[Test 2] Testing Pay with Wise checkout initiation (UUID user_id/subscription_id, pending, no activation)...');
    const tLinkClick = new Date('2026-06-08T12:00:00.000Z');
    const initiated = await wiseService.initiatePaymentAttempt({
      userId: OWNER_USER_UUID,
      customerEmail: 'owner@wisetest.com',
      businessCode: 'WISE01',
      businessName: 'Wise Test Corp',
      now: tLinkClick,
    });

    assert.strictEqual(initiated.wisePaymentUrl, 'https://wise.com/pay/r/ATCotBV4tLzGhek');
    assert.strictEqual(initiated.record.wisePaymentUrl, WISE_HOSTED_PAYMENT_URL);
    assert.strictEqual(initiated.record.userId, OWNER_USER_UUID);
    assert.strictEqual(isValidUuid(initiated.record.userId), true, 'user_id must remain a valid UUID');
    assert.strictEqual(initiated.record.subscriptionId, trialRes.subscription.id, 'subscription_id must link to existing subscription UUID');
    assert.strictEqual(initiated.record.amount, WISE_SUBSCRIPTION_AMOUNT_USD);
    assert.strictEqual(initiated.record.currency, WISE_SUBSCRIPTION_CURRENCY);
    assert.strictEqual(initiated.record.paymentStatus, 'pending');
    assert.ok(initiated.record.paymentReference.startsWith('BW-WISE-WISE01-'), 'Unique BW-WISE reference generated');
    assert.strictEqual(initiated.subscription?.isAccessAllowed, false, 'Clicking Wise link must NOT activate access');
    assert.strictEqual(initiated.subscription?.currentPeriodEnd, null, 'Clicking Wise link must NOT set paid dates');
    console.log('✓ Test 2 passed: Wise checkout initiation preserves UUIDs and creates pending record without activating access.');

    // =========================================================================
    // TEST 3: Customer Reference Submission & Cross-Tenant Ownership Isolation
    // =========================================================================
    console.log('[Test 3] Testing customer reference submission (stays pending) & ownership guard...');
    let crossTenantBlocked = false;
    try {
      await wiseService.submitCustomerReference({
        recordId: initiated.record.id,
        userId: ATTACKER_USER_UUID,
        customerEmail: 'attacker@other.com',
        businessCode: 'OTHER99',
        customerSubmittedReference: 'WISE-SPOOF-999',
        now: new Date(tLinkClick.getTime() + 10 * 60_000),
      });
    } catch (err: any) {
      crossTenantBlocked = err?.statusCode === 403;
    }
    assert.strictEqual(crossTenantBlocked, true, 'Cross-tenant reference submission must be rejected (403)');

    const tRefSubmit = new Date('2026-06-09T09:00:00.000Z');
    const submitted = await wiseService.submitCustomerReference({
      recordId: initiated.record.id,
      userId: OWNER_USER_UUID,
      customerEmail: 'owner@wisetest.com',
      businessCode: 'WISE01',
      customerSubmittedReference: 'WISE-TXN-88442211',
      customerNote: 'Paid $19.99 USD via Wise link',
      now: tRefSubmit,
    });
    assert.strictEqual(submitted.record.paymentStatus, 'pending', 'Submitting reference must NEVER auto-approve');
    assert.strictEqual(submitted.record.customerSubmittedReference, 'WISE-TXN-88442211');
    assert.strictEqual(submitted.subscription.status, 'pending_verification');
    assert.strictEqual(submitted.subscription.isAccessAllowed, false, 'Submitting reference must NOT activate access');
    assert.strictEqual(submitted.subscription.currentPeriodEnd, null, 'Submitting reference must NOT extend dates');
    console.log('✓ Test 3 passed: Customer reference stays pending and cross-tenant access is blocked.');

    // =========================================================================
    // TEST 4: Strict Super Admin Authorization (ONLY business.wages@gmail.com)
    // =========================================================================
    console.log('[Test 4] Verifying ONLY verified Super Admin business.wages@gmail.com can approve or reject...');
    let unauthorizedApproveBlocked = false;
    try {
      await wiseService.approvePaymentRecord({
        recordId: initiated.record.id,
        adminActor: {
          id: UNAUTHORIZED_ADMIN_UUID,
          email: 'ar468jun@gmail.com',
        },
        reviewNote: 'Unauthorized admin attempt',
      });
    } catch (err: any) {
      unauthorizedApproveBlocked = err?.statusCode === 403;
    }
    assert.strictEqual(unauthorizedApproveBlocked, true, 'Non-authorized admin must be rejected with 403 on approve');

    let unauthorizedRejectBlocked = false;
    try {
      await wiseService.rejectPaymentRecord({
        recordId: initiated.record.id,
        adminActor: {
          id: UNAUTHORIZED_ADMIN_UUID,
          email: 'someoneelse@example.com',
        },
        reviewNote: 'Unauthorized reject attempt',
      });
    } catch (err: any) {
      unauthorizedRejectBlocked = err?.statusCode === 403;
    }
    assert.strictEqual(unauthorizedRejectBlocked, true, 'Non-authorized admin must be rejected with 403 on reject');
    console.log('✓ Test 4 passed: Strict business.wages@gmail.com approver authorization enforced.');

    // =========================================================================
    // TEST 5: Missing Subscription MUST Reject Approval (404) & Keep Pending
    // =========================================================================
    console.log('[Test 5] Verifying approval is rejected (404) when matching business_subscriptions row does not exist...');
    const orphanPayment = await wiseService.initiatePaymentAttempt({
      userId: crypto.randomUUID(),
      customerEmail: 'nosub@orphan.com',
      businessCode: 'ORPHAN99',
      businessName: 'Orphan Workspace',
      skipSubscriptionLookup: true,
      now: tLinkClick,
    });
    assert.strictEqual(orphanPayment.record.subscriptionId, null);
    assert.strictEqual(subService.hasSubscription('ORPHAN99'), false);

    let missingSubRejected = false;
    try {
      await wiseService.approvePaymentRecord({
        recordId: orphanPayment.record.id,
        adminActor: {
          id: AUTHORIZED_ADMIN_UUID,
          email: WISE_AUTHORIZED_APPROVER_EMAIL,
        },
        reviewNote: 'Attempting approval without matching subscription',
        now: tRefSubmit,
      });
    } catch (err: any) {
      missingSubRejected = err?.statusCode === 404;
    }
    assert.strictEqual(missingSubRejected, true, 'Approval MUST reject with 404 when matching business_subscriptions record is missing');
    assert.strictEqual(
      wiseService.getRecordById(orphanPayment.record.id)?.paymentStatus,
      'pending',
      'Orphan payment record must remain pending after rejected approval'
    );
    assert.strictEqual(
      subService.hasSubscription('ORPHAN99'),
      false,
      'Rejected approval must NOT fabricate a missing subscription row'
    );
    console.log('✓ Test 5 passed: Approval cleanly rejected (404) when matching business_subscriptions record is missing.');

    // =========================================================================
    // TEST 6: Admin Approval Updates Real Schema Columns (+30d From Verified Date)
    // =========================================================================
    console.log('[Test 6] Testing admin approval against actual schema columns (UUID admin_verified_by, service_period_*, next_charge_at, last_payment_id)...');
    const tVerified = new Date('2026-06-11T15:30:00.000Z'); // 3 days after link click!
    const approved = await wiseService.approvePaymentRecord({
      recordId: initiated.record.id,
      adminActor: {
        id: AUTHORIZED_ADMIN_UUID,
        email: WISE_AUTHORIZED_APPROVER_EMAIL,
      },
      reviewNote: 'Verified $19.99 USD in Wise account',
      now: tVerified,
    });

    const expectedEnd = new Date(tVerified.getTime() + 30 * DAY_MS).toISOString();
    assert.strictEqual(approved.record.paymentStatus, 'approved');
    assert.strictEqual(approved.record.adminVerifiedBy, AUTHORIZED_ADMIN_UUID, 'admin_verified_by must store admin UUID');
    assert.strictEqual(isValidUuid(approved.record.adminVerifiedBy), true, 'admin_verified_by must be a valid UUID');
    assert.strictEqual(approved.record.adminVerifiedByEmail, 'business.wages@gmail.com');
    assert.strictEqual(approved.record.adminVerifiedAt, tVerified.toISOString());
    assert.strictEqual(approved.record.servicePeriodStart, tVerified.toISOString(), 'service_period_start must equal verified date');
    assert.strictEqual(approved.record.servicePeriodEnd, expectedEnd, 'service_period_end must equal verified date + 30 days');
    assert.strictEqual(approved.subscription.status, 'active');
    assert.strictEqual(approved.subscription.isAccessAllowed, true);
    assert.strictEqual(approved.subscription.currentPeriodStart, tVerified.toISOString());
    assert.strictEqual(approved.subscription.currentPeriodEnd, expectedEnd);
    assert.strictEqual(approved.subscription.nextChargeAt, expectedEnd, 'next_charge_at must equal period end');
    assert.strictEqual(
      approved.subscription.lastPaymentId,
      initiated.record.paymentReference,
      'last_payment_id must store verified Wise payment_reference'
    );
    console.log('✓ Test 6 passed: Approval populated real schema columns accurately (+30d from verified date).');

    // =========================================================================
    // TEST 7: Duplicate Approval & Duplicate Extension Protection (Idempotency)
    // =========================================================================
    console.log('[Test 7] Testing duplicate approval and duplicate 30-day extension prevention...');
    let duplicateBlocked = false;
    try {
      await wiseService.approvePaymentRecord({
        recordId: initiated.record.id,
        adminActor: {
          id: AUTHORIZED_ADMIN_UUID,
          email: WISE_AUTHORIZED_APPROVER_EMAIL,
        },
        reviewNote: 'Accidental double-click',
        now: new Date(tVerified.getTime() + 5_000),
      });
    } catch (err: any) {
      duplicateBlocked = err?.statusCode === 409;
    }
    assert.strictEqual(duplicateBlocked, true, 'Duplicate approval must fail with 409');

    const subAfterDup = subService.getSubscription('WISE01', { now: new Date(tVerified.getTime() + 10_000) });
    assert.strictEqual(
      subAfterDup.currentPeriodEnd,
      expectedEnd,
      'Duplicate approval attempt must NEVER extend subscription end date'
    );
    console.log('✓ Test 7 passed: Duplicate approval blocked and paid-through date untouched.');

    // =========================================================================
    // TEST 8: Renewal Reminders Before 30-Day Expiry & Early Renewal +30d Extension
    // =========================================================================
    console.log('[Test 8] Testing renewal reminders before 30-day expiry and verified renewal extension...');
    const t5DaysBefore = new Date(new Date(expectedEnd).getTime() - 5 * DAY_MS + 60_000);
    const rem5 = subService.runReminders(t5DaysBefore);
    assert.ok(
      rem5.triggered.some((r) => r.businessCode === 'WISE01' && r.reminderType === 'renewal_reminder_5d'),
      '5-day renewal reminder must trigger before 30-day expiry'
    );

    const t1DayBefore = new Date(new Date(expectedEnd).getTime() - 1 * DAY_MS + 60_000);
    const rem1 = subService.runReminders(t1DayBefore);
    assert.ok(
      rem1.triggered.some((r) => r.businessCode === 'WISE01' && r.reminderType === 'renewal_reminder_1d'),
      '1-day final renewal reminder must trigger before 30-day expiry'
    );

    const renewalAttempt = await wiseService.initiatePaymentAttempt({
      userId: OWNER_USER_UUID,
      customerEmail: 'owner@wisetest.com',
      businessCode: 'WISE01',
      businessName: 'Wise Test Corp',
      now: t1DayBefore,
    });
    await wiseService.submitCustomerReference({
      recordId: renewalAttempt.record.id,
      userId: OWNER_USER_UUID,
      customerEmail: 'owner@wisetest.com',
      businessCode: 'WISE01',
      customerSubmittedReference: 'WISE-RENEW-992211',
      now: t1DayBefore,
    });

    const renewalApproved = await wiseService.approvePaymentRecord({
      recordId: renewalAttempt.record.id,
      adminActor: {
        id: AUTHORIZED_ADMIN_UUID,
        email: WISE_AUTHORIZED_APPROVER_EMAIL,
      },
      reviewNote: 'Verified early renewal payment',
      now: t1DayBefore,
    });

    const expectedSecondEnd = new Date(new Date(expectedEnd).getTime() + 30 * DAY_MS).toISOString();
    assert.strictEqual(
      renewalApproved.record.servicePeriodEnd,
      expectedSecondEnd,
      'Verified renewal on active subscription must extend service_period_end by another 30 days'
    );
    assert.strictEqual(renewalApproved.subscription.lastPaymentId, renewalAttempt.record.paymentReference);
    console.log('✓ Test 8 passed: Renewal reminders fired and verified renewal extended access +30d.');

    // =========================================================================
    // TEST 9: Rejected Payment Populates admin_rejection_reason & NEVER Activates
    // =========================================================================
    console.log('[Test 9] Testing rejected payment populates admin_rejection_reason and leaves expired subscription blocked...');
    const tAfterSecondExpiry = new Date(new Date(expectedSecondEnd).getTime() + 2 * DAY_MS);
    const expiredSub = subService.getSubscription('WISE01', { now: tAfterSecondExpiry });
    assert.strictEqual(expiredSub.isAccessAllowed, false, 'Access must be suspended when unrenewed past expiry');

    const expiryReminder = subService.runReminders(tAfterSecondExpiry);
    assert.ok(
      expiryReminder.triggered.some((r) => r.businessCode === 'WISE01' && r.reminderType === 'subscription_expired'),
      'Subscription expiry notification must fire when paid period lapses'
    );

    const rejectedAttempt = await wiseService.initiatePaymentAttempt({
      userId: OWNER_USER_UUID,
      customerEmail: 'owner@wisetest.com',
      businessCode: 'WISE01',
      businessName: 'Wise Test Corp',
      now: tAfterSecondExpiry,
    });
    await wiseService.submitCustomerReference({
      recordId: rejectedAttempt.record.id,
      userId: OWNER_USER_UUID,
      customerEmail: 'owner@wisetest.com',
      businessCode: 'WISE01',
      customerSubmittedReference: 'WISE-FAKE-000',
      now: tAfterSecondExpiry,
    });

    const rejected = await wiseService.rejectPaymentRecord({
      recordId: rejectedAttempt.record.id,
      adminActor: {
        id: AUTHORIZED_ADMIN_UUID,
        email: WISE_AUTHORIZED_APPROVER_EMAIL,
      },
      reviewNote: 'Transfer not received in Wise account',
      now: new Date(tAfterSecondExpiry.getTime() + 3_600_000),
    });

    assert.strictEqual(rejected.record.paymentStatus, 'rejected');
    assert.strictEqual(rejected.record.adminVerifiedBy, AUTHORIZED_ADMIN_UUID);
    assert.strictEqual(rejected.record.adminRejectionReason, 'Transfer not received in Wise account');
    assert.strictEqual(rejected.subscription?.isAccessAllowed, false, 'Rejected payment must NEVER restore access');
    assert.strictEqual(
      rejected.subscription?.currentPeriodEnd,
      expectedSecondEnd,
      'Rejected payment must NEVER extend paid-through date'
    );
    assert.strictEqual(
      rejected.subscription?.lastPaymentId,
      renewalAttempt.record.paymentReference,
      'Rejected payment must NEVER overwrite last_payment_id'
    );

    // Restoring access after expiry starts 30 days strictly from verified payment date
    const tRestoreVerified = new Date(tAfterSecondExpiry.getTime() + 5 * DAY_MS);
    const restoreAttempt = await wiseService.initiatePaymentAttempt({
      userId: OWNER_USER_UUID,
      customerEmail: 'owner@wisetest.com',
      businessCode: 'WISE01',
      businessName: 'Wise Test Corp',
      now: new Date(tAfterSecondExpiry.getTime() + 3 * DAY_MS),
    });
    const restored = await wiseService.approvePaymentRecord({
      recordId: restoreAttempt.record.id,
      adminActor: {
        id: AUTHORIZED_ADMIN_UUID,
        email: WISE_AUTHORIZED_APPROVER_EMAIL,
      },
      reviewNote: 'Verified restoration payment',
      now: tRestoreVerified,
    });
    const expectedRestoredEnd = new Date(tRestoreVerified.getTime() + 30 * DAY_MS).toISOString();
    assert.strictEqual(restored.subscription.status, 'active');
    assert.strictEqual(restored.subscription.isAccessAllowed, true);
    assert.strictEqual(restored.record.servicePeriodStart, tRestoreVerified.toISOString());
    assert.strictEqual(restored.record.servicePeriodEnd, expectedRestoredEnd);
    assert.strictEqual(restored.subscription.nextChargeAt, expectedRestoredEnd);
    assert.strictEqual(restored.subscription.lastPaymentId, restoreAttempt.record.paymentReference);
    console.log('✓ Test 9 passed: Expiry suspension, rejection non-activation, and verified restoration verified.');

    // =========================================================================
    // TEST 10: Static Production SQL Compatibility Migration Contract Audit
    // =========================================================================
    console.log('[Test 10] Auditing additive SQL migration 20261212_wise_payment_records_compat.sql...');
    const migrationPath = path.join(
      process.cwd(),
      'supabase',
      'migrations',
      '20261212_wise_payment_records_compat.sql'
    );
    assert.strictEqual(fs.existsSync(migrationPath), true, 'Compatibility migration SQL file must exist');
    const sql = fs.readFileSync(migrationPath, 'utf-8');

    // Must contain ZERO destructive DDL or policy drops
    for (const forbidden of [
      /\bDROP\s+TABLE\b/i,
      /\bDROP\s+COLUMN\b/i,
      /\bDROP\s+POLICY\b/i,
      /\bTRUNCATE\b/i,
      /\bDELETE\s+FROM\b/i,
      /\bALTER\s+COLUMN\s+user_id\b/i,
      /\bALTER\s+COLUMN\s+admin_verified_by\b/i,
      /\bnext_billing_at\b/i,
      /\blast_payment_at\b/i,
      /\bsuspended_at\b/i,
      /\bcancelled_at\b/i,
      /\bsubscription_period_start\b/i,
      /\bsubscription_period_end\b/i,
    ]) {
      assert.strictEqual(
        forbidden.test(sql),
        false,
        `Migration SQL must NOT match forbidden pattern: ${forbidden}`
      );
    }

    // Must contain required additive & security clauses
    for (const required of [
      /ALTER\s+TABLE\s+public\.wise_payment_records/i,
      /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+customer_email\s+TEXT/i,
      /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+business_code\s+TEXT/i,
      /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+payment_method\s+TEXT/i,
      /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+wise_payment_url\s+TEXT/i,
      /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+customer_submitted_at\s+TIMESTAMPTZ/i,
      /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+customer_note\s+TEXT/i,
      /ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+admin_review_note\s+TEXT/i,
      /SECURITY\s+DEFINER/i,
      /SET\s+search_path\s*=\s*public,\s*auth/i,
      /auth\.jwt\(\)/i,
      /auth\.uid\(\)/i,
      /FROM\s+auth\.users/i,
      /business\.wages@gmail\.com/i,
      /FOR\s+UPDATE/i,
      /next_charge_at\s*=\s*v_period_end/i,
      /last_payment_id\s*=\s*v_rec\.payment_reference/i,
      /service_period_start\s*=\s*v_period_start/i,
      /service_period_end\s*=\s*v_period_end/i,
      /REVOKE\s+ALL\s+ON\s+FUNCTION\s+public\.review_wise_payment_record/i,
      /FROM\s+PUBLIC,\s*anon/i,
    ]) {
      assert.strictEqual(
        required.test(sql),
        true,
        `Migration SQL must contain required clause: ${required}`
      );
    }

    // Superseded incompatible migration must NOT exist
    const supersededPath = path.join(
      process.cwd(),
      'supabase',
      'migrations',
      '20261211_wise_payment_records.sql'
    );
    assert.strictEqual(fs.existsSync(supersededPath), false, 'Superseded incompatible migration must not exist');
    console.log('✓ Test 10 passed: Additive SQL migration strictly satisfies all production schema and security contracts.');

    console.log('====================================================================');
    console.log('ALL 10 WISE PRODUCTION SCHEMA & VERIFICATION TESTS PASSED! ✓');
    console.log('====================================================================');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('❌ Wise Payment Link test suite failed:', err);
  process.exit(1);
});
