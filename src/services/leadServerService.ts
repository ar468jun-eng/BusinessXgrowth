import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'proposal_sent'
  | 'qualified'
  | 'closed_won'
  | 'closed_lost';

export type LeadEnquiryType = 'quote' | 'consultation' | 'service' | 'general';
export type LeadContactMethod = 'email' | 'whatsapp' | 'phone' | 'video_call';

export type LeadNotificationType =
  | 'customer_acknowledgement'
  | 'business_alert'
  | 'admin_reply'
  | 'followup_reminder';

export type LeadNotificationChannel = 'email' | 'whatsapp';

export type LeadNotificationStatus =
  | 'pending'
  | 'sent'
  | 'failed'
  | 'unconfigured'
  | 'skipped_no_consent';

export interface LeadFollowupRecord {
  id: string;
  lead_id: string;
  admin_user_id: string;
  actor_email: string;
  note: string;
  followup_date: string | null;
  outcome: string | null;
  status_change: string | null;
  created_at: string;
}

export interface LeadNotificationRecord {
  id: string;
  lead_id: string;
  notification_type: LeadNotificationType;
  channel: LeadNotificationChannel;
  recipient: string;
  status: LeadNotificationStatus;
  provider_message_id: string | null;
  attempt_count: number;
  error_message: string | null;
  payload_subject: string | null;
  payload_body: string | null;
  created_at: string;
  updated_at: string;
}

export interface ServiceLeadRecord {
  id: string;
  reference_number: string;
  reference_code: string;
  enquiry_type: LeadEnquiryType;
  business_name: string;
  contact_person: string;
  email: string;
  business_email: string;
  phone: string | null;
  contact_phone: string | null;
  country: string;
  website: string | null;
  requested_services: string[];
  required_services: string[];
  monthly_workload: string;
  preferred_contact_method: LeadContactMethod;
  consultation_preference: string | null;
  consultation_window: string | null;
  whatsapp_consent: boolean;
  message: string;
  status: LeadStatus;
  next_followup_at: string | null;
  internal_notes: string;
  acknowledgement_sent: boolean;
  created_at: string;
  updated_at: string;
  followups?: LeadFollowupRecord[];
  notifications?: LeadNotificationRecord[];
}

export interface QuoteSubmissionInput {
  enquiryType?: string;
  businessName?: unknown;
  contactPerson?: unknown;
  businessEmail?: unknown;
  email?: unknown;
  contactPhone?: unknown;
  phone?: unknown;
  country?: unknown;
  website?: unknown;
  requiredServices?: unknown;
  requestedServices?: unknown;
  monthlyWorkload?: unknown;
  preferredContactMethod?: unknown;
  consultationWindow?: unknown;
  consultationPreference?: unknown;
  whatsappConsent?: unknown;
  message?: unknown;
  companyWebsiteFax?: unknown; // honeypot
}

export const ALLOWED_LEAD_STATUSES: LeadStatus[] = [
  'new',
  'contacted',
  'proposal_sent',
  'qualified',
  'closed_won',
  'closed_lost',
];

export const ALLOWED_ENQUIRY_TYPES_LIST: LeadEnquiryType[] = [
  'quote',
  'consultation',
  'service',
  'general',
];

const ALLOWED_SERVICE_CODES = new Set([
  'workforce_software',
  'invoice_processing',
  'inventory_management',
  'virtual_assistant',
  'data_management',
  'website_software',
  'digital_marketing_seo',
  'ecommerce_order_support',
  'general_contact',
]);

const ALLOWED_CONTACT_METHODS = new Set<LeadContactMethod>([
  'email',
  'whatsapp',
  'phone',
  'video_call',
]);

const ALLOWED_ENQUIRY_TYPES = new Set<LeadEnquiryType>(ALLOWED_ENQUIRY_TYPES_LIST);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_ALLOWED_PATTERN = /^[+\d\s().-]{7,32}$/;

// Sliding-window rate limiter per IP (max 8 submissions per 15 minutes)
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 8;
const ipRateLimitMap = new Map<string, number[]>();

