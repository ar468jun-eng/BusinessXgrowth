import { getCountries, getCountryCallingCode, CountryCode } from 'libphonenumber-js';

export interface CountryInfo {
  iso2: CountryCode;
  name: string;
  dialCode: string; // e.g. "+91"
  flag: string; // e.g. "🇮🇳"
}

// Convert ISO 3166-1 alpha-2 country code to flag emoji
export function getFlagEmoji(countryCode: string): string {
  if (!countryCode || countryCode.length !== 2) return '🌐';
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map(char => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

// Get English country display names natively via Intl
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

export function getCountryName(iso2: string): string {
  try {
    return regionNames.of(iso2.toUpperCase()) || iso2;
  } catch (e) {
    return iso2;
  }
}

// Generate complete list of countries supported by libphonenumber-js
export function getAllCountries(): CountryInfo[] {
  const isoList = getCountries();
  const list: CountryInfo[] = [];

  for (const iso of isoList) {
    try {
      const callingCode = getCountryCallingCode(iso);
      const name = getCountryName(iso);
      const flag = getFlagEmoji(iso);
      list.push({
        iso2: iso,
        name,
        dialCode: `+${callingCode}`,
        flag
      });
    } catch (e) {
      // Skip if invalid ISO
    }
  }

  // Sort alphabetically by name, but keep India (+91) at the top as default
  list.sort((a, b) => a.name.localeCompare(b.name));
  
  const indiaIdx = list.findIndex(c => c.iso2 === 'IN');
  if (indiaIdx > -1) {
    const [india] = list.splice(indiaIdx, 1);
    list.unshift(india);
  }

  return list;
}

export const ALL_COUNTRIES = getAllCountries();

export const DEFAULT_COUNTRY: CountryInfo = ALL_COUNTRIES.find(c => c.iso2 === 'IN') || {
  iso2: 'IN',
  name: 'India',
  dialCode: '+91',
  flag: '🇮🇳'
};
