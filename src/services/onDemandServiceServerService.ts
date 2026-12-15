import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import masterSystemConfigService from './masterSystemConfigService';
import { validateSafeHttpUrl } from './wiseSubscriptionServerService';

export type OnDemandServiceType =
  | 'website_development'
  | 'digital_marketing'
  | 'local_seo'
  | 'back_office_support'
  | 'data_entry'
  | 'inventory_management'
  | 'invoice_processing'
  | 'other_business_support';

export const ON_DEMAND_SERVICE_CATALOG: Array<{
  code: OnDemandServiceType;
  label: string;
  category: 'Digital Solutions' | 'Remote Business Support';
  description: string;
}> = [
  {
    code: 'website_development',
    label: 'Website Development & Software',
    category: 'Digital Solutions',
    description: 'Corporate websites, portals, landing pages, and custom web applications.',
  },
  {
    code: 'digital_marketing',
    label: 'Digital Marketing',
    category: 'Digital Solutions',
    description: 'Campaign strategy, content marketing, lead acquisition, and conversion optimization.',
  },
  {
    code: 'local_seo',
    label: 'Local SEO & Search Visibility',
    category: 'Digital Solutions',
    description: 'Technical SEO, local search listings, on-page optimization, and ranking audits.',
  },
  {
    code: 'back_office_support',
    label: 'Back-Office & Virtual Assistant Support',
    category: 'Remote Business Support',
    description: 'Dedicated remote administrative operations, scheduling, email handling, and coordination.',
  },
  {
    code: 'data_entry',
    label: 'Data Entry & Reporting',
    category: 'Remote Business Support',
    description: 'Structured data processing, spreadsheet cleanup, CRM updates, and operational dashboards.',
  },
  {
    code: 'inventory_management',
    label: 'Inventory & Product Management',
    category: 'Remote Business Support',
    description: 'SKU catalog updates, stock reconciliation, supplier tracking, and marketplace listings.',
  },
  {
    code: 'invoice_processing',
    label: 'Invoice Processing & Accounts Admin',
    category: 'Remote Business Support',
    description: 'Vendor bill entry, customer invoicing preparation, reconciliation, and accounts tracking.',
  },
  {
    code: 'other_business_support',
    label: 'Other Digital / Business Support',
    category: 'Remote Business Support',
    description: 'Custom outsourced operational workflows tailored to your business requirements.',
  },
];

export type ServiceRequestStatus =
  | 'submitted'
  | 'reviewing'
  | 'quotation_sent'
  | 'accepted'
  | 'rejected'
  | 'payment_pending'
  | 'paid'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export const ALLOWED_SERVICE_REQUEST_STATUSES: ServiceRequestStatus[] = [
  'submitted',
  'reviewing',
  'quotation_sent',
  'accepted',
  'rejected',
  'payment_pending',
  'paid',
  'in_progress',
  'completed',
  'cancelled',
];

export type QuotationPricingModel = 'project' | 'hourly' | 'task' | 'recurring';
export type ServiceQuotationStatus = 'sent' | 'accepted' | 'rejected' | 'expired' | 'superseded';
export type ServiceInvoiceStatus = 'unpaid' | 'pending_verification' | 'paid' | 'rejected' | 'cancelled';
export type ServicePaymentStatus = 'pending_verification' | 'approved' | 'rejected';

