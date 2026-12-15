import { GoogleMapsConfig, GoogleMapsTestResult } from '../types';
import { getAuthenticatedHeaders } from './supabaseClient';

type ConfigListener = (config: GoogleMapsConfig) => void;

class GoogleMapsClient {
  private config: GoogleMapsConfig | null = null;
  private listeners: Set<ConfigListener> = new Set();
  private isFetching = false;
  private hasQuotaError = false;
  private hasAuthError = false;

  constructor() {
    this.initEventListeners();
    this.refreshConfig();
  }

  private initEventListeners() {
    if (typeof window !== 'undefined') {
      window.addEventListener('gmp-auth-failure', () => {
        console.warn('[GoogleMapsClient] Google Maps authentication failure detected.');
        this.hasAuthError = true;
        this.notifyListeners();
      });

      window.addEventListener('gmp-quota-exceeded', () => {
        console.warn('[GoogleMapsClient] Google Maps quota limit reached.');
        this.hasQuotaError = true;
        this.notifyListeners();
      });
    }
  }

  public subscribe(listener: ConfigListener): () => void {
    this.listeners.add(listener);
    if (this.config) {
      listener(this.config);
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners() {
    if (!this.config) return;
    this.listeners.forEach((fn) => fn(this.config!));
  }

  public async refreshConfig(): Promise<GoogleMapsConfig> {
    if (this.isFetching && this.config) return this.config;
    this.isFetching = true;
    try {
      const res = await fetch('/api/maps/config');
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.config) {
          this.config = json.config;
          this.notifyListeners();
          this.isFetching = false;
          return this.config!;
        }
      }
    } catch (err) {
      console.warn('[GoogleMapsClient] Unable to load config from server, checking fallback:', err);
    } finally {
      this.isFetching = false;
    }

    // Default fallback
    if (!this.config) {
      this.config = {
        enabled: true,
        browserApiKey: (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '',
        defaultLocation: {
          lat: 28.6139,
          lng: 77.2090,
          city: 'New Delhi',
          address: 'Connaught Place, New Delhi, India',
        },
        defaultZoom: 12,
        mapTypeId: 'roadmap',
        mapId: '',
        enabledApis: {
          mapsJs: true,
          places: true,
          geocoding: true,
          routes: true,
        },
        validationStatus: 'VALID',
        updatedBy: 'SYSTEM_FALLBACK',
        updatedAt: new Date().toISOString(),
        version: 1,
      };
      this.notifyListeners();
    }
    return this.config;
  }

  public getCachedConfig(): GoogleMapsConfig | null {
    return this.config;
  }

  public getEffectiveBrowserApiKey(): string {
    return this.config?.browserApiKey || (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '';
  }

  public isEnabled(): boolean {
    return Boolean(this.config?.enabled);
  }

  public isMapsJsEnabled(): boolean {
    return Boolean(this.config?.enabled && this.config?.enabledApis?.mapsJs);
  }

  public isPlacesEnabled(): boolean {
    return Boolean(this.config?.enabled && this.config?.enabledApis?.places);
  }

  public isGeocodingEnabled(): boolean {
    return Boolean(this.config?.enabled && this.config?.enabledApis?.geocoding);
  }

  public isRoutesEnabled(): boolean {
    return Boolean(this.config?.enabled && this.config?.enabledApis?.routes);
  }

  public hasError(): { authError: boolean; quotaError: boolean } {
    return { authError: this.hasAuthError, quotaError: this.hasQuotaError };
  }

  // ==========================================
  // Client Proxy Helpers (Server-side API calls)
  // ==========================================

  public async geocode(address: string): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const res = await fetch('/api/maps/geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address }),
      });
      return await res.json();
    } catch (e: any) {
      return { success: false, error: e.message || 'Geocoding request failed.' };
    }
  }

  public async reverseGeocode(lat: number, lng: number): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const res = await fetch('/api/maps/reverse-geocode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lng }),
      });
      return await res.json();
    } catch (e: any) {
      return { success: false, error: e.message || 'Reverse geocoding failed.' };
    }
  }

  public async computeRoute(
    origin: { lat: number; lng: number },
    destination: { lat: number; lng: number },
    travelMode: 'DRIVE' | 'WALK' | 'BICYCLE' = 'DRIVE'
  ): Promise<{ success: boolean; data?: any; error?: string }> {
    try {
      const res = await fetch('/api/maps/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin, destination, travelMode }),
      });
      return await res.json();
    } catch (e: any) {
      return { success: false, error: e.message || 'Routes request failed.' };
    }
  }

  // ==========================================
  // Super Admin Management Methods
  // ==========================================

  public async fetchAdminConfig(authToken?: string): Promise<GoogleMapsConfig> {
    const headers = await getAuthenticatedHeaders();
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const res = await fetch('/api/admin/system/google-maps', { headers });
    const json = await res.json();
    if (json.success && json.config) {
      this.config = json.config;
      this.notifyListeners();
      return json.config;
    }
    throw new Error(json.error || 'Failed to fetch admin Google Maps config');
  }

  public async updateAdminConfig(updates: Partial<GoogleMapsConfig>, authToken?: string): Promise<GoogleMapsConfig> {
    const headers = await getAuthenticatedHeaders();
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const res = await fetch('/api/admin/system/google-maps', {
      method: 'POST',
      headers,
      body: JSON.stringify(updates),
    });
    const json = await res.json();
    if (json.success && json.config) {
      this.config = json.config;
      this.notifyListeners();
      return json.config;
    }
    throw new Error(json.error || 'Failed to update Google Maps config');
  }

  public async runDiagnostics(authToken?: string): Promise<GoogleMapsTestResult> {
    const headers = await getAuthenticatedHeaders();
    if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

    const res = await fetch('/api/admin/system/google-maps/test', {
      method: 'POST',
      headers,
    });
    return await res.json();
  }
}

export const googleMapsClient = new GoogleMapsClient();
export default googleMapsClient;
