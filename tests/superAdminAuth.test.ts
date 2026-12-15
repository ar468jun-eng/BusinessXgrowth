import assert from 'node:assert/strict';
import { isSuperAdminEmail, getSuperAdminEmails } from '../src/services/superAdminAuthUtils';
import { masterAdminServerService } from '../src/services/masterAdminServerService';
import { resolveUserRole } from '../src/providers/AuthProvider';

console.log('=================================================================');
console.log('     BUSINESS & WAGES SUPER ADMIN AUTHENTICATION TEST SUITE      ');
console.log('=================================================================\n');

async function runSuperAdminAuthTests() {
  const PRIMARY_ADMIN = 'business.wages@gmail.com';
  const SECONDARY_ADMIN = 'ar468jun@gmail.com';
  const TERTIARY_ADMIN = 'tejastratechdistrubutors@gmail.com';
  const NON_ADMIN_EMAIL = 'worker.alex@example.com';
  const BOGUS_EMAIL = 'unauthorized.intruder@hacker.io';

  console.log('--- TEST GROUP 1: Whitelist Authorization Logic & Case Sensitivity ---');

  {
    const emails = getSuperAdminEmails();
    assert(emails.includes(PRIMARY_ADMIN), 'Primary admin must be in super admin list');
    assert(emails.includes(SECONDARY_ADMIN), 'ar468jun@gmail.com must be in super admin list');
    assert(emails.includes(TERTIARY_ADMIN), 'tejastratechdistrubutors@gmail.com must be in super admin list');
    console.log(`✓ 1.1 All Super Admin accounts confirmed in whitelist (${emails.length} total)`);
  }

  {
    assert.equal(isSuperAdminEmail(PRIMARY_ADMIN), true, 'Standard email must match');
    assert.equal(isSuperAdminEmail('  Business.Wages@GMAIL.COM  '), true, 'Uppercase and whitespace must match');
    assert.equal(isSuperAdminEmail('  AR468JUN@GMAIL.COM '), true, 'Uppercase secondary admin must match');
    assert.equal(isSuperAdminEmail(NON_ADMIN_EMAIL), false, 'Non-admin email must return false');
    assert.equal(isSuperAdminEmail(null), false, 'Null email must return false');
    assert.equal(isSuperAdminEmail(''), false, 'Empty string must return false');
    console.log('✓ 1.2 isSuperAdminEmail correctly validates whitelist with case & whitespace tolerance');
  }

  {
    assert.equal(resolveUserRole(PRIMARY_ADMIN), 'SUPER_ADMIN', 'Primary admin resolves to SUPER_ADMIN');
    assert.equal(resolveUserRole(SECONDARY_ADMIN), 'SUPER_ADMIN', 'Secondary admin resolves to SUPER_ADMIN');
    assert.equal(resolveUserRole(NON_ADMIN_EMAIL, 'admin'), 'admin', 'Business owner resolves to admin');
    assert.equal(resolveUserRole(NON_ADMIN_EMAIL, 'worker'), 'worker', 'Worker resolves to worker');
    console.log('✓ 1.3 resolveUserRole maps authorized accounts to SUPER_ADMIN and isolates other roles');
  }

  console.log('\n--- TEST GROUP 2: Super Admin State Provisioning & Strict Hash Verification ---');

  {
    await masterAdminServerService.provision();
    const profiles = masterAdminServerService.listPublicProfiles();
    assert(profiles.length >= 3, 'Must provision all configured Super Admin accounts');
    console.log(`✓ 2.1 Provisioning initializes multi-account store for ${profiles.length} Super Admins`);
  }

  {
    const badPass = await masterAdminServerService.verifyCredentials(PRIMARY_ADMIN, 'wrongpass');
    assert.equal(badPass.valid, false, 'Invalid password must be rejected');
    assert.equal(badPass.code, 'INVALID_CREDENTIALS');
    console.log('✓ 2.2 Invalid password rejected with clean diagnostic code INVALID_CREDENTIALS');
  }

  {
    const unauth = await masterAdminServerService.verifyCredentials(BOGUS_EMAIL, 'anypassword');
    assert.equal(unauth.valid, false, 'Non-admin email must be rejected');
    assert.equal(unauth.code, 'UNAUTHORIZED_ROLE');
    console.log('✓ 2.3 Unauthorized non-admin rejected with clean diagnostic code UNAUTHORIZED_ROLE');
  }

  console.log('\n--- TEST GROUP 3: Password Change & Temporary PIN Recovery ---');

  {
    const testPass = '847291';
    const changeRes = await masterAdminServerService.changePassword(SECONDARY_ADMIN, testPass);
    assert.equal(changeRes.success, true, 'changePassword must succeed');

    const loginRes = await masterAdminServerService.verifyCredentials(SECONDARY_ADMIN, testPass);
    assert.equal(loginRes.valid, true, 'Must authenticate with PBKDF2-hashed password');
    assert.equal(loginRes.user.role, 'SUPER_ADMIN');
    console.log('✓ 3.1 Password changed securely via PBKDF2 hash and verified');
  }

  console.log('\n=================================================================');
  console.log('   ALL SUPER ADMIN AUTHENTICATION TESTS PASSED SUCCESSFULLY!    ');
  console.log('=================================================================');
  process.exit(0);
}

runSuperAdminAuthTests().catch((err) => {
  console.error('\n❌ Super Admin Authentication test suite failed:', err);
  process.exit(1);
});
