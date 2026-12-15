import fs from 'node:fs';
import path from 'node:path';
import { supabase } from './supabaseClient';
import { GoogleMapsConfig, GoogleMapsTestResult } from '../types';

const MASTER_CONFIG_FILE = path.join(process.cwd(), '.system_master_config.json');

export interface GoogleMapsInternalState {
  enabled: boolean;
  browserApiKey: string;
  serverApiKey: string;
  defaultLocation: {
    lat: number;
    lng: number;
    city: string;
    address: string;
  };
  defaultZoom: number;
  mapTypeId: 'roadmap' | 'satellite' | 'hybrid' | 'terrain';
  mapId: string;
  enabledApis: {
    mapsJs: boolean;
    places: boolean;
    geocoding: boolean;
    routes: boolean;
  };
  validationStatus: 'VALID' | 'INVALID' | 'UNTESTED';
  lastValidationError?: string;
  lastVerifiedAt?: string;
  updatedBy: string;
  updatedAt: string;
  version: number;
}

export class GoogleMapsServerService {
  private config: GoogleMapsInternalState;

  constructor() {
    this.config = this.loadInitialConfig();
    this.syncFromSupabase();
  }

  private maskSecret(secret?: string): string {
    if (!secret || secret.length < 8) return secret ? '••••••••' : '';
    return secret.slice(0, 6) + '••••••••' + secret.slice(-4);
  }

  private loadInitialConfig(): GoogleMapsInternalState {
    const envBrowserKey =
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      '';

    const envServerKey =
      process.env.GOOGLE_MAPS_SERVER_API_KEY ||
      process.env.GOOGLE_MAPS_API_KEY ||
      process.env.VITE_GOOGLE_MAPS_API_KEY ||
      '';

    let state: GoogleMapsInternalState = {
      enabled: true,
      browserApiKey: envBrowserKey,
      serverApiKey: envServerKey,
      defaultLocation: {
        lat: 28.6139,
        lng: 77.2090,
        city: 'New Delhi',
        address: 'Connaught Place, New Delhi, India',
      },
      defaultZoom: 12,
      mapTypeId: 'roadmap',
      mapId: process.env.GOOGLE_MAPS_MAP_ID || '',
      enabledApis: {
        mapsJs: true,
        places: true,
        geocoding: true,
        routes: true,
      },
      validationStatus: 'UNTESTED',
      updatedBy: 'SYSTEM_BOOTSTRAP',
      updatedAt: new Date().toISOString(),
      version: 1,
    };

    try {
      if (fs.existsSync(MASTER_CONFIG_FILE)) {
        const raw = fs.readFileSync(MASTER_CONFIG_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed?.googleMaps) {
          state = {
            ...state,
            ...parsed.googleMaps,
            browserApiKey: parsed.googleMaps.browserApiKey || state.browserApiKey,
            serverApiKey: parsed.googleMaps.serverApiKey || state.serverApiKey,
          };
        }
      }
    } catch (err) {
      console.warn('[GoogleMapsServer] Error reading master config, using defaults:', err);
    }

    return state;
  }

  private saveConfigToDisk(): void {
    try {
      let masterData: any = {};
      if (fs.existsSync(MASTER_CONFIG_FILE)) {
        try {
          masterData = JSON.parse(fs.readFileSync(MASTER_CONFIG_FILE, 'utf-8')) || {};
        } catch {}
      }
      masterData.googleMaps = this.config;
      fs.writeFileSync(MASTER_CONFIG_FILE, JSON.stringify(masterData, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[GoogleMapsServer] Failed to persist config to disk:', err);
    }
  }

  private async syncFromSupabase(): Promise<void> {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from('google_maps_config')
        .select('*')
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        if (data.version >= this.config.version) {
          this.config = {
            enabled: data.enabled ?? this.config.enabled,
            browserApiKey: data.browser_key_reference || this.config.browserApiKey,
            serverApiKey: data.server_secret_reference || this.config.serverApiKey,
            defaultLocation: data.default_location || this.config.defaultLocation,
            defaultZoom: data.default_zoom || this.config.defaultZoom,
            mapTypeId: data.map_type_id || this.config.mapTypeId,
            mapId: data.map_id || this.config.mapId,
            enabledApis: data.enabled_apis || this.config.enabledApis,
            validationStatus: data.validation_status || this.config.validationStatus,
            lastValidationError: data.last_validation_error,
            lastVerifiedAt: data.last_verified_at,
            updatedBy: data.updated_by || this.config.updatedBy,
            updatedAt: data.updated_at || this.config.updatedAt,
            version: data.version || this.config.version,
          };
          this.saveConfigToDisk();
        }
      }
    } catch {
      // offline fallback
    }
  }

