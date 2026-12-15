/**
 * Razorpay Standard Web Checkout Client Integration (Production Only)
 * Handles authenticated order creation, recurring subscription creation, checkout modal,
 * and server-side HMAC-SHA256 + authoritative Razorpay payment verification.
 */

import { getAuthenticatedHeaders } from './supabaseClient';

declare global {
  interface Window {
    Razorpay?: any;
  }
}

export interface RazorpayOrderResponse {
  success: boolean;
  order_id: string;
  id?: string;
  amount: number; // in paise
  currency: string;
  receipt?: string;
  key_id?: string;
  error?: string;
}

export interface RazorpaySubscriptionResponse {
  success: boolean;
  subscription_id: string;
  key_id?: string;
  plan?: {
    name: string;
    amount: number;
    currency: string;
    interval: string;
  };
  error?: string;
}

export interface RazorpaySuccessPayload {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature: string;
}

export interface RazorpayVerifyResponse {
  success: boolean;
  verified?: boolean;
  message?: string;
  order_id?: string;
  subscription_id?: string;
  payment_id?: string;
  subscription?: any;
  error?: string;
}

export interface RazorpayCheckoutOptions {
  amountInPaise?: number;
  currency?: string;
  businessCode?: string;
  businessName?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  notes?: Record<string, string>;
  onSuccess: (result: RazorpayVerifyResponse & RazorpaySuccessPayload) => void;
  onError: (error: string) => void;
  onDismiss?: () => void;
}

export interface RazorpaySubscriptionCheckoutOptions {
  planCode?: string;
  businessCode?: string;
  businessName?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  onSuccess: (result: RazorpayVerifyResponse & RazorpaySuccessPayload) => void;
  onError: (error: string) => void;
  onDismiss?: () => void;
}

/**
 * Ensures Razorpay Checkout script is loaded in DOM
 */
export function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true);
      return;
    }

    const existingScript = document.querySelector('script[src*="checkout.razorpay.com"]');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(true));
      existingScript.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.error('[Razorpay] Failed to load checkout script from Razorpay CDN.');
      resolve(false);
    };
    document.body.appendChild(script);
  });
}

/**
 * Calls backend to create a Razorpay recurring subscription
 */
export async function createRazorpaySubscription(params: {
  plan_code?: string;
  business_code?: string;
}): Promise<RazorpaySubscriptionResponse> {
  const headers = await getAuthenticatedHeaders();

  const response = await fetch('/api/subscriptions/create', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Failed to create subscription with Razorpay.');
  }

  return data;
}

/**
 * Sends payment_id, subscription_id, and signature to backend to verify HMAC-SHA256 signature
 */
export async function verifyRazorpaySubscription(params: {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
  business_code?: string;
}): Promise<RazorpayVerifyResponse> {
  const headers = await getAuthenticatedHeaders();

  const response = await fetch('/api/subscriptions/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Subscription payment verification failed. Invalid signature.');
  }

  return data;
}

/**
 * Fetches verified subscription status from trusted backend
 */
