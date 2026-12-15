import React, { useState, useEffect } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin } from '@vis.gl/react-google-maps';
import { googleMapsClient } from '../../services/googleMapsClient';
import { GoogleMapsConfig } from '../../types';

interface GoogleMapViewerProps {
  center?: { lat: number; lng: number };
  zoom?: number;
  height?: string | number;
  interactive?: boolean;
  markerTitle?: string;
  onLocationChange?: (lat: number, lng: number) => void;
  showRadiusCircle?: boolean;
  radiusMeters?: number;
  className?: string;
}

export default function GoogleMapViewer({
  center,
  zoom,
  height = '350px',
  interactive = true,
  markerTitle = 'Selected Location',
  onLocationChange,
  showRadiusCircle = false,
  radiusMeters = 150,
  className = '',
}: GoogleMapViewerProps) {
  const [config, setConfig] = useState<GoogleMapsConfig | null>(googleMapsClient.getCachedConfig());
  const [currentPos, setCurrentPos] = useState<{ lat: number; lng: number }>(
    center || { lat: 28.6139, lng: 77.2090 }
  );
  const [authFailed, setAuthFailed] = useState<boolean>(false);

  useEffect(() => {
    const unsub = googleMapsClient.subscribe((newConfig) => {
      setConfig(newConfig);
    });

    const handleAuthFail = () => setAuthFailed(true);
    window.addEventListener('gmp-auth-failure', handleAuthFail);

    return () => {
      unsub();
      window.removeEventListener('gmp-auth-failure', handleAuthFail);
    };
  }, []);

  useEffect(() => {
    if (center && (center.lat !== currentPos.lat || center.lng !== currentPos.lng)) {
      setCurrentPos(center);
    }
  }, [center?.lat, center?.lng]);

  const effectiveKey = config?.browserApiKey || (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '';
  const isEnabled = config?.enabled !== false && config?.enabledApis?.mapsJs !== false;
  const mapId = config?.mapId || (import.meta as any).env?.VITE_GOOGLE_MAPS_MAP_ID || undefined;
  const effectiveZoom = zoom ?? config?.defaultZoom ?? 14;

  const handleMapClick = (e: any) => {
    if (!interactive || !onLocationChange) return;
    if (e.detail?.latLng) {
      const newLat = e.detail.latLng.lat;
      const newLng = e.detail.latLng.lng;
      setCurrentPos({ lat: newLat, lng: newLng });
      onLocationChange(newLat, newLng);
    }
  };

  const handleMarkerDragEnd = (e: any) => {
    if (!interactive || !onLocationChange) return;
    if (e.latLng) {
      const newLat = e.latLng.lat();
      const newLng = e.latLng.lng();
      setCurrentPos({ lat: newLat, lng: newLng });
      onLocationChange(newLat, newLng);
    }
  };

  // Fallback if Maps is disabled or API key is absent or auth failed
  if (!isEnabled || !effectiveKey || authFailed) {
    return (
      <div
        style={{ height }}
        className={`w-full rounded-2xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-6 text-center ${className}`}
      >
        <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3 border border-amber-200">
          <span className="material-symbols-outlined text-2xl">
            {authFailed ? 'key_off' : isEnabled ? 'map' : 'location_disabled'}
          </span>
        </div>
        <h4 className="text-sm font-semibold text-slate-800 mb-1">
          {authFailed
            ? 'Maps API Key Authorization Error'
            : !isEnabled
            ? 'Google Maps Platform Disabled'
            : 'Google Maps Browser Key Not Configured'}
        </h4>
        <p className="text-xs text-slate-500 max-w-sm mb-3">
          {authFailed
            ? 'Google rejected the API key or referrer authorization. Please check HTTP referrer restrictions in Google Cloud Console.'
            : !isEnabled
            ? 'An administrator has disabled Google Maps services. Workplace coordinates remain active in offline mode.'
            : 'Configure your Google Maps API Key in Super Admin Integrations to enable high-resolution satellite imagery and places.'}
        </p>
        <div className="flex items-center gap-2 text-xs font-mono bg-white px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700">
          <span className="text-slate-400">Coordinates:</span>
          <span>{currentPos.lat.toFixed(5)}, {currentPos.lng.toFixed(5)}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{ height }}
      className={`w-full relative rounded-2xl overflow-hidden border border-slate-200 shadow-xs ${className}`}
    >
      <APIProvider
        apiKey={effectiveKey}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
      >
        <Map
          style={{ width: '100%', height: '100%' }}
          mapId={mapId}
          defaultCenter={currentPos}
          center={currentPos}
          defaultZoom={effectiveZoom}
          zoom={effectiveZoom}
          gestureHandling={interactive ? 'auto' : 'none'}
          disableDefaultUI={!interactive}
          mapTypeId={config?.mapTypeId || 'roadmap'}
          onClick={handleMapClick}
        >
          <AdvancedMarker
            position={currentPos}
            title={markerTitle}
            draggable={interactive}
            onDragEnd={handleMarkerDragEnd}
          >
            <Pin
              background={'#2563eb'}
              borderColor={'#1d4ed8'}
              glyphColor={'#ffffff'}
              scale={1.1}
            />
          </AdvancedMarker>
        </Map>
      </APIProvider>

      {/* Floating Info Overlay */}
      {interactive && (
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none">
          <div className="bg-white/90 backdrop-blur-xs px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-mono text-slate-700 shadow-xs pointer-events-auto flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>{currentPos.lat.toFixed(5)}, {currentPos.lng.toFixed(5)}</span>
            {showRadiusCircle && (
              <span className="text-slate-400 border-l border-slate-200 pl-2">
                Radius: {radiusMeters}m
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