export function checkLeadRateLimit(clientKey: string): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const key = clientKey || 'unknown';
  const timestamps = (ipRateLimitMap.get(key) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);

  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - oldest)) / 1000));
    ipRateLimitMap.set(key, timestamps);
    return { allowed: false, retryAfterSeconds };
  }

  timestamps.push(now);
  ipRateLimitMap.set(key, timestamps);
  return { allowed: true };
}

export function resetLeadRateLimitForTests(): void {
  ipRateLimitMap.clear();
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeOptionalPhone(raw: unknown): { valid: boolean; value: string | null } {
  if (raw === undefined || raw === null || raw === '') {
    return { valid: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { valid: false, value: null };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  if (!PHONE_ALLOWED_PATTERN.test(trimmed)) {
    return { valid: false, value: null };
  }
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, value: null };
  }
  return { valid: true, value: trimmed };
}

function normalizeOptionalWebsite(raw: unknown): { valid: boolean; value: string | null } {
  if (raw === undefined || raw === null || raw === '') {
    return { valid: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { valid: false, value: null };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: null };
  if (trimmed.length > 240) return { valid: false, value: null };
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, value: null };
    }
    return { valid: true, value: parsed.toString() };
  } catch {
    return { valid: false, value: null };
  }
}

export interface SanitizedLeadPayload {
  enquiry_type: LeadEnquiryType;
  business_name: string;
  contact_person: string;
  email: string;
  business_email: string;
  phone: string | null;
  contact_phone: string | null;
  country: string;
  website: string | null;
  requested_services: string[];
  required_services: string[];
  monthly_workload: string;
  preferred_contact_method: LeadContactMethod;
  consultation_preference: string | null;
  consultation_window: string | null;
  whatsapp_consent: boolean;
  message: string;
}

export function validateQuoteSubmission(
  input: QuoteSubmissionInput
):
  | { valid: true; isBotHoneypot: boolean; sanitized: SanitizedLeadPayload }
  | { valid: false; error: string } {
  // Honeypot check: silently flag bot submissions without polluting database
  if (typeof input.companyWebsiteFax === 'string' && input.companyWebsiteFax.trim().length > 0) {
    return {
      valid: true,
      isBotHoneypot: true,
      sanitized: {
        enquiry_type: 'quote',
        business_name: 'Filtered',
        contact_person: 'Filtered',
        email: 'filtered@example.invalid',
        business_email: 'filtered@example.invalid',
        phone: null,
        contact_phone: null,
        country: 'Other',
        website: null,
        requested_services: ['workforce_software'],
        required_services: ['workforce_software'],
        monthly_workload: 'Unknown',
        preferred_contact_method: 'email',
        consultation_preference: null,
        consultation_window: null,
        whatsapp_consent: false,
        message: 'Filtered',
      },
    };
  }

  const businessName = typeof input.businessName === 'string' ? input.businessName.trim() : '';
  const contactPerson = typeof input.contactPerson === 'string' ? input.contactPerson.trim() : '';
  const rawEmail = input.businessEmail ?? input.email;
  const businessEmail = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
  const country = typeof input.country === 'string' ? input.country.trim() : '';
  const monthlyWorkload = typeof input.monthlyWorkload === 'string' ? input.monthlyWorkload.trim() : '';
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  const rawConsultation = input.consultationPreference ?? input.consultationWindow;
  const consultationPreference =
    typeof rawConsultation === 'string' && rawConsultation.trim()
      ? rawConsultation.trim().slice(0, 140)
      : null;

  if (!businessName || businessName.length > 140) {
    return { valid: false, error: 'Business name is required (max 140 characters).' };
  }
  if (!contactPerson || contactPerson.length > 120) {
    return { valid: false, error: 'Contact person is required (max 120 characters).' };
  }
  if (!businessEmail || businessEmail.length > 160 || !EMAIL_PATTERN.test(businessEmail)) {
    return { valid: false, error: 'A valid business email address is required.' };
  }
  if (!country || country.length > 80) {
    return { valid: false, error: 'Country is required.' };
  }
  if (!monthlyWorkload || monthlyWorkload.length > 140) {
    return { valid: false, error: 'Estimated monthly workload is required.' };
  }
  if (!message || message.length < 10 || message.length > 3000) {
    return { valid: false, error: 'Please provide a message between 10 and 3000 characters.' };
  }

  const phoneCheck = normalizeOptionalPhone(input.contactPhone ?? input.phone);
  if (!phoneCheck.valid) {
    return { valid: false, error: 'Phone / WhatsApp number must contain 7 to 15 digits (include country code).' };
  }

  const websiteCheck = normalizeOptionalWebsite(input.website);
  if (!websiteCheck.valid) {
    return { valid: false, error: 'Website URL must use http:// or https://.' };
  }

  const rawServices = input.requiredServices ?? input.requestedServices;
  if (!Array.isArray(rawServices) || rawServices.length === 0) {
    return { valid: false, error: 'Select at least one required service.' };
  }

  const filteredServices = Array.from(
    new Set(
      rawServices
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim())
        .filter((s) => ALLOWED_SERVICE_CODES.has(s))
    )
  );

  if (filteredServices.length === 0) {
    return { valid: false, error: 'Selected service codes are not recognized.' };
  }

  const rawContactMethod =
    typeof input.preferredContactMethod === 'string' ? input.preferredContactMethod.trim() : 'email';
  const preferredContactMethod: LeadContactMethod = ALLOWED_CONTACT_METHODS.has(
    rawContactMethod as LeadContactMethod
  )
    ? (rawContactMethod as LeadContactMethod)
    : 'email';

  const rawEnquiryType = typeof input.enquiryType === 'string' ? input.enquiryType.trim() : 'quote';
  const enquiryType: LeadEnquiryType = ALLOWED_ENQUIRY_TYPES.has(rawEnquiryType as LeadEnquiryType)
    ? (rawEnquiryType as LeadEnquiryType)
    : 'quote';

  const whatsappConsent = Boolean(input.whatsappConsent) && Boolean(phoneCheck.value);

  return {
    valid: true,
    isBotHoneypot: false,
    sanitized: {
      enquiry_type: enquiryType,
      business_name: businessName,
      contact_person: contactPerson,
      email: businessEmail,
      business_email: businessEmail,
      phone: phoneCheck.value,
      contact_phone: phoneCheck.value,
      country,
      website: websiteCheck.value,
      requested_services: filteredServices,
      required_services: filteredServices,
      monthly_workload: monthlyWorkload,
      preferred_contact_method: preferredContactMethod,
      consultation_preference: consultationPreference,
      consultation_window: consultationPreference,
      whatsapp_consent: whatsappConsent,
      message,
    },
  };
}