export async function fetchSubscriptionStatus(_businessCode?: string): Promise<any> {
  const headers = await getAuthenticatedHeaders();

  const response = await fetch('/api/subscriptions/status', {
    method: 'GET',
    headers,
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Failed to fetch subscription status.');
  }

  return data;
}

/**
 * Cancels a subscription on the server
 */
export async function cancelRazorpaySubscription(params: {
  cancel_at_cycle_end?: boolean;
  reason?: string;
  business_code?: string;
}): Promise<any> {
  const headers = await getAuthenticatedHeaders();

  const response = await fetch('/api/subscriptions/cancel', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Failed to cancel subscription.');
  }

  return data;
}

/**
 * Creates a production Razorpay order via authenticated backend
 */
export async function createRazorpayOrder(params: {
  amount?: number;
  currency?: string;
  receipt?: string;
  businessCode?: string;
  customerEmail?: string;
  customerPhone?: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderResponse> {
  const headers = await getAuthenticatedHeaders();
  const response = await fetch('/api/create-order', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Failed to create payment order.');
  }
  return data;
}

/**
 * Verifies a production Razorpay order payment on the backend
 */
export async function verifyRazorpayPayment(params: {
  order_id: string;
  payment_id: string;
  signature: string;
  businessCode?: string;
}): Promise<RazorpayVerifyResponse> {
  const headers = await getAuthenticatedHeaders();
  const response = await fetch('/api/verify-payment', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Payment verification failed.');
  }
  return data;
}

/**
 * Full Razorpay Production Order Checkout Flow:
 * 1. Loads Razorpay SDK
 * 2. Calls authenticated backend `/api/create-order`
 * 3. Validates LIVE production key_id (`rzp_live_...`)
 * 4. Opens Razorpay checkout modal with server-returned `order_id`
 * 5. Verifies signature & authoritative payment status on backend (`/api/verify-payment`)
 */
export async function launchRazorpayCheckout(opts: RazorpayCheckoutOptions): Promise<void> {
  const isLoaded = await loadRazorpayScript();
  if (!isLoaded || !window.Razorpay) {
    opts.onError('Razorpay SDK could not be loaded. Please check your internet connection.');
    return;
  }

  let orderData: RazorpayOrderResponse;
  try {
    orderData = await createRazorpayOrder({
      amount: opts.amountInPaise,
      currency: opts.currency || 'INR',
      businessCode: opts.businessCode,
      customerEmail: opts.customerEmail,
      customerPhone: opts.customerPhone,
      notes: opts.notes,
    });
  } catch (err: any) {
    opts.onError(err.message || 'Could not initiate payment order.');
    return;
  }

  const keyId = orderData.key_id || (import.meta as any).env?.VITE_RAZORPAY_KEY_ID || '';
  if (!keyId || !keyId.startsWith('rzp_live_')) {
    opts.onError('Razorpay LIVE production credentials (rzp_live_...) are not configured. Payment processing is unavailable.');
    return;
  }

  const rzpOptions = {
    key: keyId,
    amount: orderData.amount,
    currency: orderData.currency || 'INR',
    order_id: orderData.order_id,
    name: 'Business & Wages',
    description: `Workspace Subscription Renewal (${opts.businessName || opts.businessCode || 'Workspace'})`,
    prefill: {
      name: opts.customerName || '',
      email: opts.customerEmail || '',
      contact: opts.customerPhone || '',
    },
    theme: {
      color: '#2563eb',
    },
    modal: {
      ondismiss: () => {
        if (opts.onDismiss) {
          opts.onDismiss();
        }
      },
    },
    handler: async (response: RazorpaySuccessPayload) => {
      try {
        const verification = await verifyRazorpayPayment({
          order_id: response.razorpay_order_id || orderData.order_id,
          payment_id: response.razorpay_payment_id,
          signature: response.razorpay_signature,
          businessCode: opts.businessCode,
        });

        opts.onSuccess({
          ...verification,
          ...response,
        });
      } catch (verifyErr: any) {
        opts.onError(verifyErr.message || 'Payment verification failed.');
      }
    },
  };

  const razorpayInstance = new window.Razorpay(rzpOptions);

  razorpayInstance.on('payment.failed', (failedResponse: any) => {
    const reason =
      failedResponse.error?.description ||
      failedResponse.error?.reason ||
      'Payment failed at Razorpay gateway.';
    opts.onError(reason);
  });

  razorpayInstance.open();
}

export async function launchRazorpaySubscriptionCheckout(opts: RazorpaySubscriptionCheckoutOptions): Promise<void> {
  const isLoaded = await loadRazorpayScript();
  if (!isLoaded || !window.Razorpay) {
    opts.onError('Razorpay SDK could not be loaded. Please check your internet connection.');
    return;
  }

  let subData: RazorpaySubscriptionResponse;
  try {
    subData = await createRazorpaySubscription({
      plan_code: opts.planCode || 'monthly_standard_in',
      business_code: opts.businessCode,
    });
  } catch (err: any) {
    opts.onError(err.message || 'Could not initiate subscription.');
    return;
  }

  const keyId = subData.key_id || (import.meta as any).env?.VITE_RAZORPAY_KEY_ID || '';
  if (!keyId || !keyId.startsWith('rzp_live_')) {
    opts.onError('Razorpay LIVE production credentials (rzp_live_...) are not configured. Payment processing is unavailable.');
    return;
  }

  const rzpOptions = {
    key: keyId,
    subscription_id: subData.subscription_id,
    name: 'Business & Wages',
    description: `Monthly Recurring Subscription (${subData.plan?.name || 'Standard Plan'})`,
    prefill: {
      name: opts.customerName || '',
      email: opts.customerEmail || '',
      contact: opts.customerPhone || '',
    },
    theme: {
      color: '#2563eb',
    },
    modal: {
      ondismiss: () => {
        if (opts.onDismiss) {
          opts.onDismiss();
        }
      },
    },
    handler: async (response: RazorpaySuccessPayload) => {
      try {
        const verification = await verifyRazorpaySubscription({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_subscription_id: response.razorpay_subscription_id || subData.subscription_id,
          razorpay_signature: response.razorpay_signature,
          business_code: opts.businessCode,
        });

        opts.onSuccess({
          ...verification,
          ...response,
        });
      } catch (verifyErr: any) {
        opts.onError(verifyErr.message || 'Payment signature verification failed.');
      }
    },
  };

  const razorpayInstance = new window.Razorpay(rzpOptions);

  razorpayInstance.on('payment.failed', (failedResponse: any) => {
    const reason =
      failedResponse.error?.description ||
      failedResponse.error?.reason ||
      'Subscription payment failed at Razorpay gateway.';
    opts.onError(reason);
  });

  razorpayInstance.open();
}
