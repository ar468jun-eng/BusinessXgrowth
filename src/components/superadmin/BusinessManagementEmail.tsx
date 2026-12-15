import React, { useState, useEffect } from 'react';
import { Business, EmailLog } from '../../types';
import { emailService } from '../../services/emailService';
import { superAdminService } from '../../services/superAdminService';

interface Props {
  business: Business;
  superAdminEmail: string;
  onRefresh: () => void;
}

export default function BusinessManagementEmail({ business, superAdminEmail, onRefresh }: Props) {
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [loading, setLoading] = useState(true);

  // Send Direct Custom Email State
  const [recipientEmail, setRecipientEmail] = useState(business.ownerEmail || business.email || '');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadEmailLogs = async () => {
    setLoading(true);
    try {
      const allLogs = emailService.getSentEmailsLog();
      const filtered = allLogs.map(l => ({
        id: l.id,
        to: l.to,
        recipientEmail: l.to,
        subject: l.subject,
        body: l.body,
        status: l.status,
        sentAt: l.sentAt,
        businessCode: business.code
      }));
      setLogs(filtered);
    } catch (err) {
      console.error('Error loading email logs:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEmailLogs();
  }, [business.code]);

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientEmail.trim() || !subject.trim() || !body.trim()) {
      setMessage({ type: 'error', text: 'Recipient, Subject, and Body are required.' });
      return;
    }

    setSending(true);
    setMessage(null);

    try {
      const result = await emailService.sendBusinessNotification(
        recipientEmail.trim(),
        business.name,
        subject.trim(),
        { body: body.trim(), sentBySuperAdmin: superAdminEmail }
      );

      superAdminService.logAudit(
        'EMAIL_SENT_DIRECT',
        `Dispatched email to ${recipientEmail} regarding business ${business.code} - Subject: "${subject}"`,
        business.code,
        business.name,
        superAdminEmail,
        result.success ? 'SUCCESS' : 'FAILED',
        { newValue: JSON.stringify({ recipient: recipientEmail, subject }) }
      );

      if (result.success) {
        setMessage({ type: 'success', text: `Email dispatched successfully to ${recipientEmail} (${result.mode} mode).` });
        setSubject('');
        setBody('');
      } else {
        setMessage({ type: 'error', text: `Failed to dispatch email: ${result.error}` });
      }

      loadEmailLogs();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to dispatch email.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {message && (
        <div className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold ${
          message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)}><span className="material-symbols-outlined text-sm">close</span></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* COMPOSE DIRECT EMAIL FORM */}
        <div className="bg-surface p-6 rounded-2xl border border-outline-variant space-y-4 shadow-xs">
          <div className="border-b border-outline-variant pb-3">
            <h3 className="font-bold font-serif text-base text-on-surface">Dispatch Direct Email</h3>
            <p className="text-xs text-on-surface-variant">
              Send an official notification email directly to the owner or staff of <span className="font-bold text-on-surface">{business.name}</span>.
            </p>
          </div>

          <form onSubmit={handleSendEmail} className="space-y-3 text-xs">
            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Recipient Email *</label>
              <input
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="owner@example.com"
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-on-surface"
              />
            </div>

            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Email Subject *</label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Important Notice regarding your business account"
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
              />
            </div>

            <div>
              <label className="block text-on-surface-variant font-semibold mb-1">Message Body *</label>
              <textarea
                required
                rows={6}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Dear Owner, ..."
                className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={sending}
                className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">send</span>
                <span>{sending ? 'Sending...' : 'Dispatch Email'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* EMAIL LOGS FOR THIS BUSINESS */}
        <div className="bg-surface p-6 rounded-2xl border border-outline-variant space-y-4 shadow-xs">
          <div className="border-b border-outline-variant pb-3 flex items-center justify-between">
            <h3 className="font-bold font-serif text-base text-on-surface">Email Dispatches ({logs.length})</h3>
            <button
              onClick={loadEmailLogs}
              className="p-1 text-on-surface-variant hover:bg-surface-container rounded-lg cursor-pointer"
              title="Refresh logs"
            >
              <span className="material-symbols-outlined text-base">refresh</span>
            </button>
          </div>

          <div className="space-y-3 max-h-[420px] overflow-y-auto">
            {loading ? (
              <p className="text-xs text-on-surface-variant text-center py-6">Loading email logs...</p>
            ) : logs.length === 0 ? (
              <p className="text-xs text-on-surface-variant text-center py-6">No recent email logs recorded.</p>
            ) : (
              logs.map((log, idx) => (
                <div key={log.id || idx} className="p-3 bg-surface-container-low rounded-xl border border-outline-variant/70 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-on-surface">{log.subject}</span>
                    <span className={`px-2 py-0.2 rounded-full text-[10px] font-bold ${
                      log.status === 'Delivered' || log.status === 'Simulated' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                    }`}>
                      {log.status}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-on-surface-variant">To: {log.to || log.recipientEmail}</div>
                  <div className="text-[10px] font-mono text-on-surface-variant/80 pt-1 border-t border-outline-variant/40">
                    {log.sentAt ? new Date(log.sentAt).toLocaleString() : 'Just now'}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