interface LocalLeadStoreSchema {
  leads: ServiceLeadRecord[];
  followups: LeadFollowupRecord[];
  notifications: LeadNotificationRecord[];
}

export interface LeadStorageHealth {
  supabaseConfigured: boolean;
  hasServiceRoleKey: boolean;
  storageMode: 'supabase_service_role' | 'supabase_anon_restricted' | 'local_fallback';
}

export interface SupabaseTableCheck {
  exists: boolean;
  error: string | null;
}

export interface LeadSchemaVerification {
  checkedAt: string;
  connected: boolean;
  tables: {
    service_leads: SupabaseTableCheck;
    lead_followups: SupabaseTableCheck;
    lead_notifications: SupabaseTableCheck;
  };
}

function normalizeLeadRow(raw: any): ServiceLeadRecord {
  const ref = raw.reference_number || raw.reference_code || '';
  const email = raw.email || raw.business_email || '';
  const phone = raw.phone ?? raw.contact_phone ?? null;
  const services = Array.isArray(raw.requested_services)
    ? raw.requested_services
    : Array.isArray(raw.required_services)
      ? raw.required_services
      : [];
  const consultation = raw.consultation_preference ?? raw.consultation_window ?? null;

  return {
    id: raw.id,
    reference_number: ref,
    reference_code: ref,
    enquiry_type: raw.enquiry_type || 'quote',
    business_name: raw.business_name || '',
    contact_person: raw.contact_person || '',
    email,
    business_email: email,
    phone,
    contact_phone: phone,
    country: raw.country || '',
    website: raw.website ?? null,
    requested_services: services,
    required_services: services,
    monthly_workload: raw.monthly_workload || '',
    preferred_contact_method: raw.preferred_contact_method || 'email',
    consultation_preference: consultation,
    consultation_window: consultation,
    whatsapp_consent: Boolean(raw.whatsapp_consent),
    message: raw.message || '',
    status: raw.status || 'new',
    next_followup_at: raw.next_followup_at ?? null,
    internal_notes: raw.internal_notes || '',
    acknowledgement_sent: Boolean(raw.acknowledgement_sent),
    created_at: raw.created_at,
    updated_at: raw.updated_at || raw.created_at,
  };
}

