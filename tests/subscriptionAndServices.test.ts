import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

import pricingServerService from '../src/services/pricingServerService';
import { resolvePricingForCountry } from '../src/services/pricingService';
import {
  WiseSubscriptionServerService,
  SUBSCRIPTION_PRICE_USD,
  SUBSCRIPTION_CURRENCY,
  SUBSCRIPTION_TRIAL_DAYS,
} from '../src/services/wiseSubscriptionServerService';
import { OnDemandServiceServerService } from '../src/services/onDemandServiceServerService';

console.log('--- Starting Business & Wages USD Subscription & On-Demand Services Verification Suite ---');

async function runTests() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-billing-test-'));
  const subStorePath = path.join(tmpDir, 'subs.json');
  const svcStorePath = path.join(tmpDir, 'services.json');

  const subSvc = new WiseSubscriptionServerService(subStorePath);
  const onDemandSvc = new OnDemandServiceServerService(svcStorePath);

  const day0 = new Date('2026-12-01T10:00:00.000Z');
  const DAY_MS = 24 * 60 * 60 * 1000;

  try {
    // =========================================================================
    // TEST 1: New business receives exactly ONE 7-day free trial (no card needed)
    // =========================================================================
    {
      console.log('[Test 1] New business receives one 7-day trial and cannot receive a second trial...');
      const first = await subSvc.startTrialForNewBusiness({
        businessCode: 'ACMEUS1',
        businessName: 'Acme Logistics LLC',
        ownerEmail: 'owner@acmelogistics.com',
        now: day0,
      });

      assert.strictEqual(first.granted, true, 'New eligible business must be granted a 7-day trial');
      assert.strictEqual(first.subscription.status, 'trialing');
      assert.strictEqual(first.subscription.trialUsed, true);
      assert.strictEqual(first.subscription.trialDaysRemaining, SUBSCRIPTION_TRIAL_DAYS);
      assert.strictEqual(first.subscription.isAccessAllowed, true);
      assert.strictEqual(first.subscription.monthlyPriceUsd, 19.99);
      assert.strictEqual(first.subscription.currency, 'USD');

      // Second attempt MUST be refused
      const second = await subSvc.startTrialForNewBusiness({
        businessCode: 'ACMEUS1',
        businessName: 'Acme Logistics LLC',
        ownerEmail: 'owner@acmelogistics.com',
        now: new Date(day0.getTime() + 2 * DAY_MS),
      });
      assert.strictEqual(second.granted, false, 'Business must NEVER receive a second free trial');
      assert.strictEqual(second.reason, 'TRIAL_ALREADY_USED');
      console.log('✓ Test 1 passed: Exactly one 7-day trial granted per business.');
    }

    // =========================================================================
    // TEST 2: Existing business does NOT receive an unintended new trial
    // =========================================================================
    {
      console.log('[Test 2] Existing business without subscription record does NOT receive an unintended new trial...');
      const existingBiz = subSvc.getSubscription('LEGACY99', {
        businessName: 'Legacy Manufacturing Co',
        ownerEmail: 'ops@legacymfg.com',
        now: day0,
      });
      assert.notStrictEqual(existingBiz.status, 'trialing', 'Existing business must NOT auto-enter a new 7-day trial');
      assert.strictEqual(existingBiz.trialUsed, true);
      assert.strictEqual(existingBiz.trialStartedAt, null);
      assert.strictEqual(existingBiz.trialEndsAt, null);
      assert.strictEqual(existingBiz.status, 'payment_required');
      console.log('✓ Test 2 passed: Existing businesses never receive unintended new trials.');
    }

    // =========================================================================
    // TEST 3: Software subscription price is ALWAYS $19.99 USD/month (no INR/USD switching)
    // =========================================================================
    {
      console.log('[Test 3] Subscription pricing is strictly $19.99 USD/month across all countries...');
      for (const code of ['US', 'IN', 'GB', 'DE', 'CA', 'AU', 'GLOBAL']) {
        const serverPrice = pricingServerService.getPricing(code);
        const clientPrice = resolvePricingForCountry(code);
        assert.strictEqual(serverPrice.amount, SUBSCRIPTION_PRICE_USD);
        assert.strictEqual(serverPrice.currency, SUBSCRIPTION_CURRENCY);
        assert.strictEqual(serverPrice.formattedPrice, '$19.99');
        assert.strictEqual(clientPrice.amount, 19.99);
        assert.strictEqual(clientPrice.currency, 'USD');
      }
      const inv = await subSvc.createOrGetOpenInvoice('ACMEUS1', day0);
      assert.strictEqual(inv.amount, 19.99);
      assert.strictEqual(inv.currency, 'USD');
      assert.ok(inv.invoiceNumber.startsWith('INV-SUB-'));
      assert.ok(inv.paymentReference.startsWith('BW-SUB-ACMEUS1-'));
      console.log('✓ Test 3 passed: Subscription price is locked at $19.99 USD/month everywhere.');
    }

    // =========================================================================
    // TEST 4: Trial reminders (Day 5, 6, 7) & expiry to payment_required after 7 complete days
    // =========================================================================
    {
      console.log('[Test 4] Day 5/6/7 trial reminders & transition to payment_required after 7 complete days...');
      const day5 = new Date(day0.getTime() + 4 * DAY_MS + 1000);
      const r5 = subSvc.runReminders(day5);
      assert.ok(
        r5.triggered.some((e) => e.businessCode === 'ACMEUS1' && e.reminderType === 'trial_day_5'),
        'Day 5 trial reminder must fire'
      );

      const day6 = new Date(day0.getTime() + 5 * DAY_MS + 1000);
      const r6 = subSvc.runReminders(day6);
      assert.ok(
        r6.triggered.some((e) => e.businessCode === 'ACMEUS1' && e.reminderType === 'trial_day_6'),
        'Day 6 trial reminder must fire'
      );

      const day7 = new Date(day0.getTime() + 6 * DAY_MS + 1000);
      const r7 = subSvc.runReminders(day7);
      assert.ok(
        r7.triggered.some((e) => e.businessCode === 'ACMEUS1' && e.reminderType === 'trial_day_7'),
        'Day 7 final trial reminder must fire'
      );

      // Idempotency: re-running Day 7 must not duplicate
      const r7Dup = subSvc.runReminders(day7);
      assert.strictEqual(
        r7Dup.triggered.filter((e) => e.businessCode === 'ACMEUS1' && e.reminderType === 'trial_day_7').length,
        0,
        'Trial reminder must not fire twice for same milestone'
      );

      // After 7 complete days -> payment_required
      const day8 = new Date(day0.getTime() + 7 * DAY_MS + 60_000);
      const expiredTrialSub = subSvc.getSubscription('ACMEUS1', { now: day8 });
      assert.strictEqual(expiredTrialSub.status, 'payment_required');
      assert.strictEqual(expiredTrialSub.trialDaysRemaining, 0);
      assert.strictEqual(expiredTrialSub.isAccessAllowed, false);
      console.log('✓ Test 4 passed: Day 5/6/7 reminders fired and trial expired cleanly to payment_required.');
    }

    // =========================================================================
    // TEST 5 & 6: Proof upload -> pending_verification; rejection does NOT activate;
    //             approval activates +30 days (plus URL safety validation)
    // =========================================================================
    {
      console.log('[Test 5 & 6] Testing Wise payment proof submission, rejection non-activation, and Super Admin approval...');
      const day8 = new Date(day0.getTime() + 7 * DAY_MS + 120_000);

      // Security check: javascript: URL must be rejected
      await assert.rejects(
        async () => {
          await subSvc.submitPaymentProof('ACMEUS1', {
            paymentReference: 'WISE-REF-BAD-URL',
            proofUrl: 'javascript:alert(1)',
            submittedBy: 'owner@acmelogistics.com',
            now: day8,
          });
        },
        /https?:\/\//i,
        'Unsafe javascript: URL must be strictly rejected'
      );

      // Submit valid proof -> MUST stay pending_verification, NEVER active/paid
      const submission1 = await subSvc.submitPaymentProof('ACMEUS1', {
        paymentReference: 'WISE-TXN-88991',
        senderName: 'Acme Logistics LLC',
        transferDate: '2026-12-08',
        proofUrl: 'https://wise.com/receipt/example-88991',
        proofNote: 'Sent via Wise ACH',
        submittedBy: 'owner@acmelogistics.com',
        now: day8,
      });

      assert.strictEqual(submission1.payment.status, 'pending_verification');
      assert.strictEqual(submission1.invoice.status, 'pending_verification');
      assert.strictEqual(submission1.subscription.status, 'pending_verification');
      assert.strictEqual(submission1.subscription.isAccessAllowed, false, 'Submission alone must NEVER activate expired trial');

      // Super Admin REJECTS -> MUST NOT activate subscription
      const rejected = await subSvc.reviewPayment(submission1.payment.id, {
        decision: 'reject',
        reviewNote: 'Transfer not received in Wise USD balance',
        actorEmail: 'business.wages@gmail.com',
        now: day8,
      });
      assert.strictEqual(rejected.payment.status, 'rejected');
      assert.strictEqual(rejected.invoice.status, 'rejected');
      assert.strictEqual(rejected.subscription.status, 'payment_required');
      assert.strictEqual(rejected.subscription.isAccessAllowed, false, 'Rejected payment must NEVER activate subscription');

      // Customer resubmits valid proof -> Super Admin APPROVES -> Activates +30 days
      const newInv = await subSvc.createOrGetOpenInvoice('ACMEUS1', day8);
      const submission2 = await subSvc.submitPaymentProof('ACMEUS1', {
        invoiceId: newInv.id,
        paymentReference: 'WISE-TXN-99002',
        senderName: 'Acme Logistics LLC',
        transferDate: '2026-12-08',
        proofUrl: 'https://wise.com/receipt/example-99002',
        submittedBy: 'owner@acmelogistics.com',
        now: day8,
      });

      const approved = await subSvc.reviewPayment(submission2.payment.id, {
        decision: 'approve',
        reviewNote: 'Verified $19.99 USD received in Wise USD account',
        actorEmail: 'business.wages@gmail.com',
        now: day8,
      });
      assert.strictEqual(approved.payment.status, 'approved');
      assert.strictEqual(approved.invoice.status, 'paid');
      assert.strictEqual(approved.subscription.status, 'active');
      assert.strictEqual(approved.subscription.isAccessAllowed, true);
      assert.ok(approved.subscription.currentPeriodEnd, 'Active subscription must have a +30 day period end');
      console.log('✓ Tests 5 & 6 passed: Pending verification, rejection non-activation, and +30d approval verified.');
    }

    // =========================================================================
    // TEST 7, 8, 9, 10, 11: Independent On-Demand Services, Custom Multi-Currency Quotes,
    //                       Tenant Isolation (403), and Zero Cross-Impact on Subscriptions
    // =========================================================================
    {
      console.log('[Tests 7–11] Verifying On-Demand Services independence, multi-currency quotes, and tenant isolation...');

      // Test 8a: Standalone customer without software subscription can submit service request
      const standaloneReq = await onDemandSvc.createServiceRequest({
        businessCode: null,
        requesterName: 'Sarah Jenkins',
        requesterEmail: 'sarah@standalone-client.com',
        businessName: 'Jenkins Retail Group',
        serviceType: 'local_seo',
        title: 'Multi-Location Local SEO Audit',
        description: 'Need local SEO optimization across 4 US retail locations.',
        preferredCurrency: 'USD',
      });
      assert.strictEqual(standaloneReq.status, 'submitted');
      assert.strictEqual(standaloneReq.businessCode, null);

      // Test 8b: Business with EXPIRED/payment_required software subscription (`LEGACY99`) can still request & pay for services
      const legacySubBefore = subSvc.getSubscription('LEGACY99', { now: day0 });
      assert.strictEqual(legacySubBefore.status, 'payment_required');

      const bizReq = await onDemandSvc.createServiceRequest({
        businessCode: 'LEGACY99',
        requesterName: 'Marcus Vance',
        requesterEmail: 'ops@legacymfg.com',
        businessName: 'Legacy Manufacturing Co',
        serviceType: 'website_development',
        title: 'B2B Corporate Website & Catalog Portal',
        description: 'Build a custom corporate website with distributor quote portal.',
        preferredCurrency: 'EUR',
      });
      assert.strictEqual(bizReq.status, 'submitted');

      // Test 9: Super Admin creates custom quotation in EUR (NOT forced $19.99 USD!)
      const quoteRes = await onDemandSvc.createQuotation(bizReq.id, {
        pricingModel: 'project',
        scopeSummary: 'Full B2B corporate site + catalog portal with CMS',
        deliverables: ['Responsive design', 'Product catalog', 'Lead form integration'],
        amount: 2450,
        currency: 'EUR',
        validDays: 14,
        actorEmail: 'business.wages@gmail.com',
      });
      assert.strictEqual(quoteRes.quotation.amount, 2450);
      assert.strictEqual(quoteRes.quotation.currency, 'EUR');
      assert.strictEqual(quoteRes.request.status, 'quotation_sent');

      // Test 7: Tenant isolation — Customer A (`ACMEUS1`) CANNOT accept/reject Customer B's (`LEGACY99`) quotation!
      await assert.rejects(
        async () => {
          await onDemandSvc.respondToQuotation(quoteRes.quotation.id, {
            businessCode: 'ACMEUS1',
            decision: 'accept',
            actorEmail: 'owner@acmelogistics.com',
          });
        },
        (err: any) => err?.statusCode === 403,
        'Cross-tenant quotation access MUST be rejected with 403'
      );

      // Customer B (`LEGACY99`) accepts their own quotation -> generates SEPARATE service invoice (`INV-SVC-...`)
      const acceptRes = await onDemandSvc.respondToQuotation(quoteRes.quotation.id, {
        businessCode: 'LEGACY99',
        decision: 'accept',
        actorEmail: 'ops@legacymfg.com',
      });
      assert.strictEqual(acceptRes.quotation.status, 'accepted');
      assert.strictEqual(acceptRes.request.status, 'payment_pending');
      assert.ok(acceptRes.invoice, 'Accepting quotation must generate a separate service invoice');
      assert.ok(acceptRes.invoice!.invoiceNumber.startsWith('INV-SVC-'));
      assert.strictEqual(acceptRes.invoice!.amount, 2450);
      assert.strictEqual(acceptRes.invoice!.currency, 'EUR');

      // Verify service invoice is NOT in software subscription invoices
      const legacySubInvoices = subSvc.listBusinessInvoices('LEGACY99');
      assert.strictEqual(
        legacySubInvoices.some((i) => i.id === acceptRes.invoice!.id),
        false,
        'Service invoice must NEVER be combined with software subscription invoices'
      );

      // Test 7b: Tenant isolation — Customer A (`ACMEUS1`) CANNOT submit payment proof for Customer B's service invoice!
      await assert.rejects(
        async () => {
          await onDemandSvc.submitServicePaymentProof(acceptRes.invoice!.id, {
            businessCode: 'ACMEUS1',
            paymentReference: 'HIJACK-REF',
            submittedBy: 'owner@acmelogistics.com',
          });
        },
        (err: any) => err?.statusCode === 403,
        'Cross-tenant service invoice payment submission MUST fail with 403'
      );

      // Customer B submits service payment proof -> Super Admin approves service payment
      const svcPaySubmit = await onDemandSvc.submitServicePaymentProof(acceptRes.invoice!.id, {
        businessCode: 'LEGACY99',
        paymentReference: 'WISE-EUR-77881',
        senderName: 'Legacy Manufacturing Co',
        proofUrl: 'https://wise.com/receipt/eur-77881',
        submittedBy: 'ops@legacymfg.com',
      });
      assert.strictEqual(svcPaySubmit.payment.status, 'pending_verification');

      const svcPayApproved = await onDemandSvc.reviewServicePayment(svcPaySubmit.payment.id, {
        decision: 'approve',
        reviewNote: 'EUR 2,450 confirmed',
        actorEmail: 'business.wages@gmail.com',
      });
      assert.strictEqual(svcPayApproved.payment.status, 'approved');
      assert.strictEqual(svcPayApproved.invoice.status, 'paid');
      assert.strictEqual(svcPayApproved.request.status, 'paid');

      // Test 10: CRITICAL — Approving on-demand service payment MUST NOT alter software subscription status!
      const legacySubAfter = subSvc.getSubscription('LEGACY99', { now: day0 });
      assert.strictEqual(
        legacySubAfter.status,
        'payment_required',
        'Approving an on-demand service payment must NEVER activate or alter software subscription status'
      );

      // Test 11: Expiring / suspending software subscription MUST NOT suspend or delete the independently purchased service
      await subSvc.adminUpdateStatus('LEGACY99', 'mark_expired', {
        reason: 'Test expiry non-destructive check',
        actorEmail: 'business.wages@gmail.com',
        now: day0,
      });
      const legacySvcBundle = onDemandSvc.getCustomerServicesBundle('LEGACY99');
      assert.strictEqual(legacySvcBundle.requests[0].status, 'paid', 'Software subscription expiry must NEVER suspend purchased services');

      // Also verify Wise settings are never hardcoded by default and Super Admin updates work cleanly
      const defaultWise = subSvc.getWiseInstructionsForAuthenticatedCustomer();
      assert.strictEqual(defaultWise.configured, false, 'Wise bank details must NOT be hardcoded in source');

      await subSvc.updateWiseSettings(
        {
          beneficiaryName: 'Business & Wages Test Beneficiary',
          bankName: 'Test USD Partner Bank',
          routingNumber: '026073150',
          accountNumber: '8310001234',
          isEnabled: true,
        },
        'business.wages@gmail.com'
      );
      const configuredWise = subSvc.getWiseInstructionsForAuthenticatedCustomer();
      assert.strictEqual(configuredWise.configured, true);
      assert.strictEqual(configuredWise.currency, 'USD');

      // Verify Super Admin summary metrics
      const subDashboard = subSvc.getAdminDashboardSummary(day0);
      assert.strictEqual(subDashboard.metrics.totalBusinesses, 2);
      assert.strictEqual(subDashboard.metrics.active, 1);
      assert.strictEqual(subDashboard.metrics.mrrUsd, 19.99);

      const svcDashboard = onDemandSvc.getAdminServicesSummary();
      assert.strictEqual(svcDashboard.metrics.totalRequests, 2);
      assert.strictEqual(svcDashboard.metrics.revenueByCurrency.EUR, 2450);

      console.log('✓ Tests 7–11 passed: Complete financial/operational separation & tenant isolation verified.');
    }

    console.log('\n====================================================================');
    console.log('ALL 11 BILLING & ON-DEMAND SERVICES UNIT/INTEGRATION TESTS PASSED! ✓');
    console.log('====================================================================\n');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

runTests().catch((err) => {
  console.error('Subscription & Services Test Suite Failed:', err);
  process.exit(1);
});
