import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LeadServerService,
  checkLeadRateLimit,
  resetLeadRateLimitForTests,
  validateQuoteSubmission,
  escapeHtml,
} from '../src/services/leadServerService';
import {
  OFFICIAL_CONTACT,
  buildOfficialWhatsAppUrl,
  buildCustomerWhatsAppUrl,
} from '../src/config/businessContact';
import whatsappService from '../src/services/whatsappService';

async function runTests() {
  console.log('Running B2B Lead CRM, Notifications, WhatsApp & Security Test Suite...');

  // 0. Verify official business contact constants and WhatsApp URL builders
  assert.equal(OFFICIAL_CONTACT.businessName, 'Business & Wages');
  assert.equal(OFFICIAL_CONTACT.email, 'business.wages@gmail.com');
  assert.equal(OFFICIAL_CONTACT.whatsappDisplay, '+91 89779 44703');
  assert.equal(OFFICIAL_CONTACT.whatsappUrl, 'https://wa.me/918977944703');

  const officialWa = buildOfficialWhatsAppUrl('Ref: BWQ-2026-ABCDEF');
  assert.ok(officialWa.startsWith('https://wa.me/918977944703?text='));
  assert.ok(officialWa.includes('BWQ-2026-ABCDEF'));

  const custWa = buildCustomerWhatsAppUrl('+91 89779 44703', 'Hello');
  assert.equal(custWa, 'https://wa.me/918977944703?text=Hello');
  assert.equal(buildCustomerWhatsAppUrl('invalid'), null, 'Invalid phone should return null');

  // 0b. Verify WhatsApp Business Cloud API never fabricates delivery when unconfigured and respects consent
  const noConsentRes = await whatsappService.sendCustomerAcknowledgement({
    referenceNumber: 'BWQ-2026-TEST01',
    enquiryType: 'quote',
    businessName: 'Test Co',
    contactPerson: 'Jane',
    phone: '+91 98765 43210',
    whatsappConsent: false,
  });
  assert.equal(noConsentRes.success, false);
  assert.equal(noConsentRes.status, 'skipped_no_consent');

  if (!whatsappService.getConfigStatus().configured) {
    const uncfgRes = await whatsappService.sendBusinessLeadAlert({
      referenceNumber: 'BWQ-2026-TEST01',
      enquiryType: 'quote',
      businessName: 'Test Co',
      contactPerson: 'Jane',
      email: 'jane@test.example',
      phone: '+91 98765 43210',
      country: 'India',
      requestedServices: ['invoice_processing'],
      message: 'Need invoice support.',
    });
    assert.equal(uncfgRes.success, false, 'Unconfigured WhatsApp API must never claim delivery');
    assert.equal(uncfgRes.status, 'unconfigured');
    assert.equal(uncfgRes.providerMessageId, null);
  }

  // 1. Validation rejects missing required fields
  const missingResult = validateQuoteSubmission({
    businessName: '',
    contactPerson: 'Alex',
    businessEmail: 'alex@example.com',
    country: 'United States',
    requiredServices: ['invoice_processing'],
    monthlyWorkload: 'Moderate',
    message: 'Need monthly invoice processing support.',
  });
  assert.equal(missingResult.valid, false, 'Empty business name should fail validation');

  // 2. Validation rejects unsafe javascript: URL and bad phone
  const xssUrlResult = validateQuoteSubmission({
    businessName: 'Harbor Liquors',
    contactPerson: 'Sam Patel',
    businessEmail: 'sam@harborliquors.com',
    country: 'United States',
    website: 'javascript:alert(1)',
    requiredServices: ['invoice_processing'],
    monthlyWorkload: 'Moderate',
    message: 'Looking for weekly distributor invoice entry support.',
  });
  assert.equal(xssUrlResult.valid, false, 'javascript: URLs must be rejected');

  const badPhoneResult = validateQuoteSubmission({
    businessName: 'Harbor Liquors',
    contactPerson: 'Sam Patel',
    businessEmail: 'sam@harborliquors.com',
    contactPhone: 'abc-not-a-phone',
    country: 'United States',
    requiredServices: ['invoice_processing'],
    monthlyWorkload: 'Moderate',
    message: 'Looking for weekly distributor invoice entry support.',
  });
  assert.equal(badPhoneResult.valid, false, 'Invalid contact phone should fail validation');

  // 3. Validation rejects unknown service codes
  const badServiceResult = validateQuoteSubmission({
    businessName: 'Harbor Liquors',
    contactPerson: 'Sam Patel',
    businessEmail: 'sam@harborliquors.com',
    country: 'United States',
    requiredServices: ['unrecognized_service_xyz'],
    monthlyWorkload: 'Moderate',
    message: 'Looking for weekly distributor invoice entry support.',
  });
  assert.equal(badServiceResult.valid, false, 'Unrecognized service codes must be rejected');

  // 4. Honeypot bot detection flags spam cleanly
  const botResult = validateQuoteSubmission({
    businessName: 'Spam Co',
    contactPerson: 'Bot',
    businessEmail: 'bot@spam.example',
    country: 'Other',
    requiredServices: ['invoice_processing'],
    monthlyWorkload: 'Light',
    message: 'Automated spam payload here.',
    companyWebsiteFax: 'http://spam-bot.invalid',
  });
  assert.equal(botResult.valid, true);
  if (botResult.valid) {
    assert.equal(botResult.isBotHoneypot, true, 'Honeypot field should trigger bot filter');
  }

  // 5. Valid submission with phone & whatsappConsent sanitizes cleanly
  const validResult = validateQuoteSubmission({
    enquiryType: 'quote',
    businessName: 'Harbor Wine & Spirits',
    contactPerson: 'Sam Patel',
    businessEmail: 'SAM@HarborWine.com',
    contactPhone: '+1 (555) 234-5678',
    whatsappConsent: true,
    country: 'United States',
    website: 'harborwine.example.com',
    requiredServices: ['invoice_processing', 'inventory_management'],
    monthlyWorkload: 'Moderate (20 – 60 hours / month)',
    preferredContactMethod: 'email',
    message: 'We need weekly supplier invoice processing and POS SKU updates.',
  });
  assert.equal(validResult.valid, true, 'Valid quote payload should pass');
  assert.equal(validResult.valid && validResult.sanitized.email, 'sam@harborwine.com');
  assert.equal(validResult.valid && validResult.sanitized.phone, '+1 (555) 234-5678');
  assert.equal(validResult.valid && validResult.sanitized.whatsapp_consent, true);
  assert.equal(
    validResult.valid && validResult.sanitized.website,
    'https://harborwine.example.com/'
  );

  // 6. Rate limiting blocks excessive submissions from same IP
  resetLeadRateLimitForTests();
  for (let i = 0; i < 8; i++) {
    assert.equal(checkLeadRateLimit('203.0.113.10').allowed, true);
  }
  const blocked = checkLeadRateLimit('203.0.113.10');
  assert.equal(blocked.allowed, false, '9th request within window must be rate-limited');
  assert.equal(checkLeadRateLimit('203.0.113.99').allowed, true, 'Distinct IP remains unaffected');

  // 7. End-to-end LeadServerService CRUD across leads, followups, and notifications
  const tmpFile = path.join(os.tmpdir(), `bw-leads-test-${Date.now()}.json`);
  try {
    const service = new LeadServerService(null, tmpFile, false);
    assert.equal(service.getStorageHealth().storageMode, 'local_fallback');

    const schemaProbe = await service.verifySupabaseSchema();
    assert.equal(schemaProbe.connected, false);
    assert.equal(schemaProbe.tables.service_leads.exists, false);
    assert.equal(schemaProbe.tables.lead_followups.exists, false);
    assert.equal(schemaProbe.tables.lead_notifications.exists, false);

    assert.ok(validResult.valid);
    const { lead: quoteLead, persistedToSupabase } = await service.createLead(validResult.sanitized, false);
    assert.equal(persistedToSupabase, false);
    assert.match(quoteLead.reference_number, /^BWQ-\d{4}-[A-F0-9]{6}$/);
    assert.equal(quoteLead.status, 'new');
    assert.equal(quoteLead.phone, '+1 (555) 234-5678');
    assert.equal(quoteLead.whatsapp_consent, true);

    const { lead: consultLead } = await service.createLead(
      { ...validResult.sanitized, enquiry_type: 'consultation' },
      false
    );
    assert.match(consultLead.reference_number, /^BWC-\d{4}-[A-F0-9]{6}$/);

    const { lead: serviceLead } = await service.createLead(
      { ...validResult.sanitized, enquiry_type: 'service' },
      false
    );
    assert.match(serviceLead.reference_number, /^BWS-\d{4}-[A-F0-9]{6}$/);

    const { lead: generalLead } = await service.createLead(
      { ...validResult.sanitized, enquiry_type: 'general' },
      false
    );
    assert.match(generalLead.reference_number, /^BWG-\d{4}-[A-F0-9]{6}$/);

    // Record and retry notification in lead_notifications
    const notif = await service.recordNotification({
      leadId: quoteLead.id,
      notificationType: 'business_alert',
      channel: 'whatsapp',
      recipient: '918977944703',
      status: 'unconfigured',
      attemptCount: 0,
      errorMessage: 'WhatsApp credentials missing',
      payloadBody: 'Test alert',
    });
    assert.equal(notif.attempt_count, 0);

    const retried = await service.updateNotificationAttempt(notif.id, {
      status: 'failed',
      errorMessage: 'Provider rejected',
    });
    assert.ok(retried);
    assert.equal(retried.attempt_count, 1);
    assert.equal(retried.status, 'failed');

    // Follow-up with followup_date and outcome
    await service.addFollowup(
      quoteLead.id,
      'business.wages@gmail.com',
      'Called client to clarify invoice volume',
      null,
      '2026-12-15T09:00:00.000Z',
      'Requested written proposal'
    );

    const updated = await service.updateLead(
      quoteLead.id,
      { status: 'proposal_sent', internalNotes: 'Sent initial scope PDF.' },
      'business.wages@gmail.com'
    );
    assert.ok(updated);
    assert.equal(updated.status, 'proposal_sent');

    const refreshed = await service.listLeads({ enquiryType: 'quote' });
    assert.equal(refreshed.length, 1);
    assert.equal(refreshed[0].followups?.length, 2);
    assert.equal(refreshed[0].notifications?.length, 1);
    assert.equal(refreshed[0].notifications?.[0].attempt_count, 1);
  } finally {
    if (fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  }

  // 8. HTML escaping neutralizes script tags
  const escaped = escapeHtml('<script>alert("xss")</script>');
  assert.ok(!escaped.includes('<script>'));

  // 9. Verify additive SQL migration & master schema cover all 3 tables & strict RLS
  const alignedMigrationSql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261209_leads_notifications_alignment.sql'),
    'utf-8'
  );
  for (const token of [
    'public.service_leads',
    'reference_number',
    'requested_services',
    'consultation_preference',
    'public.lead_followups',
    'admin_user_id',
    'followup_date',
    'outcome',
    'public.lead_notifications',
    'provider_message_id',
    'attempt_count',
    'ENABLE ROW LEVEL SECURITY',
    'USING (false)',
  ]) {
    assert.ok(
      alignedMigrationSql.includes(token),
      `20261209_leads_notifications_alignment.sql must include "${token}"`
    );
  }

  const masterSchemaSql = fs.readFileSync(path.resolve(process.cwd(), 'schema.sql'), 'utf-8');
  assert.ok(masterSchemaSql.includes('public.service_leads'));
  assert.ok(masterSchemaSql.includes('public.lead_followups'));
  assert.ok(masterSchemaSql.includes('public.lead_notifications'));

  const syncScript = fs.readFileSync(path.resolve(process.cwd(), 'scripts/syncSupabaseSchema.ts'), 'utf-8');
  assert.ok(syncScript.includes("'service_leads'"));
  assert.ok(syncScript.includes("'lead_followups'"));
  assert.ok(syncScript.includes("'lead_notifications'"));

  // 10. Verify Super Admin navigation & server auth guards
  const layoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/layouts/SuperAdminLayout.tsx'), 'utf-8');
  assert.ok(layoutSrc.includes("path: '/super-admin/leads'"), 'SuperAdminLayout must link to /super-admin/leads');

  const overviewSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/superadmin/SuperAdminOverview.tsx'), 'utf-8');
  assert.ok(overviewSrc.includes("'/super-admin/leads'"), 'SuperAdminOverview must link to /super-admin/leads');

  const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf-8');
  assert.ok(serverSource.includes("app.get('/api/admin/leads', requireMasterAdminAuth"));
  assert.ok(serverSource.includes("app.patch('/api/admin/leads/:id', requireMasterAdminAuth"));
  assert.ok(serverSource.includes("app.post('/api/admin/leads/:id/followups', requireMasterAdminAuth"));
  assert.ok(serverSource.includes("app.post('/api/admin/leads/:id/reply', requireMasterAdminAuth"));
  assert.ok(
    serverSource.includes("app.post('/api/admin/leads/:id/notifications/:notificationId/retry', requireMasterAdminAuth")
  );

  console.log('ALL LEAD CRM, NOTIFICATIONS, WHATSAPP & SECURITY TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('Lead security test failed:', err);
  process.exit(1);
});