function normalizeFollowupRow(raw: any): LeadFollowupRecord {
  const adminId = raw.admin_user_id || raw.actor_email || 'super-admin';
  return {
    id: raw.id,
    lead_id: raw.lead_id,
    admin_user_id: adminId,
    actor_email: adminId,
    note: raw.note || '',
    followup_date: raw.followup_date ?? null,
    outcome: raw.outcome ?? null,
    status_change: raw.status_change ?? null,
    created_at: raw.created_at,
  };
}

function normalizeNotificationRow(raw: any): LeadNotificationRecord {
  return {
    id: raw.id,
    lead_id: raw.lead_id,
    notification_type: raw.notification_type || 'customer_acknowledgement',
    channel: raw.channel || 'email',
    recipient: raw.recipient || '',
    status: raw.status || 'pending',
    provider_message_id: raw.provider_message_id ?? null,
    attempt_count: typeof raw.attempt_count === 'number' ? raw.attempt_count : 0,
    error_message: raw.error_message ?? null,
    payload_subject: raw.payload_subject ?? null,
    payload_body: raw.payload_body ?? null,
    created_at: raw.created_at,
    updated_at: raw.updated_at || raw.created_at,
  };
}

export class LeadServerService {
  private readonly storePath: string;
  private readonly supabaseClient: SupabaseClient | null;
  private readonly usesServiceRole: boolean;

  constructor(
    supabaseClient: SupabaseClient | null = null,
    customStorePath?: string,
    usesServiceRole: boolean = false
  ) {
    this.supabaseClient = supabaseClient;
    this.usesServiceRole = usesServiceRole;
    const baseDir = path.resolve(process.cwd(), 'data');
    this.storePath = customStorePath
      ? path.resolve(customStorePath)
      : path.join(baseDir, 'service_leads.json');
  }

  public getStorageHealth(): LeadStorageHealth {
    if (this.supabaseClient && this.usesServiceRole) {
      return {
        supabaseConfigured: true,
        hasServiceRoleKey: true,
        storageMode: 'supabase_service_role',
      };
    }
    if (this.supabaseClient) {
      return {
        supabaseConfigured: true,
        hasServiceRoleKey: false,
        storageMode: 'supabase_anon_restricted',
      };
    }
    return {
      supabaseConfigured: false,
      hasServiceRoleKey: false,
      storageMode: 'local_fallback',
    };
  }

  /**
   * Probes Supabase directly to verify whether service_leads, lead_followups,
   * and lead_notifications actually exist and are accessible to the server.
   */
  public async verifySupabaseSchema(): Promise<LeadSchemaVerification> {
    const checkedAt = new Date().toISOString();
    if (!this.supabaseClient || !this.usesServiceRole) {
      const reason = !this.supabaseClient
        ? 'Supabase client is not configured (missing VITE_SUPABASE_URL / SUPABASE_URL).'
        : 'SUPABASE_SERVICE_ROLE_KEY is missing on server (RLS blocks anon access to leads tables).';
      return {
        checkedAt,
        connected: false,
        tables: {
          service_leads: { exists: false, error: reason },
          lead_followups: { exists: false, error: reason },
          lead_notifications: { exists: false, error: reason },
        },
      };
    }

    const probeTable = async (tableName: string): Promise<SupabaseTableCheck> => {
      try {
        const { error } = await this.supabaseClient!
          .from(tableName)
          .select('id', { count: 'exact', head: true })
          .limit(1);
        if (error) {
          return { exists: false, error: error.message };
        }
        return { exists: true, error: null };
      } catch (err: any) {
        return { exists: false, error: err?.message || String(err) };
      }
    };

    const [serviceLeads, leadFollowups, leadNotifications] = await Promise.all([
      probeTable('service_leads'),
      probeTable('lead_followups'),
      probeTable('lead_notifications'),
    ]);

    return {
      checkedAt,
      connected: serviceLeads.exists && leadFollowups.exists && leadNotifications.exists,
      tables: {
        service_leads: serviceLeads,
        lead_followups: leadFollowups,
        lead_notifications: leadNotifications,
      },
    };
  }

