import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sanitizeText } from './securityUtils';

export interface EmailLogRecord {
  id: string; // Strict UUID matching public.email_logs.id UUID PRIMARY KEY
  correlation_id: string; // BWMAIL-20260728-000001
  email_type: string;
  recipient_email: string;
  subject: string;
  status: 'queued' | 'sending' | 'sent' | 'delivered' | 'failed' | 'retrying';
  attempts: number;
  provider: string; // e.g. 'smtp.gmail.com'
  error_message: string | null;
  message_id: string | null;
  created_at: string; // timestamp when queued
  queued_at: string;
  sent_at: string | null;
  delivery_duration_ms: number | null;
  next_retry_at: number | null;
  /** Transient in-memory retry payload only for non-sensitive emails; never persisted to DB or returned by getLogs() */
  html_content?: string | null;
  sender_name_override?: string;
  reply_to_override?: string;
}

export type PublicEmailLogRecord = Omit<EmailLogRecord, 'html_content'>;

export interface EmailLogDbRow {
  id: string;
  recipient: string;
  email_type: string;
  subject: string;
  status: string;
  retry_count: number;
  error_message: string | null;
  provider: string;
  message_id: string | null;
  created_at: string;
  sent_at: string | null;
}

const SENSITIVE_EMAIL_TYPES = new Set([
  'temporary-pin-reset',
  'employee-invitation',
  'employee-password-reset',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const memoryLogs: EmailLogRecord[] = [];
let correlationCounter = 1;
let supabaseAdminClient: SupabaseClient | null = null;

export function generateEmailLogId(): string {
  return crypto.randomUUID();
}

export function generateCorrelationId(): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const seq = String(correlationCounter++).padStart(6, '0');
  return `BWMAIL-${dateStr}-${seq}`;
}

export function stripSensitiveEmailFields(log: EmailLogRecord): PublicEmailLogRecord {
  const { html_content: _omitted, ...safeRecord } = log;
  return { ...safeRecord };
}

export function buildEmailLogDbRow(log: EmailLogRecord): EmailLogDbRow {
  const validId = UUID_REGEX.test(log.id) ? log.id : generateEmailLogId();
  return {
    id: validId,
    recipient: String(log.recipient_email || '').trim().toLowerCase(),
    email_type: String(log.email_type || 'general').trim(),
    subject: sanitizeText(log.subject || ''),
    status: log.status,
    retry_count: Number.isFinite(log.attempts) ? Math.max(0, Math.floor(log.attempts)) : 0,
    error_message: log.error_message ? sanitizeText(log.error_message) : null,
    provider: String(log.provider || 'smtp.gmail.com').trim(),
    message_id: log.message_id ? sanitizeText(log.message_id) : null,
    created_at: log.created_at || new Date().toISOString(),
    sent_at: log.sent_at || null,
  };
}

export const emailLogStore = {
  /**
   * Bind the trusted server-side Supabase service_role client.
   * public.email_logs revokes anon/authenticated access and permits writes only via service_role.
   */
  configureSupabaseAdmin(adminClient: SupabaseClient | null): void {
    supabaseAdminClient = adminClient;
  },

  async saveLog(log: EmailLogRecord): Promise<{ persistedToDb: boolean; dbError?: string }> {
    // Enforce UUID primary key
    if (!UUID_REGEX.test(log.id)) {
      log.id = generateEmailLogId();
    }

    // Sanitize error message before saving (never allow leaked credentials or PINs)
    if (log.error_message) {
      log.error_message = sanitizeText(log.error_message);
    }

    // Never retain email body content in memory for sensitive credential/PIN emails
    const isSensitiveType = SENSITIVE_EMAIL_TYPES.has((log.email_type || '').toLowerCase());
    const memoryEntry: EmailLogRecord = isSensitiveType
      ? { ...log, html_content: null }
      : { ...log };

    const existingIndex = memoryLogs.findIndex(l => l.id === memoryEntry.id);
    if (existingIndex >= 0) {
      memoryLogs[existingIndex] = memoryEntry;
    } else {
      memoryLogs.unshift(memoryEntry);
    }

    // Persist strictly via trusted server-side service_role client (never anon client)
    if (supabaseAdminClient) {
      try {
        const dbRow = buildEmailLogDbRow(memoryEntry);
        const { error } = await supabaseAdminClient
          .from('email_logs')
          .upsert([dbRow], { onConflict: 'id' });
        if (error) {
          const cleanErr = sanitizeText(error.message || String(error));
          console.warn('[emailLogStore] Supabase email_logs upsert error:', cleanErr);
          return { persistedToDb: false, dbError: cleanErr };
        }
        return { persistedToDb: true };
      } catch (err) {
        const cleanErr = sanitizeText(String(err));
        console.warn('[emailLogStore] Supabase email_logs upsert exception:', cleanErr);
        return { persistedToDb: false, dbError: cleanErr };
      }
    }

    return { persistedToDb: false };
  },

  /**
   * Check if an identical email was sent to recipient in the last `windowMs` milliseconds (default 2 minutes).
   * Sensitive PIN/reset emails bypass deduplication in gmailService so regenerated PINs are never suppressed.
   */
  isDuplicateEmail(recipient: string, subject: string, emailType: string, windowMs: number = 120000): boolean {
    const now = Date.now();
    const cleanRecip = recipient.trim().toLowerCase();
    const cleanSubj = subject.trim().toLowerCase();
    const cleanType = emailType.trim().toLowerCase();

    return memoryLogs.some(l => {
      const createdTime = new Date(l.created_at).getTime();
      const timeDiff = now - createdTime;
      const matchRecip = l.recipient_email.trim().toLowerCase() === cleanRecip;
      const matchSubj = l.subject.trim().toLowerCase() === cleanSubj;
      const matchType = l.email_type.trim().toLowerCase() === cleanType;
      const isRecent = timeDiff >= 0 && timeDiff <= windowMs;
      const isActiveStatus = l.status === 'sent' || l.status === 'delivered' || l.status === 'sending' || l.status === 'queued';

      return matchRecip && matchSubj && matchType && isRecent && isActiveStatus;
    });
  },

  /**
   * Returns sanitized email log records (never exposing html_content, PINs, or credentials).
   */
  getLogs(search?: string, statusFilter?: string): PublicEmailLogRecord[] {
    let logs = memoryLogs.map(stripSensitiveEmailFields);
    if (statusFilter && statusFilter !== 'all') {
      const sf = statusFilter.toLowerCase();
      logs = logs.filter(l => {
        const s = l.status.toLowerCase();
        if (sf === 'sent') return s === 'sent' || s === 'delivered';
        if (sf === 'retrying') return s === 'retrying' || s === 'queued' || s === 'sending';
        return s === sf;
      });
    }
    if (search) {
      const q = search.toLowerCase();
      logs = logs.filter(l =>
        l.recipient_email.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.email_type.toLowerCase().includes(q) ||
        l.correlation_id.toLowerCase().includes(q) ||
        (l.error_message && l.error_message.toLowerCase().includes(q)) ||
        (l.message_id && l.message_id.toLowerCase().includes(q))
      );
    }
    return logs;
  },

  getLogById(id: string): EmailLogRecord | undefined {
    return memoryLogs.find(l => l.id === id);
  },

  getRetriesDue(now: number): EmailLogRecord[] {
    return memoryLogs.filter(l =>
      l.status === 'retrying' &&
      l.next_retry_at !== null &&
      l.next_retry_at <= now &&
      l.attempts < 3 &&
      !SENSITIVE_EMAIL_TYPES.has((l.email_type || '').toLowerCase())
    );
  },

  getAnalytics() {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayLogs = memoryLogs.filter(l => l.created_at.startsWith(todayStr));

    const totalToday = todayLogs.length;
    const deliveredToday = todayLogs.filter(l => l.status === 'sent' || l.status === 'delivered').length;
    const failedToday = todayLogs.filter(l => l.status === 'failed').length;
    const retryingToday = todayLogs.filter(l => l.status === 'retrying' || l.status === 'queued' || l.status === 'sending').length;

    const totalAll = memoryLogs.length;
    const deliveredAll = memoryLogs.filter(l => l.status === 'sent' || l.status === 'delivered').length;
    const successRate = totalAll > 0 ? Math.round((deliveredAll / totalAll) * 100) : 100;
    const failureRate = totalAll > 0 ? Math.round((memoryLogs.filter(l => l.status === 'failed').length / totalAll) * 100) : 0;

    const deliveredWithDuration = memoryLogs.filter(l => l.delivery_duration_ms !== null && l.delivery_duration_ms > 0);
    const avgDurationMs = deliveredWithDuration.length > 0
      ? Math.round(deliveredWithDuration.reduce((acc, curr) => acc + (curr.delivery_duration_ms || 0), 0) / deliveredWithDuration.length)
      : 320;

    const queueSize = memoryLogs.filter(l => l.status === 'queued' || l.status === 'sending' || l.status === 'retrying').length;

    let healthStatus: 'healthy' | 'degraded' | 'down' = 'healthy';
    if (successRate < 70 || failedToday > 5) {
      healthStatus = 'down';
    } else if (successRate < 90 || queueSize > 3) {
      healthStatus = 'degraded';
    }

    return {
      totalToday,
      deliveredToday,
      failedToday,
      retryingToday,
      totalAll,
      successRate,
      failureRate,
      avgDurationMs,
      queueSize,
      healthStatus
    };
  },

  purgeOldLogs(retentionDays: number = 90): number {
    const cutoffTime = Date.now() - (retentionDays * 24 * 60 * 60 * 1000);
    const initialLen = memoryLogs.length;
    for (let i = memoryLogs.length - 1; i >= 0; i--) {
      const createdTime = new Date(memoryLogs[i].created_at).getTime();
      if (createdTime < cutoffTime) {
        memoryLogs.splice(i, 1);
      }
    }
    return initialLen - memoryLogs.length;
  },

  clearLogs(): void {
    memoryLogs.length = 0;
  }
};