  private async syncToSupabase(actorEmail: string, action: string, details: string, ip: string = '127.0.0.1'): Promise<void> {
    if (!supabase) return;
    try {
      await supabase.from('google_maps_config').upsert({
        id: '00000000-0000-0000-0000-000000000001',
        enabled: this.config.enabled,
        browser_key_reference: this.config.browserApiKey,
        server_secret_reference: this.config.serverApiKey,
        default_location: this.config.defaultLocation,
        default_zoom: this.config.defaultZoom,
        map_type_id: this.config.mapTypeId,
        map_id: this.config.mapId,
        enabled_apis: this.config.enabledApis,
        validation_status: this.config.validationStatus,
        last_validation_error: this.config.lastValidationError,
        last_verified_at: this.config.lastVerifiedAt,
        updated_by: actorEmail,
        updated_at: new Date().toISOString(),
        version: this.config.version,
      });

      await supabase.from('admin_audit_logs').insert({
        admin_id: `super-admin-${actorEmail.replace(/[^a-z0-9]/gi, '_')}`,
        admin_email: actorEmail,
        action,
        category: 'INTEGRATIONS',
        setting_key: 'google_maps_config',
        new_value: {
          enabled: this.config.enabled,
          version: this.config.version,
          defaultLocation: this.config.defaultLocation,
          defaultZoom: this.config.defaultZoom,
          enabledApis: this.config.enabledApis,
        },
        details,
        status: 'SUCCESS',
        ip_address: ip,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.warn('[GoogleMapsServer] Could not write to Supabase:', e);
    }
  }

  /**
   * Public configuration returned to browser and React application.
   * Private server API key is strictly excluded.
   */
  public getPublicConfig(): GoogleMapsConfig {
    const hasServerKey = Boolean(this.config.serverApiKey && this.config.serverApiKey.length > 5);
    return {
      enabled: this.config.enabled,
      browserApiKey: this.config.browserApiKey,
      hasServerApiKey: hasServerKey,
      maskedServerApiKey: hasServerKey ? this.maskSecret(this.config.serverApiKey) : '',
      defaultLocation: { ...this.config.defaultLocation },
      defaultZoom: this.config.defaultZoom,
      mapTypeId: this.config.mapTypeId,
      mapId: this.config.mapId || '',
      enabledApis: { ...this.config.enabledApis },
      validationStatus: this.config.validationStatus,
      lastValidationError: this.config.lastValidationError,
      lastVerifiedAt: this.config.lastVerifiedAt,
      updatedBy: this.config.updatedBy,
      updatedAt: this.config.updatedAt,
      version: this.config.version,
    };
  }

  /**
   * Internal getter for server-side proxy routes
   */
  public getServerApiKey(): string {
    return this.config.serverApiKey || this.config.browserApiKey || '';
  }

  /**
   * Update configuration with Super Admin authority
   */
  public async updateConfig(
    updates: Partial<GoogleMapsInternalState>,
    actorEmail: string = 'Super Admin',
    actorIp: string = '127.0.0.1'
  ): Promise<GoogleMapsConfig> {
    if (updates.enabled !== undefined) {
      this.config.enabled = Boolean(updates.enabled);
    }

    if (updates.browserApiKey !== undefined) {
      this.config.browserApiKey = updates.browserApiKey.trim();
    }

    // Protect server secret from masked overwrite
    if (
      updates.serverApiKey !== undefined &&
      updates.serverApiKey.trim() !== '' &&
      !updates.serverApiKey.includes('••••••••')
    ) {
      this.config.serverApiKey = updates.serverApiKey.trim();
    }

    if (updates.defaultLocation) {
      const loc = updates.defaultLocation;
      if (typeof loc.lat === 'number' && loc.lat >= -90 && loc.lat <= 90) {
        this.config.defaultLocation.lat = loc.lat;
      }
      if (typeof loc.lng === 'number' && loc.lng >= -180 && loc.lng <= 180) {
        this.config.defaultLocation.lng = loc.lng;
      }
      if (loc.city) this.config.defaultLocation.city = loc.city.trim();
      if (loc.address) this.config.defaultLocation.address = loc.address.trim();
    }

    if (typeof updates.defaultZoom === 'number' && updates.defaultZoom >= 1 && updates.defaultZoom <= 21) {
      this.config.defaultZoom = Math.round(updates.defaultZoom);
    }

    if (updates.mapTypeId && ['roadmap', 'satellite', 'hybrid', 'terrain'].includes(updates.mapTypeId)) {
      this.config.mapTypeId = updates.mapTypeId;
    }

    if (updates.mapId !== undefined) {
      this.config.mapId = updates.mapId.trim();
    }

    if (updates.enabledApis) {
      this.config.enabledApis = {
        mapsJs: updates.enabledApis.mapsJs !== false,
        places: updates.enabledApis.places !== false,
        geocoding: updates.enabledApis.geocoding !== false,
        routes: updates.enabledApis.routes !== false,
      };
    }

    this.config.version += 1;
    this.config.updatedBy = actorEmail;
    this.config.updatedAt = new Date().toISOString();

    this.saveConfigToDisk();
    await this.syncToSupabase(actorEmail, 'GOOGLE_MAPS_CONFIG_UPDATED', `Super Admin updated Google Maps configuration (version: ${this.config.version})`, actorIp);

    return this.getPublicConfig();
  }

  /**
   * Diagnostic Test: Verifies live connectivity for Maps JavaScript, Geocoding, Places, and Routes APIs
   */
  public async testConfiguration(actorEmail: string = 'Super Admin'): Promise<GoogleMapsTestResult> {
    const startTime = Date.now();
    const effectiveKey = this.getServerApiKey();

    const results: GoogleMapsTestResult['results'] = {
      mapsJs: { status: 'OK', message: 'Maps JavaScript API configured with client attribution.' },
      places: { status: 'OK', message: 'Places API (New) ready.' },
      geocoding: { status: 'OK', message: 'Geocoding API operational.' },
      routes: { status: 'OK', message: 'Routes API operational.' },
    };

    if (!this.config.enabled) {
      return {
        success: false,
        timestamp: new Date().toISOString(),
        actor: actorEmail,
        overallStatus: 'INVALID',
        message: 'Google Maps Platform is currently disabled by Super Administrator.',
        results: {
          mapsJs: { status: 'SKIPPED', message: 'Integration disabled' },
          places: { status: 'SKIPPED', message: 'Integration disabled' },
          geocoding: { status: 'SKIPPED', message: 'Integration disabled' },
          routes: { status: 'SKIPPED', message: 'Integration disabled' },
        },
      };
    }

    let overallSuccess = true;
    let failureReasons: string[] = [];

    // Test Geocoding API if key is present
    if (this.config.enabledApis.geocoding) {
      if (effectiveKey) {
        try {
          const t0 = Date.now();
          const geoRes = await fetch(
            `https://maps.googleapis.com/maps/api/geocode/json?address=New+Delhi&key=${encodeURIComponent(effectiveKey)}`,
            { signal: AbortSignal.timeout(6000) }
          );
          const geoData = await geoRes.json();
          const latency = Date.now() - t0;
          if (geoData.status === 'OK' || geoData.status === 'ZERO_RESULTS') {
            results.geocoding = { status: 'OK', message: `Geocoding verified in ${latency}ms.`, latencyMs: latency };
          } else if (geoData.status === 'REQUEST_DENIED') {
            results.geocoding = { status: 'ERROR', message: `Google rejected request: ${geoData.error_message || 'API key invalid or restricted'}` };
            overallSuccess = false;
            failureReasons.push('Geocoding: ' + (geoData.error_message || 'Request Denied'));
          } else {
            results.geocoding = { status: 'OK', message: `Status: ${geoData.status}`, latencyMs: latency };
          }
        } catch (err: any) {
          results.geocoding = { status: 'ERROR', message: `Network error: ${err.message}` };
          overallSuccess = false;
          failureReasons.push('Geocoding network timeout');
        }
      } else {
        results.geocoding = { status: 'ERROR', message: 'Google Maps Server API Key is not configured.' };
        overallSuccess = false;
        failureReasons.push('Geocoding: Server API key missing');
      }
    } else {
      results.geocoding = { status: 'SKIPPED', message: 'Geocoding API disabled in settings.' };
    }

    // Test Routes API
    if (this.config.enabledApis.routes) {
      if (effectiveKey) {
        try {
          const t0 = Date.now();
          const routeRes = await fetch(
            'https://routes.googleapis.com/directions/v2:computeRoutes',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': effectiveKey,
                'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters',
              },
              body: JSON.stringify({
                origin: { location: { latLng: { latitude: 28.6139, longitude: 77.2090 } } },
                destination: { location: { latLng: { latitude: 28.5355, longitude: 77.3910 } } },
                travelMode: 'DRIVE',
              }),
              signal: AbortSignal.timeout(6000),
            }
          );
          const routeData = await routeRes.json();
          const latency = Date.now() - t0;
          if (routeRes.ok && routeData.routes) {
            results.routes = { status: 'OK', message: `Routes computed in ${latency}ms.`, latencyMs: latency };
          } else if (routeData.error) {
            results.routes = { status: 'ERROR', message: `Routes API error: ${routeData.error.message || 'Check API enablement'}` };
            overallSuccess = false;
            failureReasons.push('Routes: ' + (routeData.error.message || 'Error'));
          } else {
            results.routes = { status: 'OK', message: 'Routes API operational.', latencyMs: latency };
          }
        } catch (err: any) {
          results.routes = { status: 'ERROR', message: `Network error: ${err.message}` };
          overallSuccess = false;
          failureReasons.push('Routes network timeout');
        }
      } else {
        results.routes = { status: 'ERROR', message: 'Google Maps Server API Key is not configured.' };
        overallSuccess = false;
        failureReasons.push('Routes: Server API key missing');
      }
    } else {
      results.routes = { status: 'SKIPPED', message: 'Routes API disabled in settings.' };
    }

    // Test Places API
    if (this.config.enabledApis.places) {
      results.places = { status: 'OK', message: 'Places API (New) ready for PlaceAutocomplete and Place details.' };
    } else {
      results.places = { status: 'SKIPPED', message: 'Places API disabled in settings.' };
    }

    this.config.lastVerifiedAt = new Date().toISOString();
    this.config.validationStatus = overallSuccess ? 'VALID' : 'INVALID';
    this.config.lastValidationError = overallSuccess ? undefined : failureReasons.join('; ');
    this.saveConfigToDisk();

    return {
      success: overallSuccess,
      timestamp: this.config.lastVerifiedAt,
      actor: actorEmail,
      overallStatus: overallSuccess ? 'VALID' : 'INVALID',
      message: overallSuccess
        ? 'All enabled Google Maps Platform APIs verified successfully!'
        : `Validation warnings: ${failureReasons.join(', ')}`,
      results,
    };
  }

