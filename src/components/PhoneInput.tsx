import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ALL_COUNTRIES, DEFAULT_COUNTRY, CountryInfo } from '../utils/countryData';
import { validateAndBuildPhone, PhoneData } from '../utils/phoneUtils';

interface PhoneInputProps {
  countryName?: string;
  countryCode?: string;
  mobileNumber?: string;
  value?: string;
  onChange: (phoneData: PhoneData) => void;
  label?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  id?: string;
  placeholder?: string;
  className?: string;
}

export default function PhoneInput({
  countryName = 'India',
  countryCode = '+91',
  mobileNumber = '',
  value,
  onChange,
  label = 'Mobile Number',
  required = true,
  disabled = false,
  error,
  id = 'phone-input',
  placeholder = '98765 43210',
  className = ''
}: PhoneInputProps) {
  const currentMobile = value !== undefined ? value : mobileNumber;
  const [showCountryModal, setShowCountryModal] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');

  // Find currently selected country object
  const selectedCountry = useMemo(() => {
    return (
      ALL_COUNTRIES.find(
        c => c.dialCode === countryCode && c.name.toLowerCase() === countryName.toLowerCase()
      ) ||
      ALL_COUNTRIES.find(c => c.dialCode === countryCode) ||
      DEFAULT_COUNTRY
    );
  }, [countryCode, countryName]);

  // Filter countries for modal search
  const filteredCountries = useMemo(() => {
    if (!countrySearch.trim()) return ALL_COUNTRIES;
    const q = countrySearch.toLowerCase().trim();
    return ALL_COUNTRIES.filter(
      c =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.iso2.toLowerCase().includes(q)
    );
  }, [countrySearch]);

  const handleCountrySelect = (c: CountryInfo) => {
    setShowCountryModal(false);
    setCountrySearch('');
    // Trigger update with new country and existing mobile number
    const updated = validateAndBuildPhone(currentMobile, c.dialCode, c.name);
    onChange(updated);
  };

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawVal = e.target.value;
    const updated = validateAndBuildPhone(rawVal, selectedCountry.dialCode, selectedCountry.name);
    onChange(updated);
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label htmlFor={id} className="block text-xs font-bold text-on-surface-variant">
          {label} {required && <span className="text-error">*</span>}
        </label>
      )}

      <div className="flex items-center gap-2">
        {/* Country Code Picker Button */}
        <button
          type="button"
          id={`${id}-country-btn`}
          disabled={disabled}
          onClick={() => !disabled && setShowCountryModal(true)}
          className="flex items-center gap-1.5 px-3 py-2.5 bg-surface-container border border-outline-variant/30 rounded-xl text-xs font-bold text-on-surface hover:border-primary transition-all shrink-0 cursor-pointer shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed"
          title="Select Country"
        >
          <span className="text-base leading-none">{selectedCountry.flag}</span>
          <span>{selectedCountry.dialCode}</span>
          <span className="material-symbols-outlined text-sm text-on-surface-variant">arrow_drop_down</span>
        </button>

        {/* Mobile Number Input */}
        <div className="relative flex-1">
          <input
            type="tel"
            id={id}
            value={currentMobile}
            disabled={disabled}
            onChange={handleNumberChange}
            placeholder={placeholder}
            required={required}
            className={`w-full bg-surface border rounded-xl p-2.5 text-xs text-on-surface focus:outline-none font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
              error ? 'border-error focus:border-error' : 'border-outline-variant/30 focus:border-primary'
            }`}
          />
        </div>
      </div>

      {error && (
        <p className="text-[11px] font-bold text-error flex items-center gap-1 mt-1">
          <span className="material-symbols-outlined text-xs">error</span>
          <span>{error}</span>
        </p>
      )}

      {/* Country Selection Modal */}
      <AnimatePresence>
        {showCountryModal && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-surface rounded-3xl border border-outline-variant/30 shadow-2xl max-w-sm w-full p-5 space-y-3 flex flex-col max-h-[80vh]"
            >
              <div className="flex justify-between items-center pb-2 border-b border-outline-variant/10">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary text-xl">public</span>
                  <h3 className="font-title-md font-bold text-on-surface text-sm">Select Country</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCountryModal(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container text-on-surface-variant cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              </div>

              {/* Search Bar */}
              <div className="relative">
                <span className="material-symbols-outlined absolute left-3 top-2.5 text-on-surface-variant text-base">search</span>
                <input
                  type="text"
                  placeholder="Search country name or code..."
                  value={countrySearch}
                  onChange={e => setCountrySearch(e.target.value)}
                  autoFocus
                  className="w-full pl-9 pr-3 py-2 bg-surface-container-low border border-outline-variant/30 rounded-xl text-xs text-on-surface focus:outline-none focus:border-primary font-medium"
                />
              </div>

              {/* Countries List */}
              <div className="overflow-y-auto flex-1 space-y-1 pr-1 custom-scrollbar">
                {filteredCountries.length === 0 ? (
                  <p className="text-xs text-on-surface-variant text-center py-6">No countries found</p>
                ) : (
                  filteredCountries.map(c => {
                    const isSelected = c.dialCode === selectedCountry.dialCode && c.name === selectedCountry.name;
                    return (
                      <button
                        key={`${c.iso2}-${c.dialCode}`}
                        type="button"
                        onClick={() => handleCountrySelect(c)}
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-primary/10 text-primary font-bold border border-primary/20'
                            : 'hover:bg-surface-container-low text-on-surface font-medium'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="text-lg leading-none">{c.flag}</span>
                          <span className="truncate max-w-[170px]">{c.name}</span>
                        </div>
                        <span className="font-mono text-xs font-bold text-on-surface-variant">{c.dialCode}</span>
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
