import React, { useState, useEffect, useCallback } from 'react';
import { getAuthenticatedHeaders } from '../../services/supabaseClient';
import {
  OFFICIAL_CONTACT,
  buildCustomerWhatsAppUrl,
} from '../../config/businessContact';

interface LeadFollowup {
  id: string;
  lead_id: string;
  admin_user_id?: string;
  actor_email: string;
  note: string;
  followup_date?: string | null;
  outcome?: string | null;
  status_change: string | null;
  created_at: string;
}

interface LeadNotification {
  id: string;
  lead_id: string;
  notification_type: 'customer_acknowledgement' | 'business_alert' | 'admin_reply' | 'followup_reminder';
  channel: 'email' | 'whatsapp';
  recipient: string;
  status: 'pending' | 'sent' | 'failed' | 'unconfigured' | 'skipped_no_consent';
  provider_message_id: string | null;
  attempt_count: number;
  error_message: string | null;
  payload_subject?: string | null;
  created_at: string;
  updated_at: string;
}

type EnquiryType = 'quote' | 'consultation' | 'service' | 'general';

interface ServiceLead {
  id: string;
  reference_number: string;
  reference_code: string;
  enquiry_type: EnquiryType;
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
  preferred_contact_method: string;
  consultation_preference: string | null;
  consultation_window: string | null;
  whatsapp_consent: boolean;
  message: string;
  status: 'new' | 'contacted' | 'proposal_sent' | 'qualified' | 'closed_won' | 'closed_lost';
  next_followup_at: string | null;
  internal_notes: string;
  acknowledgement_sent: boolean;
  created_at: string;
  updated_at: string;
  followups?: LeadFollowup[];
  notifications?: LeadNotification[];
}

interface LeadStorageHealth {
  supabaseConfigured: boolean;
  hasServiceRoleKey: boolean;
  storageMode: 'supabase_service_role' | 'supabase_anon_restricted' | 'local_fallback';
}

interface SchemaVerification {
  checkedAt: string;
  connected: boolean;
  tables: {
    service_leads: { exists: boolean; error: string | null };
    lead_followups: { exists: boolean; error: string | null };
    lead_notifications: { exists: boolean; error: string | null };
  };
}

interface WhatsAppConfigStatus {
  configured: boolean;
  hasAccessToken: boolean;
  hasPhoneNumberId: boolean;
  businessNumberDisplay: string;
  missingVariables: string[];
}

const STATUS_LABELS: Record<ServiceLead['status'], string> = {
  new: 'New',
  contacted: 'Contacted',
  proposal_sent: 'Proposal Sent',
  qualified: 'Qualified',
  closed_won: 'Closed Won',
  closed_lost: 'Closed Lost',
};

const STATUS_COLORS: Record<ServiceLead['status'], string> = {
  new: 'bg-blue-100 text-blue-800 border-blue-200',
  contacted: 'bg-amber-100 text-amber-800 border-amber-200',
  proposal_sent: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  qualified: 'bg-teal-100 text-teal-800 border-teal-200',
  closed_won: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  closed_lost: 'bg-slate-200 text-slate-700 border-slate-300',
};

const ENQUIRY_TYPE_LABELS: Record<EnquiryType, string> = {
  quote: 'Quote',
  consultation: 'Consultation',
  service: 'Service',
  general: 'General Contact',
};

