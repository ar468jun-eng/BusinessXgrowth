/**
 * Automated Security & Integration Test Suite for Google Maps Platform
 * Validates production-only security and configuration requirements:
 * 1. Public configuration masks server secrets and never exposes raw server API key
 * 2. Server API key is safely stored and accessible only to server-side callers
 * 3. Updating configuration increments version and records actor email
 * 4. Masked server key placeholder cannot accidentally overwrite real secret
 * 5. Coordinate validation preserves valid geographic bounds (-90 to 90, -180 to 180)
 * 6. Geocoding server proxy rejects requests when sub-API or master switch is disabled
 * 7. Disabling sub-APIs is strictly enforced by the backend
 * 8. Master enable/disable switch disables all services when switched off
 * 9. Master system configuration service integrates Google Maps into overview and audit logs
 * 10. DEMO_MAP_ID is never used as a default or fallback mapId
 */

import assert from 'assert';
import googleMapsServerService from '../src/services/googleMapsServerService';
import masterSystemConfigService from '../src/services/masterSystemConfigService';

async function runGoogleMapsSecurityTests() {
  console.log('========================================================================');
  console.log('   GOOGLE MAPS PLATFORM PRODUCTION SECURITY TEST SUITE                  ');
  console.log('========================================================================\n');

  // Initialization
  console.log('[Setup] Initializing baseline Google Maps Platform configuration...');
  await googleMapsServerService.updateConfig({
    enabled: true,
    browserApiKey: 'AIzaSyProd_Browser_Key_1234567890',
    serverApiKey: 'AIzaSyProd_Server_Key_Secret_0987654321',
    defaultLocation: { lat: 28.6139, lng: 77.2090, city: 'New Delhi', address: 'Connaught Place' },
    defaultZoom: 14,
    mapTypeId: 'roadmap',
    mapId: '',
    enabledApis: { mapsJs: true, places: true, geocoding: true, routes: true },
  }, 'business.wages@gmail.com');
  console.log('✓ Baseline configuration established.\n');

  // TEST 1
  console.log('[Test 1] Verifying public configuration masks server secrets...');
  const publicCfg = googleMapsServerService.getPublicConfig();
  assert.strictEqual(publicCfg.enabled, true, 'Enabled state should be true');
  assert.strictEqual(publicCfg.browserApiKey, 'AIzaSyProd_Browser_Key_1234567890', 'Browser key must match');
  assert.strictEqual((publicCfg as any).serverApiKey, undefined, 'serverApiKey MUST NOT exist in public config');
  assert.ok(publicCfg.maskedServerApiKey?.includes('••••••••'), 'maskedServerApiKey must contain bullets');
  assert.notStrictEqual(publicCfg.maskedServerApiKey, 'AIzaSyProd_Server_Key_Secret_0987654321', 'Masked key cannot equal raw secret');
  assert.strictEqual(publicCfg.hasServerApiKey, true, 'hasServerApiKey must be true');
  console.log('✓ Public config securely masks server secrets.\n');

  // TEST 2
  console.log('[Test 2] Verifying server API key is accessible only to backend server...');
  const rawKey = googleMapsServerService.getServerApiKey();
  assert.strictEqual(rawKey, 'AIzaSyProd_Server_Key_Secret_0987654321', 'Server key must be retrievable internally');
  console.log('✓ Internal server API key retrieval verified.\n');

  // TEST 3
  console.log('[Test 3] Verifying config updates increment version and record actor email...');
  const initialVersion = googleMapsServerService.getPublicConfig().version;
  const updated = await googleMapsServerService.updateConfig(
    { defaultZoom: 16 },
    'business.wages@gmail.com',
    '192.168.1.100'
  );
  assert.strictEqual(updated.version, initialVersion + 1, 'Version must increment by 1');
  assert.strictEqual(updated.defaultZoom, 16, 'defaultZoom must be 16');
  assert.strictEqual(updated.updatedBy, 'business.wages@gmail.com', 'updatedBy must record actor');
  console.log('✓ Configuration versioning and actor audit trail verified.\n');

  // TEST 4
  console.log('[Test 4] Verifying masked server key cannot overwrite actual secret...');
  const initialSecret = googleMapsServerService.getServerApiKey();
  await googleMapsServerService.updateConfig(
    { serverApiKey: 'AIzaSy••••••••4321' },
    'business.wages@gmail.com'
  );
  assert.strictEqual(googleMapsServerService.getServerApiKey(), initialSecret, 'Secret must not be overwritten by bullets');
  console.log('✓ Server secret protected from bullet placeholder overwrite.\n');

  // TEST 5
  console.log('[Test 5] Verifying latitude/longitude coordinate bounds validation...');
  const valid = await googleMapsServerService.updateConfig({
    defaultLocation: { lat: 19.0760, lng: 72.8777, city: 'Mumbai', address: 'Nariman Point' },
  });
  assert.strictEqual(valid.defaultLocation.lat, 19.0760, 'Valid lat must be accepted');
  assert.strictEqual(valid.defaultLocation.lng, 72.8777, 'Valid lng must be accepted');

  const invalid = await googleMapsServerService.updateConfig({
    defaultLocation: { lat: 999, lng: 999, city: 'Invalid', address: 'Invalid' },
  });
  assert.strictEqual(invalid.defaultLocation.lat, 19.0760, 'Out-of-bounds lat must be ignored');
  assert.strictEqual(invalid.defaultLocation.lng, 72.8777, 'Out-of-bounds lng must be ignored');
  console.log('✓ Geographic coordinate bounds correctly validated.\n');

  // TEST 6
  console.log('[Test 6] Verifying sub-API disable toggles are enforced server-side...');
  await googleMapsServerService.updateConfig({
    enabledApis: { mapsJs: true, places: true, geocoding: false, routes: false },
  });
  const disabledGeo = await googleMapsServerService.geocode('Mumbai, India');
  assert.strictEqual(disabledGeo.success, false, 'Disabled geocoding must fail');
  assert.ok(disabledGeo.error?.includes('disabled'), 'Error must mention disabled');

  const disabledRoute = await googleMapsServerService.computeRoute(
    { lat: 28.6, lng: 77.2 },
    { lat: 28.5, lng: 77.3 }
  );
  assert.strictEqual(disabledRoute.success, false, 'Disabled route must fail');
  assert.ok(disabledRoute.error?.includes('disabled'), 'Error must mention disabled');

  await googleMapsServerService.updateConfig({
    enabledApis: { mapsJs: true, places: true, geocoding: true, routes: true },
  });
  console.log('✓ Sub-API granular toggles strictly enforced.\n');

  // TEST 7
  console.log('[Test 7] Verifying master enable/disable switch...');
  await googleMapsServerService.updateConfig({ enabled: false });
  assert.strictEqual(googleMapsServerService.getPublicConfig().enabled, false, 'Config must be disabled');
  const masterDisabled = await googleMapsServerService.geocode('Delhi');
  assert.strictEqual(masterDisabled.success, false, 'Master disabled geocoding must fail');

  await googleMapsServerService.updateConfig({ enabled: true });
  assert.strictEqual(googleMapsServerService.getPublicConfig().enabled, true, 'Config must be restored');
  console.log('✓ Master kill switch functioning as expected.\n');

  // TEST 8
  console.log('[Test 8] Verifying master system overview and audit logging...');
  await masterSystemConfigService.updateGoogleMapsConfig(
    { defaultZoom: 15 },
    'business.wages@gmail.com'
  );
  const pubOverview = masterSystemConfigService.getGoogleMapsPublicConfig();
  assert.strictEqual(pubOverview.enabled, true, 'Master system config returns maps');
  const auditLogs = masterSystemConfigService.getAuditLogs();
  const mapsLogs = auditLogs.filter(
    (l) => l.action.includes('GOOGLE_MAPS') || l.targetCategory === 'INTEGRATIONS'
  );
  assert.ok(mapsLogs.length > 0, 'Audit logs must capture Google Maps actions');
  console.log(`✓ Audit logging recorded ${mapsLogs.length} Google Maps actions.\n`);

  // TEST 9
  console.log('[Test 9] Verifying empty mapId does not fall back to DEMO_MAP_ID...');
  const emptyMapId = await googleMapsServerService.updateConfig({ mapId: '' });
  assert.strictEqual(emptyMapId.mapId, '', 'Empty mapId must remain empty and never use DEMO_MAP_ID');
  const customMapId = await googleMapsServerService.updateConfig({ mapId: 'CAMPUS_HQ_01' });
  assert.strictEqual(customMapId.mapId, 'CAMPUS_HQ_01', 'Custom mapId must be stored');
  console.log('✓ MapId strictly avoids DEMO_MAP_ID and preserves production IDs.\n');

  console.log('========================================================================');
  console.log('   ALL GOOGLE MAPS PLATFORM PRODUCTION SECURITY TESTS PASSED!           ');
  console.log('========================================================================\n');
}

runGoogleMapsSecurityTests().catch((err) => {
  console.error('\n❌ Google Maps Security Test Suite FAILED:', err);
  process.exit(1);
});
