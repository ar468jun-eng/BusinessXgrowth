import React, { useState, useEffect } from 'react';
import { googleMapsClient } from '../../services/googleMapsClient';

interface RouteDistanceDisplayProps {
  origin: { lat: number; lng: number; label?: string };
  destination: { lat: number; lng: number; label?: string };
  travelMode?: 'DRIVE' | 'WALK' | 'BICYCLE';
  className?: string;
}

export default function RouteDistanceDisplay({
  origin,
  destination,
  travelMode = 'DRIVE',
  className = '',
}: RouteDistanceDisplayProps) {
  const [loading, setLoading] = useState<boolean>(false);
  const [routeData, setRouteData] = useState<{
    distanceFormatted?: string;
    durationFormatted?: string;
    distanceMeters?: number;
    durationSeconds?: number;
    isEstimate?: boolean;
    error?: string;
  } | null>(null);

  useEffect(() => {
    let isCancelled = false;
    async function calculate() {
      if (!origin?.lat || !destination?.lat) return;
      setLoading(true);
      try {
        const res = await googleMapsClient.computeRoute(origin, destination, travelMode);
        if (!isCancelled) {
          if (res.success && res.data) {
            setRouteData({
              distanceFormatted: res.data.distanceFormatted,
              durationFormatted: res.data.durationFormatted,
              distanceMeters: res.data.distanceMeters,
              durationSeconds: res.data.durationSeconds,
              isEstimate: res.data.isEstimate,
            });
          } else {
            setRouteData({ error: res.error || 'Failed to calculate route' });
          }
        }
      } catch (err: any) {
        if (!isCancelled) {
          setRouteData({ error: err.message || 'Route calculation error' });
        }
      } finally {
        if (!isCancelled) setLoading(false);
      }
    }

    calculate();
    return () => {
      isCancelled = true;
    };
  }, [origin.lat, origin.lng, destination.lat, destination.lng, travelMode]);

  if (loading) {
    return (
      <div className={`p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3 text-xs text-slate-500 ${className}`}>
        <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
        <span>Calculating travel distance and time via Google Routes API...</span>
      </div>
    );
  }

  if (routeData?.error) {
    return (
      <div className={`p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-center gap-2 ${className}`}>
        <span className="material-symbols-outlined text-base text-amber-600">route</span>
        <span>Route calculation: {routeData.error}</span>
      </div>
    );
  }

  if (!routeData?.distanceFormatted) {
    return null;
  }

  return (
    <div className={`p-3 bg-blue-50/60 border border-blue-100 rounded-xl flex items-center justify-between text-xs text-slate-700 shadow-xs ${className}`}>
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-xs">
          <span className="material-symbols-outlined text-lg">
            {travelMode === 'DRIVE' ? 'directions_car' : travelMode === 'WALK' ? 'directions_walk' : 'directions_bike'}
          </span>
        </div>
        <div>
          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
            <span>{routeData.distanceFormatted}</span>
            <span className="text-slate-300">•</span>
            <span className="text-blue-700 font-bold">{routeData.durationFormatted}</span>
          </div>
          <p className="text-[10px] text-slate-500">
            {origin.label || 'Origin'} → {destination.label || 'Workplace'}
            {routeData.isEstimate && ' (Haversine direct estimate)'}
          </p>
        </div>
      </div>
      <span className="text-[10px] font-medium bg-blue-100/70 text-blue-800 px-2 py-0.5 rounded-full border border-blue-200">
        Google Routes
      </span>
    </div>
  );
}
