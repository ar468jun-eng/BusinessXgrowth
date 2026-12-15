import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EmployeeAuthServerService } from '../src/services/employeeAuthServerService';

let passed = 0;

function createTempService(): { service: EmployeeAuthServerService; cleanup: () => void } {
  const tmpFile = path.join(os.tmpdir(), `bw-reg-rls-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  const service = new EmployeeAuthServerService(tmpFile);
  return {
    service,
    cleanup: () => {
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        // ignore cleanup errors
      }
    },
  };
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
  console.log('\n=== Business Registration RLS Compliance & Regression Tests ===\n');

  await runTest('registerOrSyncBusiness uses INSERT (not UPSERT) and populates auth_user_id + owner_email when requireSupabaseInsert is true', async () => {
    const { service, cleanup } = createTempService();
    try {
      const insertCalls: Array<Record<string, any>> = [];
      let upsertCalled = false;

      const mockSupabase = {
        from(table: string) {
          assert.equal(table, 'businesses');
          return {
            insert: async (rows: Array<Record<string, any>>) => {
              insertCalls.push({ ...rows[0] });
              return { data: rows, error: null };
            },
            upsert: async () => {
              upsertCalled = true;
              throw new Error('upsert must not be used when requireSupabaseInsert is true');
            },
          };
        },
      };

      service.configureSupabase(mockSupabase as any, null);

      const result = await service.registerOrSyncBusiness({
        id: '11111111-1111-4111-8111-111111111111',
        authUserId: '11111111-1111-4111-8111-111111111111',
        code: 'BIZ771101',
        name: 'RLS Verified Cafe',
        type: 'Cafe',
        ownerName: 'Priya Sharma',
        ownerEmail: 'Priya.Owner@Example.com',
        email: 'cafe@example.com',
        mobile: '9876543210',
        pin: '654321',
        country: 'India',
        city: 'Pune',
        requireSupabaseInsert: true,
      });

      assert.equal(upsertCalled, false);
      assert.equal(insertCalls.length, 1);
      assert.equal(insertCalls[0].auth_user_id, '11111111-1111-4111-8111-111111111111');
      assert.equal(insertCalls[0].owner_email, 'priya.owner@example.com');
      assert.equal(insertCalls[0].code, 'BIZ771101');
      assert.equal(result.code, 'BIZ771101');
    } finally {
      cleanup();
    }
  });

  await runTest('registerOrSyncBusiness retries with a fresh business code on 23505 code collision', async () => {
    const { service, cleanup } = createTempService();
    try {
      const attemptedCodes: string[] = [];

      const mockSupabase = {
        from() {
          return {
            insert: async (rows: Array<Record<string, any>>) => {
              const payload = rows[0];
              attemptedCodes.push(payload.code);
              if (attemptedCodes.length === 1) {
                return {
                  data: null,
                  error: {
                    code: '23505',
                    message: 'duplicate key value violates unique constraint "businesses_code_key"',
                  },
                };
              }
              return { data: rows, error: null };
            },
          };
        },
      };

      service.configureSupabase(mockSupabase as any, null);

      const result = await service.registerOrSyncBusiness({
        id: '22222222-2222-4222-8222-222222222222',
        authUserId: '22222222-2222-4222-8222-222222222222',
        code: 'BIZ000001',
        name: 'Collision Safe Studio',
        ownerName: 'Rohan Mehta',
        ownerEmail: 'rohan@example.com',
        pin: '123456',
        requireSupabaseInsert: true,
      });

      assert.equal(attemptedCodes.length, 2);
      assert.equal(attemptedCodes[0], 'BIZ000001');
      assert.notEqual(attemptedCodes[1], 'BIZ000001');
      assert.match(result.code, /^BIZ\d{6}$/);
      assert.equal(result.code, attemptedCodes[1]);
    } finally {
      cleanup();
    }
  });

  await runTest('registerOrSyncBusiness throws on Supabase RLS error when requireSupabaseInsert is true', async () => {
    const { service, cleanup } = createTempService();
    try {
      const mockSupabase = {
        from() {
          return {
            insert: async () => ({
              data: null,
              error: {
                code: '42501',
                message: 'new row violates row-level security policy for table "businesses"',
              },
            }),
          };
        },
      };

      service.configureSupabase(mockSupabase as any, null);

      await assert.rejects(
        () =>
          service.registerOrSyncBusiness({
            id: '33333333-3333-4333-8333-333333333333',
            authUserId: '33333333-3333-4333-8333-333333333333',
            code: 'BIZ771103',
            name: 'Should Fail On RLS',
            ownerName: 'Blocked Owner',
            ownerEmail: 'blocked@example.com',
            pin: '999999',
            requireSupabaseInsert: true,
          }),
        /row-level security policy/i
      );
    } finally {
      cleanup();
    }
  });

  await runTest('registerOrSyncBusiness skips redundant Supabase writes when skipSupabaseWrite is true', async () => {
    const { service, cleanup } = createTempService();
    try {
      let supabaseTouched = false;
      const mockSupabase = {
        from() {
          supabaseTouched = true;
          throw new Error('Supabase should not be touched when skipSupabaseWrite is true');
        },
      };

      service.configureSupabase(mockSupabase as any, null);

      const result = await service.registerOrSyncBusiness({
        id: '44444444-4444-4444-8444-444444444444',
        authUserId: '44444444-4444-4444-8444-444444444444',
        code: 'BIZ771104',
        name: 'Already Inserted Biz',
        ownerName: 'Neha Verma',
        ownerEmail: 'neha@example.com',
        pin: '456789',
        skipSupabaseWrite: true,
      });

      assert.equal(supabaseTouched, false);
      assert.equal(result.code, 'BIZ771104');
      assert.ok(service.getLocalBusinessCodes().includes('BIZ771104'));
    } finally {
      cleanup();
    }
  });

  await runTest('Static audit: businessService.register enforces session check, auth_user_id, owner_email, and INSERT (not UPSERT)', () => {
    const filePath = path.resolve(process.cwd(), 'src/services/businessService.ts');
    const content = fs.readFileSync(filePath, 'utf-8');
    const registerStart = content.indexOf('async register(');
    const registerEnd = content.indexOf('async getAllBusinesses(');
    assert.ok(registerStart > -1 && registerEnd > registerStart, 'Could not locate businessService.register');
    const registerBlock = content.slice(registerStart, registerEnd);

    assert.ok(registerBlock.includes('supabase.auth.getSession()'), 'Must verify active session before insert');
    assert.ok(registerBlock.includes('auth_user_id: resolvedAuthUserId'), 'Must populate auth_user_id from session');
    assert.ok(registerBlock.includes('owner_email: resolvedOwnerEmail'), 'Must align owner_email with session email');
    assert.ok(registerBlock.includes('.insert([workingPayload])'), 'Must use strict INSERT');
    assert.equal(registerBlock.includes('.upsert('), false, 'Must not use UPSERT on new business registration');
  });

  await runTest('Static audit: RegisterBusiness.tsx never logs plaintext PIN and guards email-confirmation null session', () => {
    const filePath = path.resolve(process.cwd(), 'src/pages/RegisterBusiness.tsx');
    const content = fs.readFileSync(filePath, 'utf-8');

    assert.equal(content.includes('Registration Payload:'), false, 'Plaintext registration payload must never be logged');
    assert.ok(content.includes('signUpData.session?.access_token'), 'Must verify signUp returned an active session');
    assert.ok(content.includes('persistToSupabase: true'), 'Must delegate email-confirmation fallback to server route');
    assert.ok(content.includes('alreadyInsertedInSupabase: createdBusinessInSupabase'), 'Must avoid redundant server upsert after browser insert');
  });

  await runTest('Static audit: server.ts rejects unverified persistToSupabase without service-role key and avoids BIZ000001 anon RLS collisions', () => {
    const filePath = path.resolve(process.cwd(), 'server.ts');
    const content = fs.readFileSync(filePath, 'utf-8');

    assert.ok(content.includes('requiresEmailConfirmation: true'), 'Server must return 409 requiresEmailConfirmation when Confirm Email blocks client session and service_role is absent');
    assert.ok(content.includes('supabaseAdminClient.auth.admin.getUserById'), 'Server must verify authUserId via Admin API before service_role insert');
    assert.ok(content.includes('crypto.randomInt(100000, 1000000)'), 'next-code must generate collision-resistant code when RLS hides existing rows from anon client');
  });

  console.log(`\nTotal passed: ${passed}`);
  process.exit(process.exitCode ?? 0);
}

main();
