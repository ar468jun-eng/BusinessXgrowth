import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import masterSystemConfigService from './masterSystemConfigService';

export const SUBSCRIPTION_PRICE_USD = 19.99;
export const SUBSCRIPTION_CURRENCY = 'USD' as const;
export const SUBSCRIPTION_PLAN_NAME = 'Business & Wages Monthly';
export const SUBSCRIPTION_TRIAL_DAYS = 7;
export const SUBSCRIPTION_CYCLE_DAYS = 30;
export const PAST_DUE_GRACE_DAYS = 7;

export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'payment_required'
  | 'pending_verification'
  | 'past_due'
  | 'suspended'
  | 'cancelled'
  | 'expired';

export type SubscriptionInvoiceStatus =
  | 'open'
  | 'pending_verification'
  | 'paid'
  | 'rejected'
  | 'overdue'
  | 'void';

export type SubscriptionPaymentStatus =
  | 'pending_verification'
  | 'approved'
  | 'rejected';

export interface WisePaymentSettings {
  beneficiaryName: string;
  bankName: string;
  bankAddress: string;
  accountType: string;
  routingNumber: string;
  accountNumber: string;
  swiftBic: string;
  referenceInstructions: string;
  isEnabled: boolean;
  updatedBy: string;
  updatedAt: string;
}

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