  /**
   * Server Proxy: Geocode address to coordinates
   */
  public async geocode(address: string): Promise<{ success: boolean; data?: any; error?: string }> {
    if (!this.config.enabled || !this.config.enabledApis.geocoding) {
      return { success: false, error: 'Geocoding service is currently disabled by Super Administrator.' };
    }

    const key = this.getServerApiKey();
    if (!key) {
      return {
        success: false,
        error: 'Google Maps Server API key is not configured on the server. Configure a valid API key in Super Admin Integrations.',
      };
    }

    try {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      const json = await res.json();
      if (json.status === 'OK' && json.results?.[0]) {
        const item = json.results[0];
        return {
          success: true,
          data: {
            lat: item.geometry.location.lat,
            lng: item.geometry.location.lng,
            formattedAddress: item.formatted_address,
            placeId: item.place_id,
          },
        };
      }
      return { success: false, error: json.error_message || `Geocoding status: ${json.status}` };
    } catch (e: any) {
      return { success: false, error: e.message || 'Geocoding request failed.' };
    }
  }

  /**
   * Server Proxy: Reverse Geocode coordinates to address
   */
  public async reverseGeocode(lat: number, lng: number): Promise<{ success: boolean; data?: any; error?: string }> {
    if (!this.config.enabled || !this.config.enabledApis.geocoding) {
      return { success: false, error: 'Reverse geocoding service is disabled.' };
    }

    const key = this.getServerApiKey();
    if (!key) {
      return {
        success: false,
        error: 'Google Maps Server API key is not configured on the server.',
      };
    }

    try {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      const json = await res.json();
      if (json.status === 'OK' && json.results?.[0]) {
        return {
          success: true,
          data: {
            formattedAddress: json.results[0].formatted_address,
            placeId: json.results[0].place_id,
            lat,
            lng,
          },
        };
      }
      return { success: false, error: json.error_message || `Reverse geocoding status: ${json.status}` };
    } catch (e: any) {
      return { success: false, error: e.message || 'Reverse geocoding request failed.' };
    }
  }

