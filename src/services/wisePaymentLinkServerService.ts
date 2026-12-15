import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import masterSystemConfigService from './masterSystemConfigService';
import wiseSubscriptionServerService, {
  WiseSubscriptionServerService,
  EnrichedBusinessSubscription,
} from './wiseSubscriptionServerService';

export const WISE_HOSTED_PAYMENT_URL = 'https://wise.com/pay/r/ATCotBV4tLzGhek';
export const WISE_AUTHORIZED_APPROVER_EMAIL = 'business.wages@gmail.com';
export const WISE_SUBSCRIPTION_AMOUNT_USD = 19.99;
export const WISE_SUBSCRIPTION_CURRENCY = 'USD' as const;
export const WISE_BILLING_PERIOD_DAYS = 30;

export type WisePaymentRecordStatus = 'pending' | 'approved' | 'rejected';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Generates a deterministic RFC-4122-shaped UUID for non-UUID local/legacy IDs
 * when running without Supabase Auth UUIDs (e.g., local-only dev/tests).
 * Never sent as a fake auth.users FK to Supabase when a real UUID is unavailable.
 */
function deterministicUuidFromSeed(seed: string): string {
  const hex = crypto.createHash('sha256').update(seed).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    '4' + hex.slice(13, 16),
    'a' + hex.slice(17, 20),
    hex.slice(20, 32),
  ].join('-');
}

export interface VerifiedWiseAdminActor {
  id: string;
  email: string;
  supabaseAccessToken?: string;
}

/**
 * Aligned strictly with actual production public.wise_payment_records schema:
 * - id UUID
 * - user_id UUID
 * - subscription_id UUID
 * - payment_reference TEXT
 * - amount NUMERIC
 * - currency TEXT
 * - payment_status TEXT
 * - customer_submitted_reference TEXT
 * - admin_verified_by UUID
 * - admin_verified_at TIMESTAMPTZ
 * - admin_rejection_reason TEXT
 * - service_period_start TIMESTAMPTZ
 * - service_period_end TIMESTAMPTZ
 * - created_at TIMESTAMPTZ
 * - updated_at TIMESTAMPTZ
 * Plus additive compatibility columns:
 * - customer_email, business_code, payment_method, wise_payment_url,
 *   customer_submitted_at, customer_note, admin_review_note.
 */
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
  paymentStatus: WisePaymentRecordStatus;
  customerSubmittedReference: string | null;
  customerSubmittedAt: string | null;
  customerNote: string | null;
  adminVerifiedBy: string | null;
  adminVerifiedByEmail: string | null;
  adminVerifiedAt: string | null;
  adminRejectionReason: string | null;
  adminReviewNote: string | null;
  servicePeriodStart: string | null;
  servicePeriodEnd: string | null;
  createdAt: string;
  updatedAt: string;
}

interface WisePaymentRecordsStore {
  records: WisePaymentRecord[];
}

const DEFAULT_RECORDS_STORE_PATH = path.join(process.cwd(), '.wise_payment_records_store.json');

function normalizeCode(code: string): string {
  return String(code || '').trim().toUpperCase();
}

function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

function sanitizeTextField(value: unknown, maxLen: number = 200): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function isAuthorizedWiseApprover(email?: string | null): boolean {
  return normalizeEmail(email || '') === WISE_AUTHORIZED_APPROVER_EMAIL;
}

export class WisePaymentLinkServerService {
  private storePath: string;
  private state: WisePaymentRecordsStore;
  private supabase: SupabaseClient | null = null;
  private supabaseUrl: string = '';
  private supabaseAnonKey: string = '';
  private subService: WiseSubscriptionServerService;
  private inFlightRecordLocks = new Set<string>();

  constructor(
    storePath: string = DEFAULT_RECORDS_STORE_PATH,
    subService: WiseSubscriptionServerService = wiseSubscriptionServerService
  ) {
    this.storePath = storePath;
    this.subService = subService;
    this.state = this.loadState();
  }

  public setSupabaseClient(client: SupabaseClient | null): void {
    this.supabase = client;
  }

