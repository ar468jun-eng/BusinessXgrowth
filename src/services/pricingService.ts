/**
 * Authoritative Client Pricing Service for Business & Wages Software Subscriptions
 * - Currency: USD ONLY
 * - Price: $19.99 USD per business per month
 * - Free Trial: 7 days for new eligible business accounts (no payment details required)
 * - No automatic INR/USD switching (employee wage currency settings remain completely independent)
 */

export interface PricingPlan {
  country: string;
  countryName: string;
  amount: number;
  currency: 'USD';
  currencySymbol: '$';
  formattedPrice: string;
  period: string;
  displayLabel: string;
  trialDays: number;
  isOneTime: true;
}

export const USD_SUBSCRIPTION_PRICING: PricingPlan = {
  country: 'US',
  countryName: 'United States',
  amount: 19.99,
  currency: 'USD',
  currencySymbol: '$',
  formattedPrice: '$19.99',
  period: 'month',
  displayLabel: '$19.99 USD / month',
  trialDays: 7,
  isOneTime: true,
};

/**
 * Software subscription price is ALWAYS $19.99 USD / month regardless of location.
 */
export function resolvePricingForCountry(countryCode?: string, countryName?: string): PricingPlan {
  const code = (countryCode || 'US').trim().toUpperCase();
  return {
    ...USD_SUBSCRIPTION_PRICING,
    country: code || 'US',
    countryName: countryName || (code === 'US' ? 'United States' : 'International'),
  };
}

const PRICING_CACHE_KEY = 'bw_detected_pricing_usd_v3';

export async function detectPricing(forceRefresh: boolean = false): Promise<PricingPlan> {
  if (!forceRefresh && typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const cached = window.sessionStorage.getItem(PRICING_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && parsed.amount === 19.99 && parsed.currency === 'USD') {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  try {
    const res = await fetch('/api/pricing/detect', {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.success) {
        const resolved = resolvePricingForCountry(data.country, data.countryName);
        if (typeof window !== 'undefined' && window.sessionStorage) {
          try {
            window.sessionStorage.setItem(PRICING_CACHE_KEY, JSON.stringify(resolved));
          } catch {
            // ignore quota errors
          }
        }
        return resolved;
      }
    }
  } catch {
    // fallback directly to canonical USD subscription pricing
  }

  return { ...USD_SUBSCRIPTION_PRICING };
}