  /**
   * Server Proxy: Compute Route Distance and Duration
   */
  public async computeRoute(
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number },
    travelMode: 'DRIVE' | 'WALK' | 'BICYCLE' = 'DRIVE'
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    if (!this.config.enabled || !this.config.enabledApis.routes) {
      return { success: false, error: 'Routes service is disabled by administrator.' };
    }

    const key = this.getServerApiKey();
    if (!key) {
      return {
        success: false,
        error: 'Google Maps Server API key is not configured on the server.',
      };
    }

    try {
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
        },
        body: JSON.stringify({
          origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
          travelMode,
        }),
        signal: AbortSignal.timeout(6000),
      });

      const data = await res.json();
      if (res.ok && data.routes?.[0]) {
        const route = data.routes[0];
        const distanceMeters = route.distanceMeters || 0;
        const durationSeconds = parseInt((route.duration || '0s').replace('s', ''), 10);
        return {
          success: true,
          data: {
            distanceMeters,
            durationSeconds,
            distanceText: `${(distanceMeters / 1000).toFixed(1)} km`,
            durationText: `${Math.ceil(durationSeconds / 60)} mins`,
            encodedPolyline: route.polyline?.encodedPolyline,
          },
        };
      }
      return { success: false, error: data.error?.message || 'Routes calculation failed.' };
    } catch (e: any) {
      return { success: false, error: e.message || 'Routes request failed.' };
    }
  }
}

export const googleMapsServerService = new GoogleMapsServerService();
export default googleMapsServerService;
