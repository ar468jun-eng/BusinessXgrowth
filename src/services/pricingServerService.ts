import express from 'express';

/**
 * Authoritative Software Subscription Pricing (Server-Side)
 * - Currency: USD ONLY (strictly no automatic INR/USD switching)
 * - Price: $19.99 USD per business per month
 * - Trial: 7-day free trial for new eligible business accounts
 * - Employee wage/payroll currency settings are completely independent and untouched.
 */
export interface ServerPricingResult {
  country: string;
  countryName: string;
  amount: number;
  currency: 'USD';
  formattedPrice: string;
  period: string;
  displayLabel: string;
  trialDays: number;
  isOneTime: true;
}

class PricingServerService {
  public async detectCountry(req: express.Request): Promise<{ country: string; countryName: string }> {
    const headerCountry =
      (req.headers['cf-ipcountry'] as string) ||
      (req.headers['x-country-code'] as string) ||
      (req.headers['x-appengine-country'] as string) ||
      (req.headers['x-geo-country'] as string);

    if (headerCountry && headerCountry.trim().length === 2) {
      const code = headerCountry.trim().toUpperCase();
      return {
        country: code,
        countryName: code === 'US' ? 'United States' : code === 'IN' ? 'India' : code === 'GB' ? 'United Kingdom' : code,
      };
    }

    return { country: 'US', countryName: 'United States' };
  }

  /**
   * Authoritative software subscription pricing: ALWAYS $19.99 USD / month.
   * Never switches to INR or any other currency based on region.
   */
  public getPricing(countryCode?: string, countryName?: string): ServerPricingResult {
    const code = (countryCode || 'US').trim().toUpperCase();
    return {
      country: code || 'US',
      countryName: countryName || (code === 'US' ? 'United States' : 'International'),
      amount: 19.99,
      currency: 'USD',
      formattedPrice: '$19.99',
      period: 'month',
      displayLabel: '$19.99 USD / month',
      trialDays: 7,
      isOneTime: true,
    };
  }
}

export const pricingServerService = new PricingServerService();
export default pricingServerService;