  private readLocalStore(): LocalLeadStoreSchema {
    try {
      if (!fs.existsSync(this.storePath)) {
        return { leads: [], followups: [], notifications: [] };
      }
      const raw = fs.readFileSync(this.storePath, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        leads: Array.isArray(parsed?.leads) ? parsed.leads.map(normalizeLeadRow) : [],
        followups: Array.isArray(parsed?.followups) ? parsed.followups.map(normalizeFollowupRow) : [],
        notifications: Array.isArray(parsed?.notifications)
          ? parsed.notifications.map(normalizeNotificationRow)
          : [],
      };
    } catch {
      return { leads: [], followups: [], notifications: [] };
    }
  }

  private writeLocalStore(data: LocalLeadStoreSchema): void {
    const dir = path.dirname(this.storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.storePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  private generateReferenceNumber(enquiryType: LeadEnquiryType): string {
    const prefixMap: Record<LeadEnquiryType, string> = {
      quote: 'BWQ',
      consultation: 'BWC',
      service: 'BWS',
      general: 'BWG',
    };
    const prefix = prefixMap[enquiryType] || 'BWQ';
    const year = new Date().getFullYear();
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `${prefix}-${year}-${suffix}`;
  }

  public async createLead(
    sanitized: SanitizedLeadPayload,
    acknowledgementSent: boolean
  ): Promise<{ lead: ServiceLeadRecord; persistedToSupabase: boolean; supabaseError: string | null }> {
    const nowIso = new Date().toISOString();
    const refNumber = this.generateReferenceNumber(sanitized.enquiry_type);
    const record: ServiceLeadRecord = {
      id: crypto.randomUUID(),
      reference_number: refNumber,
      reference_code: refNumber,
      ...sanitized,
      status: 'new',
      next_followup_at: null,
      internal_notes: '',
      acknowledgement_sent: acknowledgementSent,
      created_at: nowIso,
      updated_at: nowIso,
    };

    let persistedToSupabase = false;
    let supabaseError: string | null = null;

    if (this.supabaseClient) {
      const canonicalRow = {
        id: record.id,
        reference_number: record.reference_number,
        enquiry_type: record.enquiry_type,
        business_name: record.business_name,
        contact_person: record.contact_person,
        email: record.email,
        phone: record.phone,
        country: record.country,
        website: record.website,
        requested_services: record.requested_services,
        monthly_workload: record.monthly_workload,
        preferred_contact_method: record.preferred_contact_method,
        consultation_preference: record.consultation_preference,
        whatsapp_consent: record.whatsapp_consent,
        message: record.message,
        status: record.status,
        next_followup_at: record.next_followup_at,
        internal_notes: record.internal_notes,
        acknowledgement_sent: record.acknowledgement_sent,
        created_at: record.created_at,
        updated_at: record.updated_at,
      };

      try {
        const { error } = await this.supabaseClient.from('service_leads').insert([canonicalRow]);
        if (!error) {
          persistedToSupabase = true;
        } else {
          // Fallback attempt if remote DB still has pre-alignment column names
          const legacyRow = {
            id: record.id,
            reference_code: record.reference_code,
            enquiry_type: record.enquiry_type,
            business_name: record.business_name,
            contact_person: record.contact_person,
            business_email: record.business_email,
            contact_phone: record.contact_phone,
            country: record.country,
            website: record.website,
            required_services: record.required_services,
            monthly_workload: record.monthly_workload,
            preferred_contact_method: record.preferred_contact_method,
            consultation_window: record.consultation_window,
            message: record.message,
            status: record.status,
            next_followup_at: record.next_followup_at,
            internal_notes: record.internal_notes,
            acknowledgement_sent: record.acknowledgement_sent,
            created_at: record.created_at,
            updated_at: record.updated_at,
          };
          const { error: legacyErr } = await this.supabaseClient
            .from('service_leads')
            .insert([legacyRow]);
          if (!legacyErr) {
            persistedToSupabase = true;
          } else {
            supabaseError = error.message;
            console.warn('[LeadServerService] Supabase insert warning:', error.message);
          }
        }
      } catch (err: any) {
        supabaseError = err?.message || String(err);
        console.warn('[LeadServerService] Supabase insert exception:', supabaseError);
      }
    }

    // Mirror into server-side store so leads are never dropped if Supabase is unreachable
    const store = this.readLocalStore();
    store.leads.unshift(record);
    this.writeLocalStore(store);

    return { lead: record, persistedToSupabase, supabaseError };
  }

  public async markAcknowledgementSent(leadId: string, sent: boolean): Promise<void> {
    const nowIso = new Date().toISOString();
    const store = this.readLocalStore();
    const idx = store.leads.findIndex((l) => l.id === leadId);
    if (idx >= 0) {
      store.leads[idx].acknowledgement_sent = sent;
      store.leads[idx].updated_at = nowIso;
      this.writeLocalStore(store);
    }

    if (this.supabaseClient) {
      try {
        await this.supabaseClient
          .from('service_leads')
          .update({ acknowledgement_sent: sent, updated_at: nowIso })
          .eq('id', leadId);
      } catch {
        // Non-blocking sync
      }
    }
  }

  public async getLeadById(leadId: string): Promise<ServiceLeadRecord | null> {
    const all = await this.listLeads();
    return all.find((l) => l.id === leadId) || null;
  }

  public async listLeads(filters?: {
    status?: string;
    enquiryType?: string;
    search?: string;
  }): Promise<ServiceLeadRecord[]> {
    let leads: ServiceLeadRecord[] = [];
    let followups: LeadFollowupRecord[] = [];
    let notifications: LeadNotificationRecord[] = [];
    let loadedFromSupabase = false;

    if (this.supabaseClient) {
      try {
        const { data, error } = await this.supabaseClient
          .from('service_leads')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300);
        if (!error && Array.isArray(data)) {
          leads = data.map(normalizeLeadRow);
          loadedFromSupabase = true;

          const [{ data: fuData }, { data: notifData }] = await Promise.all([
            this.supabaseClient
              .from('lead_followups')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(600),
            this.supabaseClient
              .from('lead_notifications')
              .select('*')
              .order('created_at', { ascending: false })
              .limit(1000),
          ]);
          if (Array.isArray(fuData)) {
            followups = fuData.map(normalizeFollowupRow);
          }
          if (Array.isArray(notifData)) {
            notifications = notifData.map(normalizeNotificationRow);
          }
        }
      } catch {
        // Fall through to local store
      }
    }

    const localStore = this.readLocalStore();
    if (!loadedFromSupabase) {
      leads = localStore.leads.map(normalizeLeadRow);
      followups = localStore.followups.map(normalizeFollowupRow);
      notifications = localStore.notifications.map(normalizeNotificationRow);
    } else {
      const existingIds = new Set(leads.map((l) => l.id));
      for (const localLead of localStore.leads) {
        if (!existingIds.has(localLead.id)) {
          leads.push(normalizeLeadRow(localLead));
        }
      }
      const existingFuIds = new Set(followups.map((f) => f.id));
      for (const localFu of localStore.followups) {
        if (!existingFuIds.has(localFu.id)) {
          followups.push(normalizeFollowupRow(localFu));
        }
      }
      const existingNotifIds = new Set(notifications.map((n) => n.id));
      for (const localNotif of localStore.notifications) {
        if (!existingNotifIds.has(localNotif.id)) {
          notifications.push(normalizeNotificationRow(localNotif));
        }
      }
      leads.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    const followupsByLead = new Map<string, LeadFollowupRecord[]>();
    for (const fu of followups) {
      const list = followupsByLead.get(fu.lead_id) || [];
      list.push(fu);
      followupsByLead.set(fu.lead_id, list);
    }

    const notificationsByLead = new Map<string, LeadNotificationRecord[]>();
    for (const notif of notifications) {
      const list = notificationsByLead.get(notif.lead_id) || [];
      list.push(notif);
      notificationsByLead.set(notif.lead_id, list);
    }

    let enriched = leads.map((lead) => ({
      ...lead,
      followups: (followupsByLead.get(lead.id) || []).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      ),
      notifications: (notificationsByLead.get(lead.id) || []).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      ),
    }));

    if (filters?.status && filters.status !== 'all') {
      enriched = enriched.filter((lead) => lead.status === filters.status);
    }

    if (filters?.enquiryType && filters.enquiryType !== 'all') {
      enriched = enriched.filter((lead) => lead.enquiry_type === filters.enquiryType);
    }

    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      enriched = enriched.filter(
        (lead) =>
          lead.business_name.toLowerCase().includes(q) ||
          lead.contact_person.toLowerCase().includes(q) ||
          lead.email.toLowerCase().includes(q) ||
          (lead.phone || '').toLowerCase().includes(q) ||
          lead.reference_number.toLowerCase().includes(q) ||
          lead.country.toLowerCase().includes(q)
      );
    }

