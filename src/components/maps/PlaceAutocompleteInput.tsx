import React, { useState, useEffect, useRef } from 'react';
import { googleMapsClient } from '../../services/googleMapsClient';

interface PlaceSuggestion {
  formattedAddress: string;
  lat: number;
  lng: number;
  placeId?: string;
}

interface PlaceAutocompleteInputProps {
  onPlaceSelect: (place: PlaceSuggestion) => void;
  placeholder?: string;
  initialValue?: string;
  disabled?: boolean;
  className?: string;
}

export default function PlaceAutocompleteInput({
  onPlaceSelect,
  placeholder = 'Search address, landmark or city...',
  initialValue = '',
  disabled = false,
  className = '',
}: PlaceAutocompleteInputProps) {
  const [query, setQuery] = useState(initialValue);
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(initialValue);
  }, [initialValue]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearch = async (text: string) => {
    setQuery(text);
    if (!text || text.trim().length < 3) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      // Use server geocoding proxy to ensure no client key exposure or CORS issues
      const res = await googleMapsClient.geocode(text.trim());
      if (res.success && res.data) {
        setSuggestions([
          {
            formattedAddress: res.data.formattedAddress,
            lat: res.data.lat,
            lng: res.data.lng,
            placeId: res.data.placeId,
          },
        ]);
        setShowDropdown(true);
      } else {
        setSuggestions([]);
        if (res.error) setError(res.error);
      }
    } catch (err: any) {
      setError(err.message || 'Location search error');
    } finally {
      setLoading(false);
    }
  };

  const handleSelect = (item: PlaceSuggestion) => {
    setQuery(item.formattedAddress);
    setShowDropdown(false);
    onPlaceSelect(item);
  };

  return (
    <div ref={wrapperRef} className={`relative w-full ${className}`}>
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
          {loading ? (
            <div className="w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
          ) : (
            <span className="material-symbols-outlined text-lg">search</span>
          )}
        </div>
        <input
          type="text"
          value={query}
          disabled={disabled}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder={placeholder}
          className="w-full pl-9 pr-8 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all shadow-xs disabled:bg-slate-50 disabled:text-slate-400"
        />
        {query && !disabled && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setSuggestions([]);
              setShowDropdown(false);
            }}
            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        )}
      </div>

      {showDropdown && suggestions.length > 0 && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100">
          {suggestions.map((item, index) => (
            <button
              key={index}
              type="button"
              onClick={() => handleSelect(item)}
              className="w-full px-3.5 py-2.5 text-left text-xs hover:bg-blue-50 transition-colors flex items-start gap-2.5 cursor-pointer text-slate-700"
            >
              <span className="material-symbols-outlined text-blue-600 text-base shrink-0 mt-0.5">location_on</span>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-slate-800 truncate">{item.formattedAddress}</p>
                <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                  Lat: {item.lat.toFixed(4)}, Lng: {item.lng.toFixed(4)}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className="text-[11px] text-amber-600 mt-1 flex items-center gap-1">
          <span className="material-symbols-outlined text-xs">info</span>
          {error}
        </p>
      )}
    </div>
  );
}
