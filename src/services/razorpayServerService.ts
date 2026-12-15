import Razorpay from 'razorpay';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request } from 'express';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import pricingServerService from './pricingServerService';

export interface RazorpayConfigState {
  enabled: boolean;
  environment: 'LIVE';
  liveKeyId: string;
  liveKeySecret: string;
  liveWebhookSecret: string;
  lastVerifiedAt?: string;
  lastVerificationStatus?: 'SUCCESS' | 'FAILED' | 'PENDING';
  lastVerificationError?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface RazorpayPublicConfig {
  enabled: boolean;
  environment: 'LIVE';
  isLive: boolean;
  isConfigured: boolean;
  activeKeyId: string;
  liveKeyId: string;
  liveKeyIdMasked: string;
  hasLiveKeySecret: boolean;
  hasLiveWebhookSecret: boolean;
  webhookEndpoint: string;
  lastVerifiedAt?: string;
  lastVerificationStatus?: 'SUCCESS' | 'FAILED' | 'PENDING';
  lastVerificationError?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface RazorpayOrderRecord {
  orderId: string;
  paymentId?: string;
  userId?: string;
  businessCode: string;
  amount: number; // in paise
  amountInRupees: number;
  currency: 'INR';
  environment: 'LIVE';
  status: 'CREATED' | 'PAID' | 'FAILED' | 'EXPIRED';
  receipt?: string;
  customerEmail?: string;
  customerPhone?: string;
  notes?: Record<string, string>;
  createdAt: string;
  paidAt?: string;
  failedAt?: string;
  paymentDetails?: {
    method?: string;
    email?: string;
    contact?: string;
    fee?: number;
    tax?: number;
    razorpayStatus?: string;
  };
}

export interface CreateOrderParams {
  amount?: number; // optional in paise; derived from authoritative server pricing if omitted
  currency?: string;
  receipt?: string;
  userId?: string;
  businessCode?: string;
  customerEmail?: string;
  customerPhone?: string;
  countryCode?: string;
  notes?: Record<string, string>;
}

export interface VerifyPaymentParams {
  order_id: string;
  payment_id: string;
  signature: string;
  businessCode?: string;
  userId?: string;
  isSuperAdmin?: boolean;
}

export interface BillingPlanRecord {
  id: string;
  planCode: string;
  name: string;
  description: string;
  razorpayPlanId: string;
  amount: number; // in rupees
  amountInPaise: number;
  currency: string;
  billingInterval: 'monthly' | 'yearly';
  intervalCount: number;
  isActive: boolean;
}

export interface UserSubscriptionRecord {
  id: string;
  userId: string;
  customerEmail: string;
  businessCode: string;
  planId: string;
  planCode: string;
  planName: string;
  amount: number;
  amountInPaise: number;
  currency: string;
  razorpaySubscriptionId: string;
  razorpayCustomerId?: string;
  status: 'created' | 'authenticated' | 'active' | 'pending' | 'halted' | 'cancelled' | 'completed' | 'expired' | 'paused';
  currentCycleStart?: string;
  currentCycleEnd?: string;
  nextBillingAt?: string;
  totalCycles: number;
  cyclesCompleted: number;
  cancelAtCycleEnd: boolean;
  cancelledAt?: string;
  cancellationReason?: string;
  lastPaymentId?: string;
  lastPaymentAmount?: number;
  lastPaymentAt?: string;
  lastWebhookEventId?: string;
  lastWebhookAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPaymentRecord {
  id: string;
  userSubscriptionId: string;
  userId: string;
  razorpayPaymentId: string;
  razorpayOrderId?: string;
  razorpaySignature?: string;
  amount: number;
  amountInPaise: number;
  currency: string;
  status: 'captured' | 'failed' | 'refunded' | 'pending';
  cycleNumber: number;
  invoiceId?: string;
  paymentMethod?: string;
  errorCode?: string;
  errorDescription?: string;
  paidAt?: string;
  createdAt: string;
}

const ORDERS_FILE_PATH = path.join(process.cwd(), '.razorpay_orders.json');
const MASTER_CONFIG_FILE = path.join(process.cwd(), '.system_master_config.json');
const SUBSCRIPTIONS_FILE_PATH = path.join(process.cwd(), '.user_subscriptions.json');
const PAYMENTS_FILE_PATH = path.join(process.cwd(), '.subscription_payments.json');

class RazorpayServerService {
  private config: RazorpayConfigState;
  private ordersMap: Map<string, RazorpayOrderRecord> = new Map();
  private processedWebhookEvents = new Set<string>();
  private processedPaymentIds = new Set<string>();
  private userSubscriptionsMap: Map<string, UserSubscriptionRecord> = new Map();
  private subscriptionPaymentsMap: Map<string, SubscriptionPaymentRecord> = new Map();

  private billingPlans: BillingPlanRecord[] = [
    {
      id: 'b6f4a8e0-1c2d-4e5f-9a0b-1c2d3e4f5a6b',
      planCode: 'monthly_standard_in',
      name: 'Standard Business Monthly (India)',
      description: 'Full access to attendance tracking, automated payroll, geofencing, and employee management.',
      razorpayPlanId: process.env.RAZORPAY_PLAN_ID_IN || 'plan_monthly_in_99',
      amount: 99,
      amountInPaise: 9900,
      currency: 'INR',
      billingInterval: 'monthly',
      intervalCount: 1,
      isActive: true,
    },
    {
      id: 'c7d5b9f1-2d3e-5f6a-0b1c-2d3e4f5a6b7c',
      planCode: 'monthly_standard_global',
      name: 'Standard Business Monthly (International)',
      description: 'International tier with full workforce management features and multi-device access.',
      razorpayPlanId: process.env.RAZORPAY_PLAN_ID_GLOBAL || 'plan_monthly_global_999',
      amount: 999,
      amountInPaise: 99900,
      currency: 'INR',
      billingInterval: 'monthly',
      intervalCount: 1,
      isActive: true,
    },
  ];

  constructor() {
    this.config = this.loadConfig();
    this.loadOrdersFromDisk();
    this.loadSubscriptionsFromDisk();
  }

  private getSupabaseAdmin(): SupabaseClient | null {
    const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
    if (!url || !key) return null;
    try {
      return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    } catch {
      return null;
    }
  }

  private isValidLiveKeyId(keyId?: string): boolean {
    return Boolean(keyId && keyId.trim().startsWith('rzp_live_'));
  }

  private loadConfig(): RazorpayConfigState {
    const envLiveKeyId = (process.env.RAZORPAY_LIVE_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
    const envLiveSecret = (process.env.RAZORPAY_LIVE_KEY_SECRET || process.env.RAZORPAY_KEY_SECRET || '').trim();
    const envLiveWebhook = (process.env.RAZORPAY_LIVE_WEBHOOK_SECRET || process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

    let state: RazorpayConfigState = {
      enabled: true,
      environment: 'LIVE',
      liveKeyId: this.isValidLiveKeyId(envLiveKeyId) ? envLiveKeyId : '',
      liveKeySecret: this.isValidLiveKeyId(envLiveKeyId) ? envLiveSecret : '',
      liveWebhookSecret: envLiveWebhook,
      updatedAt: new Date().toISOString(),
      updatedBy: 'SYSTEM_BOOTSTRAP',
    };

    try {
      if (fs.existsSync(MASTER_CONFIG_FILE)) {
        const raw = fs.readFileSync(MASTER_CONFIG_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed?.razorpay) {
          const savedLiveKeyId = (parsed.razorpay.liveKeyId || '').trim();
          const savedLiveSecret = (parsed.razorpay.liveKeySecret || '').trim();
          const savedLiveWebhook = (parsed.razorpay.liveWebhookSecret || '').trim();
          state = {
            ...state,
            enabled: typeof parsed.razorpay.enabled === 'boolean' ? parsed.razorpay.enabled : true,
            environment: 'LIVE',
            liveKeyId: this.isValidLiveKeyId(savedLiveKeyId) ? savedLiveKeyId : state.liveKeyId,
            liveKeySecret: savedLiveSecret || state.liveKeySecret,
            liveWebhookSecret: savedLiveWebhook || state.liveWebhookSecret,
            lastVerifiedAt: parsed.razorpay.lastVerifiedAt,
            lastVerificationStatus: parsed.razorpay.lastVerificationStatus,
            lastVerificationError: parsed.razorpay.lastVerificationError,
            updatedAt: parsed.razorpay.updatedAt || state.updatedAt,
            updatedBy: parsed.razorpay.updatedBy || state.updatedBy,
          };
        }
      }
    } catch (err) {
      console.warn('[RazorpayServerService] Error reading config file:', err);
    }

    return state;
  }

  public saveConfig(): void {
    try {
      let masterData: any = {};
      if (fs.existsSync(MASTER_CONFIG_FILE)) {
        try {
          masterData = JSON.parse(fs.readFileSync(MASTER_CONFIG_FILE, 'utf-8')) || {};
        } catch {}
      }
      masterData.razorpay = this.config;
      fs.writeFileSync(MASTER_CONFIG_FILE, JSON.stringify(masterData, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[RazorpayServerService] Failed to save config to disk:', err);
    }
  }

  private loadOrdersFromDisk(): void {
    try {
      if (fs.existsSync(ORDERS_FILE_PATH)) {
        const raw = fs.readFileSync(ORDERS_FILE_PATH, 'utf-8');
        const list: RazorpayOrderRecord[] = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const ord of list) {
            if (ord && ord.orderId) {
              this.ordersMap.set(ord.orderId, { ...ord, environment: 'LIVE' });
              if (ord.status === 'PAID' && ord.paymentId) {
                this.processedPaymentIds.add(ord.paymentId);
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn('[RazorpayServerService] Could not read orders from disk:', err);
    }
  }

  private saveOrdersToDisk(): void {
    try {
      const arr = Array.from(this.ordersMap.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      fs.writeFileSync(ORDERS_FILE_PATH, JSON.stringify(arr, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[RazorpayServerService] Failed to save orders to disk:', err);
    }
  }

  private async persistOrderToSupabase(order: RazorpayOrderRecord): Promise<void> {
    const sb = this.getSupabaseAdmin();
    if (!sb) return;
    try {
      await sb.from('payment_orders').upsert(
        {
          order_id: order.orderId,
          business_code: order.businessCode,
          amount: order.amount,
          amount_in_rupees: order.amountInRupees,
          currency: order.currency,
          environment: 'LIVE',
          status: order.status,
          receipt: order.receipt || null,
          customer_email: order.customerEmail || null,
          customer_phone: order.customerPhone || null,
          notes: {
            ...(order.notes || {}),
            userId: order.userId || '',
            paymentId: order.paymentId || '',
          },
          updated_at: new Date().toISOString(),
          paid_at: order.paidAt || null,
        },
        { onConflict: 'order_id' }
      );
    } catch (err) {
      console.warn('[RazorpayServerService] Failed to sync order with Supabase payment_orders:', err);
    }
  }

  private async loadOrderFromSupabase(orderId: string): Promise<RazorpayOrderRecord | null> {
    const sb = this.getSupabaseAdmin();
    if (!sb) return null;
    try {
      const { data, error } = await sb
        .from('payment_orders')
        .select('*')
        .eq('order_id', orderId)
        .maybeSingle();
      if (error || !data) return null;
      const record: RazorpayOrderRecord = {
        orderId: data.order_id,
        paymentId: data.notes?.paymentId || undefined,
        userId: data.notes?.userId || undefined,
        businessCode: data.business_code || 'DEFAULT',
        amount: Number(data.amount),
        amountInRupees: Number(data.amount_in_rupees),
        currency: 'INR',
        environment: 'LIVE',
        status: data.status,
        receipt: data.receipt || undefined,
        customerEmail: data.customer_email || undefined,
        customerPhone: data.customer_phone || undefined,
        notes: data.notes || {},
        createdAt: data.created_at || new Date().toISOString(),
        paidAt: data.paid_at || undefined,
      };
      this.ordersMap.set(orderId, record);
      return record;
    } catch {
      return null;
    }
  }

  private async recordPaymentVerificationInSupabase(params: {
    orderId: string;
    paymentId: string;
    signature: string;
    status: 'VERIFIED' | 'FAILED';
    errorMessage?: string;
  }): Promise<void> {
    const sb = this.getSupabaseAdmin();
    if (!sb) return;
    try {
      await sb.from('payment_verifications').upsert(
        {
          order_id: params.orderId,
          payment_id: params.paymentId,
          signature: params.signature,
          status: params.status,
          verified_at: new Date().toISOString(),
          verified_by: 'SERVER_PRODUCTION',
          error_message: params.errorMessage || null,
        },
        { onConflict: 'payment_id' }
      );
    } catch (err) {
      console.warn('[RazorpayServerService] Failed to record verification in Supabase:', err);
    }
  }

  /**
   * Returns active LIVE production credentials only. Never falls back to test keys.
   */
  public getActiveCredentials(): {
    keyId: string;
    keySecret: string;
    webhookSecret: string;
    environment: 'LIVE';
    enabled: boolean;
    isConfigured: boolean;
  } {
    const isConfigured = Boolean(
      this.isValidLiveKeyId(this.config.liveKeyId) &&
        this.config.liveKeySecret &&
        this.config.liveKeySecret.length >= 10
    );
    return {
      keyId: isConfigured ? this.config.liveKeyId : '',
      keySecret: isConfigured ? this.config.liveKeySecret : '',
      webhookSecret: this.config.liveWebhookSecret,
      environment: 'LIVE',
      enabled: this.config.enabled && isConfigured,
      isConfigured,
    };
  }

  private maskKeyId(val: string): string {
    if (!val || val.length < 8) return val || '';
    return val.slice(0, 8) + '••••••••' + val.slice(-4);
  }

  public getPublicConfig(): RazorpayPublicConfig {
    const active = this.getActiveCredentials();
    return {
      enabled: this.config.enabled,
      environment: 'LIVE',
      isLive: true,
      isConfigured: active.isConfigured,
      activeKeyId: active.keyId,
      liveKeyId: this.config.liveKeyId,
      liveKeyIdMasked: this.maskKeyId(this.config.liveKeyId),
      hasLiveKeySecret: Boolean(this.config.liveKeySecret && this.config.liveKeySecret.length >= 10),
      hasLiveWebhookSecret: Boolean(this.config.liveWebhookSecret && this.config.liveWebhookSecret.length >= 4),
      webhookEndpoint: '/api/payments/razorpay/webhook',
      lastVerifiedAt: this.config.lastVerifiedAt,
      lastVerificationStatus: this.config.lastVerificationStatus,
      lastVerificationError: this.config.lastVerificationError,
      updatedAt: this.config.updatedAt,
      updatedBy: this.config.updatedBy,
    };
  }

  /**
   * Updates production LIVE configuration securely. Rejects test keys.
   */
  public updateConfig(
    updates: Partial<RazorpayConfigState>,
    actorEmail: string = 'Super Admin'
  ): RazorpayPublicConfig {
    if (typeof updates.enabled === 'boolean') {
      this.config.enabled = updates.enabled;
    }

    if (updates.liveKeyId !== undefined) {
      const trimmedKey = updates.liveKeyId.trim();
      if (trimmedKey && !this.isValidLiveKeyId(trimmedKey)) {
        throw new Error('Production only: Razorpay Key ID must be a live key starting with "rzp_live_". Test keys are prohibited.');
      }
      this.config.liveKeyId = trimmedKey;
    }

    if (
      updates.liveKeySecret !== undefined &&
      updates.liveKeySecret.trim() &&
      !updates.liveKeySecret.includes('•') &&
      !updates.liveKeySecret.includes('*')
    ) {
      this.config.liveKeySecret = updates.liveKeySecret.trim();
    }

    if (
      updates.liveWebhookSecret !== undefined &&
      !updates.liveWebhookSecret.includes('•') &&
      !updates.liveWebhookSecret.includes('*')
    ) {
      this.config.liveWebhookSecret = updates.liveWebhookSecret.trim();
    }

    this.config.environment = 'LIVE';
    this.config.updatedAt = new Date().toISOString();
    this.config.updatedBy = actorEmail;
    this.saveConfig();

    return this.getPublicConfig();
  }

  /**
   * Tests connectivity against Razorpay API using LIVE production credentials only
   */
  public async testConnection(
    _targetEnv: 'LIVE' = 'LIVE',
    _actorEmail: string = 'Super Admin'
  ): Promise<{
    success: boolean;
    status: 'CONNECTED' | 'FAILED' | 'CONFIG_ERROR';
    environment: 'LIVE';
    message: string;
    details?: any;
  }> {
    const keyId = this.config.liveKeyId;
    const keySecret = this.config.liveKeySecret;

    if (!this.isValidLiveKeyId(keyId) || !keySecret) {
      return {
        success: false,
        status: 'CONFIG_ERROR',
        environment: 'LIVE',
        message: 'Missing Razorpay LIVE Key ID (rzp_live_...) or LIVE Key Secret. Configure production credentials before testing connectivity.',
      };
    }

    try {
      const authHeader = 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders?count=1', {
        method: 'GET',
        headers: {
          Authorization: authHeader,
          'User-Agent': 'Business-and-Wages-Server/1.0',
        },
      });

      if (res.ok) {
        this.config.lastVerifiedAt = new Date().toISOString();
        this.config.lastVerificationStatus = 'SUCCESS';
        this.config.lastVerificationError = undefined;
        this.saveConfig();

        return {
          success: true,
          status: 'CONNECTED',
          environment: 'LIVE',
          message: 'Successfully connected to Razorpay LIVE Production Gateway.',
          details: { httpStatus: res.status, environment: 'LIVE' },
        };
      }

      const data = await res.json().catch(() => ({}));
      const errorMsg = data?.error?.description || `HTTP ${res.status}: Authentication failed. Check LIVE Key ID & LIVE Key Secret.`;

      this.config.lastVerifiedAt = new Date().toISOString();
      this.config.lastVerificationStatus = 'FAILED';
      this.config.lastVerificationError = errorMsg;
      this.saveConfig();

      return {
        success: false,
        status: 'FAILED',
        environment: 'LIVE',
        message: `Razorpay rejected connection: ${errorMsg}`,
      };
    } catch (err: any) {
      return {
        success: false,
        status: 'FAILED',
        environment: 'LIVE',
        message: `Network error reaching Razorpay: ${err.message || String(err)}`,
      };
    }
  }

  public async switchEnvironment(
    targetEnv: string,
    actorEmail: string = 'Super Admin'
  ): Promise<{
    success: boolean;
    environment: 'LIVE';
    message: string;
    errors?: string[];
  }> {
    if (targetEnv !== 'LIVE') {
      return {
        success: false,
        environment: 'LIVE',
        message: 'Test and sandbox payment modes have been permanently removed. Only LIVE production mode is supported.',
        errors: ['Only LIVE production mode is permitted.'],
      };
    }

    const errors: string[] = [];
    if (!this.isValidLiveKeyId(this.config.liveKeyId)) {
      errors.push('Live Key ID must be provided and start with "rzp_live_".');
    }
    if (!this.config.liveKeySecret || this.config.liveKeySecret.length < 10) {
      errors.push('Live Key Secret must be provided.');
    }
    if (!this.config.liveWebhookSecret || this.config.liveWebhookSecret.length < 4) {
      errors.push('Live Webhook Secret must be configured.');
    }

    if (errors.length > 0) {
      return {
        success: false,
        environment: 'LIVE',
        message: 'Cannot verify Live Mode: Required production credentials are missing.',
        errors,
      };
    }

    const testRes = await this.testConnection('LIVE', actorEmail);
    if (!testRes.success) {
      return {
        success: false,
        environment: 'LIVE',
        message: `Live credentials failed authentication with Razorpay (${testRes.message}).`,
        errors: [testRes.message],
      };
    }

    this.config.environment = 'LIVE';
    this.config.updatedAt = new Date().toISOString();
    this.config.updatedBy = actorEmail;
    this.saveConfig();

    return {
      success: true,
      environment: 'LIVE',
      message: 'Live Production Mode verified and active.',
    };
  }

  /**
   * Create genuine Razorpay production order
   * - Requires authenticated userId
   * - Uses LIVE production credentials only
   * - Uses server-side authoritative regional pricing
   * - Persists order record in server registry and Supabase payment_orders
   * - Never generates fake or mock orders
   */
  public async createOrder(
    reqOrParams: Request | CreateOrderParams,
    maybeParams?: CreateOrderParams
  ) {
    const params: CreateOrderParams = maybeParams || (reqOrParams as CreateOrderParams);
    const req: Request = maybeParams ? (reqOrParams as Request) : ({} as any);

    if (!params.userId) {
      return {
        status: 401,
        body: {
          success: false,
          error: 'Authentication required to create a payment order.',
        },
      };
    }

    const active = this.getActiveCredentials();
    if (!this.config.enabled) {
      return {
        status: 403,
        body: {
          success: false,
          error: 'Online payments are currently disabled by the Super Administrator.',
        },
      };
    }

    if (!active.isConfigured || !active.keyId || !active.keySecret) {
      return {
        status: 503,
        body: {
          success: false,
          code: 'PAYMENT_CONFIGURATION_REQUIRED',
          error: 'Razorpay LIVE production credentials are not configured on the server. Payment processing is unavailable until live credentials (rzp_live_...) are configured.',
        },
      };
    }

    // Authoritative Server-Side Pricing Lookup (never trust client-supplied discount amounts)
    const country = params.countryCode || (req && req.headers ? (await pricingServerService.detectCountry(req)).country : 'IN');
    const authoritativePricing = pricingServerService.getPricing(country);
    const expectedAmountInPaise = authoritativePricing.amount * 100;

    if (params.amount !== undefined && Math.round(Number(params.amount)) !== expectedAmountInPaise) {
      return {
        status: 400,
        body: {
          success: false,
          error: `Invalid order amount. Expected authoritative regional price of ${expectedAmountInPaise} paise (₹${authoritativePricing.amount}).`,
        },
      };
    }

    const amountInPaise = expectedAmountInPaise;
    const currency = 'INR';
    const businessCode = (params.businessCode || '').toUpperCase().trim();
    if (!businessCode) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'A valid workspace businessCode is required to create an order.',
        },
      };
    }

    const receipt = params.receipt || `rcpt_${businessCode}_${Date.now()}`;

    try {
      const razorpay = new Razorpay({
        key_id: active.keyId,
        key_secret: active.keySecret,
      });

      const order = await razorpay.orders.create({
        amount: amountInPaise,
        currency,
        receipt,
        notes: {
          businessCode,
          userId: params.userId,
          customerEmail: params.customerEmail || '',
          customerPhone: params.customerPhone || '',
          environment: 'LIVE',
          ...(params.notes || {}),
        },
      });

      if (!order || !order.id) {
        return {
          status: 502,
          body: {
            success: false,
            error: 'Razorpay did not return a valid order ID.',
          },
        };
      }

      const numAmount = Number(order.amount);
      const record: RazorpayOrderRecord = {
        orderId: order.id,
        userId: params.userId,
        businessCode,
        amount: numAmount,
        amountInRupees: Math.round(numAmount / 100),
        currency: 'INR',
        environment: 'LIVE',
        status: 'CREATED',
        receipt: order.receipt || receipt,
        customerEmail: params.customerEmail,
        customerPhone: params.customerPhone,
        notes: params.notes,
        createdAt: new Date().toISOString(),
      };

      this.ordersMap.set(order.id, record);
      this.saveOrdersToDisk();
      await this.persistOrderToSupabase(record);

      return {
        status: 200,
        body: {
          success: true,
          order_id: order.id,
          id: order.id,
          amount: numAmount,
          amountInRupees: Math.round(numAmount / 100),
          currency: order.currency,
          receipt: order.receipt,
          status: order.status,
          key_id: active.keyId,
          environment: 'LIVE',
        },
      };
    } catch (apiError: any) {
      console.error('[RazorpayServerService] Production order creation failed:', apiError?.error?.description || apiError?.message || apiError);
      return {
        status: 502,
        body: {
          success: false,
          error: apiError?.error?.description || apiError?.message || 'Failed to create production Razorpay order.',
        },
      };
    }
  }

  /**
   * Verify Razorpay Payment Signature & Authoritative Payment Status
   * Enforces all 10 production security requirements:
   * 1. Authenticated user
   * 2. Genuine server-created Razorpay order
   * 3. Matching server/Supabase order record (rejects unknown orders)
   * 4. Matching expected amount
   * 5. Matching expected currency
   * 6. Timing-safe HMAC-SHA256 signature verification
   * 7. Authoritative payment lookup via Razorpay Payments API
   * 8. Valid payment status ('captured' or 'authorized')
   * 9. Idempotent processing (prevents duplicate payment replay)
   * 10. Safe update of payment & subscription records
   */
  public async verifySignature(params: VerifyPaymentParams): Promise<{
    status: number;
    body: {
      success: boolean;
      verified?: boolean;
      alreadyProcessed?: boolean;
      message?: string;
      order_id?: string;
      payment_id?: string;
      order?: RazorpayOrderRecord;
      error?: string;
    };
  }> {
    const { order_id, payment_id, signature, businessCode, userId, isSuperAdmin } = params;
    const active = this.getActiveCredentials();

    if (!userId) {
      return {
        status: 401,
        body: {
          success: false,
          error: 'Authentication required to verify payment.',
        },
      };
    }

    if (!active.isConfigured || !active.keyId || !active.keySecret) {
      return {
        status: 503,
        body: {
          success: false,
          error: 'Razorpay LIVE production credentials are not configured on the server.',
        },
      };
    }

    if (!order_id || !payment_id || !signature) {
      return {
        status: 400,
        body: {
          success: false,
          error: 'Missing required payment verification fields: order_id, payment_id, and signature are required.',
        },
      };
    }

    // 1. Look up existing server-created order (never synthesize unknown orders)
    let order = this.ordersMap.get(order_id) || (await this.loadOrderFromSupabase(order_id)) || undefined;
    if (!order) {
      return {
        status: 404,
        body: {
          success: false,
          error: 'Unknown order_id. Order was not created by this server.',
        },
      };
    }

    // 2. Verify order ownership
    const normalizedReqBiz = (businessCode || '').toUpperCase().trim();
    if (!isSuperAdmin) {
      const matchesUser = order.userId && order.userId === userId;
      const matchesBiz = normalizedReqBiz && order.businessCode === normalizedReqBiz;
      if (!matchesUser && !matchesBiz) {
        return {
          status: 403,
          body: {
            success: false,
            error: 'Forbidden: Order does not belong to the authenticated user or workspace.',
          },
        };
      }
    }

    // 3. Idempotency check
    if (order.status === 'PAID') {
      if (order.paymentId === payment_id) {
        return {
          status: 200,
          body: {
            success: true,
            verified: true,
            alreadyProcessed: true,
            message: 'Payment already verified and processed.',
            order_id,
            payment_id,
            order,
          },
        };
      }
      return {
        status: 409,
        body: {
          success: false,
          error: 'Order has already been paid with a different payment_id.',
        },
      };
    }

    if (this.processedPaymentIds.has(payment_id)) {
      return {
        status: 409,
        body: {
          success: false,
          error: 'Duplicate payment_id: This payment has already been processed for another order.',
        },
      };
    }

    try {
      // 4. Verify HMAC-SHA256 signature
      const bodyToSign = `${order_id}|${payment_id}`;
      const expectedSignature = crypto
        .createHmac('sha256', active.keySecret)
        .update(bodyToSign)
        .digest('hex');

      const expectedBuffer = Buffer.from(expectedSignature, 'utf-8');
      const receivedBuffer = Buffer.from(signature, 'utf-8');

      const isValidSignature =
        expectedBuffer.length === receivedBuffer.length &&
        crypto.timingSafeEqual(expectedBuffer, receivedBuffer);

      if (!isValidSignature) {
        await this.recordPaymentVerificationInSupabase({
          orderId: order_id,
          paymentId: payment_id,
          signature,
          status: 'FAILED',
          errorMessage: 'Invalid HMAC-SHA256 payment signature',
        });
        return {
          status: 400,
          body: {
            success: false,
            error: 'Signature verification failed: invalid payment signature.',
          },
        };
      }

      // 5. Fetch authoritative payment record from Razorpay LIVE API
      const razorpay = new Razorpay({
        key_id: active.keyId,
        key_secret: active.keySecret,
      });

      let paymentInfo: any;
      try {
        paymentInfo = await razorpay.payments.fetch(payment_id);
      } catch (fetchErr: any) {
        const msg = fetchErr?.error?.description || fetchErr?.message || 'Could not verify payment with Razorpay API.';
        await this.recordPaymentVerificationInSupabase({
          orderId: order_id,
          paymentId: payment_id,
          signature,
          status: 'FAILED',
          errorMessage: msg,
        });
        return {
          status: 502,
          body: {
            success: false,
            error: `Authoritative payment verification with Razorpay failed: ${msg}`,
          },
        };
      }

      // 6. Validate payment belongs to this order, amount matches, currency matches, and status is valid
      if (!paymentInfo || paymentInfo.order_id !== order_id) {
        return {
          status: 400,
          body: {
            success: false,
            error: 'Payment verification failed: payment order_id mismatch.',
          },
        };
      }

      if (Number(paymentInfo.amount) !== Number(order.amount)) {
        return {
          status: 400,
          body: {
            success: false,
            error: `Payment amount mismatch: expected ${order.amount} paise, received ${paymentInfo.amount} paise.`,
          },
        };
      }

      if (String(paymentInfo.currency || '').toUpperCase() !== String(order.currency).toUpperCase()) {
        return {
          status: 400,
          body: {
            success: false,
            error: `Payment currency mismatch: expected ${order.currency}, received ${paymentInfo.currency}.`,
          },
        };
      }

      if (paymentInfo.status !== 'captured' && paymentInfo.status !== 'authorized') {
        return {
          status: 400,
          body: {
            success: false,
            error: `Payment is not in a payable state (current status: ${paymentInfo.status || 'unknown'}).`,
          },
        };
      }

      // 7. Mark order as PAID and persist
      order.paymentId = payment_id;
      order.status = 'PAID';
      order.paidAt = new Date().toISOString();
      order.paymentDetails = {
        method: paymentInfo.method,
        email: paymentInfo.email,
        contact: paymentInfo.contact,
        fee: paymentInfo.fee,
        tax: paymentInfo.tax,
        razorpayStatus: paymentInfo.status,
      };

      this.processedPaymentIds.add(payment_id);
      this.ordersMap.set(order_id, order);
      this.saveOrdersToDisk();
      await this.persistOrderToSupabase(order);
      await this.recordPaymentVerificationInSupabase({
        orderId: order_id,
        paymentId: payment_id,
        signature,
        status: 'VERIFIED',
      });

      return {
        status: 200,
        body: {
          success: true,
          verified: true,
          alreadyProcessed: false,
          message: 'Payment verified against Razorpay LIVE API.',
          order_id,
          payment_id,
          order,
        },
      };
    } catch (err: any) {
      console.error('[RazorpayServerService] Verification Error:', err);
      return {
        status: 500,
        body: {
          success: false,
          error: 'An internal error occurred during payment verification.',
        },
      };
    }
  }

  /**
   * Process Razorpay Production Webhook with timing-safe HMAC-SHA256 validation & idempotency.
   * Rejects unknown orders and requires configured webhook secret.
   */
  public async handleWebhook(
    signatureHeader: string | undefined,
    rawBody: Buffer | string | undefined,
    parsedPayload: any
  ): Promise<{
    status: number;
    body: {
      success: boolean;
      status: string;
      message?: string;
      event?: string;
      orderId?: string;
      businessCode?: string;
      amount?: number;
      error?: string;
    };
  }> {
    const active = this.getActiveCredentials();
    const webhookSecret = active.webhookSecret;

    if (!webhookSecret) {
      return {
        status: 503,
        body: {
          success: false,
          status: 'CONFIG_ERROR',
          error: 'Razorpay LIVE webhook secret is not configured on the server.',
        },
      };
    }

    if (!signatureHeader) {
      return {
        status: 400,
        body: {
          success: false,
          status: 'MISSING_SIGNATURE',
          error: 'Missing x-razorpay-signature header.',
        },
      };
    }

    const payloadBuffer = Buffer.isBuffer(rawBody)
      ? rawBody
      : Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(parsedPayload), 'utf-8');

    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(payloadBuffer)
      .digest('hex');

    const expectedBuffer = Buffer.from(expectedSignature, 'utf-8');
    const receivedBuffer = Buffer.from(signatureHeader, 'utf-8');

    const isValid =
      expectedBuffer.length === receivedBuffer.length &&
      crypto.timingSafeEqual(expectedBuffer, receivedBuffer);

    if (!isValid) {
      return {
        status: 400,
        body: {
          success: false,
          status: 'INVALID_SIGNATURE',
          error: 'Invalid webhook signature.',
        },
      };
    }

    const event = parsedPayload?.event || '';
    const paymentEntity = parsedPayload?.payload?.payment?.entity;
    const orderEntity = parsedPayload?.payload?.order?.entity;
    const orderId = paymentEntity?.order_id || orderEntity?.id;
    const paymentId = paymentEntity?.id;
    const eventId = parsedPayload?.event_id || `${event}_${orderId || ''}_${paymentId || Date.now()}`;

    if (this.processedWebhookEvents.has(eventId)) {
      return {
        status: 200,
        body: {
          success: true,
          status: 'ALREADY_PROCESSED',
          message: 'Webhook event was already processed.',
          event,
        },
      };
    }

    if (!orderId) {
      return {
        status: 400,
        body: {
          success: false,
          status: 'MISSING_ORDER_ID',
          error: 'Webhook payload does not reference an order_id.',
        },
      };
    }

    const order = this.ordersMap.get(orderId) || (await this.loadOrderFromSupabase(orderId));
    if (!order) {
      return {
        status: 404,
        body: {
          success: false,
          status: 'UNKNOWN_ORDER',
          error: `Unknown order ${orderId}: Order was not created by this server.`,
        },
      };
    }

    const payloadAmount = Number(paymentEntity?.amount || orderEntity?.amount || 0);
    const payloadCurrency = String(paymentEntity?.currency || orderEntity?.currency || 'INR').toUpperCase();

    if (payloadAmount !== Number(order.amount) || payloadCurrency !== order.currency) {
      return {
        status: 400,
        body: {
          success: false,
          status: 'AMOUNT_OR_CURRENCY_MISMATCH',
          error: 'Webhook payment amount or currency does not match the server order record.',
        },
      };
    }

    this.processedWebhookEvents.add(eventId);

    if (event === 'payment.captured' || event === 'order.paid') {
      if (order.status === 'PAID') {
        return {
          status: 200,
          body: {
            success: true,
            status: 'ALREADY_PROCESSED',
            message: 'Order was already marked PAID.',
            event,
            orderId,
          },
        };
      }
      order.status = 'PAID';
      order.paymentId = paymentId || order.paymentId;
      order.paidAt = new Date().toISOString();
      if (paymentId) {
        this.processedPaymentIds.add(paymentId);
      }
      if (paymentEntity) {
        order.paymentDetails = {
          method: paymentEntity.method,
          email: paymentEntity.email,
          contact: paymentEntity.contact,
          fee: paymentEntity.fee,
          tax: paymentEntity.tax,
          razorpayStatus: paymentEntity.status,
        };
      }
    } else if (event === 'payment.failed') {
      if (order.status !== 'PAID') {
        order.status = 'FAILED';
        order.failedAt = new Date().toISOString();
      }
    }

    this.ordersMap.set(orderId, order);
    this.saveOrdersToDisk();
    await this.persistOrderToSupabase(order);

    return {
      status: 200,
      body: {
        success: true,
        status: 'OK',
        event,
        orderId,
        businessCode: order.businessCode,
        amount: order.amountInRupees,
      },
    };
  }

  public getAllOrders(): RazorpayOrderRecord[] {
    return Array.from(this.ordersMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public getOrder(orderId: string): RazorpayOrderRecord | undefined {
    return this.ordersMap.get(orderId);
  }

  // ==========================================
  // Razorpay Recurring Subscriptions Methods
  // ==========================================

  private loadSubscriptionsFromDisk(): void {
    try {
      if (fs.existsSync(SUBSCRIPTIONS_FILE_PATH)) {
        const raw = fs.readFileSync(SUBSCRIPTIONS_FILE_PATH, 'utf-8');
        const list: UserSubscriptionRecord[] = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const s of list) {
            this.userSubscriptionsMap.set(s.razorpaySubscriptionId, s);
          }
        }
      }
      if (fs.existsSync(PAYMENTS_FILE_PATH)) {
        const raw = fs.readFileSync(PAYMENTS_FILE_PATH, 'utf-8');
        const list: SubscriptionPaymentRecord[] = JSON.parse(raw);
        if (Array.isArray(list)) {
          for (const p of list) {
            this.subscriptionPaymentsMap.set(p.razorpayPaymentId, p);
          }
        }
      }
    } catch (err) {
      console.warn('[RazorpayServerService] Error loading subscriptions from disk:', err);
    }
  }

  public saveSubscriptionsToDisk(): void {
    try {
      const subList = Array.from(this.userSubscriptionsMap.values());
      fs.writeFileSync(SUBSCRIPTIONS_FILE_PATH, JSON.stringify(subList, null, 2), { mode: 0o600 });
      const payList = Array.from(this.subscriptionPaymentsMap.values());
      fs.writeFileSync(PAYMENTS_FILE_PATH, JSON.stringify(payList, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[RazorpayServerService] Failed to save subscriptions to disk:', err);
    }
  }

  public getBillingPlans(): BillingPlanRecord[] {
    return this.billingPlans.filter(p => p.isActive);
  }

  public getPlanByCode(planCode: string): BillingPlanRecord | undefined {
    return this.billingPlans.find(p => p.planCode === planCode && p.isActive);
  }

  public async createSubscription(params: {
    userId: string;
    customerEmail: string;
    businessCode?: string;
    planCode: string;
    clientIp?: string;
  }): Promise<{ status: number; body: any }> {
    const { userId, customerEmail, businessCode = 'DEFAULT', planCode } = params;

    if (!userId) {
      return { status: 401, body: { success: false, error: 'Unauthorized: User authentication required.' } };
    }

    const plan = this.getPlanByCode(planCode);
    if (!plan) {
      return { status: 400, body: { success: false, error: `Invalid or inactive plan: ${planCode}` } };
    }

    const existing = Array.from(this.userSubscriptionsMap.values()).find(
      s => s.userId === userId && ['active', 'authenticated', 'pending'].includes(s.status)
    );
    if (existing) {
      return {
        status: 409,
        body: {
          success: false,
          error: 'An active or pending subscription already exists for this account.',
          existingSubscriptionId: existing.razorpaySubscriptionId,
        },
      };
    }

    const active = this.getActiveCredentials();
    if (!this.config.enabled) {
      return { status: 403, body: { success: false, error: 'Online payments are currently disabled.' } };
    }

    if (!active.isConfigured || !active.keyId || !active.keySecret) {
      return {
        status: 503,
        body: {
          success: false,
          code: 'PAYMENT_CONFIGURATION_REQUIRED',
          error: 'Razorpay LIVE production credentials are not configured on the server.',
        },
      };
    }

    const authHeader = 'Basic ' + Buffer.from(`${active.keyId}:${active.keySecret}`).toString('base64');

    try {
      const rzpRes = await fetch('https://api.razorpay.com/v1/subscriptions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          plan_id: plan.razorpayPlanId,
          total_count: 12,
          quantity: 1,
          customer_notify: 1,
          notes: {
            user_id: userId,
            customer_email: customerEmail,
            business_code: businessCode,
            plan_code: plan.planCode,
          },
        }),
      });

      const rzpData = await rzpRes.json().catch(() => ({}));
      if (!rzpRes.ok || !rzpData?.id) {
        return {
          status: 502,
          body: {
            success: false,
            error: rzpData?.error?.description || 'Failed to create subscription with Razorpay LIVE gateway.',
          },
        };
      }

      const subscriptionId = rzpData.id;

      const record: UserSubscriptionRecord = {
        id: `sub-rec-${Date.now()}`,
        userId,
        customerEmail,
        businessCode,
        planId: plan.id,
        planCode: plan.planCode,
        planName: plan.name,
        amount: plan.amount,
        amountInPaise: plan.amountInPaise,
        currency: plan.currency,
        razorpaySubscriptionId: subscriptionId,
        status: 'created',
        totalCycles: 12,
        cyclesCompleted: 0,
        cancelAtCycleEnd: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      this.userSubscriptionsMap.set(subscriptionId, record);
      this.saveSubscriptionsToDisk();

      return {
        status: 200,
        body: {
          success: true,
          subscription_id: subscriptionId,
          key_id: active.keyId,
          plan: {
            name: plan.name,
            amount: plan.amount,
            currency: plan.currency,
            interval: plan.billingInterval,
          },
        },
      };
    } catch (err: any) {
      return {
        status: 502,
        body: {
          success: false,
          error: err?.message || 'Network error while creating Razorpay subscription.',
        },
      };
    }
  }

  public async verifySubscription(params: {
    userId: string;
    paymentId: string;
    subscriptionId: string;
    signature: string;
  }): Promise<{ status: number; body: any }> {
    const { userId, paymentId, subscriptionId, signature } = params;
    const active = this.getActiveCredentials();

    if (!userId) {
      return { status: 401, body: { success: false, error: 'Authentication required.' } };
    }

    if (!active.isConfigured || !active.keyId || !active.keySecret) {
      return { status: 503, body: { success: false, error: 'Razorpay LIVE production credentials are not configured.' } };
    }

    if (!paymentId || !subscriptionId || !signature) {
      return {
        status: 400,
        body: { success: false, error: 'Missing required parameters: paymentId, subscriptionId, and signature are required.' },
      };
    }

    const sub = this.userSubscriptionsMap.get(subscriptionId);
    if (!sub || sub.userId !== userId) {
      return {
        status: 403,
        body: { success: false, error: 'Subscription record not found or does not belong to the authenticated user.' },
      };
    }

    if (sub.status === 'active' && sub.lastPaymentId === paymentId) {
      return {
        status: 200,
        body: {
          success: true,
          verified: true,
          alreadyProcessed: true,
          message: 'Subscription payment already verified.',
          subscription: {
            id: sub.id,
            subscription_id: subscriptionId,
            status: sub.status,
            planName: sub.planName,
            amount: sub.amount,
            currency: sub.currency,
            current_cycle_end: sub.currentCycleEnd,
            next_billing_at: sub.nextBillingAt,
          },
        },
      };
    }

    const expectedSig = crypto
      .createHmac('sha256', active.keySecret)
      .update(`${paymentId}|${subscriptionId}`)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    const receivedBuf = Buffer.from(signature, 'utf-8');

    const isValid = expectedBuf.length === receivedBuf.length && crypto.timingSafeEqual(expectedBuf, receivedBuf);
    if (!isValid) {
      return {
        status: 400,
        body: { success: false, error: 'Signature verification failed: invalid subscription signature.' },
      };
    }

    // Verify authoritative payment details from Razorpay API
    try {
      const razorpay = new Razorpay({ key_id: active.keyId, key_secret: active.keySecret });
      const paymentInfo: any = await razorpay.payments.fetch(paymentId);
      if (!paymentInfo || (paymentInfo.status !== 'captured' && paymentInfo.status !== 'authorized')) {
        return {
          status: 400,
          body: { success: false, error: `Payment status invalid (${paymentInfo?.status || 'unknown'}).` },
        };
      }
      if (Number(paymentInfo.amount) !== Number(sub.amountInPaise)) {
        return {
          status: 400,
          body: { success: false, error: 'Payment amount does not match the subscription plan.' },
        };
      }
      if (String(paymentInfo.currency || '').toUpperCase() !== String(sub.currency).toUpperCase()) {
        return {
          status: 400,
          body: { success: false, error: 'Payment currency does not match the subscription plan.' },
        };
      }
    } catch (err: any) {
      return {
        status: 502,
        body: {
          success: false,
          error: err?.error?.description || err?.message || 'Failed to verify payment with Razorpay LIVE API.',
        },
      };
    }

    const now = new Date();
    const cycleEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

    sub.status = 'active';
    sub.currentCycleStart = now.toISOString();
    sub.currentCycleEnd = cycleEnd;
    sub.nextBillingAt = cycleEnd;
    sub.cyclesCompleted = Math.max(1, sub.cyclesCompleted + 1);
    sub.lastPaymentId = paymentId;
    sub.lastPaymentAmount = sub.amount;
    sub.lastPaymentAt = now.toISOString();
    sub.updatedAt = now.toISOString();

    const paymentRecord: SubscriptionPaymentRecord = {
      id: `pay-rec-${Date.now()}`,
      userSubscriptionId: sub.id,
      userId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      amount: sub.amount,
      amountInPaise: sub.amountInPaise,
      currency: sub.currency,
      status: 'captured',
      cycleNumber: sub.cyclesCompleted,
      paidAt: now.toISOString(),
      createdAt: now.toISOString(),
    };

    this.subscriptionPaymentsMap.set(paymentId, paymentRecord);
    this.saveSubscriptionsToDisk();

    return {
      status: 200,
      body: {
        success: true,
        verified: true,
        message: 'Subscription successfully verified and activated.',
        subscription: {
          id: sub.id,
          subscription_id: subscriptionId,
          status: 'active',
          planName: sub.planName,
          amount: sub.amount,
          currency: sub.currency,
          current_cycle_end: cycleEnd,
          next_billing_at: cycleEnd,
        },
      },
    };
  }

  public getSubscriptionStatus(userId: string): { status: number; body: any } {
    if (!userId) {
      return { status: 401, body: { success: false, error: 'Unauthorized: Authentication required.' } };
    }

    const userSubs = Array.from(this.userSubscriptionsMap.values())
      .filter(s => s.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    if (userSubs.length === 0) {
      return {
        status: 200,
        body: { success: true, hasSubscription: false, subscription: null, payments: [] },
      };
    }

    const sub = userSubs[0];
    const now = Date.now();
    const cycleEnd = sub.currentCycleEnd ? new Date(sub.currentCycleEnd).getTime() : 0;
    const daysRemaining = cycleEnd > now ? Math.ceil((cycleEnd - now) / (1000 * 60 * 60 * 24)) : 0;

    const payments = Array.from(this.subscriptionPaymentsMap.values())
      .filter(p => p.userSubscriptionId === sub.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      status: 200,
      body: {
        success: true,
        hasSubscription: true,
        subscription: {
          id: sub.id,
          subscription_id: sub.razorpaySubscriptionId,
          status: sub.status,
          planName: sub.planName,
          planCode: sub.planCode,
          amount: sub.amount,
          currency: sub.currency,
          billingInterval: 'monthly',
          currentCycleStart: sub.currentCycleStart,
          currentCycleEnd: sub.currentCycleEnd,
          nextBillingAt: sub.nextBillingAt,
          daysRemaining,
          cancelAtCycleEnd: sub.cancelAtCycleEnd,
          cancelledAt: sub.cancelledAt,
          cancellationReason: sub.cancellationReason,
          cyclesCompleted: sub.cyclesCompleted,
          lastPaymentAt: sub.lastPaymentAt,
          lastPaymentAmount: sub.lastPaymentAmount,
        },
        payments,
      },
    };
  }

  public async cancelSubscription(params: {
    userId: string;
    cancelAtCycleEnd?: boolean;
    reason?: string;
  }): Promise<{ status: number; body: any }> {
    const { userId, cancelAtCycleEnd = true, reason = 'Customer requested cancellation' } = params;

    const sub = Array.from(this.userSubscriptionsMap.values()).find(
      s => s.userId === userId && ['active', 'authenticated', 'pending'].includes(s.status)
    );

    if (!sub) {
      return { status: 404, body: { success: false, error: 'No active subscription found for this user.' } };
    }

    const active = this.getActiveCredentials();
    if (!active.isConfigured || !active.keyId || !active.keySecret) {
      return { status: 503, body: { success: false, error: 'Razorpay LIVE production credentials are not configured.' } };
    }

    const authHeader = 'Basic ' + Buffer.from(`${active.keyId}:${active.keySecret}`).toString('base64');

    const rzpRes = await fetch(`https://api.razorpay.com/v1/subscriptions/${sub.razorpaySubscriptionId}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: authHeader },
      body: JSON.stringify({ cancel_at_cycle_end: cancelAtCycleEnd ? 1 : 0 }),
    });

    if (!rzpRes.ok) {
      const errData = await rzpRes.json().catch(() => ({}));
      return {
        status: 502,
        body: {
          success: false,
          error: errData?.error?.description || 'Failed to cancel subscription at Razorpay LIVE gateway.',
        },
      };
    }

    sub.cancelAtCycleEnd = cancelAtCycleEnd;
    sub.cancellationReason = reason;
    sub.cancelledAt = new Date().toISOString();
    sub.updatedAt = new Date().toISOString();

    if (!cancelAtCycleEnd) {
      sub.status = 'cancelled';
    }

    this.saveSubscriptionsToDisk();

    return {
      status: 200,
      body: {
        success: true,
        message: cancelAtCycleEnd
          ? 'Subscription will cancel automatically at the end of the current billing cycle.'
          : 'Subscription has been cancelled immediately.',
        subscription: {
          id: sub.id,
          subscription_id: sub.razorpaySubscriptionId,
          status: sub.status,
          cancelAtCycleEnd: sub.cancelAtCycleEnd,
          currentCycleEnd: sub.currentCycleEnd,
        },
      },
    };
  }

  public handleSubscriptionWebhook(rawBody: string, signature?: string): { status: number; body: any } {
    const active = this.getActiveCredentials();
    const webhookSecret = active.webhookSecret;

    if (!webhookSecret) {
      return { status: 503, body: { error: 'Razorpay LIVE webhook secret is not configured.' } };
    }

    if (!signature) {
      return { status: 400, body: { error: 'Missing x-razorpay-signature header.' } };
    }

    const expectedSig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    const receivedBuf = Buffer.from(signature, 'utf-8');

    if (expectedBuf.length !== receivedBuf.length || !crypto.timingSafeEqual(expectedBuf, receivedBuf)) {
      return { status: 400, body: { error: 'Invalid webhook signature.' } };
    }

    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return { status: 400, body: { error: 'Invalid JSON payload.' } };
    }

    const event = payload.event;
    const subEntity = payload?.payload?.subscription?.entity;
    const paymentEntity = payload?.payload?.payment?.entity;
    const subId = subEntity?.id || paymentEntity?.subscription_id;
    const eventId = payload.event_id || payload.id || `${event}_${subId || ''}_${paymentEntity?.id || Date.now()}`;

    if (this.processedWebhookEvents.has(eventId)) {
      return { status: 200, body: { status: 'ALREADY_PROCESSED', event_id: eventId } };
    }

    if (!subId || !this.userSubscriptionsMap.has(subId)) {
      return { status: 404, body: { error: 'Unknown subscription ID.' } };
    }

    this.processedWebhookEvents.add(eventId);

    const sub = this.userSubscriptionsMap.get(subId)!;
    sub.lastWebhookEventId = eventId;
    sub.lastWebhookAt = new Date().toISOString();
    sub.updatedAt = new Date().toISOString();

    switch (event) {
      case 'subscription.authenticated':
        if (sub.status === 'created') sub.status = 'authenticated';
        break;
      case 'subscription.activated':
      case 'subscription.resumed':
        sub.status = 'active';
        if (subEntity?.current_start) sub.currentCycleStart = new Date(subEntity.current_start * 1000).toISOString();
        if (subEntity?.current_end) sub.currentCycleEnd = new Date(subEntity.current_end * 1000).toISOString();
        if (subEntity?.charge_at) sub.nextBillingAt = new Date(subEntity.charge_at * 1000).toISOString();
        break;
      case 'subscription.charged':
        if (paymentEntity && Number(paymentEntity.amount) !== Number(sub.amountInPaise)) {
          return { status: 400, body: { error: 'Subscription charge amount mismatch.' } };
        }
        sub.status = 'active';
        sub.cyclesCompleted = (sub.cyclesCompleted || 0) + 1;
        if (subEntity?.current_start) sub.currentCycleStart = new Date(subEntity.current_start * 1000).toISOString();
        if (subEntity?.current_end) sub.currentCycleEnd = new Date(subEntity.current_end * 1000).toISOString();
        if (subEntity?.charge_at) sub.nextBillingAt = new Date(subEntity.charge_at * 1000).toISOString();
        if (paymentEntity?.id) {
          sub.lastPaymentId = paymentEntity.id;
          sub.lastPaymentAmount = paymentEntity.amount ? paymentEntity.amount / 100 : sub.amount;
          sub.lastPaymentAt = new Date().toISOString();

          const pRec: SubscriptionPaymentRecord = {
            id: `pay-rec-${Date.now()}`,
            userSubscriptionId: sub.id,
            userId: sub.userId,
            razorpayPaymentId: paymentEntity.id,
            amount: paymentEntity.amount ? paymentEntity.amount / 100 : sub.amount,
            amountInPaise: paymentEntity.amount || sub.amountInPaise,
            currency: paymentEntity.currency || 'INR',
            status: 'captured',
            cycleNumber: sub.cyclesCompleted,
            paidAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
          };
          this.subscriptionPaymentsMap.set(paymentEntity.id, pRec);
        }
        break;
      case 'subscription.completed':
        sub.status = 'completed';
        break;
      case 'subscription.pending':
        sub.status = 'pending';
        break;
      case 'subscription.halted':
        sub.status = 'halted';
        break;
      case 'subscription.cancelled':
        sub.status = 'cancelled';
        sub.cancelledAt = new Date().toISOString();
        break;
      case 'subscription.paused':
        sub.status = 'paused';
        break;
      case 'payment.failed':
        if (paymentEntity?.id) {
          const pRec: SubscriptionPaymentRecord = {
            id: `pay-rec-${Date.now()}`,
            userSubscriptionId: sub.id,
            userId: sub.userId,
            razorpayPaymentId: paymentEntity.id,
            amount: paymentEntity.amount ? paymentEntity.amount / 100 : sub.amount,
            amountInPaise: paymentEntity.amount || sub.amountInPaise,
            currency: paymentEntity.currency || 'INR',
            status: 'failed',
            cycleNumber: sub.cyclesCompleted + 1,
            errorCode: paymentEntity.error_code,
            errorDescription: paymentEntity.error_description,
            createdAt: new Date().toISOString(),
          };
          this.subscriptionPaymentsMap.set(paymentEntity.id, pRec);
        }
        break;
    }

    this.saveSubscriptionsToDisk();
    return { status: 200, body: { status: 'OK', event, event_id: eventId } };
  }

  public getAdminSubscriptionMetrics(): {
    totalSubscribers: number;
    activeSubscriptions: number;
    pendingSubscriptions: number;
    haltedSubscriptions: number;
    cancelledSubscriptions: number;
    mrr: number;
    subscriptions: UserSubscriptionRecord[];
    recentPayments: SubscriptionPaymentRecord[];
  } {
    const subs = Array.from(this.userSubscriptionsMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    const active = subs.filter(s => s.status === 'active');
    const pending = subs.filter(s => s.status === 'pending');
    const halted = subs.filter(s => s.status === 'halted');
    const cancelled = subs.filter(s => s.status === 'cancelled');

    const mrr = active.reduce((acc, s) => acc + (s.amount || 0), 0);

    const payments = Array.from(this.subscriptionPaymentsMap.values())
      .filter(p => p.status === 'captured')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      totalSubscribers: subs.length,
      activeSubscriptions: active.length,
      pendingSubscriptions: pending.length,
      haltedSubscriptions: halted.length,
      cancelledSubscriptions: cancelled.length,
      mrr,
      subscriptions: subs,
      recentPayments: payments.slice(0, 50),
    };
  }
}

export const razorpayServerService = new RazorpayServerService();
export default razorpayServerService;
