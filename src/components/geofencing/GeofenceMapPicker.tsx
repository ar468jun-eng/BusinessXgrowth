import React, { useEffect, useRef, useState } from 'react';
import { formatCoordinate, formatDistance, isValidCoordinate } from '../../utils/geoUtils';
import { googleMapsClient } from '../../services/googleMapsClient';

declare global {
  interface Window {
    google?: any;
  }
}

interface GeofenceMapPickerProps {
  latitude: number;
  longitude: number;
  radius: number; // in metres (50 to 500)
  workplaceName?: string;
  onLocationChange: (lat: number, lon: number) => void;
  onRadiusChange?: (radius: number) => void;
  interactive?: boolean;
}

export default function GeofenceMapPicker({
  latitude,
  longitude,
  radius,
  workplaceName = 'Workplace',
  onLocationChange,
  onRadiusChange,
  interactive = true,
}: GeofenceMapPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [googleMapsLoaded, setGoogleMapsLoaded] = useState<boolean>(false);
  const [locatingUser, setLocatingUser] = useState<boolean>(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  // Check if Google Maps is available
  useEffect(() => {
    const isGloballyEnabled = googleMapsClient.isMapsJsEnabled();
    const apiKey = googleMapsClient.getEffectiveBrowserApiKey();
    if (!isGloballyEnabled) {
      setGoogleMapsLoaded(false);
      return;
    }
    if (window.google?.maps) {
      setGoogleMapsLoaded(true);
      return;
    }

    if (apiKey && !window.google?.maps) {
      const scriptId = 'google-maps-script';
      if (!document.getElementById(scriptId)) {
        const script = document.createElement('script');
        script.id = scriptId;
        script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places,geometry`;
        script.async = true;
        script.defer = true;
        script.onload = () => setGoogleMapsLoaded(true);
        script.onerror = () => setGoogleMapsLoaded(false);
        document.head.appendChild(script);
      }
    }
  }, []);

  // Initialize or update Google Map when available
  useEffect(() => {
    if (!googleMapsLoaded || !mapContainerRef.current || !window.google?.maps) return;

    if (!isValidCoordinate(latitude, longitude)) return;

    const center = { lat: latitude, lng: longitude };
    const map = new window.google.maps.Map(mapContainerRef.current, {
      center,
      zoom: radius <= 100 ? 18 : radius <= 300 ? 17 : 16,
      mapTypeId: 'roadmap',
      disableDefaultUI: !interactive,
      zoomControl: interactive,
      streetViewControl: false,
    });

    const marker = new window.google.maps.Marker({
      position: center,
      map,
      draggable: interactive,
      title: workplaceName,
      animation: window.google.maps.Animation.DROP,
    });

    const circle = new window.google.maps.Circle({
      map,
      center,
      radius, // in metres
      fillColor: '#2563eb',
      fillOpacity: 0.2,
      strokeColor: '#1d4ed8',
      strokeWeight: 2,
    });

    if (interactive) {
      map.addListener('click', (e: any) => {
        const newLat = e.latLng.lat();
        const newLng = e.latLng.lng();
        marker.setPosition(e.latLng);
        circle.setCenter(e.latLng);
        onLocationChange(newLat, newLng);
      });

      marker.addListener('dragend', () => {
        const pos = marker.getPosition();
        if (pos) {
          const newLat = pos.lat();
          const newLng = pos.lng();
          circle.setCenter(pos);
          onLocationChange(newLat, newLng);
        }
      });
    }

    return () => {
      marker.setMap(null);
      circle.setMap(null);
    };
  }, [googleMapsLoaded, latitude, longitude, radius, interactive]);

  // Draw high-fidelity visual geofence radar canvas when Google Maps is not available
  useEffect(() => {
    if (googleMapsLoaded) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    const centerX = width / 2;
    const centerY = height / 2;

    // Clear background
    ctx.clearRect(0, 0, width, height);

    // Subtle dark/blueprint background
    const bgGrad = ctx.createRadialGradient(centerX, centerY, 10, centerX, centerY, width / 2);
    bgGrad.addColorStop(0, '#0f172a');
    bgGrad.addColorStop(1, '#020617');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Draw coordinate grid lines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(centerX, 0);
    ctx.lineTo(centerX, height);
    ctx.moveTo(0, centerY);
    ctx.lineTo(width, centerY);
    ctx.stroke();

    // Scale mapping: 500m max radius corresponds to ~40% of canvas dimension
    const maxViewMetres = 550;
    const scale = (Math.min(width, height) * 0.42) / maxViewMetres;

    // Draw reference distance rings (100m, 200m, 300m, 500m)
    const rings = [100, 200, 300, 500];
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    rings.forEach((r) => {
      const ringPx = r * scale;
      ctx.strokeStyle = r === 200 ? 'rgba(59, 130, 246, 0.4)' : 'rgba(100, 116, 139, 0.25)';
      ctx.beginPath();
      ctx.arc(centerX, centerY, ringPx, 0, Math.PI * 2);
      ctx.stroke();

      // Label ring distance
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.fillText(`${r}m`, centerX + 6, centerY - ringPx + 12);
    });
    ctx.setLineDash([]); // reset dash

    // Draw Active Geofence Circle
    const radiusPx = radius * scale;

    // Gradient fill inside geofence
    const circleGrad = ctx.createRadialGradient(centerX, centerY, 5, centerX, centerY, radiusPx);
    circleGrad.addColorStop(0, 'rgba(59, 130, 246, 0.35)');
    circleGrad.addColorStop(0.85, 'rgba(37, 99, 235, 0.25)');
    circleGrad.addColorStop(1, 'rgba(37, 99, 235, 0.05)');
    ctx.fillStyle = circleGrad;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radiusPx, 0, Math.PI * 2);
    ctx.fill();

    // Geofence boundary stroke
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radiusPx, 0, Math.PI * 2);
    ctx.stroke();

    // Draw active geofence boundary badge on perimeter
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.roundRect(centerX + radiusPx - 30, centerY - 10, 60, 20, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${radius} m`, centerX + radiusPx, centerY + 4);

    // Draw center workplace pin
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(centerX, centerY, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Pulse wave at center
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(centerX, centerY, 14, 0, Math.PI * 2);
    ctx.stroke();

    // Cardinal directions
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', centerX, 16);
    ctx.fillText('S', centerX, height - 8);
    ctx.fillText('W', 14, centerY + 4);
    ctx.fillText('E', width - 14, centerY + 4);
  }, [googleMapsLoaded, radius]);

  // Handle GPS location request
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setLocationError('Geolocation is not supported by your browser.');
      return;
    }
    setLocatingUser(true);
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingUser(false);
        const lat = Math.round(pos.coords.latitude * 1000000) / 1000000;
        const lon = Math.round(pos.coords.longitude * 1000000) / 1000000;
        onLocationChange(lat, lon);
      },
      (err) => {
        setLocatingUser(false);
        if (err.code === 1) {
          setLocationError('Location permission denied. Please allow location access.');
        } else {
          setLocationError('Unable to detect current GPS location. Please enter coordinates manually.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  return (
    <div className="space-y-3">
      {/* Map or Visual Radar Container */}
      <div className="relative w-full h-64 sm:h-72 rounded-2xl overflow-hidden border border-outline-variant/30 bg-slate-950 shadow-inner">
        {googleMapsLoaded ? (
          <div ref={mapContainerRef} className="w-full h-full" />
        ) : (
          <canvas
            ref={canvasRef}
            width={600}
            height={300}
            className="w-full h-full object-cover"
          />
        )}

        {/* Overlay Controls */}
        <div className="absolute top-3 left-3 right-3 flex items-start justify-between pointer-events-none gap-2">
          {/* Workplace & Radius Status Pill */}
          <div className="pointer-events-auto bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-700/60 shadow-lg text-white flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse" />
            <div className="text-xs">
              <span className="font-bold">{workplaceName}</span>
              <span className="text-slate-400 ml-1.5">Radius: <strong className="text-blue-400">{radius} m</strong></span>
            </div>
          </div>

          {/* Quick "Use GPS Location" Button */}
          {interactive && (
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={locatingUser}
              className="pointer-events-auto px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="Detect device GPS location"
            >
              <span className={`material-symbols-outlined text-sm ${locatingUser ? 'animate-spin' : ''}`}>
                {locatingUser ? 'progress_activity' : 'my_location'}
              </span>
              <span>{locatingUser ? 'Detecting...' : 'Use My GPS'}</span>
            </button>
          )}
        </div>

        {/* Bottom Coordinate Bar */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none text-[11px]">
          <div className="pointer-events-auto bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-slate-700/60 text-slate-300 font-mono">
            {isValidCoordinate(latitude, longitude) ? formatCoordinate(latitude, longitude) : 'Coordinates not set'}
          </div>

          {!googleMapsLoaded && (
            <div className="pointer-events-auto bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-lg border border-slate-700/60 text-slate-400 text-[10px]">
              Visual Geofence Radar Preview
            </div>
          )}
        </div>
      </div>

      {locationError && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
          <span className="material-symbols-outlined text-sm text-rose-600">error</span>
          <span>{locationError}</span>
        </div>
      )}

      {/* Map Provider Notice if Google Maps not configured */}
      {!googleMapsLoaded && (
        <div className="p-3 bg-blue-50/70 border border-blue-200/60 rounded-xl text-xs text-blue-900 flex items-start gap-2.5">
          <span className="material-symbols-outlined text-base text-blue-600 mt-0.5">info</span>
          <div>
            <p className="font-semibold text-[11px]">Visual Geofence Radius Radar Active</p>
            <p className="text-[10px] text-blue-700/90 mt-0.5">
              Workplace coordinates and {radius} m geofence radius are calculated and verified authoritatively. You can enter coordinates manually or use the "Use My GPS" button above. (To enable interactive Google Maps satellite layer, configure <code>VITE_GOOGLE_MAPS_API_KEY</code>).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