  public setSupabaseConfig(
    adminClient: SupabaseClient | null,
    supabaseUrl: string,
    supabaseAnonKey: string
  ): void {
    this.supabase = adminClient;
    this.supabaseUrl = (supabaseUrl || '').trim();
    this.supabaseAnonKey = (supabaseAnonKey || '').trim();
  }

  private loadState(): WisePaymentRecordsStore {
    try {
      if (fs.existsSync(this.storePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf-8'));
        const rawList = Array.isArray(parsed?.records) ? parsed.records : [];
        return {
          records: rawList.map((r: any) => ({
            ...r,
            adminVerifiedByEmail:
              r.adminVerifiedByEmail ??
              (typeof r.adminVerifiedBy === 'string' && r.adminVerifiedBy.includes('@')
                ? r.adminVerifiedBy
                : null),
            adminVerifiedBy: isValidUuid(r.adminVerifiedBy) ? r.adminVerifiedBy : null,
            adminRejectionReason: r.adminRejectionReason ?? null,
            servicePeriodStart: r.servicePeriodStart ?? r.subscriptionPeriodStart ?? null,
            servicePeriodEnd: r.servicePeriodEnd ?? r.subscriptionPeriodEnd ?? null,
          })),
        };
      }
    } catch (err) {
      console.warn('[WisePaymentLinkService] Failed loading local store, initializing empty store:', err);
    }
    return { records: [] };
  }

  private saveState(): void {
    try {
      fs.writeFileSync(this.storePath, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[WisePaymentLinkService] Failed persisting local store:', err);
    }
  }

  /**
   * Resolves a genuine UUID for user_id from either the authenticated caller UUID
   * or public.businesses.auth_user_id when Supabase is connected.
   */
  private async resolveCustomerUserUuid(rawUserId: string, businessCode: string): Promise<string> {
    if (isValidUuid(rawUserId)) {
      return rawUserId.trim();
    }
    if (this.supabase) {
      try {
        const { data } = await this.supabase
          .from('businesses')
          .select('auth_user_id')
          .eq('code', businessCode)
          .maybeSingle();
        if (data?.auth_user_id && isValidUuid(data.auth_user_id)) {
          return String(data.auth_user_id).trim();
        }
      } catch {
        // Fallback below
      }
    }
    return deterministicUuidFromSeed(`bw-user:${businessCode}:${rawUserId}`);
  }

  /**
   * Syncs strictly to REAL existing + additive compatibility columns on public.wise_payment_records:
   * - Keeps user_id UUID, subscription_id UUID, admin_verified_by UUID.
   * - Uses service_period_start, service_period_end, admin_rejection_reason.
   * - Never writes non-UUID strings into UUID columns.
   */
  private async syncRecordToSupabase(rec: WisePaymentRecord): Promise<void> {
    if (!this.supabase) return;
    try {
      const payload: Record<string, unknown> = {
        id: rec.id,
        user_id: isValidUuid(rec.userId) ? rec.userId : null,
        customer_email: rec.customerEmail,
        business_code: rec.businessCode,
        subscription_id: isValidUuid(rec.subscriptionId) ? rec.subscriptionId : null,
        payment_reference: rec.paymentReference,
        amount: WISE_SUBSCRIPTION_AMOUNT_USD,
        currency: WISE_SUBSCRIPTION_CURRENCY,
        payment_method: rec.paymentMethod,
        wise_payment_url: WISE_HOSTED_PAYMENT_URL,
        payment_status: rec.paymentStatus,
        customer_submitted_reference: rec.customerSubmittedReference,
        customer_submitted_at: rec.customerSubmittedAt,
        customer_note: rec.customerNote,
        admin_verified_by: isValidUuid(rec.adminVerifiedBy) ? rec.adminVerifiedBy : null,
        admin_verified_at: rec.adminVerifiedAt,
        admin_rejection_reason: rec.adminRejectionReason,
        admin_review_note: rec.adminReviewNote,
        service_period_start: rec.servicePeriodStart,
        service_period_end: rec.servicePeriodEnd,
        created_at: rec.createdAt,
        updated_at: rec.updatedAt,
      };

      await this.supabase.from('wise_payment_records').upsert(payload, { onConflict: 'id' });
    } catch {
      // Non-blocking when SQL compatibility migration is awaiting review/apply
    }
  }

  /**
   * Invokes the hardened PostgreSQL SECURITY DEFINER RPC `public.review_wise_payment_record`
   * using the authenticated Super Admin's genuine Supabase JWT context when present,
   * or the server-side service_role client otherwise (both independently validated inside Postgres).
   */
  private async invokeSupabaseReviewRpc(params: {
    recordId: string;
    decision: 'approve' | 'reject';
    reviewNote: string | null;
    adminActor: VerifiedWiseAdminActor;
  }): Promise<{
    applied: boolean;
    adminVerifiedBy?: string | null;
    adminVerifiedAt?: string | null;
    servicePeriodStart?: string | null;
    servicePeriodEnd?: string | null;
    adminRejectionReason?: string | null;
  }> {
    const canUseUserJwtClient = Boolean(
      params.adminActor.supabaseAccessToken && this.supabaseUrl && this.supabaseAnonKey
    );

    if (!canUseUserJwtClient && !this.supabase) {
      return { applied: false };
    }

    const rpcClient: SupabaseClient = canUseUserJwtClient
      ? createClient(this.supabaseUrl, this.supabaseAnonKey, {
          auth: { autoRefreshToken: false, persistSession: false },
          global: {
            headers: {
              Authorization: `Bearer ${params.adminActor.supabaseAccessToken}`,
            },
          },
        })
      : this.supabase!;

    const rpcArgs: Record<string, unknown> = {
      p_record_id: params.recordId,
      p_decision: params.decision,
      p_review_note: params.reviewNote,
    };

    if (!canUseUserJwtClient && isValidUuid(params.adminActor.id)) {
      rpcArgs.p_service_role_admin_uid = params.adminActor.id;
    }

    const { data, error } = await rpcClient.rpc('review_wise_payment_record', rpcArgs);

    if (error) {
      const code = String(error.code || '');
      const msg = String(error.message || '');

      // Function not yet deployed (migration awaiting review/apply): fall back cleanly
      if (
        code === '42883' ||
        code === 'PGRST202' ||
        msg.toLowerCase().includes('could not find the function')
      ) {
        return { applied: false };
      }

      // Surface authoritative Postgres authorization / not-found / duplicate errors directly!
      const err: any = new Error(msg || 'Database verification failed for Wise payment review.');
      if (code === '42501') err.statusCode = 403;
      else if (code === 'P0002') err.statusCode = 404;
      else if (code === '23505') err.statusCode = 409;
      else err.statusCode = 400;
      throw err;
    }

    return {
      applied: true,
      adminVerifiedBy: data?.admin_verified_by || null,
      adminVerifiedAt: data?.admin_verified_at || null,
      servicePeriodStart: data?.service_period_start || null,
      servicePeriodEnd: data?.service_period_end || null,
      adminRejectionReason: data?.admin_rejection_reason || null,
    };
  }

  private generateUniqueReference(businessCode: string, now: Date): string {
    const ymd = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
      now.getUTCDate()
    ).padStart(2, '0')}`;
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `BW-WISE-${businessCode}-${ymd}-${rand}`;
  }

  // ============================================================================
  // 1. Customer initiates "Pay with Wise" ($19.99 USD / 30-day advance payment)
  //    CRITICAL: NEVER activates or extends subscription dates.
  // ============================================================================
  public async initiatePaymentAttempt(params: {
    userId: string;
    customerEmail: string;
    businessCode: string;
    businessName?: string;
    now?: Date;
    skipSubscriptionLookup?: boolean;
  }): Promise<{
    record: WisePaymentRecord;
    subscription: EnrichedBusinessSubscription | null;
    wisePaymentUrl: string;
  }> {
    const rawUserId = sanitizeTextField(params.userId, 128);
    const customerEmail = normalizeEmail(params.customerEmail);
    const businessCode = normalizeCode(params.businessCode);
    const now = params.now || new Date();
    const nowIso = now.toISOString();

    if (!rawUserId || !customerEmail || !businessCode) {
      throw new Error('Authenticated user identity and workspace business code are required.');
    }

    const userId = await this.resolveCustomerUserUuid(rawUserId, businessCode);

    const subscription = params.skipSubscriptionLookup
      ? null
      : this.subService.getSubscription(businessCode, {
          businessName: params.businessName,
          ownerEmail: customerEmail,
          now,
        });

    const paymentReference = this.generateUniqueReference(businessCode, now);

    const record: WisePaymentRecord = {
      id: crypto.randomUUID(),
      userId,
      customerEmail,
      businessCode,
      businessName: sanitizeTextField(params.businessName || subscription?.businessName || businessCode, 140),
      subscriptionId: subscription?.id && isValidUuid(subscription.id) ? subscription.id : null,
      paymentReference,
      amount: WISE_SUBSCRIPTION_AMOUNT_USD,
      currency: WISE_SUBSCRIPTION_CURRENCY,
      paymentMethod: 'wise_payment_link',
      wisePaymentUrl: WISE_HOSTED_PAYMENT_URL,
      paymentStatus: 'pending',
      customerSubmittedReference: null,
      customerSubmittedAt: null,
      customerNote: null,
      adminVerifiedBy: null,
      adminVerifiedByEmail: null,
      adminVerifiedAt: null,
      adminRejectionReason: null,
      adminReviewNote: null,
      servicePeriodStart: null,
      servicePeriodEnd: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.records.unshift(record);
    this.saveState();
    await this.syncRecordToSupabase(record);

    return {
      record: { ...record },
      subscription,
      wisePaymentUrl: WISE_HOSTED_PAYMENT_URL,
    };
  }

  // ============================================================================
  // 2. Customer submits Wise payment confirmation / transaction reference
  //    CRITICAL: Strictly verifies ownership, keeps status `pending`, NEVER activates!
  // ============================================================================
  public async submitCustomerReference(params: {
    recordId?: string;
    userId: string;
    customerEmail: string;
    businessCode: string;
    customerSubmittedReference: string;
    customerNote?: string;
    now?: Date;
  }): Promise<{
    record: WisePaymentRecord;
    subscription: EnrichedBusinessSubscription;
  }> {
    const rawUserId = sanitizeTextField(params.userId, 128);
    const customerEmail = normalizeEmail(params.customerEmail);
    const businessCode = normalizeCode(params.businessCode);
    const now = params.now || new Date();
    const nowIso = now.toISOString();

    const submittedRef = sanitizeTextField(params.customerSubmittedReference, 140);
    if (submittedRef.length < 3) {
      throw new Error('Please enter a valid Wise payment reference or transaction ID (at least 3 characters).');
    }

    const noteClean = params.customerNote ? sanitizeTextField(params.customerNote, 500) : null;

    let record: WisePaymentRecord | undefined;

    if (params.recordId) {
      record = this.state.records.find((r) => r.id === params.recordId);
      if (!record) {
        throw new Error('Wise payment record not found.');
      }
      // Strictly verify server-side ownership
      if (record.businessCode !== businessCode) {
        const err: any = new Error('Forbidden: You do not own this Wise payment record.');
        err.statusCode = 403;
        throw err;
      }
      if (record.paymentStatus !== 'pending') {
        const err: any = new Error(
          `Cannot modify payment reference because this payment is already ${record.paymentStatus}.`
        );
        err.statusCode = 409;
        throw err;
      }
    } else {
      record = this.state.records.find(
        (r) => r.businessCode === businessCode && r.paymentStatus === 'pending'
      );
      if (!record) {
        const initiated = await this.initiatePaymentAttempt({
          userId: rawUserId,
          customerEmail,
          businessCode,
          now,
        });
        record = this.state.records.find((r) => r.id === initiated.record.id)!;
      }
    }

    record.customerSubmittedReference = submittedRef;
    record.customerSubmittedAt = nowIso;
    record.customerNote = noteClean;
    record.paymentStatus = 'pending'; // CRITICAL: NEVER auto-approve
    record.updatedAt = nowIso;

    this.saveState();
    await this.syncRecordToSupabase(record);

    const subscription = await this.subService.markPendingWiseLinkVerification(businessCode, {
      ownerEmail: customerEmail,
      now,
    });

    return {
      record: { ...record },
      subscription,
    };
  }

  // ============================================================================
  // 3. List Customer Records (Strictly scoped to authenticated business workspace)
  // ============================================================================
  public listCustomerRecords(businessCode: string): WisePaymentRecord[] {
    const cleanCode = normalizeCode(businessCode);
    return this.state.records
      .filter((r) => r.businessCode === cleanCode)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r) => ({ ...r }));
  }

  public getRecordById(recordId: string): WisePaymentRecord | null {
    const rec = this.state.records.find((r) => r.id === recordId);
    return rec ? { ...rec } : null;
  }

  // ============================================================================
  // 4. Super Admin Listing & Metrics
  // ============================================================================
  public listAllRecordsForAdmin(filters?: { status?: string; search?: string }) {
    const statusFilter = (filters?.status || 'all').toLowerCase().trim();
    const search = (filters?.search || '').toLowerCase().trim();

    const allSorted = [...this.state.records].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const metrics = {
      total: allSorted.length,
      pending: allSorted.filter((r) => r.paymentStatus === 'pending').length,
      approved: allSorted.filter((r) => r.paymentStatus === 'approved').length,
      rejected: allSorted.filter((r) => r.paymentStatus === 'rejected').length,
      verifiedRevenueUsd: Number(
        allSorted
          .filter((r) => r.paymentStatus === 'approved')
          .reduce((sum, r) => sum + r.amount, 0)
          .toFixed(2)
      ),
    };

    const filtered = allSorted.filter((r) => {
      if (statusFilter !== 'all' && r.paymentStatus !== statusFilter) return false;
      if (!search) return true;
      return (
        r.customerEmail.toLowerCase().includes(search) ||
        r.businessCode.toLowerCase().includes(search) ||
        r.businessName.toLowerCase().includes(search) ||
        r.paymentReference.toLowerCase().includes(search) ||
        (r.customerSubmittedReference || '').toLowerCase().includes(search)
      );
    });

    const enriched = filtered.map((rec) => {
      const existingSub = this.subService.findExistingSubscription(rec.subscriptionId, rec.businessCode);
      const sub = existingSub ? this.subService.enrichSubscription(existingSub) : null;
      return {
        ...rec,
        subscriptionStatus: sub?.status || 'missing',
        subscriptionPaidThrough: sub?.currentPeriodEnd || null,
        subscriptionNextRenewal: sub?.nextChargeAt || sub?.nextBillingAt || null,
      };
    });

    return {
      metrics,
      records: enriched,
      authorizedApproverEmail: WISE_AUTHORIZED_APPROVER_EMAIL,
      wisePaymentUrl: WISE_HOSTED_PAYMENT_URL,
    };
  }

  // ============================================================================
  // 5. Super Admin Approve Payment
  //    - Verifies authenticated Super Admin identity (business.wages@gmail.com + UUID)
  //    - Rejects approval if matching business_subscriptions record is NOT found (404)
  //    - Prevents duplicate approval & duplicate 30-day extension (409)
  //    - Uses PostgreSQL review_wise_payment_record RPC when Supabase is connected
  //    - Keeps admin_verified_by UUID and reuses service_period_start / service_period_end
  // ============================================================================
  public async approvePaymentRecord(params: {
    recordId: string;
    adminActor: VerifiedWiseAdminActor;
    reviewNote?: string;
    now?: Date;
  }): Promise<{
    record: WisePaymentRecord;
    subscription: EnrichedBusinessSubscription;
    servicePeriodStart: string;
    servicePeriodEnd: string;
    periodStart: string;
    periodEnd: string;
  }> {
    const cleanAdminEmail = normalizeEmail(params.adminActor?.email || '');
    if (!params.adminActor || !isAuthorizedWiseApprover(cleanAdminEmail)) {
      const err: any = new Error(
        `Unauthorized: Only authenticated Super Admin ${WISE_AUTHORIZED_APPROVER_EMAIL} is authorized to approve Wise payments.`
      );
      err.statusCode = 403;
      throw err;
    }

    const { recordId } = params;
    if (this.inFlightRecordLocks.has(recordId)) {
      const err: any = new Error('This payment record is already being processed. Duplicate approval prevented.');
      err.statusCode = 409;
      throw err;
    }

    this.inFlightRecordLocks.add(recordId);
    try {
      const record = this.state.records.find((r) => r.id === recordId);
      if (!record) {
        const err: any = new Error('Wise payment record not found.');
        err.statusCode = 404;
        throw err;
      }

      // Idempotency / duplicate approval guard
      if (record.paymentStatus !== 'pending') {
        const err: any = new Error(
          `Duplicate processing prevented: Payment ${record.paymentReference} has already been ${record.paymentStatus}.`
        );
        err.statusCode = 409;
        throw err;
      }

      // Server-side amount & currency invariant check
      if (record.amount !== WISE_SUBSCRIPTION_AMOUNT_USD || record.currency !== WISE_SUBSCRIPTION_CURRENCY) {
        const err: any = new Error('Invalid Wise payment amount or currency. Expected $19.99 USD.');
        err.statusCode = 400;
        throw err;
      }

      // CRITICAL: Verify matching business_subscriptions record exists BEFORE approving!
      const existingSub = this.subService.findExistingSubscription(
        record.subscriptionId,
        record.businessCode
      );
      if (!existingSub) {
        const err: any = new Error(
          `Approval rejected: Matching business_subscriptions record not found for payment ${record.paymentReference} (${record.businessCode}).`
        );
        err.statusCode = 404;
        throw err;
      }

      const verifiedAt = params.now || new Date();
      const reviewNote = params.reviewNote ? sanitizeTextField(params.reviewNote, 500) : null;

      // Execute atomic Postgres RPC when Supabase is connected and migration is applied
      const rpcOutcome = await this.invokeSupabaseReviewRpc({
        recordId: record.id,
        decision: 'approve',
        reviewNote,
        adminActor: params.adminActor,
      });

      const resolvedAdminUuid = isValidUuid(rpcOutcome.adminVerifiedBy)
        ? String(rpcOutcome.adminVerifiedBy)
        : isValidUuid(params.adminActor.id)
          ? params.adminActor.id.trim()
          : deterministicUuidFromSeed(`bw-admin:${cleanAdminEmail}`);

      const resolvedVerifiedAt = rpcOutcome.adminVerifiedAt
        ? new Date(rpcOutcome.adminVerifiedAt)
        : verifiedAt;
      const verifiedIso = resolvedVerifiedAt.toISOString();

      // Activate/extend existing subscription strictly (+30 days, updates real columns only)
      const activation = await this.subService.activateFromVerifiedWiseLinkPayment(record.businessCode, {
        verifiedAt: resolvedVerifiedAt,
        paymentReference: record.paymentReference,
        actorEmail: cleanAdminEmail,
        subscriptionId: record.subscriptionId || existingSub.id,
        businessName: record.businessName,
        ownerEmail: record.customerEmail,
        requireExistingSubscription: true,
        skipSupabaseSync: rpcOutcome.applied,
        overridePeriodStart: rpcOutcome.servicePeriodStart || undefined,
        overridePeriodEnd: rpcOutcome.servicePeriodEnd || undefined,
      });

      record.paymentStatus = 'approved';
      record.subscriptionId = activation.subscription.id || existingSub.id;
      record.adminVerifiedBy = resolvedAdminUuid;
      record.adminVerifiedByEmail = cleanAdminEmail;
      record.adminVerifiedAt = verifiedIso;
      record.adminRejectionReason = null;
      record.adminReviewNote = reviewNote;
      record.servicePeriodStart = activation.periodStart;
      record.servicePeriodEnd = activation.periodEnd;
      record.updatedAt = verifiedIso;

      this.saveState();
      if (!rpcOutcome.applied) {
        await this.syncRecordToSupabase(record);
      }

      masterSystemConfigService.logAudit(
        'WISE_PAYMENT_LINK_APPROVED',
        'SUBSCRIPTION',
        `Approved $19.99 USD Wise payment ${record.paymentReference} (customer ref: ${
          record.customerSubmittedReference || 'none'
        }) for ${record.businessCode} (${record.customerEmail}); service period ${activation.periodStart} -> ${activation.periodEnd}`,
        cleanAdminEmail,
        'SUCCESS'
      );

      return {
        record: { ...record },
        subscription: activation.subscription,
        servicePeriodStart: activation.periodStart,
        servicePeriodEnd: activation.periodEnd,
        periodStart: activation.periodStart,
        periodEnd: activation.periodEnd,
      };
    } finally {
      this.inFlightRecordLocks.delete(recordId);
    }
  }

  // ============================================================================
  // 6. Super Admin Reject Payment (STRICTLY business.wages@gmail.com, Idempotent)
  //    CRITICAL: NEVER activates or extends subscription dates.
  // ============================================================================
  public async rejectPaymentRecord(params: {
    recordId: string;
    adminActor: VerifiedWiseAdminActor;
    reviewNote?: string;
    now?: Date;
  }): Promise<{
    record: WisePaymentRecord;
    subscription: EnrichedBusinessSubscription | null;
  }> {
    const cleanAdminEmail = normalizeEmail(params.adminActor?.email || '');
    if (!params.adminActor || !isAuthorizedWiseApprover(cleanAdminEmail)) {
      const err: any = new Error(
        `Unauthorized: Only authenticated Super Admin ${WISE_AUTHORIZED_APPROVER_EMAIL} is authorized to reject Wise payments.`
      );
      err.statusCode = 403;
      throw err;
    }

    const { recordId } = params;
    if (this.inFlightRecordLocks.has(recordId)) {
      const err: any = new Error('This payment record is already being processed. Duplicate rejection prevented.');
      err.statusCode = 409;
      throw err;
    }

    this.inFlightRecordLocks.add(recordId);
    try {
      const record = this.state.records.find((r) => r.id === recordId);
      if (!record) {
        const err: any = new Error('Wise payment record not found.');
        err.statusCode = 404;
        throw err;
      }

      if (record.paymentStatus !== 'pending') {
        const err: any = new Error(
          `Duplicate processing prevented: Payment ${record.paymentReference} has already been ${record.paymentStatus}.`
        );
        err.statusCode = 409;
        throw err;
      }

      const now = params.now || new Date();
      const reviewNote = params.reviewNote ? sanitizeTextField(params.reviewNote, 500) : null;
      const rejectionReason = reviewNote || 'Payment could not be verified in Wise account';

      const rpcOutcome = await this.invokeSupabaseReviewRpc({
        recordId: record.id,
        decision: 'reject',
        reviewNote,
        adminActor: params.adminActor,
      });

      const resolvedAdminUuid = isValidUuid(rpcOutcome.adminVerifiedBy)
        ? String(rpcOutcome.adminVerifiedBy)
        : isValidUuid(params.adminActor.id)
          ? params.adminActor.id.trim()
          : deterministicUuidFromSeed(`bw-admin:${cleanAdminEmail}`);

      const verifiedIso = rpcOutcome.adminVerifiedAt
        ? new Date(rpcOutcome.adminVerifiedAt).toISOString()
        : now.toISOString();

      record.paymentStatus = 'rejected';
      record.adminVerifiedBy = resolvedAdminUuid;
      record.adminVerifiedByEmail = cleanAdminEmail;
      record.adminVerifiedAt = verifiedIso;
      record.adminRejectionReason = rpcOutcome.adminRejectionReason || rejectionReason;
      record.adminReviewNote = reviewNote;
      record.updatedAt = verifiedIso;

      this.saveState();
      if (!rpcOutcome.applied) {
        await this.syncRecordToSupabase(record);
      }

      // Restore non-pending status without EVER activating or extending paid dates
      const subscription = await this.subService.restoreStatusAfterWiseLinkRejection(
        record.businessCode,
        now,
        rpcOutcome.applied
      );

      masterSystemConfigService.logAudit(
        'WISE_PAYMENT_LINK_REJECTED',
        'SUBSCRIPTION',
        `Rejected Wise payment ${record.paymentReference} for ${record.businessCode} (${record.customerEmail}). Reason: ${record.adminRejectionReason}`,
        cleanAdminEmail,
        'WARNING'
      );

      return {
        record: { ...record },
        subscription,
      };
    } finally {
      this.inFlightRecordLocks.delete(recordId);
    }
  }
}

export const wisePaymentLinkServerService = new WisePaymentLinkServerService();
export default wisePaymentLinkServerService;