export interface ServiceRequestRecord {
  id: string;
  requestNumber: string;
  businessCode: string | null;
  leadId: string | null;
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string | null;
  businessName: string | null;
  serviceType: OnDemandServiceType;
  title: string;
  description: string;
  desiredTimeline: string | null;
  preferredCurrency: string;
  status: ServiceRequestStatus;
  internalNotes: string | null;
  deliveryNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceQuotationRecord {
  id: string;
  quotationNumber: string;
  serviceRequestId: string;
  businessCode: string | null;
  pricingModel: QuotationPricingModel;
  scopeSummary: string;
  deliverables: string[];
  amount: number;
  currency: string;
  validUntil: string | null;
  status: ServiceQuotationStatus;
  sentBy: string;
  sentAt: string;
  customerResponseNote: string | null;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceInvoiceRecord {
  id: string;
  invoiceNumber: string;
  paymentReference: string;
  serviceRequestId: string;
  quotationId: string;
  businessCode: string | null;
  businessName: string | null;
  customerEmail: string;
  amount: number;
  currency: string;
  status: ServiceInvoiceStatus;
  dueDate: string;
  paidAt: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ServicePaymentRecord {
  id: string;
  serviceInvoiceId: string;
  invoiceNumber: string;
  serviceRequestId: string;
  businessCode: string | null;
  businessName: string | null;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentReference: string;
  senderName: string | null;
  transferDate: string | null;
  proofUrl: string | null;
  proofNote: string | null;
  status: ServicePaymentStatus;
  submittedBy: string;
  submittedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
}

interface OnDemandServicesStoreState {
  requests: ServiceRequestRecord[];
  quotations: ServiceQuotationRecord[];
  invoices: ServiceInvoiceRecord[];
  payments: ServicePaymentRecord[];
}

const DEFAULT_STORE_PATH = path.join(process.cwd(), '.ondemand_services_store.json');
const ALLOWED_SERVICE_TYPES = new Set<string>(ON_DEMAND_SERVICE_CATALOG.map((c) => c.code));
const ALLOWED_PRICING_MODELS = new Set<QuotationPricingModel>(['project', 'hourly', 'task', 'recurring']);
const ALLOWED_CURRENCIES = new Set(['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'SGD', 'AED']);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeText(val: unknown, maxLen: number = 1000): string {
  return String(val ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeCurrency(val: unknown): string {
  const code = String(val || 'USD').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(code) && ALLOWED_CURRENCIES.has(code)) {
    return code;
  }
  return 'USD';
}

export class OnDemandServiceServerService {
  private storePath: string;
  private state: OnDemandServicesStoreState;
  private supabase: SupabaseClient | null = null;

  constructor(storePath: string = DEFAULT_STORE_PATH) {
    this.storePath = storePath;
    this.state = this.loadState();
  }

  public setSupabaseClient(client: SupabaseClient | null): void {
    this.supabase = client;
  }

  private loadState(): OnDemandServicesStoreState {
    try {
      if (fs.existsSync(this.storePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf-8'));
        return {
          requests: Array.isArray(parsed?.requests) ? parsed.requests : [],
          quotations: Array.isArray(parsed?.quotations) ? parsed.quotations : [],
          invoices: Array.isArray(parsed?.invoices) ? parsed.invoices : [],
          payments: Array.isArray(parsed?.payments) ? parsed.payments : [],
        };
      }
    } catch (err) {
      console.warn('[OnDemandService] Failed reading local store, starting fresh:', err);
    }
    return { requests: [], quotations: [], invoices: [], payments: [] };
  }

  private saveState(): void {
    try {
      fs.writeFileSync(this.storePath, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[OnDemandService] Failed persisting local store:', err);
    }
  }

  private async syncRequest(req: ServiceRequestRecord): Promise<void> {
    if (!this.supabase) return;
    try {
      await this.supabase.from('service_requests').upsert(
        {
          id: req.id,
          request_number: req.requestNumber,
          business_code: req.businessCode,
          lead_id: req.leadId,
          requester_name: req.requesterName,
          requester_email: req.requesterEmail,
          requester_phone: req.requesterPhone,
          business_name: req.businessName,
          service_type: req.serviceType,
          title: req.title,
          description: req.description,
          desired_timeline: req.desiredTimeline,
          preferred_currency: req.preferredCurrency,
          status: req.status,
          internal_notes: req.internalNotes,
          delivery_notes: req.deliveryNotes,
          updated_at: req.updatedAt,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Non-blocking when migration is pending review
    }
  }

  private async syncQuotation(q: ServiceQuotationRecord): Promise<void> {
    if (!this.supabase) return;
    try {
      await this.supabase.from('service_quotations').upsert(
        {
          id: q.id,
          quotation_number: q.quotationNumber,
          service_request_id: q.serviceRequestId,
          business_code: q.businessCode,
          pricing_model: q.pricingModel,
          scope_summary: q.scopeSummary,
          deliverables: q.deliverables,
          amount: q.amount,
          currency: q.currency,
          valid_until: q.validUntil,
          status: q.status,
          sent_by: q.sentBy,
          sent_at: q.sentAt,
          customer_response_note: q.customerResponseNote,
          responded_at: q.respondedAt,
          updated_at: q.updatedAt,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Non-blocking
    }
  }

  private async syncInvoice(inv: ServiceInvoiceRecord): Promise<void> {
    if (!this.supabase) return;
    try {
      await this.supabase.from('service_invoices').upsert(
        {
          id: inv.id,
          invoice_number: inv.invoiceNumber,
          payment_reference: inv.paymentReference,
          service_request_id: inv.serviceRequestId,
          quotation_id: inv.quotationId,
          business_code: inv.businessCode,
          customer_email: inv.customerEmail,
          amount: inv.amount,
          currency: inv.currency,
          status: inv.status,
          due_date: inv.dueDate,
          paid_at: inv.paidAt,
          notes: inv.notes,
          updated_at: inv.updatedAt,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Non-blocking
    }
  }

  private async syncPayment(pay: ServicePaymentRecord): Promise<void> {
    if (!this.supabase) return;
    try {
      await this.supabase.from('service_payments').upsert(
        {
          id: pay.id,
          service_invoice_id: pay.serviceInvoiceId,
          service_request_id: pay.serviceRequestId,
          business_code: pay.businessCode,
          amount: pay.amount,
          currency: pay.currency,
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
      // Non-blocking
    }
  }

  // ==========================================================================
  // 1. Submit Service Request (Authenticated Business OR Standalone Customer)
  // ==========================================================================

  public async createServiceRequest(input: {
    businessCode?: string | null;
    leadId?: string | null;
    requesterName: string;
    requesterEmail: string;
    requesterPhone?: string;
    businessName?: string;
    serviceType: string;
    title: string;
    description: string;
    desiredTimeline?: string;
    preferredCurrency?: string;
  }): Promise<ServiceRequestRecord> {
    const requesterName = sanitizeText(input.requesterName, 140);
    const requesterEmail = sanitizeText(input.requesterEmail, 160).toLowerCase();
    const title = sanitizeText(input.title, 200);
    const description = sanitizeText(input.description, 3000);
    const serviceTypeRaw = sanitizeText(input.serviceType, 64).toLowerCase();

    if (requesterName.length < 2) {
      throw new Error('Requester name is required (at least 2 characters).');
    }
    if (!EMAIL_PATTERN.test(requesterEmail)) {
      throw new Error('A valid requester email address is required.');
    }
    if (!ALLOWED_SERVICE_TYPES.has(serviceTypeRaw)) {
      throw new Error('Please choose a valid on-demand service category.');
    }
    if (title.length < 4) {
      throw new Error('Please provide a clear request title (at least 4 characters).');
    }
    if (description.length < 10) {
      throw new Error('Please describe your service requirements (at least 10 characters).');
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const yyyyMm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    const requestNumber = `BWS-${yyyyMm}-${rand}`;

    const businessCode = input.businessCode ? sanitizeText(input.businessCode, 40).toUpperCase() : null;

    const record: ServiceRequestRecord = {
      id: crypto.randomUUID(),
      requestNumber,
      businessCode,
      leadId: input.leadId || null,
      requesterName,
      requesterEmail,
      requesterPhone: input.requesterPhone ? sanitizeText(input.requesterPhone, 40) : null,
      businessName: input.businessName ? sanitizeText(input.businessName, 160) : null,
      serviceType: serviceTypeRaw as OnDemandServiceType,
      title,
      description,
      desiredTimeline: input.desiredTimeline ? sanitizeText(input.desiredTimeline, 120) : null,
      preferredCurrency: normalizeCurrency(input.preferredCurrency || 'USD'),
      status: 'submitted',
      internalNotes: null,
      deliveryNotes: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.requests.unshift(record);
    this.saveState();
    await this.syncRequest(record);

    return { ...record };
  }

  // ==========================================================================
  // 2. Customer Tenant-Isolated Workspace View
  // ==========================================================================

  public getCustomerServicesBundle(businessCode: string) {
    const code = businessCode.trim().toUpperCase();
    const requests = this.state.requests
      .filter((r) => r.businessCode === code)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const requestIds = new Set(requests.map((r) => r.id));

    const quotations = this.state.quotations
      .filter((q) => q.businessCode === code || requestIds.has(q.serviceRequestId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const invoices = this.state.invoices
      .filter((i) => i.businessCode === code || requestIds.has(i.serviceRequestId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const payments = this.state.payments
      .filter((p) => p.businessCode === code || requestIds.has(p.serviceRequestId))
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

    return {
      catalog: ON_DEMAND_SERVICE_CATALOG,
      requests,
      quotations,
      invoices,
      payments,
    };
  }

  // ==========================================================================
  // 3. Super Admin: Update Status / Prepare & Send Custom Quotation
  // ==========================================================================

  public async adminUpdateRequestStatus(
    requestId: string,
    updates: {
      status?: ServiceRequestStatus;
      internalNotes?: string;
      deliveryNotes?: string;
      actorEmail: string;
    }
  ): Promise<ServiceRequestRecord> {
    const req = this.state.requests.find((r) => r.id === requestId);
    if (!req) {
      throw new Error('Service request not found.');
    }

    if (updates.status !== undefined) {
      if (!ALLOWED_SERVICE_REQUEST_STATUSES.includes(updates.status)) {
        throw new Error(`Invalid service request status: ${updates.status}`);
      }
      req.status = updates.status;
    }
    if (updates.internalNotes !== undefined) {
      req.internalNotes = sanitizeText(updates.internalNotes, 2000) || null;
    }
    if (updates.deliveryNotes !== undefined) {
      req.deliveryNotes = sanitizeText(updates.deliveryNotes, 2000) || null;
    }
    req.updatedAt = new Date().toISOString();

    this.saveState();
    await this.syncRequest(req);

    masterSystemConfigService.logAudit(
      'SERVICE_REQUEST_UPDATED',
      'SERVICES',
      `Updated service request ${req.requestNumber} -> status=${req.status}`,
      updates.actorEmail,
      'SUCCESS'
    );

    return { ...req };
  }

  public async createQuotation(
    requestId: string,
    payload: {
      pricingModel: QuotationPricingModel;
      scopeSummary: string;
      deliverables?: string[];
      amount: number;
      currency: string;
      validDays?: number;
      actorEmail: string;
    }
  ): Promise<{ quotation: ServiceQuotationRecord; request: ServiceRequestRecord }> {
    const req = this.state.requests.find((r) => r.id === requestId);
    if (!req) {
      throw new Error('Service request not found.');
    }

    const amount = Number(payload.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      throw new Error('Quotation amount must be a positive number.');
    }

    const pricingModel = ALLOWED_PRICING_MODELS.has(payload.pricingModel)
      ? payload.pricingModel
      : 'project';
    const currency = normalizeCurrency(payload.currency || req.preferredCurrency || 'USD');
    const scopeSummary = sanitizeText(payload.scopeSummary, 2500);
    if (scopeSummary.length < 5) {
      throw new Error('Please provide a quotation scope summary.');
    }

    const deliverables = Array.isArray(payload.deliverables)
      ? payload.deliverables.map((d) => sanitizeText(d, 240)).filter(Boolean).slice(0, 20)
      : [];

    const now = new Date();
    const nowIso = now.toISOString();
    const validDays = Math.max(1, Math.min(90, Math.floor(Number(payload.validDays || 14))));
    const validUntil = new Date(now.getTime() + validDays * 24 * 60 * 60 * 1000).toISOString();

    // Supersede any earlier pending 'sent' quotation for this request
    for (const q of this.state.quotations) {
      if (q.serviceRequestId === requestId && q.status === 'sent') {
        q.status = 'superseded';
        q.updatedAt = nowIso;
      }
    }

    const yyyyMm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();

    const quotation: ServiceQuotationRecord = {
      id: crypto.randomUUID(),
      quotationNumber: `QTN-${yyyyMm}-${rand}`,
      serviceRequestId: req.id,
      businessCode: req.businessCode,
      pricingModel,
      scopeSummary,
      deliverables,
      amount: Number(amount.toFixed(2)),
      currency,
      validUntil,
      status: 'sent',
      sentBy: payload.actorEmail,
      sentAt: nowIso,
      customerResponseNote: null,
      respondedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    req.status = 'quotation_sent';
    req.updatedAt = nowIso;

    this.state.quotations.unshift(quotation);
    this.saveState();
    await Promise.all([this.syncQuotation(quotation), this.syncRequest(req)]);

    masterSystemConfigService.logAudit(
      'SERVICE_QUOTATION_SENT',
      'SERVICES',
      `Sent custom quotation ${quotation.quotationNumber} (${quotation.amount} ${quotation.currency}, ${pricingModel}) for ${req.requestNumber}`,
      payload.actorEmail,
      'SUCCESS'
    );

    return { quotation: { ...quotation }, request: { ...req } };
  }

  // ==========================================================================
  // 4. Customer Accepts or Rejects Quotation (Generates Separate Service Invoice)
  // ==========================================================================

  public async respondToQuotation(
    quotationId: string,
    params: {
      businessCode: string;
      decision: 'accept' | 'reject';
      note?: string;
      actorEmail: string;
    }
  ): Promise<{
    quotation: ServiceQuotationRecord;
    request: ServiceRequestRecord;
    invoice: ServiceInvoiceRecord | null;
  }> {
    const code = params.businessCode.trim().toUpperCase();
    const quotation = this.state.quotations.find((q) => q.id === quotationId);
    if (!quotation) {
      throw new Error('Service quotation not found.');
    }

    const req = this.state.requests.find((r) => r.id === quotation.serviceRequestId);
    if (!req) {
      throw new Error('Associated service request not found.');
    }

    // Strict tenant ownership check
    if (req.businessCode !== code) {
      const err: any = new Error('Forbidden: You do not have access to this service quotation.');
      err.statusCode = 403;
      throw err;
    }

    if (quotation.status !== 'sent') {
      throw new Error(`Quotation cannot be updated because its status is already '${quotation.status}'.`);
    }

    const now = new Date();
    const nowIso = now.toISOString();
    quotation.customerResponseNote = params.note ? sanitizeText(params.note, 500) : null;
    quotation.respondedAt = nowIso;
    quotation.updatedAt = nowIso;

    if (params.decision === 'reject') {
      quotation.status = 'rejected';
      req.status = 'rejected';
      req.updatedAt = nowIso;
      this.saveState();
      await Promise.all([this.syncQuotation(quotation), this.syncRequest(req)]);
      return { quotation: { ...quotation }, request: { ...req }, invoice: null };
    }

    // ACCEPT: mark quotation accepted & generate a completely separate Service Invoice
    quotation.status = 'accepted';
    req.status = 'payment_pending';
    req.updatedAt = nowIso;

    const yyyyMm = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    const invoiceNumber = `INV-SVC-${yyyyMm}-${rand}`;
    const paymentReference = `BW-SVC-${code || 'EXT'}-${yyyyMm}-${rand.slice(0, 4)}`;
    const dueDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const invoice: ServiceInvoiceRecord = {
      id: crypto.randomUUID(),
      invoiceNumber,
      paymentReference,
      serviceRequestId: req.id,
      quotationId: quotation.id,
      businessCode: req.businessCode,
      businessName: req.businessName,
      customerEmail: req.requesterEmail,
      amount: quotation.amount,
      currency: quotation.currency,
      status: 'unpaid',
      dueDate,
      paidAt: null,
      notes: `On-Demand Service Invoice for ${req.title} (${quotation.quotationNumber}) — Strictly separate from software subscription`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    this.state.invoices.unshift(invoice);
    this.saveState();
    await Promise.all([
      this.syncQuotation(quotation),
      this.syncRequest(req),
      this.syncInvoice(invoice),
    ]);

    return {
      quotation: { ...quotation },
      request: { ...req },
      invoice: { ...invoice },
    };
  }

  // ==========================================================================
  // 5. Submit Service Payment Proof & Super Admin Verification (Isolated Stream)
  // ==========================================================================

  public async submitServicePaymentProof(
    invoiceId: string,
    payload: {
      businessCode: string;
      paymentReference: string;
      paymentMethod?: string;
      senderName?: string;
      transferDate?: string;
      proofUrl?: string;
      proofNote?: string;
      submittedBy: string;
    }
  ): Promise<{ payment: ServicePaymentRecord; invoice: ServiceInvoiceRecord }> {
    const code = payload.businessCode.trim().toUpperCase();
    const invoice = this.state.invoices.find((i) => i.id === invoiceId);
    if (!invoice) {
      throw new Error('Service invoice not found.');
    }

    if (invoice.businessCode !== code) {
      const err: any = new Error('Forbidden: You do not have access to this service invoice.');
      err.statusCode = 403;
      throw err;
    }

    if (invoice.status === 'paid') {
      throw new Error('This service invoice has already been paid.');
    }

    const refClean = sanitizeText(payload.paymentReference, 120);
    if (refClean.length < 3) {
      throw new Error('Please provide your payment reference (at least 3 characters).');
    }

    const urlCheck = validateSafeHttpUrl(payload.proofUrl);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error || 'Invalid payment proof URL.');
    }

    const nowIso = new Date().toISOString();
    const payment: ServicePaymentRecord = {
      id: crypto.randomUUID(),
      serviceInvoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      serviceRequestId: invoice.serviceRequestId,
      businessCode: invoice.businessCode,
      businessName: invoice.businessName,
      amount: invoice.amount,
      currency: invoice.currency,
      paymentMethod: sanitizeText(payload.paymentMethod || 'wise_bank_transfer', 64) || 'wise_bank_transfer',
      paymentReference: refClean,
      senderName: payload.senderName ? sanitizeText(payload.senderName, 140) : null,
      transferDate: payload.transferDate ? sanitizeText(payload.transferDate, 32) : null,
      proofUrl: urlCheck.value,
      proofNote: payload.proofNote ? sanitizeText(payload.proofNote, 600) : null,
      status: 'pending_verification', // NEVER auto-mark paid
      submittedBy: sanitizeText(payload.submittedBy, 160),
      submittedAt: nowIso,
      reviewedBy: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    invoice.status = 'pending_verification';
    invoice.updatedAt = nowIso;

    this.state.payments.unshift(payment);
    this.saveState();
    await Promise.all([this.syncPayment(payment), this.syncInvoice(invoice)]);

    return { payment: { ...payment }, invoice: { ...invoice } };
  }

  public async reviewServicePayment(
    paymentId: string,
    params: {
      decision: 'approve' | 'reject';
      reviewNote?: string;
      actorEmail: string;
    }
  ): Promise<{
    payment: ServicePaymentRecord;
    invoice: ServiceInvoiceRecord;
    request: ServiceRequestRecord;
  }> {
    const payment = this.state.payments.find((p) => p.id === paymentId);
    if (!payment) {
      throw new Error('Service payment record not found.');
    }
    if (payment.status !== 'pending_verification') {
      throw new Error(`Service payment has already been ${payment.status}.`);
    }

    const invoice = this.state.invoices.find((i) => i.id === payment.serviceInvoiceId);
    if (!invoice) {
      throw new Error('Associated service invoice not found.');
    }

    const req = this.state.requests.find((r) => r.id === payment.serviceRequestId);
    if (!req) {
      throw new Error('Associated service request not found.');
    }

    const nowIso = new Date().toISOString();
    payment.reviewedBy = params.actorEmail;
    payment.reviewedAt = nowIso;
    payment.reviewNote = params.reviewNote ? sanitizeText(params.reviewNote, 500) : null;
    payment.updatedAt = nowIso;

    if (params.decision === 'approve') {
      payment.status = 'approved';
      invoice.status = 'paid';
      invoice.paidAt = nowIso;
      invoice.updatedAt = nowIso;
      if (req.status === 'payment_pending' || req.status === 'accepted') {
        req.status = 'paid';
        req.updatedAt = nowIso;
      }

      masterSystemConfigService.logAudit(
        'SERVICE_PAYMENT_APPROVED',
        'SERVICES',
        `Approved on-demand service payment (${payment.amount} ${payment.currency}, ref ${payment.paymentReference}) for ${req.requestNumber}`,
        params.actorEmail,
        'SUCCESS'
      );
    } else {
      payment.status = 'rejected';
      invoice.status = 'rejected';
      invoice.updatedAt = nowIso;
      req.status = 'payment_pending';
      req.updatedAt = nowIso;

      masterSystemConfigService.logAudit(
        'SERVICE_PAYMENT_REJECTED',
        'SERVICES',
        `Rejected on-demand service payment (ref ${payment.paymentReference}) for ${req.requestNumber}`,
        params.actorEmail,
        'WARNING'
      );
    }

    this.saveState();
    await Promise.all([
      this.syncPayment(payment),
      this.syncInvoice(invoice),
      this.syncRequest(req),
    ]);

    return {
      payment: { ...payment },
      invoice: { ...invoice },
      request: { ...req },
    };
  }

  // ==========================================================================
  // 6. Super Admin Services Overview & Reporting
  // ==========================================================================

  public getAdminServicesSummary() {
    const counts = {
      totalRequests: this.state.requests.length,
      submitted: 0,
      reviewing: 0,
      quotationSent: 0,
      accepted: 0,
      rejected: 0,
      paymentPending: 0,
      paid: 0,
      inProgress: 0,
      completed: 0,
      cancelled: 0,
      pendingServicePayments: this.state.payments.filter((p) => p.status === 'pending_verification').length,
    };

    for (const r of this.state.requests) {
      if (r.status === 'submitted') counts.submitted += 1;
      else if (r.status === 'reviewing') counts.reviewing += 1;
      else if (r.status === 'quotation_sent') counts.quotationSent += 1;
      else if (r.status === 'accepted') counts.accepted += 1;
      else if (r.status === 'rejected') counts.rejected += 1;
      else if (r.status === 'payment_pending') counts.paymentPending += 1;
      else if (r.status === 'paid') counts.paid += 1;
      else if (r.status === 'in_progress') counts.inProgress += 1;
      else if (r.status === 'completed') counts.completed += 1;
      else if (r.status === 'cancelled') counts.cancelled += 1;
    }

    const revenueByCurrency: Record<string, number> = {};
    for (const pay of this.state.payments) {
      if (pay.status === 'approved') {
        revenueByCurrency[pay.currency] = Number(
          ((revenueByCurrency[pay.currency] || 0) + pay.amount).toFixed(2)
        );
      }
    }

    return {
      catalog: ON_DEMAND_SERVICE_CATALOG,
      metrics: {
        ...counts,
        revenueByCurrency,
        totalApprovedPayments: this.state.payments.filter((p) => p.status === 'approved').length,
      },
      requests: [...this.state.requests].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      quotations: [...this.state.quotations].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      invoices: [...this.state.invoices].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      payments: [...this.state.payments].sort(
        (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
      ),
    };
  }
}

export const onDemandServiceServerService = new OnDemandServiceServerService();
export default onDemandServiceServerService;
