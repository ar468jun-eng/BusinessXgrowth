import React, { useState, useEffect } from 'react';
import { useAuth } from '../../providers/AuthProvider';
import { GoogleMapsConfig, GoogleMapsTestResult } from '../../types';
import googleMapsClient from '../../services/googleMapsClient';
import GoogleMapViewer from '../../components/maps/GoogleMapViewer';
import PlaceAutocompleteInput from '../../components/maps/PlaceAutocompleteInput';

export default function SuperAdminGoogleMaps() {
  const { user } = useAuth();
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [testing, setTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<GoogleMapsTestResult | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form State
  const [enabled, setEnabled] = useState<boolean>(true);
  const [browserApiKey, setBrowserApiKey] = useState<string>('');
  const [serverApiKey, setServerApiKey] = useState<string>('');
  const [maskedServerKey, setMaskedServerKey] = useState<string>('');
  const [lat, setLat] = useState<number>(28.6139);
  const [lng, setLng] = useState<number>(77.2090);
  const [city, setCity] = useState<string>('New Delhi');
  const [address, setAddress] = useState<string>('Connaught Place, New Delhi, India');
  const [zoom, setZoom] = useState<number>(12);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'satellite' | 'hybrid' | 'terrain'>('roadmap');
  const [mapId, setMapId] = useState<string>('');

  // Sub-APIs
  const [apiMapsJs, setApiMapsJs] = useState<boolean>(true);
  const [apiPlaces, setApiPlaces] = useState<boolean>(true);
  const [apiGeocoding, setApiGeocoding] = useState<boolean>(true);
  const [apiRoutes, setApiRoutes] = useState<boolean>(true);

  // Metadata
  const [version, setVersion] = useState<number>(1);
  const [validationStatus, setValidationStatus] = useState<string>('VALID');
  const [lastVerifiedAt, setLastVerifiedAt] = useState<string | undefined>(undefined);
  const [updatedBy, setUpdatedBy] = useState<string>('SYSTEM');
  const [updatedAt, setUpdatedAt] = useState<string>(new Date().toISOString());

  // Show/hide raw server key edit field
  const [editingServerKey, setEditingServerKey] = useState<boolean>(false);

  useEffect(() => {
    loadConfiguration();
  }, []);

  const loadConfiguration = async () => {
    setLoading(true);
    try {
      const cfg = await googleMapsClient.fetchAdminConfig();
      applyConfigToState(cfg);
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: 'Error loading configuration: ' + err.message });
      // Apply fallback from cache
      const cached = googleMapsClient.getCachedConfig();
      if (cached) applyConfigToState(cached);
    } finally {
      setLoading(false);
    }
  };

  const applyConfigToState = (cfg: GoogleMapsConfig) => {
    setEnabled(cfg.enabled);
    setBrowserApiKey(cfg.browserApiKey || '');
    setMaskedServerKey(cfg.maskedServerApiKey || '');
    setLat(cfg.defaultLocation?.lat ?? 28.6139);
    setLng(cfg.defaultLocation?.lng ?? 77.2090);
    setCity(cfg.defaultLocation?.city || 'New Delhi');
    setAddress(cfg.defaultLocation?.address || 'Connaught Place, New Delhi, India');
    setZoom(cfg.defaultZoom ?? 12);
    setMapTypeId(cfg.mapTypeId || 'roadmap');
    setMapId(cfg.mapId || '');

    setApiMapsJs(cfg.enabledApis?.mapsJs ?? true);
    setApiPlaces(cfg.enabledApis?.places ?? true);
    setApiGeocoding(cfg.enabledApis?.geocoding ?? true);
    setApiRoutes(cfg.enabledApis?.routes ?? true);

    setVersion(cfg.version);
    setValidationStatus(cfg.validationStatus);
    setLastVerifiedAt(cfg.lastVerifiedAt);
    setUpdatedBy(cfg.updatedBy);
    setUpdatedAt(cfg.updatedAt);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);

    try {
      const updates: any = {
        enabled,
        browserApiKey: browserApiKey.trim(),
        defaultLocation: { lat: Number(lat), lng: Number(lng), city, address },
        defaultZoom: Number(zoom),
        mapTypeId,
        mapId: mapId.trim(),
        enabledApis: {
          mapsJs: apiMapsJs,
          places: apiPlaces,
          geocoding: apiGeocoding,
          routes: apiRoutes,
        },
      };

      if (editingServerKey && serverApiKey.trim()) {
        updates.serverApiKey = serverApiKey.trim();
      }

      const updated = await googleMapsClient.updateAdminConfig(updates);
      applyConfigToState(updated);
      setEditingServerKey(false);
      setServerApiKey('');
      setStatusMsg({
        type: 'success',
        text: `Google Maps Platform settings saved and synced to Supabase (v${updated.version}).`,
      });
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: 'Failed to update settings: ' + err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleRunDiagnostics = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const result = await googleMapsClient.runDiagnostics();
      setTestResult(result);
      setValidationStatus(result.overallStatus);
      setLastVerifiedAt(result.timestamp);
      if (result.success) {
        setStatusMsg({ type: 'success', text: 'All enabled Google Maps APIs passed diagnostics verification!' });
      } else {
        setStatusMsg({ type: 'error', text: result.message || 'One or more Google Maps APIs reported issues.' });
      }
    } catch (err: any) {
      setStatusMsg({ type: 'error', text: 'Diagnostic run failed: ' + err.message });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 flex flex-col items-center justify-center min-h-[500px]">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-sm font-semibold text-slate-600">Loading Google Maps Platform Configuration...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md">
              <span className="material-symbols-outlined text-2xl">map</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-black text-slate-900 tracking-tight">Google Maps Platform</h1>
                <span className="bg-purple-100 text-purple-800 text-[11px] font-bold px-2.5 py-0.5 rounded-full border border-purple-200">
                  SUPER ADMIN AUTHORITY
                </span>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                    enabled
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : 'bg-rose-100 text-rose-800 border-rose-200'
                  }`}
                >
                  {enabled ? 'ENABLED' : 'DISABLED'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Centralized Governance, Dual API Key Security, Sub-API Toggles, and Real-Time Diagnostics
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleRunDiagnostics}
            disabled={testing || saving}
            className="px-4 py-2 bg-white hover:bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 transition-all flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
          >
            <span className={`material-symbols-outlined text-base text-blue-600 ${testing ? 'animate-spin' : ''}`}>
              {testing ? 'progress_activity' : 'published_with_changes'}
            </span>
            <span>{testing ? 'Testing...' : 'Test Diagnostics'}</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-base">save</span>
            <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </div>

      {/* Alert Banner */}
      {statusMsg && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-center justify-between ${
            statusMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-lg">
              {statusMsg.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span className="font-semibold">{statusMsg.text}</span>
          </div>
          <button
            onClick={() => setStatusMsg(null)}
            className="p-1 rounded-md hover:bg-white/40 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* System Metadata Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs">
        <div>
          <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Sync Version</span>
          <span className="font-mono font-bold text-slate-800">v{version} (Supabase PostgreSQL)</span>
        </div>
        <div>
          <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Validation Status</span>
          <span
            className={`font-bold inline-flex items-center gap-1 ${
              validationStatus === 'VALID' ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-current"></span>
            {validationStatus}
          </span>
        </div>
        <div>
          <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Last Verified</span>
          <span className="text-slate-700">
            {lastVerifiedAt ? new Date(lastVerifiedAt).toLocaleTimeString() : 'Never'}
          </span>
        </div>
        <div>
          <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">Last Modified By</span>
          <span className="text-slate-700 truncate block font-mono">{updatedBy}</span>
        </div>
      </div>

      {/* Diagnostics Test Results Modal / Banner */}
      {testResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-blue-600 text-lg">science</span>
              <h3 className="text-sm font-bold text-slate-900">Live Diagnostics Report</h3>
              <span className="text-[11px] text-slate-400 font-mono">
                {new Date(testResult.timestamp).toLocaleString()}
              </span>
            </div>
            <button
              onClick={() => setTestResult(null)}
              className="text-slate-400 hover:text-slate-600 text-xs"
            >
              Dismiss
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Maps JS */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-slate-800">Maps JavaScript API</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    testResult.results.mapsJs.status === 'OK'
                      ? 'bg-emerald-100 text-emerald-800'
                      : testResult.results.mapsJs.status === 'SKIPPED'
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {testResult.results.mapsJs.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">{testResult.results.mapsJs.message}</p>
            </div>

            {/* Places */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-slate-800">Places API (New)</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    testResult.results.places.status === 'OK'
                      ? 'bg-emerald-100 text-emerald-800'
                      : testResult.results.places.status === 'SKIPPED'
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {testResult.results.places.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">{testResult.results.places.message}</p>
            </div>

            {/* Geocoding */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-slate-800">Geocoding API</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    testResult.results.geocoding.status === 'OK'
                      ? 'bg-emerald-100 text-emerald-800'
                      : testResult.results.geocoding.status === 'SKIPPED'
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {testResult.results.geocoding.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">{testResult.results.geocoding.message}</p>
              {testResult.results.geocoding.latencyMs && (
                <span className="text-[10px] font-mono text-blue-600 mt-1 block">
                  Latency: {testResult.results.geocoding.latencyMs}ms
                </span>
              )}
            </div>

            {/* Routes */}
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-slate-800">Routes API</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    testResult.results.routes.status === 'OK'
                      ? 'bg-emerald-100 text-emerald-800'
                      : testResult.results.routes.status === 'SKIPPED'
                      ? 'bg-slate-200 text-slate-700'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {testResult.results.routes.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-600">{testResult.results.routes.message}</p>
              {testResult.results.routes.latencyMs && (
                <span className="text-[10px] font-mono text-blue-600 mt-1 block">
                  Latency: {testResult.results.routes.latencyMs}ms
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Grid: Settings & Live Preview */}
      <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Configuration Controls (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Master Enablement Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Google Maps Platform Master Switch</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  When disabled, workplace geofencing automatically falls back to local mathematical coordinate calculations.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>
          </div>

          {/* Dual API Key Management */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <span className="material-symbols-outlined text-blue-600 text-lg">vpn_key</span>
              <h3 className="text-sm font-bold text-slate-900">Dual API Key Security Architecture</h3>
            </div>

            {/* Browser API Key */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-800">
                  Google Maps Browser API Key
                  <span className="text-blue-600 font-normal ml-1">(Public Client-Side)</span>
                </label>
                <span className="text-[10px] text-slate-400 font-mono">Restricted via HTTP Referrers</span>
              </div>
              <input
                type="text"
                value={browserApiKey}
                onChange={(e) => setBrowserApiKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full px-3.5 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 shadow-xs"
              />
              <p className="text-[11px] text-slate-500">
                Used in React for the Maps JavaScript API and AdvancedMarker rendering. Must be restricted in Google Cloud Console to authorized domains.
              </p>
            </div>

            {/* Server API Key */}
            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-slate-800">
                  Google Maps Server API Key
                  <span className="text-purple-600 font-normal ml-1">(Private Backend / Edge Functions)</span>
                </label>
                <span className="text-[10px] text-slate-400 font-mono">Restricted via Server IPs</span>
              </div>

              {!editingServerKey ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 px-3.5 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono text-slate-600">
                    {maskedServerKey || '••••••••••••••••••••••••'}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingServerKey(true)}
                    className="px-3 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    Change Secret
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <input
                    type="password"
                    value={serverApiKey}
                    onChange={(e) => setServerApiKey(e.target.value)}
                    placeholder="Enter new private Google Maps Server API Key..."
                    className="w-full px-3.5 py-2 bg-white border border-purple-300 rounded-xl text-xs font-mono text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-purple-500 shadow-xs"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingServerKey(false)}
                      className="text-xs text-slate-500 hover:text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              <p className="text-[11px] text-slate-500">
                Never shared with browsers. Used exclusively by Node.js and Supabase Edge Functions for Geocoding and Routes API queries.
              </p>
            </div>
          </div>

          {/* Sub-API Feature Switches */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <span className="material-symbols-outlined text-blue-600 text-lg">tune</span>
              <h3 className="text-sm font-bold text-slate-900">Sub-API Feature Toggles</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="block text-xs font-bold text-slate-800">Maps JavaScript API</span>
                  <span className="text-[10px] text-slate-500">Client interactive map canvas</span>
                </div>
                <input
                  type="checkbox"
                  checked={apiMapsJs}
                  onChange={(e) => setApiMapsJs(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded-sm focus:ring-blue-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="block text-xs font-bold text-slate-800">Places API (New)</span>
                  <span className="text-[10px] text-slate-500">Address search & autocomplete</span>
                </div>
                <input
                  type="checkbox"
                  checked={apiPlaces}
                  onChange={(e) => setApiPlaces(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded-sm focus:ring-blue-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="block text-xs font-bold text-slate-800">Geocoding API</span>
                  <span className="text-[10px] text-slate-500">Lat/Lng coordinate resolution</span>
                </div>
                <input
                  type="checkbox"
                  checked={apiGeocoding}
                  onChange={(e) => setApiGeocoding(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded-sm focus:ring-blue-500 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div>
                  <span className="block text-xs font-bold text-slate-800">Routes API</span>
                  <span className="text-[10px] text-slate-500">Travel distance & duration</span>
                </div>
                <input
                  type="checkbox"
                  checked={apiRoutes}
                  onChange={(e) => setApiRoutes(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded-sm focus:ring-blue-500 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Map Preferences & Defaults */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <span className="material-symbols-outlined text-blue-600 text-lg">layers</span>
              <h3 className="text-sm font-bold text-slate-900">Default Map Coordinates & Styling</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Default Latitude</label>
                <input
                  type="number"
                  step="0.000001"
                  value={lat}
                  onChange={(e) => setLat(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Default Longitude</label>
                <input
                  type="number"
                  step="0.000001"
                  value={lng}
                  onChange={(e) => setLng(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City Label</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Formatted Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default Zoom: <span className="text-blue-600 font-bold">{zoom}</span>
                </label>
                <input
                  type="range"
                  min="1"
                  max="20"
                  value={zoom}
                  onChange={(e) => setZoom(parseInt(e.target.value, 10))}
                  className="w-full accent-blue-600 cursor-pointer mt-2"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Map Type</label>
                <select
                  value={mapTypeId}
                  onChange={(e) => setMapTypeId(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                >
                  <option value="roadmap">Roadmap</option>
                  <option value="satellite">Satellite</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="terrain">Terrain</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Map ID (Cloud Styling)</label>
                <input
                  type="text"
                  value={mapId}
                  onChange={(e) => setMapId(e.target.value)}
                  placeholder="Enter Cloud Map ID"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Live Interactive Preview & Address Search (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-blue-600 text-lg">preview</span>
                <h3 className="text-sm font-bold text-slate-900">Live Interactive Map Preview</h3>
              </div>
              <span className="text-[10px] font-mono text-slate-400">@vis.gl/react-google-maps</span>
            </div>

            {/* Quick Geocoding Search Test */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Test Address Geocoding</label>
              <PlaceAutocompleteInput
                onPlaceSelect={(place) => {
                  setLat(place.lat);
                  setLng(place.lng);
                  setAddress(place.formattedAddress);
                }}
                placeholder="Search landmark (e.g. India Gate, Delhi)..."
              />
            </div>

            {/* Live Map Preview Component */}
            <div className="rounded-xl overflow-hidden border border-slate-200">
              <GoogleMapViewer
                center={{ lat, lng }}
                zoom={zoom}
                height="340px"
                interactive={true}
                markerTitle={city || 'Selected Location'}
                showRadiusCircle={true}
                radiusMeters={150}
                onLocationChange={(newLat, newLng) => {
                  setLat(newLat);
                  setLng(newLng);
                }}
              />
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-600 space-y-1">
              <div className="flex justify-between font-mono">
                <span className="text-slate-400">Current Pin:</span>
                <span className="font-semibold text-slate-800">{lat.toFixed(5)}, {lng.toFixed(5)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Attribution ID:</span>
                <span className="font-mono text-[10px] text-blue-600">gmp_mcp_codeassist_v1_aistudio</span>
              </div>
            </div>
          </div>

          {/* Quick Help Card */}
          <div className="bg-blue-50/60 rounded-2xl border border-blue-100 p-5 text-xs text-blue-900 space-y-2">
            <div className="flex items-center gap-2 font-bold">
              <span className="material-symbols-outlined text-blue-600 text-base">security</span>
              <span>Google Cloud Deployment Guidelines</span>
            </div>
            <ul className="list-disc pl-4 space-y-1 text-[11px] text-blue-800/90 leading-relaxed">
              <li>Enable Maps JavaScript, Places (New), Geocoding, and Routes APIs in Google Cloud Console.</li>
              <li>Restrict Browser API Key to HTTP referrers matching your deployment domain.</li>
              <li>Restrict Server API Key to backend server IPs and Deno Edge Function gateways.</li>
              <li>Set spending budget alerts in GCP Billing to prevent quota overages.</li>
            </ul>
          </div>
        </div>
      </form>
    </div>
  );
}
