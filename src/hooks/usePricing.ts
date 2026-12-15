import { useState, useEffect, useCallback } from 'react';
import { PricingPlan, detectPricing } from '../services/pricingService';

export interface UsePricingResult {
  pricing: PricingPlan | null;
  loading: boolean;
  error: string | null;
  retry: () => Promise<void>;
}

export function usePricing(): UsePricingResult {
  const [pricing, setPricing] = useState<PricingPlan | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPricing = useCallback(async (refresh: boolean = false) => {
    setLoading(true);
    setError(null);
    try {
      const result = await detectPricing(refresh);
      setPricing(result);
    } catch (err: any) {
      setError(err?.message || 'Unable to determine regional pricing.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPricing(false);
  }, [fetchPricing]);

  const retry = useCallback(async () => {
    await fetchPricing(true);
  }, [fetchPricing]);

  return { pricing, loading, error, retry };
}

export default usePricing;