const NOTIFICATION_STATUS_STYLES: Record<LeadNotification['status'], string> = {
  sent: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  pending: 'bg-blue-100 text-blue-800 border-blue-200',
  failed: 'bg-rose-100 text-rose-800 border-rose-200',
  unconfigured: 'bg-amber-100 text-amber-800 border-amber-200',
  skipped_no_consent: 'bg-slate-100 text-slate-600 border-slate-200',
};

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export default function SuperAdminLeads() {
  const [leads, setLeads] = useState<ServiceLead[]>([]);
  const [storageHealth, setStorageHealth] = useState<LeadStorageHealth | null>(null);
  const [schemaVerification, setSchemaVerification] = useState<SchemaVerification | null>(null);
  const [smtpConfigured, setSmtpConfigured] = useState<boolean>(false);
  const [whatsappConfig, setWhatsappConfig] = useState<WhatsAppConfigStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [enquiryTypeFilter, setEnquiryTypeFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLead, setSelectedLead] = useState<ServiceLead | null>(null);
  const [saving, setSaving] = useState(false);

  // Edit drawer state
  const [editStatus, setEditStatus] = useState<ServiceLead['status']>('new');
  const [editFollowupDate, setEditFollowupDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [newFollowupNote, setNewFollowupNote] = useState('');
  const [newFollowupDate, setNewFollowupDate] = useState('');
  const [newFollowupOutcome, setNewFollowupOutcome] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Direct SMTP email reply composer state
  const [replyOpen, setReplyOpen] = useState(false);
  const [replySubject, setReplySubject] = useState('');
  const [replyMessage, setReplyMessage] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyFeedback, setReplyFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Notification retry state
  const [retryingNotifId, setRetryingNotifId] = useState<string | null>(null);
  const [notifFeedback, setNotifFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchLeads = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await getAuthenticatedHeaders();
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (enquiryTypeFilter !== 'all') params.set('enquiryType', enquiryTypeFilter);
      if (searchTerm.trim()) params.set('search', searchTerm.trim());

      const res = await fetch(`/api/admin/leads?${params.toString()}`, {
        headers,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to load leads.');
      }
      const nextLeads: ServiceLead[] = data.leads || [];
      setLeads(nextLeads);
      if (data.storageHealth) setStorageHealth(data.storageHealth);
      if (data.schemaVerification) setSchemaVerification(data.schemaVerification);
      setSmtpConfigured(Boolean(data.smtpConfigured));
      if (data.whatsappConfig) setWhatsappConfig(data.whatsappConfig);
      setSelectedLead((prev) => {
        if (!prev) return null;
        return nextLeads.find((l) => l.id === prev.id) || prev;
      });
    } catch (err: any) {
      setError(err.message || 'Unable to load service leads.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, enquiryTypeFilter, searchTerm]);

  useEffect(() => {
    fetchLeads();
  }, [fetchLeads]);

  const openLeadDetail = (lead: ServiceLead) => {
    const ref = lead.reference_number || lead.reference_code;
    setSelectedLead(lead);
    setEditStatus(lead.status);
    setEditFollowupDate(lead.next_followup_at ? lead.next_followup_at.slice(0, 10) : '');
    setEditNotes(lead.internal_notes || '');
    setNewFollowupNote('');
    setNewFollowupDate('');
    setNewFollowupOutcome('');
    setFeedbackMsg(null);
    setReplyOpen(false);
    setReplySubject(`Re: [${ref}] Your Enquiry with ${OFFICIAL_CONTACT.businessName}`);
    setReplyMessage('');
    setReplyFeedback(null);
    setNotifFeedback(null);
  };

  const handleSaveLead = async () => {
    if (!selectedLead) return;
    setSaving(true);
    setFeedbackMsg(null);
    try {
      const headers = await getAuthenticatedHeaders();
      const res = await fetch(`/api/admin/leads/${encodeURIComponent(selectedLead.id)}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: editStatus,
          nextFollowupAt: editFollowupDate ? new Date(`${editFollowupDate}T09:00:00Z`).toISOString() : null,
          internalNotes: editNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update lead.');
      }
      setFeedbackMsg('Lead status and follow-up details updated.');
      await fetchLeads();
    } catch (err: any) {
      setFeedbackMsg(`Error: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddFollowupNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !newFollowupNote.trim()) return;
    setSaving(true);
    setFeedbackMsg(null);
    try {
      const headers = await getAuthenticatedHeaders();
      const res = await fetch(`/api/admin/leads/${encodeURIComponent(selectedLead.id)}/followups`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note: newFollowupNote.trim(),
          followupDate: newFollowupDate ? new Date(`${newFollowupDate}T09:00:00Z`).toISOString() : null,
          outcome: newFollowupOutcome.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to add follow-up log.');
      }
      setNewFollowupNote('');
      setNewFollowupDate('');
      setNewFollowupOutcome('');
      setFeedbackMsg('Follow-up entry logged.');
      await fetchLeads();
    } catch (err: any) {
      setFeedbackMsg(`Error: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSendDirectEmailReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLead || !replyMessage.trim()) return;
    setSendingReply(true);
    setReplyFeedback(null);
    try {
      const headers = await getAuthenticatedHeaders();
      const res = await fetch(`/api/admin/leads/${encodeURIComponent(selectedLead.id)}/reply`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: replySubject.trim(),
          message: replyMessage.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Unable to send email reply.');
      }
      const customerEmail = selectedLead.email || selectedLead.business_email;
      setReplyFeedback({
        type: 'success',
        text: `Reply delivered via SMTP to ${customerEmail}${data.providerMessageId ? ` (ID: ${data.providerMessageId})` : ''} and recorded in Notification & Follow-Up History.`,
      });
      setReplyMessage('');
      await fetchLeads();
    } catch (err: any) {
      setReplyFeedback({
        type: 'error',
        text: err.message || 'Email delivery failed.',
      });
      await fetchLeads();
    } finally {
      setSendingReply(false);
    }
  };

  const handleRetryNotification = async (notification: LeadNotification) => {
    if (!selectedLead) return;
    setRetryingNotifId(notification.id);
    setNotifFeedback(null);
    try {
      const headers = await getAuthenticatedHeaders();
      const res = await fetch(
        `/api/admin/leads/${encodeURIComponent(selectedLead.id)}/notifications/${encodeURIComponent(notification.id)}/retry`,
        {
          method: 'POST',
          headers,
        }
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        setNotifFeedback({
          type: 'error',
          text: data.error || 'Retry failed.',
        });
      } else {
        setNotifFeedback({
          type: 'success',
          text: data.message || 'Notification delivered successfully.',
        });
      }
      await fetchLeads();
    } catch (err: any) {
      setNotifFeedback({
        type: 'error',
        text: err.message || 'Network error while retrying notification.',
      });
    } finally {
      setRetryingNotifId(null);
    }
  };

  const handleExportCsv = () => {
    if (leads.length === 0) return;
    const headers = [
      'Reference Number',
      'Enquiry Type',
      'Status',
      'Business Name',
      'Contact Person',
      'Email',
      'Phone / WhatsApp',
      'WhatsApp Consent',
      'Country',
      'Website',
      'Requested Services',
      'Monthly Workload',
      'Preferred Contact',
      'Consultation Preference',
      'Acknowledgement Sent',
      'Message',
      'Internal Notes',
      'Created At',
      'Updated At',
    ];
    const rows = leads.map((l) => [
      l.reference_number || l.reference_code,
      ENQUIRY_TYPE_LABELS[l.enquiry_type] || l.enquiry_type,
      STATUS_LABELS[l.status] || l.status,
      l.business_name,
      l.contact_person,
      l.email || l.business_email,
      l.phone || l.contact_phone || '',
      l.whatsapp_consent ? 'Yes' : 'No',
      l.country,
      l.website || '',
      (l.requested_services || l.required_services || []).join('; '),
      l.monthly_workload,
      l.preferred_contact_method,
      l.consultation_preference || l.consultation_window || '',
      l.acknowledgement_sent ? 'Yes' : 'No',
      l.message,
      l.internal_notes || '',
      l.created_at,
      l.updated_at,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `business-wages-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const statusCounts = {
    all: leads.length,
    new: leads.filter((l) => l.status === 'new').length,
    contacted: leads.filter((l) => l.status === 'contacted').length,
    proposal_sent: leads.filter((l) => l.status === 'proposal_sent').length,
    qualified: leads.filter((l) => l.status === 'qualified').length,
  };

  const selectedRef = selectedLead ? selectedLead.reference_number || selectedLead.reference_code : '';
  const selectedEmail = selectedLead ? selectedLead.email || selectedLead.business_email : '';
  const selectedPhone = selectedLead ? selectedLead.phone || selectedLead.contact_phone : null;
  const selectedServices = selectedLead
    ? selectedLead.requested_services || selectedLead.required_services || []
    : [];
  const selectedConsultation = selectedLead
    ? selectedLead.consultation_preference || selectedLead.consultation_window
    : null;

  const customerWhatsAppUrl = selectedLead
    ? buildCustomerWhatsAppUrl(
        selectedPhone,
        `Hello ${selectedLead.contact_person}, thank you for contacting ${OFFICIAL_CONTACT.businessName} regarding enquiry ${selectedRef} (${selectedLead.business_name}). How can we assist you today?`
      )
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight">
            Leads &amp; Quotes
          </h2>
          <p className="text-xs sm:text-sm text-on-surface-variant">
            Manage quotes, consultations, service enquiries, and general contact submissions with full email &amp; WhatsApp delivery tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={leads.length === 0}
            className="px-3.5 py-2 bg-surface border border-outline-variant hover:bg-surface-container-low disabled:opacity-50 text-on-surface text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">download</span>
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={fetchLeads}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            <span>Refresh Leads</span>
          </button>
        </div>
      </div>

      {/* Truthful Database & Provider Verification Panel */}
      {(storageHealth || schemaVerification || whatsappConfig) && (
        <div className="bg-surface border border-outline-variant rounded-2xl p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 font-semibold px-2.5 py-1 rounded-lg border ${
                schemaVerification?.connected
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <span className="material-symbols-outlined text-sm">database</span>
              {schemaVerification?.connected
                ? 'Supabase Verified: service_leads, lead_followups & lead_notifications'
                : storageHealth?.storageMode === 'supabase_service_role'
                  ? 'Supabase connected — run SQL migration to create missing leads tables'
                  : storageHealth?.storageMode === 'supabase_anon_restricted'
                    ? 'Missing SUPABASE_SERVICE_ROLE_KEY on server (using server fallback)'
                    : 'Supabase credentials not set in server environment'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 font-semibold px-2.5 py-1 rounded-lg border ${
                smtpConfigured
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <span className="material-symbols-outlined text-sm">mail</span>
              {smtpConfigured
                ? `SMTP Active (${OFFICIAL_CONTACT.email})`
                : 'SMTP Unconfigured (no emails delivered)'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 font-semibold px-2.5 py-1 rounded-lg border ${
                whatsappConfig?.configured
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <span className="material-symbols-outlined text-sm">chat</span>
              {whatsappConfig?.configured
                ? `WhatsApp Business API Live (${OFFICIAL_CONTACT.whatsappDisplay})`
                : `WhatsApp Cloud API Unconfigured (${whatsappConfig?.missingVariables.join(', ') || 'missing credentials'}) · wa.me links active`}
            </span>
          </div>

          {schemaVerification && !schemaVerification.connected && (
            <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-on-surface-variant">
              {(['service_leads', 'lead_followups', 'lead_notifications'] as const).map((tbl) => {
                const check = schemaVerification.tables[tbl];
                return (
                  <span
                    key={tbl}
                    className={`px-2 py-0.5 rounded border font-mono ${
                      check.exists
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                    title={check.error || 'Verified'}
                  >
                    {tbl}: {check.exists ? 'OK' : 'MISSING / BLOCKED'}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Shown', value: statusCounts.all },
          { label: 'New Enquiries', value: statusCounts.new },
          { label: 'Contacted', value: statusCounts.contacted },
          { label: 'Proposal / Qualified', value: statusCounts.proposal_sent + statusCounts.qualified },
        ].map((stat) => (
          <div key={stat.label} className="bg-surface border border-outline-variant rounded-2xl p-4">
            <span className="text-xs text-on-surface-variant block">{stat.label}</span>
            <span className="text-2xl font-bold font-mono text-on-surface">{stat.value}</span>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-surface border border-outline-variant rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mr-1">
              Type:
            </span>
            {(['all', 'quote', 'consultation', 'service', 'general'] as const).map((et) => (
              <button
                key={et}
                type="button"
                onClick={() => setEnquiryTypeFilter(et)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  enquiryTypeFilter === et
                    ? 'bg-slate-900 text-white'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {et === 'all' ? 'All Types' : ENQUIRY_TYPE_LABELS[et]}
              </button>
            ))}
          </div>
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search business, email, phone, ref…"
            className="px-3.5 py-2 bg-white border border-outline-variant rounded-xl text-xs sm:text-sm outline-none focus:border-purple-600 sm:w-72"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-outline-variant/50">
          <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mr-1">
            Status:
          </span>
          {(['all', 'new', 'contacted', 'proposal_sent', 'qualified', 'closed_won', 'closed_lost'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === st
                    ? 'bg-purple-600 text-white'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {st === 'all' ? 'All' : STATUS_LABELS[st]}
              </button>
            )
          )}
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Main Split View: Leads List + Detail Drawer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Table / List */}
        <div className={`${selectedLead ? 'lg:col-span-7' : 'lg:col-span-12'} bg-surface border border-outline-variant rounded-2xl overflow-hidden`}>
          {loading ? (
            <div className="p-10 text-center text-sm text-on-surface-variant">Loading leads…</div>
          ) : leads.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <span className="material-symbols-outlined text-4xl text-slate-400">inbox</span>
              <p className="text-sm font-semibold text-on-surface">No matching enquiries found</p>
              <p className="text-xs text-on-surface-variant">
                Submissions from Request a Quote, Book a Consultation, Service Enquiries, and Contact Support appear here automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/60">
              {leads.map((lead) => {
                const ref = lead.reference_number || lead.reference_code;
                const email = lead.email || lead.business_email;
                const phone = lead.phone || lead.contact_phone;
                const services = lead.requested_services || lead.required_services || [];
                return (
                  <button
                    key={lead.id}
                    type="button"
                    onClick={() => openLeadDetail(lead)}
                    className={`w-full text-left p-4 hover:bg-surface-container-low transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      selectedLead?.id === lead.id ? 'bg-purple-50/70' : ''
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-purple-700">{ref}</span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                            STATUS_COLORS[lead.status]
                          }`}
                        >
                          {STATUS_LABELS[lead.status]}
                        </span>
                        <span className="text-[11px] uppercase font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          {ENQUIRY_TYPE_LABELS[lead.enquiry_type] || lead.enquiry_type}
                        </span>
                      </div>
                      <p className="font-semibold text-sm text-on-surface truncate">
                        {lead.business_name} — <span className="font-normal text-on-surface-variant">{lead.contact_person}</span>
                      </p>
                      <p className="text-xs text-on-surface-variant truncate">
                        {email}
                        {phone ? ` · ${phone}` : ''}
                        {` · ${lead.country} · ${services.length} service(s)`}
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0 space-y-0.5">
                      <p className="text-xs text-on-surface-variant">
                        {new Date(lead.created_at).toLocaleDateString()}
                      </p>
                      {lead.next_followup_at && (
                        <p className="text-[11px] font-semibold text-amber-700">
                          Follow-up: {new Date(lead.next_followup_at).toLocaleDateString()}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Selected Lead Detail Panel */}
        {selectedLead && (
          <div className="lg:col-span-5 bg-surface border border-outline-variant rounded-2xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-2 border-b border-outline-variant/60 pb-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-purple-700">{selectedRef}</span>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {ENQUIRY_TYPE_LABELS[selectedLead.enquiry_type] || selectedLead.enquiry_type}
                  </span>
                </div>
                <h3 className="font-bold text-base text-on-surface mt-1">{selectedLead.business_name}</h3>
                <p className="text-xs text-on-surface-variant break-all">
                  {selectedLead.contact_person} · {selectedEmail}
                </p>
                {selectedPhone && (
                  <p className="text-xs font-medium text-on-surface mt-0.5">
                    Phone / WhatsApp: {selectedPhone}{' '}
                    <span className="text-[11px] text-on-surface-variant">
                      ({selectedLead.whatsapp_consent ? 'WhatsApp opt-in granted' : 'No automated WA opt-in'})
                    </span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="p-1.5 rounded-lg hover:bg-surface-container cursor-pointer shrink-0"
                aria-label="Close lead details"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {/* Quick Communication Actions */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setReplyOpen((v) => !v);
                  setReplyFeedback(null);
                }}
                className="flex-1 min-w-[140px] py-2 px-3 bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <span className="material-symbols-outlined text-base">reply</span>
                <span>{replyOpen ? 'Hide Email Reply' : 'Send Email Reply'}</span>
              </button>
              {customerWhatsAppUrl ? (
                <a
                  href={customerWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-[140px] py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span className="material-symbols-outlined text-base">chat</span>
                  <span>WhatsApp Customer</span>
                </a>
              ) : (
                <a
                  href={`mailto:${encodeURIComponent(selectedEmail)}?subject=${encodeURIComponent(
                    `Re: [${selectedRef}] ${selectedLead.business_name}`
                  )}`}
                  className="flex-1 min-w-[140px] py-2 px-3 bg-surface-container-low hover:bg-surface-container border border-outline-variant text-on-surface text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span className="material-symbols-outlined text-base">mail</span>
                  <span>Open Mail App</span>
                </a>
              )}
            </div>

            {/* Direct SMTP Email Reply Composer */}
            {replyOpen && (
              <form
                onSubmit={handleSendDirectEmailReply}
                className="bg-surface-container-low border border-outline-variant rounded-xl p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-on-surface">
                    Direct Email Reply to {selectedEmail}
                  </span>
                  {!smtpConfigured && (
                    <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                      SMTP unconfigured
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={replySubject}
                  onChange={(e) => setReplySubject(e.target.value)}
                  placeholder="Email subject"
                  className="w-full px-3 py-2 bg-white border border-outline-variant rounded-lg text-xs outline-none focus:border-purple-600"
                />
                <textarea
                  rows={4}
                  value={replyMessage}
                  onChange={(e) => setReplyMessage(e.target.value)}
                  placeholder="Write your response, quotation details, or consultation confirmation…"
                  required
                  className="w-full p-2.5 bg-white border border-outline-variant rounded-lg text-xs outline-none focus:border-purple-600"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-on-surface-variant">
                    Logged in Notification &amp; Follow-Up History.
                  </span>
                  <button
                    type="submit"
                    disabled={sendingReply || !replyMessage.trim()}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg cursor-pointer"
                  >
                    {sendingReply ? 'Sending…' : 'Send via SMTP'}
                  </button>
                </div>
                {replyFeedback && (
                  <p
                    className={`text-xs font-medium rounded-lg px-3 py-2 border ${
                      replyFeedback.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                    }`}
                  >
                    {replyFeedback.text}
                  </p>
                )}
              </form>
            )}

            {/* Enquiry Details */}
            <div className="space-y-2 text-xs text-on-surface">
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-surface-container-low rounded-xl p-2.5">
                  <span className="text-on-surface-variant block">Country</span>
                  <span className="font-semibold">{selectedLead.country}</span>
                </div>
                <div className="bg-surface-container-low rounded-xl p-2.5">
                  <span className="text-on-surface-variant block">Preferred Contact</span>
                  <span className="font-semibold capitalize">{selectedLead.preferred_contact_method.replace('_', ' ')}</span>
                </div>
              </div>
              <div className="bg-surface-container-low rounded-xl p-2.5">
                <span className="text-on-surface-variant block">Estimated Monthly Workload</span>
                <span className="font-semibold">{selectedLead.monthly_workload}</span>
              </div>
              {selectedConsultation && (
                <div className="bg-surface-container-low rounded-xl p-2.5">
                  <span className="text-on-surface-variant block">Consultation Preference</span>
                  <span className="font-semibold">{selectedConsultation}</span>
                </div>
              )}
              {selectedLead.website && (
                <div className="bg-surface-container-low rounded-xl p-2.5">
                  <span className="text-on-surface-variant block">Website</span>
                  <a
                    href={selectedLead.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-blue-700 hover:underline break-all"
                  >
                    {selectedLead.website}
                  </a>
                </div>
              )}
              <div className="bg-surface-container-low rounded-xl p-2.5">
                <span className="text-on-surface-variant block mb-1">Requested Services</span>
                <div className="flex flex-wrap gap-1">
                  {selectedServices.map((svc) => (
                    <span key={svc} className="px-2 py-0.5 bg-white border border-outline-variant rounded-md text-[11px] font-medium">
                      {svc.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              </div>
              <div className="bg-surface-container-low rounded-xl p-3">
                <span className="text-on-surface-variant block mb-1">Client Message</span>
                <p className="whitespace-pre-wrap leading-relaxed">{selectedLead.message}</p>
              </div>
            </div>

            {/* Status & Follow-up Management */}
            <div className="space-y-3 border-t border-outline-variant/60 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Lead Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ServiceLead['status'])}
                    className="w-full px-3 py-2 bg-white border border-outline-variant rounded-xl text-xs font-semibold outline-none focus:border-purple-600"
                  >
                    {Object.entries(STATUS_LABELS).map(([val, lbl]) => (
                      <option key={val} value={val}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                    Next Follow-Up Date
                  </label>
                  <input
                    type="date"
                    value={editFollowupDate}
                    onChange={(e) => setEditFollowupDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-outline-variant rounded-xl text-xs outline-none focus:border-purple-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1">
                  Internal Summary Notes
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Scope notes, quotation reference, key decision makers…"
                  className="w-full p-2.5 bg-white border border-outline-variant rounded-xl text-xs outline-none focus:border-purple-600"
                />
              </div>

              <button
                type="button"
                disabled={saving}
                onClick={handleSaveLead}
                className="w-full py-2.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors"
              >
                {saving ? 'Saving…' : 'Save Lead Status & Notes'}
              </button>

              {feedbackMsg && (
                <p className="text-xs font-medium text-purple-800 bg-purple-50 border border-purple-200 rounded-lg px-3 py-2">
                  {feedbackMsg}
                </p>
              )}
            </div>

            {/* Notification History & Retry Controls */}
            <div className="space-y-3 border-t border-outline-variant/60 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Notification History (Email &amp; WhatsApp)
              </h4>

              {notifFeedback && (
                <p
                  className={`text-xs font-medium rounded-lg px-3 py-2 border ${
                    notifFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {notifFeedback.text}
                </p>
              )}

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {selectedLead.notifications && selectedLead.notifications.length > 0 ? (
                  selectedLead.notifications.map((notif) => {
                    const canRetry =
                      notif.status === 'failed' ||
                      notif.status === 'unconfigured' ||
                      notif.status === 'pending';
                    return (
                      <div
                        key={notif.id}
                        className="bg-surface-container-low rounded-xl p-2.5 text-xs space-y-1 border border-outline-variant/50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="uppercase font-bold text-[10px] px-1.5 py-0.5 rounded bg-white border border-outline-variant">
                              {notif.channel}
                            </span>
                            <span className="font-semibold text-on-surface capitalize">
                              {notif.notification_type.replace(/_/g, ' ')}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                NOTIFICATION_STATUS_STYLES[notif.status]
                              }`}
                            >
                              {notif.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                          {canRetry && (
                            <button
                              type="button"
                              disabled={retryingNotifId === notif.id}
                              onClick={() => handleRetryNotification(notif)}
                              className="px-2.5 py-1 bg-slate-900 hover:bg-black disabled:opacity-50 text-white text-[10px] font-bold rounded-lg cursor-pointer shrink-0"
                            >
                              {retryingNotifId === notif.id ? 'Retrying…' : 'Retry'}
                            </button>
                          )}
                        </div>
                        <div className="text-[11px] text-on-surface-variant flex flex-wrap justify-between gap-1">
                          <span className="break-all">To: {notif.recipient}</span>
                          <span>Attempts: {notif.attempt_count}</span>
                        </div>
                        {notif.provider_message_id && (
                          <p className="text-[10px] font-mono text-emerald-700 break-all">
                            Provider ID: {notif.provider_message_id}
                          </p>
                        )}
                        {notif.error_message && (
                          <p className="text-[11px] text-rose-700">{notif.error_message}</p>
                        )}
                        <p className="text-[10px] text-on-surface-variant">
                          {new Date(notif.updated_at || notif.created_at).toLocaleString()}
                        </p>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-on-surface-variant">No notification events recorded yet.</p>
                )}
              </div>
            </div>

            {/* Follow-up Activity Log */}
            <div className="space-y-3 border-t border-outline-variant/60 pt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                Follow-Up Tracking Log
              </h4>
              <form onSubmit={handleAddFollowupNote} className="space-y-2">
                <input
                  type="text"
                  value={newFollowupNote}
                  onChange={(e) => setNewFollowupNote(e.target.value)}
                  placeholder="Log call, email, WhatsApp, or quotation sent…"
                  className="w-full px-3 py-2 bg-white border border-outline-variant rounded-xl text-xs outline-none focus:border-purple-600"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={newFollowupDate}
                    onChange={(e) => setNewFollowupDate(e.target.value)}
                    aria-label="Follow-up date"
                    className="px-3 py-2 bg-white border border-outline-variant rounded-xl text-xs outline-none focus:border-purple-600"
                  />
                  <input
                    type="text"
                    value={newFollowupOutcome}
                    onChange={(e) => setNewFollowupOutcome(e.target.value)}
                    placeholder="Outcome (e.g., Proposal sent)"
                    className="px-3 py-2 bg-white border border-outline-variant rounded-xl text-xs outline-none focus:border-purple-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={saving || !newFollowupNote.trim()}
                  className="w-full py-2 bg-slate-900 hover:bg-black disabled:opacity-50 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  Log Follow-Up Entry
                </button>
              </form>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {selectedLead.followups && selectedLead.followups.length > 0 ? (
                  selectedLead.followups.map((fu) => (
                    <div key={fu.id} className="bg-surface-container-low rounded-xl p-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between text-[10px] text-on-surface-variant">
                        <span className="font-semibold">{fu.admin_user_id || fu.actor_email}</span>
                        <span>{new Date(fu.created_at).toLocaleString()}</span>
                      </div>
                      <p className="text-on-surface">{fu.note}</p>
                      {(fu.outcome || fu.followup_date) && (
                        <div className="flex flex-wrap gap-2 text-[10px] text-on-surface-variant pt-0.5">
                          {fu.outcome && <span>Outcome: <strong>{fu.outcome}</strong></span>}
                          {fu.followup_date && (
                            <span>Date: <strong>{new Date(fu.followup_date).toLocaleDateString()}</strong></span>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-on-surface-variant">No follow-up activity logged yet.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
