import React, { useState } from 'react';
import GoogleMapViewer from './GoogleMapViewer';
import PlaceAutocompleteInput from './PlaceAutocompleteInput';

interface LocationPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialLat: number;
  initialLng: number;
  initialRadius?: number;
  workplaceTitle?: string;
  onConfirm: (lat: number, lng: number, address?: string, radius?: number) => void;
}

export default function LocationPickerModal({
  isOpen,
  onClose,
  initialLat,
  initialLng,
  initialRadius = 150,
  workplaceTitle = 'Workplace Location',
  onConfirm,
}: LocationPickerModalProps) {
  const [lat, setLat] = useState<number>(initialLat || 28.6139);
  const [lng, setLng] = useState<number>(initialLng || 77.2090);
  const [radius, setRadius] = useState<number>(initialRadius);
  const [address, setAddress] = useState<string>('');

  if (!isOpen) return null;

  const handlePlaceSelect = (place: { formattedAddress: string; lat: number; lng: number }) => {
    setLat(place.lat);
    setLng(place.lng);
    setAddress(place.formattedAddress);
  };

  const handleSave = () => {
    onConfirm(lat, lng, address, radius);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
              <span className="material-symbols-outlined text-xl">pin_drop</span>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">{workplaceTitle}</h3>
              <p className="text-xs text-slate-500">Pick coordinates on Google Maps or search by address</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        </div>

        {/* Address Search */}
        <div className="mb-3">
          <label className="block text-xs font-semibold text-slate-700 mb-1">Search Address or Landmark</label>
          <PlaceAutocompleteInput
            onPlaceSelect={handlePlaceSelect}
            placeholder="Search address in India or globally..."
          />
        </div>

        {/* Interactive Map */}
        <div className="mb-4">
          <GoogleMapViewer
            center={{ lat, lng }}
            zoom={16}
            height="320px"
            interactive={true}
            markerTitle={workplaceTitle}
            showRadiusCircle={true}
            radiusMeters={radius}
            onLocationChange={(newLat, newLng) => {
              setLat(newLat);
              setLng(newLng);
            }}
          />
        </div>

        {/* Radius Slider */}
        <div className="mb-5 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-slate-700">Attendance Geofence Radius</span>
            <span className="text-xs font-bold font-mono text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
              {radius} metres
            </span>
          </div>
          <input
            type="range"
            min="50"
            max="500"
            step="10"
            value={radius}
            onChange={(e) => setRadius(Number(e.target.value))}
            className="w-full accent-blue-600 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] text-slate-400 mt-1">
            <span>50m (Strict)</span>
            <span>200m (Standard)</span>
            <span>500m (Large Campus)</span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">check</span>
            <span>Confirm Workplace Location</span>
          </button>
        </div>
      </div>
    </div>
  );
}
