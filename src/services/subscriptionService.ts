import { getLocalData, setLocalData, getAuthenticatedHeaders } from './supabaseClient';

export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'payment_required'
  | 'pending_verification'
  | 'past_due'
  | 'suspended'
  | 'cancelled'
  | 'expired';

export interface WiseCustomerInstructions {
  configured: boolean;
  currency: 'USD';
  beneficiaryName: string;
  bankName: string;
  bankAddress: string;
  accountType: string;
  routingNumber: string;
  accountNumber: string;
  swiftBic: string;
  referenceInstructions: string;
}

export interface SubscriptionInvoice {
  id: string;
  invoiceNumber: string;
  paymentReference: string;
  subscriptionId: string;
  businessCode: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  amount: number;
  currency: 'USD';
  status: 'open' | 'pending_verification' | 'paid' | 'rejected' | 'overdue' | 'void';
  dueDate: string;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SubscriptionPayment {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  subscriptionId: string;
  businessCode: string;
  businessName: string;
  amount: number;
  currency: 'USD';
  paymentMethod: 'wise_usd_bank_transfer';
  paymentReference: string;
  senderName: string | null;
  transferDate: string | null;
  proofUrl: string | null;
  proofNote: string | null;
  status: 'pending_verification' | 'approved' | 'rejected';
  submittedBy: string;
  submittedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export const WISE_HOSTED_PAYMENT_URL = 'https://wise.com/pay/r/ATCotBV4tLzGhek';

export interface WisePaymentRecord {
  id: string;
  userId: string;
  customerEmail: string;
  businessCode: string;
  businessName: string;
  subscriptionId: string | null;
  paymentReference: string;
  amount: number;
  currency: 'USD';
  paymentMethod: 'wise_payment_link';
  wisePaymentUrl: string;
  paymentStatus: 'pending' | 'approved' | 'rejected';
  customerSubmittedReference: string | null;
  customerSubmittedAt: string | null;
  customerNote: string | null;
  adminVerifiedBy: string | null;
  adminVerifiedByEmail?: string | null;
  adminVerifiedAt: string | null;
  adminRejectionReason?: string | null;
  adminReviewNote: string | null;
  servicePeriodStart: string | null;
  servicePeriodEnd: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionDetails {
  id?: string;
  businessCode: string;
  businessName?: string;
  ownerEmail?: string;
  status: SubscriptionStatus;
  planName: string;
  monthlyPriceUsd: number;
  currency: 'USD';
  trialUsed: boolean;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  trialDaysRemaining: number;
  trialElapsedDays: number;
  isTrialActive: boolean;
  isAccessAllowed: boolean;
  requiresPayment: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  nextChargeAt?: string | null;
  nextBillingAt: string | null;
  lastPaymentId?: string | null;
  lastPaymentAt: string | null;
  lastPaymentMethod?: string | null;
  // Backwards-compatible computed convenience properties
  startDate?: string;
  expiresAt: string;
  daysRemaining: number;
}

export interface BusinessSubscriptionBundle {
  subscription: SubscriptionDetails;
  openInvoice: SubscriptionInvoice | null;
  invoices: SubscriptionInvoice[];
  payments: SubscriptionPayment[];
  wisePaymentRecords: WisePaymentRecord[];
  wisePaymentUrl: string;
  wiseInstructions: WiseCustomerInstructions;
}

const SUBSCRIPTIONS_CACHE_KEY = 'bw_usd_subscriptions_cache_v3';

function normalizeSubscription(raw: any, businessCode: string): SubscriptionDetails {
  const status = (raw?.status || 'payment_required') as SubscriptionStatus;
  const expiresAt =
    raw?.currentPeriodEnd ||
    raw?.trialEndsAt ||
    raw?.nextBillingAt ||
    raw?.expiresAt ||
    new Date().toISOString();

  const daysRemaining =
    status === 'trialing'
      ? Number(raw?.trialDaysRemaining ?? 0)
      : status === 'active' && raw?.currentPeriodEnd
        ? Math.max(0, Math.ceil((new Date(raw.currentPeriodEnd).getTime() - Date.now()) / 86400000))
        : 0;

  return {
    id: raw?.id,
    businessCode: (raw?.businessCode || businessCode || '').toUpperCase(),
    businessName: raw?.businessName || businessCode,
    ownerEmail: raw?.ownerEmail || '',
    status,
    planName: raw?.planName || 'Business & Wages Monthly',
    monthlyPriceUsd: 19.99,
    currency: 'USD',
    trialUsed: Boolean(raw?.trialUsed ?? true),
    trialStartedAt: raw?.trialStartedAt || null,
    trialEndsAt: raw?.trialEndsAt || null,
    trialDaysRemaining: Number(raw?.trialDaysRemaining ?? 0),
    trialElapsedDays: Number(raw?.trialElapsedDays ?? 0),
    isTrialActive: Boolean(raw?.isTrialActive),
    isAccessAllowed: Boolean(raw?.isAccessAllowed),
    requiresPayment: Boolean(raw?.requiresPayment),
    currentPeriodStart: raw?.currentPeriodStart || null,
    currentPeriodEnd: raw?.currentPeriodEnd || null,
    nextChargeAt: raw?.nextChargeAt || raw?.nextBillingAt || null,
    nextBillingAt: raw?.nextChargeAt || raw?.nextBillingAt || null,
    lastPaymentId: raw?.lastPaymentId || null,
    lastPaymentAt: raw?.lastPaymentAt || null,
    lastPaymentMethod: raw?.lastPaymentMethod || null,
    startDate: raw?.currentPeriodStart || raw?.trialStartedAt || raw?.createdAt,
    expiresAt,
    daysRemaining,
  };
}

function getAuthHeaders(): Record<string, string> {
  return getAuthenticatedHeaders({
    Accept: 'application/json',
    'Content-Type': 'application/json',
  });
}

export const subscriptionService = {
  /**
   * Starts the one-time 7-day free trial upon new business registration completion.
   * No payment details required.
   */
  async startTrialForNewBusiness(
    businessCode: string,
    businessName?: string,
    ownerEmail?: string
  ): Promise<{ granted: boolean; subscription?: SubscriptionDetails; reason?: string }> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    if (!cleanCode) return { granted: false, reason: 'MISSING_BUSINESS_CODE' };

    try {
      const res = await fetch('/api/business/subscription/start-trial', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          businessCode: cleanCode,
          businessName: businessName || cleanCode,
          ownerEmail: ownerEmail || '',
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success && data.subscription) {
        const normalized = normalizeSubscription(data.subscription, cleanCode);
        const cache = getLocalData<Record<string, SubscriptionDetails>>(SUBSCRIPTIONS_CACHE_KEY, {});
        cache[cleanCode] = normalized;
        setLocalData(SUBSCRIPTIONS_CACHE_KEY, cache);
        return { granted: Boolean(data.granted), subscription: normalized, reason: data.reason || undefined };
      }
      return { granted: false, reason: data?.error || 'FAILED' };
    } catch {
      return { granted: false, reason: 'NETWORK_OFFLINE' };
    }
  },

  /**
   * Fetches complete USD subscription bundle (subscription + invoices + Wise instructions + payment history).
   */
  async getSubscriptionBundle(businessCode: string): Promise<BusinessSubscriptionBundle> {
    const cleanCode = (businessCode || 'DEFAULT').toUpperCase().trim();

    try {
      const res = await fetch(`/api/business/subscription/${encodeURIComponent(cleanCode)}`, {
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.subscription) {
          const normalized = normalizeSubscription(data.subscription, cleanCode);
          const cache = getLocalData<Record<string, SubscriptionDetails>>(SUBSCRIPTIONS_CACHE_KEY, {});
          cache[cleanCode] = normalized;
          setLocalData(SUBSCRIPTIONS_CACHE_KEY, cache);

          return {
            subscription: normalized,
            openInvoice: data.openInvoice || null,
            invoices: Array.isArray(data.invoices) ? data.invoices : [],
            payments: Array.isArray(data.payments) ? data.payments : [],
            wisePaymentRecords: Array.isArray(data.wisePaymentRecords) ? data.wisePaymentRecords : [],
            wisePaymentUrl: data.wisePaymentUrl || WISE_HOSTED_PAYMENT_URL,
            wiseInstructions: data.wiseInstructions || {
              configured: false,
              currency: 'USD',
              beneficiaryName: '',
              bankName: '',
              bankAddress: '',
              accountType: '',
              routingNumber: '',
              accountNumber: '',
              swiftBic: '',
              referenceInstructions: '',
            },
          };
        }
      }
    } catch {
      // Offline fallback to cached subscription read-only view
    }

    const cache = getLocalData<Record<string, SubscriptionDetails>>(SUBSCRIPTIONS_CACHE_KEY, {});
    const cached = cache[cleanCode] || normalizeSubscription({ businessCode: cleanCode, status: 'payment_required' }, cleanCode);

    return {
      subscription: cached,
      openInvoice: null,
      invoices: [],
      payments: [],
      wisePaymentRecords: [],
      wisePaymentUrl: WISE_HOSTED_PAYMENT_URL,
      wiseInstructions: {
        configured: false,
        currency: 'USD',
        beneficiaryName: '',
        bankName: '',
        bankAddress: '',
        accountType: '',
        routingNumber: '',
        accountNumber: '',
        swiftBic: '',
        referenceInstructions: 'Sign in while online to view Wise USD bank transfer instructions.',
      },
    };
  },

  /**
   * Convenience getter returning only SubscriptionDetails (used by AdminDashboard & Settings).
   */
  async getSubscription(businessCode: string): Promise<SubscriptionDetails> {
    const bundle = await this.getSubscriptionBundle(businessCode);
    return bundle.subscription;
  },

  async generateInvoice(businessCode: string): Promise<{
    success: boolean;
    invoice?: SubscriptionInvoice;
    wiseInstructions?: WiseCustomerInstructions;
    error?: string;
  }> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    try {
      const res = await fetch(`/api/business/subscription/${encodeURIComponent(cleanCode)}/invoice`, {
        method: 'POST',
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        return {
          success: true,
          invoice: data.invoice,
          wiseInstructions: data.wiseInstructions,
        };
      }
      return { success: false, error: data?.error || 'Could not generate invoice.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error generating invoice.' };
    }
  },

  async submitWisePaymentProof(
    businessCode: string,
    payload: {
      invoiceId?: string;
      paymentReference: string;
      senderName?: string;
      transferDate?: string;
      proofUrl?: string;
      proofNote?: string;
    }
  ): Promise<{
    success: boolean;
    message?: string;
    payment?: SubscriptionPayment;
    invoice?: SubscriptionInvoice;
    subscription?: SubscriptionDetails;
    error?: string;
  }> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    try {
      const res = await fetch(`/api/business/subscription/${encodeURIComponent(cleanCode)}/payments`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        return {
          success: true,
          message: data.message,
          payment: data.payment,
          invoice: data.invoice,
          subscription: data.subscription ? normalizeSubscription(data.subscription, cleanCode) : undefined,
        };
      }
      return { success: false, error: data?.error || 'Failed to submit payment proof.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error submitting payment proof.' };
    }
  },

  /**
   * Initiates a tracked Pay with Wise ($19.99 USD / 30-day advance payment) attempt.
   * Generates a unique server-side payment reference with initial status = pending.
   */
  async initiateWisePayment(businessCode: string): Promise<{
    success: boolean;
    message?: string;
    record?: WisePaymentRecord;
    subscription?: SubscriptionDetails;
    wisePaymentUrl?: string;
    error?: string;
  }> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    try {
      const res = await fetch('/api/wise-payments/initiate', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ businessCode: cleanCode }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        return {
          success: true,
          message: data.message,
          record: data.record,
          subscription: data.subscription ? normalizeSubscription(data.subscription, cleanCode) : undefined,
          wisePaymentUrl: data.wisePaymentUrl || WISE_HOSTED_PAYMENT_URL,
        };
      }
      return { success: false, error: data?.error || 'Failed to initiate Wise payment.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error initiating Wise payment.' };
    }
  },

  /**
   * Submits customer's Wise payment confirmation/transaction reference for manual Super Admin verification.
   */
  async submitWiseReference(
    businessCode: string,
    payload: {
      recordId?: string;
      customerSubmittedReference: string;
      customerNote?: string;
    }
  ): Promise<{
    success: boolean;
    message?: string;
    record?: WisePaymentRecord;
    subscription?: SubscriptionDetails;
    error?: string;
  }> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    const endpoint = payload.recordId
      ? `/api/wise-payments/${encodeURIComponent(payload.recordId)}/submit-reference`
      : '/api/wise-payments/submit-reference';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          businessCode: cleanCode,
          customerSubmittedReference: payload.customerSubmittedReference,
          customerNote: payload.customerNote,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        return {
          success: true,
          message: data.message,
          record: data.record,
          subscription: data.subscription ? normalizeSubscription(data.subscription, cleanCode) : undefined,
        };
      }
      return { success: false, error: data?.error || 'Failed to submit Wise payment reference.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error submitting Wise payment reference.' };
    }
  },
};

export default subscriptionService;