    return enriched;
  }

  public async updateLead(
    leadId: string,
    updates: { status?: LeadStatus; nextFollowupAt?: string | null; internalNotes?: string },
    actorEmail: string
  ): Promise<ServiceLeadRecord | null> {
    if (!leadId || typeof leadId !== 'string') return null;

    if (updates.status && !ALLOWED_LEAD_STATUSES.includes(updates.status)) {
      throw new Error('Invalid lead status.');
    }

    const nowIso = new Date().toISOString();
    const store = this.readLocalStore();
    const idx = store.leads.findIndex((l) => l.id === leadId);
    let updatedLead: ServiceLeadRecord | null = null;
    let previousStatus: LeadStatus | null = null;

    if (idx >= 0) {
      previousStatus = store.leads[idx].status;
      updatedLead = {
        ...store.leads[idx],
        status: updates.status ?? store.leads[idx].status,
        next_followup_at:
          updates.nextFollowupAt !== undefined ? updates.nextFollowupAt : store.leads[idx].next_followup_at,
        internal_notes:
          updates.internalNotes !== undefined
            ? updates.internalNotes.slice(0, 3000)
            : store.leads[idx].internal_notes,
        updated_at: nowIso,
      };
      store.leads[idx] = updatedLead;
      this.writeLocalStore(store);
    }

    if (this.supabaseClient) {
      try {
        if (!previousStatus) {
          const { data: existingRow } = await this.supabaseClient
            .from('service_leads')
            .select('status')
            .eq('id', leadId)
            .single();
          if (existingRow?.status) {
            previousStatus = existingRow.status as LeadStatus;
          }
        }

        const patch: Record<string, unknown> = { updated_at: nowIso };
        if (updates.status) patch.status = updates.status;
        if (updates.nextFollowupAt !== undefined) patch.next_followup_at = updates.nextFollowupAt;
        if (updates.internalNotes !== undefined) patch.internal_notes = updates.internalNotes.slice(0, 3000);

        const { data, error } = await this.supabaseClient
          .from('service_leads')
          .update(patch)
          .eq('id', leadId)
          .select('*')
          .single();

        if (!error && data) {
          updatedLead = normalizeLeadRow(data);
        }
      } catch {
        // Local update already persisted
      }
    }

    if (updatedLead && updates.status && previousStatus && updates.status !== previousStatus) {
      await this.addFollowup(
        leadId,
        actorEmail,
        `Status updated from ${previousStatus} to ${updates.status}.`,
        `${previousStatus} -> ${updates.status}`,
        updates.nextFollowupAt ?? null,
        `Status: ${updates.status}`
      );
    }

    return updatedLead;
  }

  public async addFollowup(
    leadId: string,
    adminUserId: string,
    note: string,
    statusChange: string | null = null,
    followupDate: string | null = null,
    outcome: string | null = null
  ): Promise<LeadFollowupRecord | null> {
    const trimmedNote = note.trim();
    if (!leadId || !trimmedNote) return null;

    const record: LeadFollowupRecord = {
      id: crypto.randomUUID(),
      lead_id: leadId,
      admin_user_id: adminUserId,
      actor_email: adminUserId,
      note: trimmedNote.slice(0, 2000),
      followup_date: followupDate || null,
      outcome: outcome ? outcome.trim().slice(0, 240) : null,
      status_change: statusChange,
      created_at: new Date().toISOString(),
    };

    const store = this.readLocalStore();
    store.followups.unshift(record);
    this.writeLocalStore(store);

    if (this.supabaseClient) {
      try {
        const { error } = await this.supabaseClient.from('lead_followups').insert([
          {
            id: record.id,
            lead_id: record.lead_id,
            admin_user_id: record.admin_user_id,
            note: record.note,
            followup_date: record.followup_date,
            outcome: record.outcome,
            status_change: record.status_change,
            created_at: record.created_at,
          },
        ]);
        if (error) {
          // Legacy schema fallback
          await this.supabaseClient.from('lead_followups').insert([
            {
              id: record.id,
              lead_id: record.lead_id,
              actor_email: record.actor_email,
              note: record.note,
              status_change: record.status_change,
              created_at: record.created_at,
            },
          ]);
        }
      } catch {
        // Local persistence already completed
      }
    }

    return record;
  }

  public async recordNotification(input: {
    leadId: string;
    notificationType: LeadNotificationType;
    channel: LeadNotificationChannel;
    recipient: string;
    status: LeadNotificationStatus;
    providerMessageId?: string | null;
    attemptCount?: number;
    errorMessage?: string | null;
    payloadSubject?: string | null;
    payloadBody?: string | null;
  }): Promise<LeadNotificationRecord> {
    const nowIso = new Date().toISOString();
    const record: LeadNotificationRecord = {
      id: crypto.randomUUID(),
      lead_id: input.leadId,
      notification_type: input.notificationType,
      channel: input.channel,
      recipient: input.recipient.trim(),
      status: input.status,
      provider_message_id: input.providerMessageId ?? null,
      attempt_count: input.attemptCount ?? (input.status === 'skipped_no_consent' ? 0 : 1),
      error_message: input.errorMessage ?? null,
      payload_subject: input.payloadSubject ?? null,
      payload_body: input.payloadBody ?? null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const store = this.readLocalStore();
    store.notifications.unshift(record);
    this.writeLocalStore(store);

    if (this.supabaseClient) {
      try {
        await this.supabaseClient.from('lead_notifications').insert([record]);
      } catch {
        // Local mirror already persisted
      }
    }

    return record;
  }

  public async getNotificationById(notificationId: string): Promise<LeadNotificationRecord | null> {
    if (this.supabaseClient) {
      try {
        const { data, error } = await this.supabaseClient
          .from('lead_notifications')
          .select('*')
          .eq('id', notificationId)
          .single();
        if (!error && data) {
          return normalizeNotificationRow(data);
        }
      } catch {
        // Fall back to local store
      }
    }
    const store = this.readLocalStore();
    return store.notifications.find((n) => n.id === notificationId) || null;
  }

  public async updateNotificationAttempt(
    notificationId: string,
    update: {
      status: LeadNotificationStatus;
      providerMessageId?: string | null;
      errorMessage?: string | null;
    }
  ): Promise<LeadNotificationRecord | null> {
    const existing = await this.getNotificationById(notificationId);
    if (!existing) return null;

    const nowIso = new Date().toISOString();
    const updated: LeadNotificationRecord = {
      ...existing,
      status: update.status,
      provider_message_id: update.providerMessageId ?? existing.provider_message_id,
      error_message: update.errorMessage ?? null,
      attempt_count: existing.attempt_count + 1,
      updated_at: nowIso,
    };

    const store = this.readLocalStore();
    const idx = store.notifications.findIndex((n) => n.id === notificationId);
    if (idx >= 0) {
      store.notifications[idx] = updated;
    } else {
      store.notifications.unshift(updated);
    }
    this.writeLocalStore(store);

    if (this.supabaseClient) {
      try {
        await this.supabaseClient
          .from('lead_notifications')
          .update({
            status: updated.status,
            provider_message_id: updated.provider_message_id,
            error_message: updated.error_message,
            attempt_count: updated.attempt_count,
            updated_at: updated.updated_at,
          })
          .eq('id', notificationId);
      } catch {
        // Local mirror already updated
      }
    }

    return updated;
  }
}
