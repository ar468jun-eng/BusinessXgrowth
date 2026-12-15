import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MasterAdminServerService } from '../src/services/masterAdminServerService';
import {
  emailLogStore,
  buildEmailLogDbRow,
  generateEmailLogId,
  generateCorrelationId,
} from '../src/services/emailLogStore';

let passed = 0;

function createTempMasterService() {
  const tmpFile = path.join(os.tmpdir(), `bw-master-pin-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  const cleanup = () => {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // ignore
    }
  };
  return { tmpFile, cleanup };
}

async function runTest(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  FAIL: ${name}`);
    console.error(`    ${err?.stack || err?.message || err}`);
    process.exitCode = 1;
  }
}

async function main() {
  console.log('\n=== Super Admin PIN Reset, SMTP Verification & Email Logs Tests ===\n');

  await runTest('1. Missing SMTP credentials returns 503 SMTP_CREDENTIALS_MISSING and never claims PIN sent', async () => {
    const { tmpFile, cleanup } = createTempMasterService();
    try {
      let sendCalled = false;
      const service = new MasterAdminServerService({
        stateFilePath: tmpFile,
        emailSender: {
          hasSmtpCredentials: () => false,
          sendTemporaryPinEmail: async () => {
            sendCalled = true;
            return { success: false, mode: 'real', errorCode: 'SMTP_CREDENTIALS_MISSING', error: 'Missing' };
          },
        },
      });

      const res = await service.requestTemporaryPin('business.wages@gmail.com');
      assert.equal(sendCalled, false);
      assert.equal(res.success, false);
      assert.equal(res.statusCode, 503);
      assert.equal(res.code, 'SMTP_CREDENTIALS_MISSING');
      assert.equal(res.emailSent, false);
      assert.equal(res.pinGenerated, false);
      assert.equal(res.message.toLowerCase().includes('has been sent'), false);
    } finally {
      cleanup();
    }
  });

  await runTest('2. SMTP rejection returns 502 EMAIL_DELIVERY_FAILED, never exposes PIN, and never claims PIN sent', async () => {
    const { tmpFile, cleanup } = createTempMasterService();
    try {
      let sentPin = '';
      const service = new MasterAdminServerService({
        stateFilePath: tmpFile,
        emailSender: {
          hasSmtpCredentials: () => true,
          sendTemporaryPinEmail: async (_email, _name, pin) => {
            sentPin = pin;
            return {
              success: false,
              mode: 'real',
              errorCode: 'SMTP_DELIVERY_FAILED',
              error: '535 5.7.8 Username and Password not accepted',
            };
          },
        },
      });

      const res = await service.requestTemporaryPin('business.wages@gmail.com');
      assert.match(sentPin, /^\d{6}$/);
      assert.equal(res.success, false);
      assert.equal(res.statusCode, 502);
      assert.equal(res.code, 'EMAIL_DELIVERY_FAILED');
      assert.equal(res.emailSent, false);
      assert.equal(res.pinGenerated, true);
      assert.equal(JSON.stringify(res).includes(sentPin), false, 'PIN must never appear in API response');
      assert.equal(res.message.toLowerCase().includes('has been sent'), false);

      // Verify plaintext PIN is NEVER stored on disk
      const diskContent = fs.readFileSync(tmpFile, 'utf-8');
      assert.equal(diskContent.includes(sentPin), false, 'Plaintext temporary PIN must never be stored on disk');
      assert.ok(diskContent.includes('temporaryPinHash'), 'Salted hash must be stored on disk');
    } finally {
      cleanup();
    }
  });

  await runTest('3. Full Super Admin reset lifecycle: send -> temp login -> redirect flag -> change PIN -> old PIN invalidated -> new PIN login', async () => {
    const { tmpFile, cleanup } = createTempMasterService();
    try {
      let capturedTempPin = '';
      const service = new MasterAdminServerService({
        stateFilePath: tmpFile,
        emailSender: {
          hasSmtpCredentials: () => true,
          sendTemporaryPinEmail: async (_email, _name, pin) => {
            capturedTempPin = pin;
            return {
              success: true,
              mode: 'real',
              messageId: '<test-msg-001@smtp.gmail.com>',
              logId: generateEmailLogId(),
            };
          },
        },
      });

      // Step 1: Request PIN -> SMTP confirms
      const resetRes = await service.requestTemporaryPin('business.wages@gmail.com');
      assert.equal(resetRes.success, true);
      assert.equal(resetRes.statusCode, 200);
      assert.equal(resetRes.code, 'PIN_SENT');
      assert.equal(resetRes.emailSent, true);
      assert.match(capturedTempPin, /^\d{6}$/);
      assert.equal(JSON.stringify(resetRes).includes(capturedTempPin), false);

      // Wrong temporary PIN returns INVALID_TEMPORARY_PIN
      const wrongPin = capturedTempPin === '111222' ? '333444' : '111222';
      const wrongLogin = await service.verifyCredentials('business.wages@gmail.com', wrongPin);
      assert.equal(wrongLogin.valid, false);
      assert.equal(wrongLogin.code, 'INVALID_TEMPORARY_PIN');

      // Step 4 & 5: Log in with temporary PIN -> mustChangePassword & requiresPinReset trigger /create-new-pin redirect
      const tempLogin = await service.verifyCredentials('business.wages@gmail.com', capturedTempPin);
      assert.equal(tempLogin.valid, true);
      assert.equal(tempLogin.mustChangePassword, true);
      assert.equal(tempLogin.user?.requiresPinReset, true);
      assert.equal(tempLogin.user?.role, 'SUPER_ADMIN');

      // Step 6: Change to a new 6-digit PIN
      const newPin = capturedTempPin === '748291' ? '839104' : '748291';
      const changeRes = await service.changePassword('business.wages@gmail.com', newPin);
      assert.equal(changeRes.success, true);
      assert.equal(changeRes.user?.mustChangePassword, false);

      // Step 7: Confirm old temporary PIN cannot be reused
      const reuseCheck = await service.verifyCredentials('business.wages@gmail.com', capturedTempPin);
      assert.equal(reuseCheck.valid, false);
      assert.equal(reuseCheck.code, 'INVALID_CREDENTIALS');

      // Step 8: Confirm login with new PIN works
      const newLogin = await service.verifyCredentials('business.wages@gmail.com', newPin);
      assert.equal(newLogin.valid, true);
      assert.equal(newLogin.mustChangePassword, false);
      assert.equal(newLogin.user?.role, 'SUPER_ADMIN');
    } finally {
      cleanup();
    }
  });

  await runTest('4. Generating a new temporary PIN invalidates the previous temporary PIN', async () => {
    const { tmpFile, cleanup } = createTempMasterService();
    try {
      const issuedPins: string[] = [];
      const service = new MasterAdminServerService({
        stateFilePath: tmpFile,
        emailSender: {
          hasSmtpCredentials: () => true,
          sendTemporaryPinEmail: async (_email, _name, pin) => {
            issuedPins.push(pin);
            return { success: true, mode: 'real', messageId: `<msg-${issuedPins.length}@smtp.gmail.com>` };
          },
        },
      });

      const first = await service.requestTemporaryPin('business.wages@gmail.com', { bypassCooldown: true });
      assert.equal(first.success, true);
      const second = await service.requestTemporaryPin('business.wages@gmail.com', { bypassCooldown: true });
      assert.equal(second.success, true);

      assert.equal(issuedPins.length, 2);
      // Old PIN must fail (unless by 1/900k chance identical)
      if (issuedPins[0] !== issuedPins[1]) {
        const oldCheck = await service.verifyCredentials('business.wages@gmail.com', issuedPins[0]);
        assert.equal(oldCheck.valid, false);
        assert.equal(oldCheck.code, 'INVALID_TEMPORARY_PIN');
      }
      const newCheck = await service.verifyCredentials('business.wages@gmail.com', issuedPins[1]);
      assert.equal(newCheck.valid, true);
      assert.equal(newCheck.mustChangePassword, true);
    } finally {
      cleanup();
    }
  });

  await runTest('5. Expired temporary PIN (after 30 minutes) returns PIN_EXPIRED and is invalidated', async () => {
    const { tmpFile, cleanup } = createTempMasterService();
    try {
      let tempPin = '';
      const service = new MasterAdminServerService({
        stateFilePath: tmpFile,
        emailSender: {
          hasSmtpCredentials: () => true,
          sendTemporaryPinEmail: async (_email, _name, pin) => {
            tempPin = pin;
            return { success: true, mode: 'real', messageId: '<msg-exp@smtp.gmail.com>' };
          },
        },
      });

      const res = await service.requestTemporaryPin('business.wages@gmail.com');
      assert.equal(res.success, true);
      service.expireTemporaryPinForTests('business.wages@gmail.com');

      const loginRes = await service.verifyCredentials('business.wages@gmail.com', tempPin);
      assert.equal(loginRes.valid, false);
      assert.equal(loginRes.code, 'PIN_EXPIRED');
    } finally {
      cleanup();
    }
  });

  await runTest('6. Rate limiting prevents excessive Super Admin PIN reset requests', async () => {
    const { tmpFile, cleanup } = createTempMasterService();
    try {
      const service = new MasterAdminServerService({
        stateFilePath: tmpFile,
        emailSender: {
          hasSmtpCredentials: () => true,
          sendTemporaryPinEmail: async () => ({ success: true, mode: 'real', messageId: '<msg-rl@smtp.gmail.com>' }),
        },
      });

      const r1 = await service.requestTemporaryPin('business.wages@gmail.com');
      assert.equal(r1.success, true);

      // Immediate second request hits cooldown rate limit
      const r2 = await service.requestTemporaryPin('business.wages@gmail.com');
      assert.equal(r2.success, false);
      assert.equal(r2.statusCode, 429);
      assert.equal(r2.code, 'RATE_LIMITED');
    } finally {
      cleanup();
    }
  });

  await runTest('7. emailLogStore persists UUID rows with exact public.email_logs columns and strips sensitive body/PINs', async () => {
    const upsertedRows: Array<Record<string, any>> = [];
    const mockAdminSupabase = {
      from(table: string) {
        assert.equal(table, 'email_logs');
        return {
          upsert: async (rows: Array<Record<string, any>>) => {
            upsertedRows.push(...rows);
            return { data: rows, error: null };
          },
        };
      },
    };

    emailLogStore.clearLogs();
    emailLogStore.configureSupabaseAdmin(mockAdminSupabase as any);

    const logId = generateEmailLogId();
    const nowIso = new Date().toISOString();
    const secretPin = '918273';
    const saveRes = await emailLogStore.saveLog({
      id: logId,
      correlation_id: generateCorrelationId(),
      email_type: 'temporary-pin-reset',
      recipient_email: 'business.wages@gmail.com',
      subject: 'Business & Wages – Temporary Login PIN',
      status: 'sent',
      attempts: 1,
      provider: 'smtp.gmail.com',
      error_message: null,
      message_id: '<smtp-confirmed-id@gmail.com>',
      created_at: nowIso,
      queued_at: nowIso,
      sent_at: nowIso,
      delivery_duration_ms: 420,
      next_retry_at: null,
      html_content: `<p>Your temporary PIN is ${secretPin}</p>`,
    });

    assert.equal(saveRes.persistedToDb, true);
    assert.equal(upsertedRows.length, 1);

    const row = upsertedRows[0];
    assert.match(row.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    assert.deepEqual(Object.keys(row).sort(), [
      'created_at',
      'email_type',
      'error_message',
      'id',
      'message_id',
      'provider',
      'recipient',
      'retry_count',
      'sent_at',
      'status',
      'subject',
    ]);
    assert.equal(JSON.stringify(row).includes(secretPin), false, 'DB log row must never include temporary PIN');

    const returnedLogs = emailLogStore.getLogs();
    assert.equal(returnedLogs.length, 1);
    assert.equal('html_content' in returnedLogs[0], false, 'getLogs() must strip html_content');
    assert.equal(JSON.stringify(returnedLogs).includes(secretPin), false);

    emailLogStore.configureSupabaseAdmin(null);
    emailLogStore.clearLogs();
  });

  await runTest('8. Migration 20261214_bw_email_logs.sql meets UUID, RLS, bw_ naming, and non-destructive requirements', () => {
    const sqlPath = path.resolve(process.cwd(), 'supabase/migrations/20261214_bw_email_logs.sql');
    const sql = fs.readFileSync(sqlPath, 'utf-8');

    assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.email_logs'), 'Must create public.email_logs additively');
    assert.ok(sql.includes('id UUID PRIMARY KEY DEFAULT gen_random_uuid()'), 'Must use UUID primary key');
    assert.ok(sql.includes('ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY'), 'Must enable RLS');
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.email_logs FROM PUBLIC'), 'Must revoke PUBLIC');
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.email_logs FROM anon'), 'Must revoke anon');
    assert.ok(sql.includes('REVOKE ALL ON TABLE public.email_logs FROM authenticated'), 'Must revoke authenticated');
    assert.ok(sql.includes('GRANT ALL ON TABLE public.email_logs TO service_role'), 'Must grant only service_role');
    assert.ok(sql.includes('bw_email_logs_service_role_all'), 'Must use bw_ naming convention');
    assert.equal(/\bsupabase_[a-z0-9_]+/i.test(sql), false, 'Must not use object names beginning with supabase_');
    assert.equal(/\bDROP\s+TABLE\b/i.test(sql), false, 'Must not drop any table');
    assert.equal(/private\.global_roles|private\.is_super_admin|auth\.users/i.test(sql.replace(/--.*$/gm, '')), false, 'Must not modify protected auth/role objects');
  });

  console.log(`\nTotal passed: ${passed}`);
  process.exit(process.exitCode ?? 0);
}

main();