export interface BusinessSubscriptionRecord {
  id: string;
  businessCode: string;
  businessName: string;
  ownerEmail: string;
  planName: string;
  monthlyPriceUsd: number;
  currency: 'USD';
  status: SubscriptionStatus;
  trialUsed: boolean;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  trialExtendedDays: number;
  trialReminderDay5SentAt: string | null;
  trialReminderDay6SentAt: string | null;
  trialReminderDay7SentAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  nextChargeAt?: string | null;
  nextBillingAt: string | null;
  lastPaymentId?: string | null;
  renewalReminder5dSentAt?: string | null;
  renewalReminder1dSentAt?: string | null;
  expiryNotificationSentAt?: string | null;
  overdueReminderSentAt: string | null;
  lastPaymentAt: string | null;
  lastPaymentMethod?: string | null;
  cancelledAt: string | null;
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EnrichedBusinessSubscription extends BusinessSubscriptionRecord {
  trialDaysRemaining: number;
  trialElapsedDays: number;
  isTrialActive: boolean;
  isAccessAllowed: boolean;
  requiresPayment: boolean;
  daysUntilNextBilling: number | null;
}

export interface SubscriptionInvoiceRecord {
  id: string;
  invoiceNumber: string;
  paymentReference: string;
  subscriptionId: string;
  businessCode: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  amount: number;
  currency: 'USD';
  status: SubscriptionInvoiceStatus;
  dueDate: string;
  paidAt: string | null;
  reminderSentAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPaymentRecord {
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
  status: SubscriptionPaymentStatus;
  submittedBy: string;
  submittedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionReminderEvent {
  id: string;
  businessCode: string;
  ownerEmail: string;
  reminderType:
    | 'trial_day_5'
    | 'trial_day_6'
    | 'trial_day_7'
    | 'upcoming_billing'
    | 'renewal_reminder_5d'
    | 'renewal_reminder_1d'
    | 'subscription_expired'
    | 'overdue_billing';
  subject: string;
  message: string;
  sentAt: string;
}

interface WiseSubscriptionStoreState {
  wiseSettings: WisePaymentSettings;
  subscriptions: Record<string, BusinessSubscriptionRecord>;
  invoices: SubscriptionInvoiceRecord[];
  payments: SubscriptionPaymentRecord[];
  reminders: SubscriptionReminderEvent[];
}

const DEFAULT_STORE_PATH = path.join(process.cwd(), '.wise_subscriptions_store.json');
const LEGACY_SUBS_PATH = path.join(process.cwd(), '.system_subscriptions.json');
const DAY_MS = 24 * 60 * 60 * 1000;

function normalizeBusinessCode(code: string): string {
  return String(code || '').trim().toUpperCase();
}

function sanitizeShortText(value: unknown, maxLen: number = 250): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function validateSafeHttpUrl(rawUrl: unknown): { valid: boolean; value: string | null; error?: string } {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return { valid: true, value: null };
  if (trimmed.length > 1000) {
    return { valid: false, value: null, error: 'Proof URL must be 1000 characters or fewer.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, value: null, error: 'Proof URL must start with https:// or http://.' };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, value: null, error: 'Proof URL must be a valid http(s) URL.' };
  }
}

function buildDefaultWiseSettings(): WisePaymentSettings {
  const beneficiaryName = (process.env.WISE_BENEFICIARY_NAME || '').trim();
  const bankName = (process.env.WISE_BANK_NAME || '').trim();
  const accountNumber = (process.env.WISE_ACCOUNT_NUMBER || '').trim();
  const routingNumber = (process.env.WISE_ROUTING_NUMBER || '').trim();

  return {
    beneficiaryName,
    bankName,
    bankAddress: (process.env.WISE_BANK_ADDRESS || '').trim(),
    accountType: (process.env.WISE_ACCOUNT_TYPE || 'Checking').trim() || 'Checking',
    routingNumber,
    accountNumber,
    swiftBic: (process.env.WISE_SWIFT_BIC || '').trim(),
    referenceInstructions:
      (process.env.WISE_REFERENCE_INSTRUCTIONS || '').trim() ||
      'Include your unique Business & Wages payment reference in the Wise transfer reference/memo field.',
    isEnabled: Boolean(beneficiaryName && bankName && (accountNumber || routingNumber)),
    updatedBy: 'ENV_INIT',
    updatedAt: new Date().toISOString(),
  };
}

export class WiseSubscriptionServerService {
  private storePath: string;
  private state: WiseSubscriptionStoreState;
  private supabase: SupabaseClient | null = null;

  constructor(storePath: string = DEFAULT_STORE_PATH) {
    this.storePath = storePath;
    this.state = this.loadState();
  }

  public setSupabaseClient(client: SupabaseClient | null): void {
    this.supabase = client;
  }

  private loadState(): WiseSubscriptionStoreState {
    try {
      if (fs.existsSync(this.storePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf-8'));
        return {
          wiseSettings: parsed?.wiseSettings || buildDefaultWiseSettings(),
          subscriptions: parsed?.subscriptions || {},
          invoices: Array.isArray(parsed?.invoices) ? parsed.invoices : [],
          payments: Array.isArray(parsed?.payments) ? parsed.payments : [],
          reminders: Array.isArray(parsed?.reminders) ? parsed.reminders : [],
        };
      }
    } catch (err) {
      console.warn('[WiseSubscriptionService] Failed loading local store, initializing clean store:', err);
    }

    return {
      wiseSettings: buildDefaultWiseSettings(),
      subscriptions: {},
      invoices: [],
      payments: [],
      reminders: [],
    };
  }

  private saveState(): void {
    try {
      fs.writeFileSync(this.storePath, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[WiseSubscriptionService] Failed persisting local store:', err);
    }
  }

  /**
   * Syncs strictly to REAL existing columns on public.business_subscriptions:
   * id, business_code, status, plan_amount, plan_currency, billing_interval,
   * current_period_start, current_period_end, next_charge_at, last_payment_id,
   * customer_email, notes (JSONB), updated_at.
   * NEVER references nonexistent columns (next_billing_at, last_payment_at, suspended_at, cancelled_at).
   */
  private async syncSubscriptionToSupabase(sub: BusinessSubscriptionRecord): Promise<void> {
    if (!this.supabase) return;
    try {
      const nextChargeAt = sub.nextChargeAt ?? sub.nextBillingAt ?? null;
      await this.supabase.from('business_subscriptions').upsert(
        {
          id: sub.id,
          business_code: sub.businessCode,
          status: sub.status,
          plan_amount: Math.round(SUBSCRIPTION_PRICE_USD * 100),
          plan_currency: SUBSCRIPTION_CURRENCY,
          billing_interval: 'monthly',
          current_period_start: sub.currentPeriodStart,
          current_period_end: sub.currentPeriodEnd,
          next_charge_at: nextChargeAt,
          last_payment_id: sub.lastPaymentId ?? null,
          customer_email: sub.ownerEmail || null,
          notes: {
            planName: sub.planName,
            businessName: sub.businessName,
            trialUsed: sub.trialUsed,
            trialStartedAt: sub.trialStartedAt,
            trialEndsAt: sub.trialEndsAt,
            trialExtendedDays: sub.trialExtendedDays,
            trialReminderDay5SentAt: sub.trialReminderDay5SentAt,
            trialReminderDay6SentAt: sub.trialReminderDay6SentAt,
            trialReminderDay7SentAt: sub.trialReminderDay7SentAt,
            renewalReminder5dSentAt: sub.renewalReminder5dSentAt ?? null,
            renewalReminder1dSentAt: sub.renewalReminder1dSentAt ?? null,
            expiryNotificationSentAt: sub.expiryNotificationSentAt ?? null,
            overdueReminderSentAt: sub.overdueReminderSentAt,
            lastPaymentMethod: sub.lastPaymentMethod ?? null,
          },
          updated_at: sub.updatedAt,
        },
        { onConflict: 'business_code' }
      );
    } catch {
      // Non-blocking when Supabase schema/record sync is unavailable
    }
  }

  private async syncInvoiceToSupabase(inv: SubscriptionInvoiceRecord): Promise<void> {
    if (!this.supabase) return;
    try {
      await this.supabase.from('subscription_invoices').upsert(
        {
          id: inv.id,
          invoice_number: inv.invoiceNumber,
          payment_reference: inv.paymentReference,
          subscription_id: inv.subscriptionId,
          business_code: inv.businessCode,
          billing_period_start: inv.billingPeriodStart,
          billing_period_end: inv.billingPeriodEnd,
          amount: SUBSCRIPTION_PRICE_USD,
          currency: SUBSCRIPTION_CURRENCY,
          status: inv.status,
          due_date: inv.dueDate,
          paid_at: inv.paidAt,
          reminder_sent_at: inv.reminderSentAt,
          notes: inv.notes,
          updated_at: inv.updatedAt,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Non-blocking when migration is pending review
    }
  }

  private async syncPaymentToSupabase(pay: SubscriptionPaymentRecord): Promise<void> {
    if (!this.supabase) return;
    try {
      await this.supabase.from('business_subscription_payments').upsert(
        {
          id: pay.id,
          invoice_id: pay.invoiceId,
          subscription_id: pay.subscriptionId,
          business_code: pay.businessCode,
          amount: SUBSCRIPTION_PRICE_USD,
          currency: SUBSCRIPTION_CURRENCY,
          payment_method: pay.paymentMethod,
          payment_reference: pay.paymentReference,
          sender_name: pay.senderName,
          transfer_date: pay.transferDate,
          proof_url: pay.proofUrl,
          proof_note: pay.proofNote,
          status: pay.status,
          submitted_by: pay.submittedBy,
          submitted_at: pay.submittedAt,
          reviewed_by: pay.reviewedBy,
          reviewed_at: pay.reviewedAt,
          review_note: pay.reviewNote,
          updated_at: pay.updatedAt,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Non-blocking when migration is pending review
    }
  }

  private async syncWiseSettingsToSupabase(settings: WisePaymentSettings): Promise<void> {
    if (!this.supabase) return;
    try {
      await this.supabase.from('wise_payment_settings').upsert(
        {
          id: 1,
          beneficiary_name: settings.beneficiaryName,
          bank_name: settings.bankName,
          bank_address: settings.bankAddress,
          account_type: settings.accountType,
          routing_number: settings.routingNumber,
          account_number: settings.accountNumber,
          swift_bic: settings.swiftBic,
          reference_instructions: settings.referenceInstructions,
          is_enabled: settings.isEnabled,
          updated_by: settings.updatedBy,
          updated_at: settings.updatedAt,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Non-blocking when migration is pending review
    }
  }

  // ==========================================================================
  // Wise USD Bank Transfer Settings (Super Admin Managed)
  // ==========================================================================

  public getWiseSettingsForAdmin(): WisePaymentSettings {
    return { ...this.state.wiseSettings };
  }

  public getWiseInstructionsForAuthenticatedCustomer(): WiseCustomerInstructions {
    const s = this.state.wiseSettings;
    const configured = Boolean(
      s.isEnabled &&
        s.beneficiaryName.trim() &&
        s.bankName.trim() &&
        (s.accountNumber.trim() || s.routingNumber.trim())
    );

    if (!configured) {
      return {
        configured: false,
        currency: 'USD',
        beneficiaryName: '',
        bankName: '',
        bankAddress: '',
        accountType: '',
        routingNumber: '',
        accountNumber: '',
        swiftBic: '',
        referenceInstructions:
          'Wise USD bank transfer instructions are currently being configured by Business & Wages Billing. Please contact business.wages@gmail.com for assistance.',
      };
    }

    return {
      configured: true,
      currency: 'USD',
      beneficiaryName: s.beneficiaryName,
      bankName: s.bankName,
      bankAddress: s.bankAddress,
      accountType: s.accountType || 'Checking',
      routingNumber: s.routingNumber,
      accountNumber: s.accountNumber,
      swiftBic: s.swiftBic,
      referenceInstructions: s.referenceInstructions,
    };
  }

  public async updateWiseSettings(
    updates: Partial<WisePaymentSettings>,
    actorEmail: string
  ): Promise<WisePaymentSettings> {
    const current = this.state.wiseSettings;
    const next: WisePaymentSettings = {
      beneficiaryName:
        updates.beneficiaryName !== undefined
          ? sanitizeShortText(updates.beneficiaryName, 160)
          : current.beneficiaryName,
      bankName:
        updates.bankName !== undefined ? sanitizeShortText(updates.bankName, 160) : current.bankName,
      bankAddress:
        updates.bankAddress !== undefined
          ? sanitizeShortText(updates.bankAddress, 300)
          : current.bankAddress,
      accountType:
        updates.accountType !== undefined
          ? sanitizeShortText(updates.accountType, 60) || 'Checking'
          : current.accountType,
      routingNumber:
        updates.routingNumber !== undefined
          ? sanitizeShortText(updates.routingNumber, 64)
          : current.routingNumber,
      accountNumber:
        updates.accountNumber !== undefined
          ? sanitizeShortText(updates.accountNumber, 64)
          : current.accountNumber,
      swiftBic:
        updates.swiftBic !== undefined
          ? sanitizeShortText(updates.swiftBic, 32).toUpperCase()
          : current.swiftBic,
      referenceInstructions:
        updates.referenceInstructions !== undefined
          ? sanitizeShortText(updates.referenceInstructions, 500)
          : current.referenceInstructions,
      isEnabled: updates.isEnabled !== undefined ? Boolean(updates.isEnabled) : current.isEnabled,
      updatedBy: actorEmail,
      updatedAt: new Date().toISOString(),
    };

    this.state.wiseSettings = next;
    this.saveState();
    await this.syncWiseSettingsToSupabase(next);

    masterSystemConfigService.logAudit(
      'WISE_SETTINGS_UPDATED',
      'PAYMENTS',
      `Updated Wise USD bank transfer instructions (enabled=${next.isEnabled}, bank=${next.bankName || 'unset'})`,
      actorEmail,
      'SUCCESS'
    );

    return { ...next };
  }

  // ==========================================================================
  // Legacy Record Migration Guard (Never Grant Unintended New Trial)
  // ==========================================================================

  private readLegacySubscription(businessCode: string): { status?: string; endDate?: string; startDate?: string } | null {
    try {
      if (!fs.existsSync(LEGACY_SUBS_PATH)) return null;
      const parsed = JSON.parse(fs.readFileSync(LEGACY_SUBS_PATH, 'utf-8'));
      const entry = parsed?.[businessCode];
      return entry || null;
    } catch {
      return null;
    }
  }

  // ==========================================================================
  // Trial Initialization & Lifecycle Evaluation
  // ==========================================================================

  public async startTrialForNewBusiness(params: {
    businessCode: string;
    businessName?: string;
    ownerEmail?: string;
    now?: Date;
  }): Promise<{ granted: boolean; reason?: string; subscription: EnrichedBusinessSubscription }> {
    const code = normalizeBusinessCode(params.businessCode);
    if (!code) {
      throw new Error('businessCode is required to start a trial.');
    }

    const now = params.now || new Date();
    const existing = this.state.subscriptions[code];

    // Enforce strictly ONE trial per business account
    if (existing) {
      return {
        granted: false,
        reason: 'TRIAL_ALREADY_USED',
        subscription: this.evaluateAndPersist(existing, now),
      };
    }

    // Protect against granting a new trial to an existing pre-migration business
    const legacy = this.readLegacySubscription(code);
    if (legacy) {
      const migrated = this.createRecordForExistingBusiness(code, {
        businessName: params.businessName,
        ownerEmail: params.ownerEmail,
        now,
      });
      return {
        granted: false,
        reason: 'EXISTING_BUSINESS_NOT_ELIGIBLE_FOR_NEW_TRIAL',
        subscription: migrated,
      };
    }

    const trialStartedAt = now.toISOString();
    const trialEndsAt = new Date(now.getTime() + SUBSCRIPTION_TRIAL_DAYS * DAY_MS).toISOString();

    const record: BusinessSubscriptionRecord = {
      id: crypto.randomUUID(),
      businessCode: code,
      businessName: sanitizeShortText(params.businessName || code, 140),
      ownerEmail: sanitizeShortText(params.ownerEmail || '', 160).toLowerCase(),
      planName: SUBSCRIPTION_PLAN_NAME,
      monthlyPriceUsd: SUBSCRIPTION_PRICE_USD,
      currency: SUBSCRIPTION_CURRENCY,
      status: 'trialing',
      trialUsed: true,
      trialStartedAt,
      trialEndsAt,
      trialExtendedDays: 0,
      trialReminderDay5SentAt: null,
      trialReminderDay6SentAt: null,
      trialReminderDay7SentAt: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      nextChargeAt: trialEndsAt,
      nextBillingAt: trialEndsAt,
      lastPaymentId: null,
      overdueReminderSentAt: null,
      lastPaymentAt: null,
      cancelledAt: null,
      suspendedAt: null,
      createdAt: trialStartedAt,
      updatedAt: trialStartedAt,
    };

    this.state.subscriptions[code] = record;
    this.saveState();
    await this.syncSubscriptionToSupabase(record);

    return {
      granted: true,
      subscription: this.enrichSubscription(record, now),
    };
  }

  /**
   * For existing businesses that predate the 7-day trial launch (or have not called start-trial):
   * NEVER auto-grant an unintended 7-day free trial.
   */
  private createRecordForExistingBusiness(
    code: string,
    opts?: { businessName?: string; ownerEmail?: string; now?: Date }
  ): EnrichedBusinessSubscription {
    const now = opts?.now || new Date();
    const nowIso = now.toISOString();
    const legacy = this.readLegacySubscription(code);

    let status: SubscriptionStatus = 'payment_required';
    let currentPeriodStart: string | null = null;
    let currentPeriodEnd: string | null = null;
    let nextBillingAt: string | null = null;

    if (legacy?.status === 'ACTIVE' && legacy.endDate) {
      const legacyEnd = new Date(legacy.endDate);
      if (!Number.isNaN(legacyEnd.getTime()) && legacyEnd.getTime() > now.getTime()) {
        status = 'active';
        currentPeriodStart = legacy.startDate || nowIso;
        currentPeriodEnd = legacyEnd.toISOString();
        nextBillingAt = legacyEnd.toISOString();
      }
    } else if (legacy?.status === 'SUSPENDED') {
      status = 'suspended';
    } else if (legacy?.status === 'EXPIRED') {
      status = 'expired';
    }

    const record: BusinessSubscriptionRecord = {
      id: crypto.randomUUID(),
      businessCode: code,
      businessName: sanitizeShortText(opts?.businessName || code, 140),
      ownerEmail: sanitizeShortText(opts?.ownerEmail || '', 160).toLowerCase(),
      planName: SUBSCRIPTION_PLAN_NAME,
      monthlyPriceUsd: SUBSCRIPTION_PRICE_USD,
      currency: SUBSCRIPTION_CURRENCY,
      status,
      trialUsed: true,
      trialStartedAt: null,
      trialEndsAt: null,
      trialExtendedDays: 0,
      trialReminderDay5SentAt: null,
      trialReminderDay6SentAt: null,
      trialReminderDay7SentAt: null,
      currentPeriodStart,
      currentPeriodEnd,
      nextChargeAt: nextBillingAt,
      nextBillingAt,
      lastPaymentId: null,
      overdueReminderSentAt: null,
      lastPaymentAt: null,
      cancelledAt: null,
      suspendedAt: status === 'suspended' ? nowIso : null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.subscriptions[code] = record;
    this.saveState();
    void this.syncSubscriptionToSupabase(record);
    return this.enrichSubscription(record, now);
  }

  public hasSubscription(businessCode: string): boolean {
    const code = normalizeBusinessCode(businessCode);
    return Boolean(code && this.state.subscriptions[code]);
  }

  public findExistingSubscription(
    subscriptionId?: string | null,
    businessCode?: string | null
  ): BusinessSubscriptionRecord | null {
    if (subscriptionId) {
      const byId = Object.values(this.state.subscriptions).find((s) => s.id === subscriptionId);
      if (byId) return byId;
    }
    if (businessCode) {
      const code = normalizeBusinessCode(businessCode);
      if (this.state.subscriptions[code]) return this.state.subscriptions[code];
    }
    return null;
  }

  public getSubscription(
    businessCode: string,
    opts?: { businessName?: string; ownerEmail?: string; now?: Date }
  ): EnrichedBusinessSubscription {
    const code = normalizeBusinessCode(businessCode);
    const now = opts?.now || new Date();
    const existing = this.state.subscriptions[code];

    if (!existing) {
      return this.createRecordForExistingBusiness(code, opts);
    }

    let dirty = false;
    if (opts?.businessName && (!existing.businessName || existing.businessName === code)) {
      existing.businessName = sanitizeShortText(opts.businessName, 140);
      dirty = true;
    }
    if (opts?.ownerEmail && !existing.ownerEmail) {
      existing.ownerEmail = sanitizeShortText(opts.ownerEmail, 160).toLowerCase();
      dirty = true;
    }
    if (dirty) {
      existing.updatedAt = now.toISOString();
    }

    return this.evaluateAndPersist(existing, now, dirty);
  }

  private hasPendingPaymentForBusiness(businessCode: string): boolean {
    return this.state.payments.some(
      (p) => p.businessCode === businessCode && p.status === 'pending_verification'
    );
  }

  private evaluateAndPersist(
    record: BusinessSubscriptionRecord,
    now: Date,
    forceSave: boolean = false
  ): EnrichedBusinessSubscription {
    let changed = forceSave;
    const nowMs = now.getTime();

    // Enforce USD $19.99 invariant on every read
    if (record.monthlyPriceUsd !== SUBSCRIPTION_PRICE_USD || record.currency !== SUBSCRIPTION_CURRENCY) {
      record.monthlyPriceUsd = SUBSCRIPTION_PRICE_USD;
      record.currency = SUBSCRIPTION_CURRENCY;
      changed = true;
    }

    // 1. Evaluate Trial Expiration after 7 complete days
    if (record.status === 'trialing' && record.trialEndsAt) {
      const trialEndMs = new Date(record.trialEndsAt).getTime();
      if (nowMs >= trialEndMs) {
        record.status = this.hasPendingPaymentForBusiness(record.businessCode)
          ? 'pending_verification'
          : 'payment_required';
        record.updatedAt = now.toISOString();
        changed = true;
      }
    }

    // 2. Evaluate Active Paid Period Expiration (never delete data!)
    if (record.status === 'active' && record.currentPeriodEnd) {
      const periodEndMs = new Date(record.currentPeriodEnd).getTime();
      if (nowMs > periodEndMs) {
        const overdueMs = nowMs - periodEndMs;
        if (this.hasPendingPaymentForBusiness(record.businessCode)) {
          record.status = 'pending_verification';
        } else if (overdueMs > PAST_DUE_GRACE_DAYS * DAY_MS) {
          record.status = 'expired';
        } else {
          record.status = 'past_due';
        }
        record.updatedAt = now.toISOString();
        changed = true;
      }
    }

    // 3. Transition past_due -> expired after grace window
    if (record.status === 'past_due' && record.currentPeriodEnd) {
      const periodEndMs = new Date(record.currentPeriodEnd).getTime();
      if (nowMs - periodEndMs > PAST_DUE_GRACE_DAYS * DAY_MS) {
        record.status = 'expired';
        record.updatedAt = now.toISOString();
        changed = true;
      }
    }

    if (changed) {
      this.saveState();
      void this.syncSubscriptionToSupabase(record);
    }

    return this.enrichSubscription(record, now);
  }

  public enrichSubscription(record: BusinessSubscriptionRecord, now: Date = new Date()): EnrichedBusinessSubscription {
    const nowMs = now.getTime();
    let trialDaysRemaining = 0;
    let trialElapsedDays = 0;
    let isTrialActive = false;

    if (record.trialStartedAt && record.trialEndsAt) {
      const startMs = new Date(record.trialStartedAt).getTime();
      const endMs = new Date(record.trialEndsAt).getTime();
      trialElapsedDays = Math.max(0, Math.floor((nowMs - startMs) / DAY_MS) + 1);
      const remainingMs = endMs - nowMs;
      trialDaysRemaining = remainingMs > 0 ? Math.ceil(remainingMs / DAY_MS) : 0;
      isTrialActive = record.status === 'trialing' && remainingMs > 0;
    }

    const activePeriodValid =
      Boolean(record.currentPeriodEnd) && new Date(record.currentPeriodEnd!).getTime() > nowMs;
    const trialStillWithinWindow =
      Boolean(record.trialEndsAt) && new Date(record.trialEndsAt!).getTime() > nowMs;

    // Access allowed ONLY if trialing (within window), active (within window),
    // or pending_verification while an existing trial/paid period hasn't ended yet.
    const isAccessAllowed =
      isTrialActive ||
      (record.status === 'active' && (!record.currentPeriodEnd || activePeriodValid)) ||
      (record.status === 'pending_verification' && (activePeriodValid || trialStillWithinWindow));

    const requiresPayment =
      record.status === 'payment_required' ||
      record.status === 'past_due' ||
      record.status === 'expired' ||
      (record.status === 'trialing' && trialDaysRemaining <= 3);

    let daysUntilNextBilling: number | null = null;
    const billingDate = record.currentPeriodEnd || record.nextBillingAt || record.trialEndsAt;
    if (billingDate) {
      daysUntilNextBilling = Math.ceil((new Date(billingDate).getTime() - nowMs) / DAY_MS);
    }

    const resolvedNextChargeAt = record.nextChargeAt ?? record.nextBillingAt ?? null;

    return {
      ...record,
      nextChargeAt: resolvedNextChargeAt,
      nextBillingAt: resolvedNextChargeAt,
      lastPaymentId: record.lastPaymentId ?? null,
      trialDaysRemaining,
      trialElapsedDays,
      isTrialActive,
      isAccessAllowed,
      requiresPayment,
      daysUntilNextBilling,
    };
  }

  // ==========================================================================
  // Automated Trial (Day 5, Day 6, Day 7) & Billing Reminder Evaluation
  // ==========================================================================

  public runReminders(now: Date = new Date()): {
    triggered: SubscriptionReminderEvent[];
    checkedCount: number;
  } {
    const triggered: SubscriptionReminderEvent[] = [];
    const nowIso = now.toISOString();
    let changed = false;

    for (const raw of Object.values(this.state.subscriptions)) {
      const sub = this.evaluateAndPersist(raw, now);

      // Trial reminders on Day 5, Day 6, Day 7
      if (sub.status === 'trialing' && raw.trialStartedAt && raw.trialEndsAt) {
        const elapsedDays = Math.floor((now.getTime() - new Date(raw.trialStartedAt).getTime()) / DAY_MS) + 1;

        if (elapsedDays >= 5 && !raw.trialReminderDay5SentAt) {
          raw.trialReminderDay5SentAt = nowIso;
          changed = true;
          const ev: SubscriptionReminderEvent = {
            id: crypto.randomUUID(),
            businessCode: raw.businessCode,
            ownerEmail: raw.ownerEmail,
            reminderType: 'trial_day_5',
            subject: 'Your Business & Wages 7-Day Free Trial Ends Soon (Day 5 Reminder)',
            message: `Your 7-day free trial for ${raw.businessName || raw.businessCode} ends on ${new Date(
              raw.trialEndsAt
            ).toDateString()}. Continue uninterrupted access for $19.99 USD/month via Wise USD bank transfer.`,
            sentAt: nowIso,
          };
          this.state.reminders.unshift(ev);
          triggered.push(ev);
        }

        if (elapsedDays >= 6 && !raw.trialReminderDay6SentAt) {
          raw.trialReminderDay6SentAt = nowIso;
          changed = true;
          const ev: SubscriptionReminderEvent = {
            id: crypto.randomUUID(),
            businessCode: raw.businessCode,
            ownerEmail: raw.ownerEmail,
            reminderType: 'trial_day_6',
            subject: 'Action Required: 1 Day Left in Your Business & Wages Free Trial (Day 6)',
            message: `Your free trial for ${raw.businessName || raw.businessCode} expires tomorrow (${new Date(
              raw.trialEndsAt
            ).toDateString()}). Submit your $19.99 USD Wise payment reference in your Billing dashboard.`,
            sentAt: nowIso,
          };
          this.state.reminders.unshift(ev);
          triggered.push(ev);
        }

        if (elapsedDays >= 7 && !raw.trialReminderDay7SentAt) {
          raw.trialReminderDay7SentAt = nowIso;
          changed = true;
          const ev: SubscriptionReminderEvent = {
            id: crypto.randomUUID(),
            businessCode: raw.businessCode,
            ownerEmail: raw.ownerEmail,
            reminderType: 'trial_day_7',
            subject: 'Final Reminder: Business & Wages Free Trial Ends Today (Day 7)',
            message: `Today is the final day of your 7-day trial for ${raw.businessName || raw.businessCode}. Your business and employee records are never deleted, and software access resumes immediately once your $19.99 USD payment is verified.`,
            sentAt: nowIso,
          };
          this.state.reminders.unshift(ev);
          triggered.push(ev);
        }
      }

      // 30-day renewal reminders before paid period expiry (5 days and 1 day before expiry)
      if (sub.status === 'active' && raw.currentPeriodEnd) {
        const msUntilExpiry = new Date(raw.currentPeriodEnd).getTime() - now.getTime();
        const daysUntilExpiry = Math.ceil(msUntilExpiry / DAY_MS);

        if (daysUntilExpiry <= 5 && daysUntilExpiry > 1 && !raw.renewalReminder5dSentAt) {
          raw.renewalReminder5dSentAt = nowIso;
          changed = true;
          const ev: SubscriptionReminderEvent = {
            id: crypto.randomUUID(),
            businessCode: raw.businessCode,
            ownerEmail: raw.ownerEmail,
            reminderType: 'renewal_reminder_5d',
            subject: 'Renewal Reminder: Your Business & Wages Subscription Expires in 5 Days',
            message: `Your 30-day paid subscription for ${raw.businessName || raw.businessCode} expires on ${new Date(
              raw.currentPeriodEnd
            ).toDateString()}. Wise does not auto-charge; please complete your $19.99 USD advance renewal payment before expiry.`,
            sentAt: nowIso,
          };
          this.state.reminders.unshift(ev);
          triggered.push(ev);
        }

        if (daysUntilExpiry <= 1 && daysUntilExpiry >= 0 && !raw.renewalReminder1dSentAt) {
          raw.renewalReminder1dSentAt = nowIso;
          changed = true;
          const ev: SubscriptionReminderEvent = {
            id: crypto.randomUUID(),
            businessCode: raw.businessCode,
            ownerEmail: raw.ownerEmail,
            reminderType: 'renewal_reminder_1d',
            subject: 'Final Renewal Reminder: Business & Wages Subscription Expires Tomorrow',
            message: `Your 30-day subscription for ${raw.businessName || raw.businessCode} expires on ${new Date(
              raw.currentPeriodEnd
            ).toDateString()}. Please pay $19.99 USD via Wise in advance and submit your payment reference to avoid interruption.`,
            sentAt: nowIso,
          };
          this.state.reminders.unshift(ev);
          triggered.push(ev);
        }
      }

      // Subscription expiry notification when paid access ends without verified payment
      if (
        (sub.status === 'expired' || sub.status === 'past_due') &&
        raw.currentPeriodEnd &&
        now.getTime() > new Date(raw.currentPeriodEnd).getTime() &&
        !raw.expiryNotificationSentAt
      ) {
        raw.expiryNotificationSentAt = nowIso;
        changed = true;
        const ev: SubscriptionReminderEvent = {
          id: crypto.randomUUID(),
          businessCode: raw.businessCode,
          ownerEmail: raw.ownerEmail,
          reminderType: 'subscription_expired',
          subject: 'Subscription Expired — Payment Required to Restore Access ($19.99 USD)',
          message: `Your Business & Wages subscription (${raw.businessCode}) expired on ${new Date(
            raw.currentPeriodEnd
          ).toDateString()}. Paid access is suspended until your $19.99 USD renewal payment is verified. All business and employee records remain safely preserved.`,
          sentAt: nowIso,
        };
        this.state.reminders.unshift(ev);
        triggered.push(ev);
      }

      // Overdue / Payment Required reminder (max once every 3 days)
      if (
        (sub.status === 'payment_required' || sub.status === 'past_due') &&
        (!raw.overdueReminderSentAt ||
          now.getTime() - new Date(raw.overdueReminderSentAt).getTime() >= 3 * DAY_MS)
      ) {
        raw.overdueReminderSentAt = nowIso;
        changed = true;
        const ev: SubscriptionReminderEvent = {
          id: crypto.randomUUID(),
          businessCode: raw.businessCode,
          ownerEmail: raw.ownerEmail,
          reminderType: 'overdue_billing',
          subject: 'Subscription Payment Required ($19.99 USD/month) — Business & Wages',
          message: `Your Business & Wages software subscription (${raw.businessCode}) is currently ${sub.status}. Submit your $19.99 USD Wise payment reference to activate your 30-day cycle.`,
          sentAt: nowIso,
        };
        this.state.reminders.unshift(ev);
        triggered.push(ev);
      }
    }

    if (changed) {
      if (this.state.reminders.length > 500) {
        this.state.reminders = this.state.reminders.slice(0, 500);
      }
      this.saveState();
    }

    return {
      triggered,
      checkedCount: Object.keys(this.state.subscriptions).length,
    };
  }

  // ==========================================================================
  // Monthly $19.99 USD Subscription Invoices (Strictly Separate from Services)
  // ==========================================================================

  public async createOrGetOpenInvoice(
    businessCode: string,
    now: Date = new Date()
  ): Promise<SubscriptionInvoiceRecord> {
    const code = normalizeBusinessCode(businessCode);
    const sub = this.getSubscription(code, { now });

    // Reuse existing open or pending_verification invoice if one already exists
    const existingOpen = this.state.invoices.find(
      (inv) =>
        inv.businessCode === code &&
        (inv.status === 'open' || inv.status === 'pending_verification' || inv.status === 'overdue')
    );
    if (existingOpen) {
      return { ...existingOpen };
    }

    const yyyyMm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    const invoiceNumber = `INV-SUB-${yyyyMm}-${rand}`;
    const paymentReference = `BW-SUB-${code}-${yyyyMm}-${rand.slice(0, 4)}`;

    const periodStart =
      sub.currentPeriodEnd && new Date(sub.currentPeriodEnd).getTime() > now.getTime()
        ? new Date(sub.currentPeriodEnd)
        : now;
    const periodEnd = new Date(periodStart.getTime() + SUBSCRIPTION_CYCLE_DAYS * DAY_MS);
    const dueDate = new Date(now.getTime() + 5 * DAY_MS);

    const invoice: SubscriptionInvoiceRecord = {
      id: crypto.randomUUID(),
      invoiceNumber,
      paymentReference,
      subscriptionId: sub.id,
      businessCode: code,
      billingPeriodStart: periodStart.toISOString(),
      billingPeriodEnd: periodEnd.toISOString(),
      amount: SUBSCRIPTION_PRICE_USD,
      currency: SUBSCRIPTION_CURRENCY,
      status: 'open',
      dueDate: dueDate.toISOString(),
      paidAt: null,
      reminderSentAt: null,
      notes: 'Business & Wages Monthly Software Subscription ($19.99 USD / 30 days)',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.state.invoices.unshift(invoice);
    this.saveState();
    await this.syncInvoiceToSupabase(invoice);

    return { ...invoice };
  }

  public listBusinessInvoices(businessCode: string): SubscriptionInvoiceRecord[] {
    const code = normalizeBusinessCode(businessCode);
    return this.state.invoices
      .filter((inv) => inv.businessCode === code)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  public listBusinessPayments(businessCode: string): SubscriptionPaymentRecord[] {
    const code = normalizeBusinessCode(businessCode);
    return this.state.payments
      .filter((p) => p.businessCode === code)
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
  }

  // ==========================================================================
  // Wise USD Payment Proof Submission (NEVER Marks Paid Automatically)
  // ==========================================================================

  public async submitPaymentProof(
    businessCode: string,
    payload: {
      invoiceId?: string;
      paymentReference: string;
      senderName?: string;
      transferDate?: string;
      proofUrl?: string;
      proofNote?: string;
      submittedBy: string;
      now?: Date;
    }
  ): Promise<{
    payment: SubscriptionPaymentRecord;
    invoice: SubscriptionInvoiceRecord;
    subscription: EnrichedBusinessSubscription;
  }> {
    const code = normalizeBusinessCode(businessCode);
    const now = payload.now || new Date();
    const nowIso = now.toISOString();

    const refClean = sanitizeShortText(payload.paymentReference, 120);
    if (refClean.length < 3) {
      throw new Error('Please provide your Wise payment reference (at least 3 characters).');
    }

    const urlCheck = validateSafeHttpUrl(payload.proofUrl);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error || 'Invalid payment proof URL.');
    }

    const rawSub = this.state.subscriptions[code] || (this.getSubscription(code, { now }), this.state.subscriptions[code]);

    let invoice: SubscriptionInvoiceRecord | undefined;
    if (payload.invoiceId) {
      invoice = this.state.invoices.find(
        (inv) => inv.id === payload.invoiceId && inv.businessCode === code
      );
      if (!invoice) {
        throw new Error('Subscription invoice not found for this business workspace.');
      }
      if (invoice.status === 'paid') {
        throw new Error('This subscription invoice has already been paid.');
      }
    } else {
      invoice = await this.createOrGetOpenInvoice(code, now);
      invoice = this.state.invoices.find((inv) => inv.id === invoice!.id)!;
    }

    const payment: SubscriptionPaymentRecord = {
      id: crypto.randomUUID(),
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      subscriptionId: rawSub.id,
      businessCode: code,
      businessName: rawSub.businessName || code,
      amount: SUBSCRIPTION_PRICE_USD,
      currency: SUBSCRIPTION_CURRENCY,
      paymentMethod: 'wise_usd_bank_transfer',
      paymentReference: refClean,
      senderName: payload.senderName ? sanitizeShortText(payload.senderName, 140) : null,
      transferDate: payload.transferDate ? sanitizeShortText(payload.transferDate, 32) : null,
      proofUrl: urlCheck.value,
      proofNote: payload.proofNote ? sanitizeShortText(payload.proofNote, 600) : null,
      status: 'pending_verification', // CRITICAL: NEVER mark paid upon submission
      submittedBy: sanitizeShortText(payload.submittedBy || rawSub.ownerEmail || 'business_owner', 160),
      submittedAt: nowIso,
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.payments.unshift(payment);

    // Move invoice and subscription into pending_verification ONLY (never active/paid)
    invoice.status = 'pending_verification';
    invoice.updatedAt = nowIso;

    rawSub.status = 'pending_verification';
    rawSub.updatedAt = nowIso;

    this.saveState();
    await Promise.all([
      this.syncPaymentToSupabase(payment),
      this.syncInvoiceToSupabase(invoice),
      this.syncSubscriptionToSupabase(rawSub),
    ]);

    return {
      payment: { ...payment },
      invoice: { ...invoice },
      subscription: this.enrichSubscription(rawSub, now),
    };
  }

  // ==========================================================================
  // Super Admin Payment Review (Approve -> Activate +30d, Reject -> Never Activate)
  // ==========================================================================

  public async reviewPayment(
    paymentId: string,
    params: {
      decision: 'approve' | 'reject';
      reviewNote?: string;
      actorEmail: string;
      now?: Date;
    }
  ): Promise<{
    payment: SubscriptionPaymentRecord;
    invoice: SubscriptionInvoiceRecord;
    subscription: EnrichedBusinessSubscription;
  }> {
    const now = params.now || new Date();
    const nowIso = now.toISOString();

    const payment = this.state.payments.find((p) => p.id === paymentId);
    if (!payment) {
      throw new Error('Subscription payment record not found.');
    }
    if (payment.status !== 'pending_verification') {
      throw new Error(`Payment has already been ${payment.status}.`);
    }

    const invoice = this.state.invoices.find((inv) => inv.id === payment.invoiceId);
    if (!invoice) {
      throw new Error('Associated subscription invoice not found.');
    }

    const rawSub = this.state.subscriptions[payment.businessCode];
    if (!rawSub) {
      throw new Error('Associated business subscription not found.');
    }

    const noteClean = params.reviewNote ? sanitizeShortText(params.reviewNote, 500) : null;
    payment.reviewedBy = params.actorEmail;
    payment.reviewedAt = nowIso;
    payment.reviewNote = noteClean;
    payment.updatedAt = nowIso;

    if (params.decision === 'approve') {
      payment.status = 'approved';
      invoice.status = 'paid';
      invoice.paidAt = nowIso;
      invoice.updatedAt = nowIso;

      // Extend +30 days from either current active period end (if in future) or now
      const baseMs =
        rawSub.currentPeriodEnd && new Date(rawSub.currentPeriodEnd).getTime() > now.getTime()
          ? new Date(rawSub.currentPeriodEnd).getTime()
          : now.getTime();
      const newPeriodStart = new Date(baseMs).toISOString();
      const newPeriodEnd = new Date(baseMs + SUBSCRIPTION_CYCLE_DAYS * DAY_MS).toISOString();

      rawSub.status = 'active';
      rawSub.currentPeriodStart = newPeriodStart;
      rawSub.currentPeriodEnd = newPeriodEnd;
      rawSub.nextChargeAt = newPeriodEnd;
      rawSub.nextBillingAt = newPeriodEnd;
      rawSub.lastPaymentId = payment.paymentReference;
      rawSub.lastPaymentAt = nowIso;
      rawSub.suspendedAt = null;
      rawSub.cancelledAt = null;
      rawSub.updatedAt = nowIso;

      masterSystemConfigService.logAudit(
        'SUBSCRIPTION_PAYMENT_APPROVED',
        'SUBSCRIPTION',
        `Approved $19.99 USD Wise payment (${payment.paymentReference}) for ${rawSub.businessCode}; active through ${newPeriodEnd}`,
        params.actorEmail,
        'SUCCESS'
      );
    } else {
      // REJECT: NEVER activate or extend subscription!
      payment.status = 'rejected';
      invoice.status = 'rejected';
      invoice.updatedAt = nowIso;

      const nowMs = now.getTime();
      const activePeriodStillValid =
        Boolean(rawSub.currentPeriodEnd) && new Date(rawSub.currentPeriodEnd!).getTime() > nowMs;
      const trialStillValid =
        Boolean(rawSub.trialEndsAt) && new Date(rawSub.trialEndsAt!).getTime() > nowMs;

      if (activePeriodStillValid) {
        rawSub.status = 'active';
      } else if (trialStillValid) {
        rawSub.status = 'trialing';
      } else if (rawSub.currentPeriodEnd) {
        rawSub.status = 'past_due';
      } else {
        rawSub.status = 'payment_required';
      }
      rawSub.updatedAt = nowIso;

      masterSystemConfigService.logAudit(
        'SUBSCRIPTION_PAYMENT_REJECTED',
        'SUBSCRIPTION',
        `Rejected Wise payment (${payment.paymentReference}) for ${rawSub.businessCode}. Reason: ${noteClean || 'Verification failed'}`,
        params.actorEmail,
        'WARNING'
      );
    }

    this.saveState();
    await Promise.all([
      this.syncPaymentToSupabase(payment),
      this.syncInvoiceToSupabase(invoice),
      this.syncSubscriptionToSupabase(rawSub),
    ]);

    return {
      payment: { ...payment },
      invoice: { ...invoice },
      subscription: this.enrichSubscription(rawSub, now),
    };
  }

  // ==========================================================================
  // Super Admin Manual Controls (Extend Trial, Status Override)
  // ==========================================================================

  public async extendTrial(
    businessCode: string,
    extraDays: number,
    reason: string,
    actorEmail: string,
    now: Date = new Date()
  ): Promise<EnrichedBusinessSubscription> {
    const code = normalizeBusinessCode(businessCode);
    const days = Math.floor(Number(extraDays));
    if (!Number.isFinite(days) || days < 1 || days > 90) {
      throw new Error('Trial extension must be between 1 and 90 days.');
    }

    this.getSubscription(code, { now });
    const rawSub = this.state.subscriptions[code];

    const baseMs =
      rawSub.trialEndsAt && new Date(rawSub.trialEndsAt).getTime() > now.getTime()
        ? new Date(rawSub.trialEndsAt).getTime()
        : now.getTime();
    const newTrialEnd = new Date(baseMs + days * DAY_MS).toISOString();

    if (!rawSub.trialStartedAt) {
      rawSub.trialStartedAt = now.toISOString();
    }
    rawSub.trialEndsAt = newTrialEnd;
    rawSub.trialUsed = true;
    rawSub.trialExtendedDays = (rawSub.trialExtendedDays || 0) + days;
    rawSub.status = 'trialing';
    rawSub.nextChargeAt = newTrialEnd;
    rawSub.nextBillingAt = newTrialEnd;
    rawSub.updatedAt = now.toISOString();

    this.saveState();
    await this.syncSubscriptionToSupabase(rawSub);

    masterSystemConfigService.logAudit(
      'SUBSCRIPTION_TRIAL_EXTENDED',
      'SUBSCRIPTION',
      `Extended trial for ${code} by +${days} days until ${newTrialEnd}. Reason: ${sanitizeShortText(reason, 200) || 'Super Admin manual extension'}`,
      actorEmail,
      'SUCCESS'
    );

    return this.enrichSubscription(rawSub, now);
  }

  public async adminUpdateStatus(
    businessCode: string,
    action: 'activate_manual' | 'suspend' | 'cancel' | 'mark_expired' | 'mark_payment_required',
    options: { days?: number; reason?: string; actorEmail: string; now?: Date }
  ): Promise<EnrichedBusinessSubscription> {
    const code = normalizeBusinessCode(businessCode);
    const now = options.now || new Date();
    const nowIso = now.toISOString();
    this.getSubscription(code, { now });
    const rawSub = this.state.subscriptions[code];

    if (action === 'activate_manual') {
      const days = Math.max(1, Math.min(365, Math.floor(Number(options.days || SUBSCRIPTION_CYCLE_DAYS))));
      const baseMs =
        rawSub.currentPeriodEnd && new Date(rawSub.currentPeriodEnd).getTime() > now.getTime()
          ? new Date(rawSub.currentPeriodEnd).getTime()
          : now.getTime();
      rawSub.status = 'active';
      rawSub.currentPeriodStart = new Date(baseMs).toISOString();
      rawSub.currentPeriodEnd = new Date(baseMs + days * DAY_MS).toISOString();
      rawSub.nextChargeAt = rawSub.currentPeriodEnd;
      rawSub.nextBillingAt = rawSub.currentPeriodEnd;
      rawSub.suspendedAt = null;
      rawSub.cancelledAt = null;
    } else if (action === 'suspend') {
      rawSub.status = 'suspended';
      rawSub.suspendedAt = nowIso;
    } else if (action === 'cancel') {
      rawSub.status = 'cancelled';
      rawSub.cancelledAt = nowIso;
    } else if (action === 'mark_expired') {
      rawSub.status = 'expired';
    } else if (action === 'mark_payment_required') {
      rawSub.status = 'payment_required';
    }

    rawSub.updatedAt = nowIso;
    this.saveState();
    await this.syncSubscriptionToSupabase(rawSub);

    masterSystemConfigService.logAudit(
      `SUBSCRIPTION_${action.toUpperCase()}`,
      'SUBSCRIPTION',
      `Super Admin applied ${action} on ${code}. Reason: ${sanitizeShortText(options.reason, 200) || 'Administrative action'}`,
      options.actorEmail,
      action === 'activate_manual' ? 'SUCCESS' : 'WARNING'
    );

    return this.enrichSubscription(rawSub, now);
  }

  /**
   * Called strictly after verified Super Admin approval of a Wise Payment Link record.
   * - Requires an existing matching business_subscriptions record (rejects with 404 if missing).
   * - Calculates the next 30-day renewal date strictly from the verified payment timestamp
   *   (or extends an active unexpired period by +30 days on early renewal).
   * - Updates ONLY real public.business_subscriptions columns:
   *     status, current_period_start, current_period_end, next_charge_at, last_payment_id, updated_at.
   * - NEVER extends dates on payment initiation or customer reference submission.
   */
  public async activateFromVerifiedWiseLinkPayment(
    businessCode: string,
    opts: {
      verifiedAt: Date;
      paymentReference: string;
      actorEmail: string;
      subscriptionId?: string | null;
      businessName?: string;
      ownerEmail?: string;
      requireExistingSubscription?: boolean;
      skipSupabaseSync?: boolean;
      overridePeriodStart?: string;
      overridePeriodEnd?: string;
    }
  ): Promise<{
    subscription: EnrichedBusinessSubscription;
    periodStart: string;
    periodEnd: string;
  }> {
    const code = normalizeBusinessCode(businessCode);
    const verifiedAt = opts.verifiedAt;
    const verifiedIso = verifiedAt.toISOString();
    const mustExist = opts.requireExistingSubscription !== false;

    let rawSub = this.findExistingSubscription(opts.subscriptionId, code);
    if (!rawSub) {
      if (mustExist) {
        const err: any = new Error(
          `Approval rejected: Matching business_subscriptions record not found for workspace ${code}.`
        );
        err.statusCode = 404;
        throw err;
      }
      this.getSubscription(code, {
        businessName: opts.businessName,
        ownerEmail: opts.ownerEmail,
        now: verifiedAt,
      });
      rawSub = this.state.subscriptions[code];
    }

    // If renewing early while an active paid period is still unexpired, extend +30d from current end;
    // otherwise calculate strictly from verifiedAt (never from link-click time).
    const baseMs =
      rawSub.status === 'active' &&
      rawSub.currentPeriodEnd &&
      new Date(rawSub.currentPeriodEnd).getTime() > verifiedAt.getTime()
        ? new Date(rawSub.currentPeriodEnd).getTime()
        : verifiedAt.getTime();

    const periodStart = opts.overridePeriodStart || new Date(baseMs).toISOString();
    const periodEnd = opts.overridePeriodEnd || new Date(baseMs + SUBSCRIPTION_CYCLE_DAYS * DAY_MS).toISOString();

    rawSub.status = 'active';
    rawSub.currentPeriodStart = periodStart;
    rawSub.currentPeriodEnd = periodEnd;
    rawSub.nextChargeAt = periodEnd;
    rawSub.nextBillingAt = periodEnd;
    rawSub.lastPaymentId = opts.paymentReference;
    rawSub.lastPaymentAt = verifiedIso;
    rawSub.lastPaymentMethod = 'wise_payment_link';
    rawSub.renewalReminder5dSentAt = null;
    rawSub.renewalReminder1dSentAt = null;
    rawSub.expiryNotificationSentAt = null;
    rawSub.suspendedAt = null;
    rawSub.cancelledAt = null;
    rawSub.updatedAt = verifiedIso;

    this.saveState();
    if (!opts.skipSupabaseSync) {
      await this.syncSubscriptionToSupabase(rawSub);
    }

    return {
      subscription: this.enrichSubscription(rawSub, verifiedAt),
      periodStart,
      periodEnd,
    };
  }

  /**
   * Marks subscription pending_verification when a customer submits a Wise payment link reference
   * ONLY if their trial/paid window is no longer active; never extends dates or activates access.
   */
  public async markPendingWiseLinkVerification(
    businessCode: string,
    opts?: { businessName?: string; ownerEmail?: string; now?: Date }
  ): Promise<EnrichedBusinessSubscription> {
    const code = normalizeBusinessCode(businessCode);
    const now = opts?.now || new Date();
    this.getSubscription(code, {
      businessName: opts?.businessName,
      ownerEmail: opts?.ownerEmail,
      now,
    });
    const rawSub = this.state.subscriptions[code];

    const activePeriodValid =
      rawSub.status === 'active' &&
      Boolean(rawSub.currentPeriodEnd) &&
      new Date(rawSub.currentPeriodEnd!).getTime() > now.getTime();
    const trialStillValid =
      rawSub.status === 'trialing' &&
      Boolean(rawSub.trialEndsAt) &&
      new Date(rawSub.trialEndsAt!).getTime() > now.getTime();

    // Preserve active/trial status while valid; otherwise set pending_verification (access remains blocked until approved)
    if (!activePeriodValid && !trialStillValid) {
      rawSub.status = 'pending_verification';
      rawSub.updatedAt = now.toISOString();
      this.saveState();
      await this.syncSubscriptionToSupabase(rawSub);
    }

    return this.enrichSubscription(rawSub, now);
  }

  /**
   * Called when Super Admin rejects a Wise Payment Link submission.
   * NEVER activates or extends subscription dates.
   */
  public async restoreStatusAfterWiseLinkRejection(
    businessCode: string,
    now: Date = new Date(),
    skipSupabaseSync: boolean = false
  ): Promise<EnrichedBusinessSubscription | null> {
    const code = normalizeBusinessCode(businessCode);
    const rawSub = this.state.subscriptions[code];
    if (!rawSub) {
      return null;
    }

    const nowMs = now.getTime();
    const activePeriodStillValid =
      Boolean(rawSub.currentPeriodEnd) && new Date(rawSub.currentPeriodEnd!).getTime() > nowMs;
    const trialStillValid =
      Boolean(rawSub.trialEndsAt) && new Date(rawSub.trialEndsAt!).getTime() > nowMs;

    if (activePeriodStillValid) {
      rawSub.status = 'active';
    } else if (trialStillValid) {
      rawSub.status = 'trialing';
    } else if (rawSub.currentPeriodEnd) {
      rawSub.status = 'expired';
    } else {
      rawSub.status = 'payment_required';
    }

    rawSub.updatedAt = now.toISOString();
    this.saveState();
    if (!skipSupabaseSync) {
      await this.syncSubscriptionToSupabase(rawSub);
    }

    return this.enrichSubscription(rawSub, now);
  }

  // ==========================================================================
  // Super Admin Overview & Reporting
  // ==========================================================================

  public getAdminDashboardSummary(now: Date = new Date()) {
    const subscriptions = Object.values(this.state.subscriptions)
      .map((raw) => this.evaluateAndPersist(raw, now))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    const counts = {
      totalBusinesses: subscriptions.length,
      trialing: 0,
      active: 0,
      pendingVerification: 0,
      paymentRequired: 0,
      pastDue: 0,
      suspended: 0,
      cancelled: 0,
      expired: 0,
    };

    for (const sub of subscriptions) {
      if (sub.status === 'trialing') counts.trialing += 1;
      else if (sub.status === 'active') counts.active += 1;
      else if (sub.status === 'pending_verification') counts.pendingVerification += 1;
      else if (sub.status === 'payment_required') counts.paymentRequired += 1;
      else if (sub.status === 'past_due') counts.pastDue += 1;
      else if (sub.status === 'suspended') counts.suspended += 1;
      else if (sub.status === 'cancelled') counts.cancelled += 1;
      else if (sub.status === 'expired') counts.expired += 1;
    }

    const mrrUsd = Number((counts.active * SUBSCRIPTION_PRICE_USD).toFixed(2));
    const totalCollectedUsd = Number(
      this.state.payments
        .filter((p) => p.status === 'approved')
        .reduce((acc, p) => acc + p.amount, 0)
        .toFixed(2)
    );

    return {
      pricing: {
        planName: SUBSCRIPTION_PLAN_NAME,
        monthlyPriceUsd: SUBSCRIPTION_PRICE_USD,
        currency: SUBSCRIPTION_CURRENCY,
        trialDays: SUBSCRIPTION_TRIAL_DAYS,
        cycleDays: SUBSCRIPTION_CYCLE_DAYS,
      },
      metrics: {
        ...counts,
        expiredOrCancelled: counts.expired + counts.cancelled,
        mrrUsd,
        totalCollectedUsd,
      },
      subscriptions,
      invoices: [...this.state.invoices].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      payments: [...this.state.payments].sort(
        (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      ),
      reminders: this.state.reminders.slice(0, 100),
      wiseSettings: this.getWiseSettingsForAdmin(),
    };
  }
}

export const wiseSubscriptionServerService = new WiseSubscriptionServerService();
export default wiseSubscriptionServerService;
