import { parsePhoneNumberFromString, CountryCode } from 'libphonenumber-js';
import { ALL_COUNTRIES, DEFAULT_COUNTRY, CountryInfo, getFlagEmoji } from './countryData';

export interface PhoneData {
  countryName: string;
  countryCode: string; // e.g. "+91"
  mobileNumber: string; // e.g. "9876543210"
  fullPhoneNumber: string; // e.g. "+919876543210"
  isValid: boolean;
  formattedNumber: string; // e.g. "+91 98765 43210"
  errorMessage?: string;
  error?: string;
}

/**
 * Validates and normalizes phone input using libphonenumber-js.
 */
export function validateAndBuildPhone(
  mobileInput: string,
  dialCodeInput: string = '+91',
  countryNameInput: string = 'India'
): PhoneData {
  const trimmedMobile = mobileInput.trim();
  let cleanDialCode = dialCodeInput.trim();
  if (!cleanDialCode.startsWith('+')) {
    cleanDialCode = `+${cleanDialCode}`;
  }

  // Find country info matching dial code or country name
  let matchedCountry = ALL_COUNTRIES.find(
    c => c.dialCode === cleanDialCode && c.name.toLowerCase() === countryNameInput.toLowerCase()
  ) || ALL_COUNTRIES.find(c => c.dialCode === cleanDialCode) || DEFAULT_COUNTRY;

  if (!trimmedMobile) {
    return {
      countryName: matchedCountry.name,
      countryCode: matchedCountry.dialCode,
      mobileNumber: '',
      fullPhoneNumber: '',
      isValid: false,
      formattedNumber: '',
      errorMessage: 'Mobile number is required',
      error: 'Mobile number is required'
    };
  }

  // Extract digits from trimmed mobile
  let digitsOnly = trimmedMobile.replace(/[^\d]/g, '');

  // Handle case where user pasted a full number with dial code (e.g. +919876543210 or 919876543210)
  const dialCodeDigits = matchedCountry.dialCode.replace('+', '');
  if (digitsOnly.startsWith(dialCodeDigits) && digitsOnly.length > 10) {
    digitsOnly = digitsOnly.slice(dialCodeDigits.length);
  }

  // Remove leading zeros if present in national mobile number
  if (digitsOnly.startsWith('0') && digitsOnly.length > 5) {
    digitsOnly = digitsOnly.replace(/^0+/, '');
  }

  // Construct full phone number with country code
  const fullPhoneNumber = `${matchedCountry.dialCode}${digitsOnly}`;

  // Validate using libphonenumber-js with region ISO
  const parsed = parsePhoneNumberFromString(fullPhoneNumber, matchedCountry.iso2 as CountryCode);

  let isValid = false;
  let formattedNumber = fullPhoneNumber;
  let errorMessage = undefined;

  if (parsed && parsed.isValid()) {
    isValid = true;
    formattedNumber = parsed.formatInternational();
  } else if (parsed && parsed.isPossible()) {
    // Possible number length
    isValid = true;
    formattedNumber = parsed.formatInternational();
  } else {
    // If libphonenumber parsing fails, check fallback length (8 to 15 digits)
    if (digitsOnly.length >= 8 && digitsOnly.length <= 15) {
      isValid = true;
      formattedNumber = `${matchedCountry.dialCode} ${digitsOnly}`;
    } else {
      isValid = false;
      errorMessage = `Please enter a valid mobile number for ${matchedCountry.name} (${matchedCountry.dialCode})`;
    }
  }

  return {
    countryName: matchedCountry.name,
    countryCode: matchedCountry.dialCode,
    mobileNumber: digitsOnly,
    fullPhoneNumber,
    isValid,
    formattedNumber,
    errorMessage,
    error: errorMessage
  };
}

/**
 * Format phone for display with country flag emoji
 * e.g. "🇮🇳 +91 9876543210"
 */
export function formatPhoneWithFlag(
  fullPhone?: string,
  countryCode?: string,
  mobile?: string,
  countryName?: string
): string {
  if (!fullPhone && !mobile) return 'N/A';

  const full = fullPhone || `${countryCode || '+91'}${mobile || ''}`;
  const cleanDial = countryCode || '+91';

  const matched = ALL_COUNTRIES.find(c => c.dialCode === cleanDial) || DEFAULT_COUNTRY;
  const flag = matched.flag;

  if (full.startsWith(matched.dialCode)) {
    const national = full.slice(matched.dialCode.length);
    return `${flag} ${matched.dialCode} ${national}`;
  }

  return `${flag} ${full}`;
}

/**
 * Normalize phone or email input for login matching
 */
export function normalizeLoginInput(input: string): { type: 'email' | 'phone'; normalized: string } {
  const trimmed = input.trim();
  if (trimmed.includes('@')) {
    return { type: 'email', normalized: trimmed.toLowerCase() };
  }

  // It's a phone number: remove non-digit/non-plus chars
  let cleaned = trimmed.replace(/[^\d+]/g, '');
  if (!cleaned.startsWith('+')) {
    // If 10 digits without plus, assume +91 or match raw digits
    if (cleaned.length === 10) {
      cleaned = `+91${cleaned}`;
    } else {
      cleaned = `+${cleaned}`;
    }
  }

  return { type: 'phone', normalized: cleaned };
}
