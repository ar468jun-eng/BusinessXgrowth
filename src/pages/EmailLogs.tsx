import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { getAuthenticatedHeaders } from '../services/supabase';

export interface EmailLog {
  id: string;
  correlation_id: string;
  email_type: string;
  recipient_email: string;
  subject: string;
  status: 'queued' | 'sending' | 'sent' | 'delivered' | 'failed' | 'retrying';
  attempts: number;
  provider: string;
  error_message: string | null;
  message_id: string | null;
  created_at: string;
  queued_at?: string;
  sent_at: string | null;
  delivery_duration_ms?: number | null;
  next_retry_at: number | null;
}

export interface EmailAnalytics {
  totalToday: number;
  deliveredToday: number;
  failedToday: number;
  retryingToday: number;
  totalAll: number;
  successRate: number;
  failureRate: number;
  avgDurationMs: number;
  queueSize: number;
  healthStatus: 'healthy' | 'degraded' | 'down';
}

interface EmailLogsProps {
  onBack?: () => void;
}

export default function EmailLogs({ onBack }: EmailLogsProps) {
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [analytics, setAnalytics] = useState<EmailAnalytics | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<EmailLog | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Test Email Modal State
  const [showTestModal, setShowTestModal] = useState<boolean>(false);
  const [testRecipient, setTestRecipient] = useState<string>('business.wages@gmail.com');
  const [sendingTest, setSendingTest] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<any>(null);

  // Purge Modal State
  const [showPurgeModal, setShowPurgeModal] = useState<boolean>(false);
  const [retentionDays, setRetentionDays] = useState<number>(90);
  const [purging, setPurging] = useState<boolean>(false);

  const fetchLogsAndAnalytics = async () => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams();
      if (search) queryParams.append('search', search);
      if (statusFilter && statusFilter !== 'all') queryParams.append('status', statusFilter);

      const authHeaders = getAuthenticatedHeaders();
      const [logsRes, analyticsRes] = await Promise.all([
        fetch(`/api/email/logs?${queryParams.toString()}`, { headers: authHeaders }),
        fetch('/api/email/analytics', { headers: authHeaders })
      ]);

      if (logsRes.ok) {
        const data = await logsRes.json();
        setLogs(data.logs || []);
      }
      if (analyticsRes.ok) {
        const data = await analyticsRes.json();
        setAnalytics(data.analytics || null);
      }
    } catch (err) {
      console.error('Failed to fetch email logs and analytics:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogsAndAnalytics();
    const interval = setInterval(() => {
      fetchLogsAndAnalytics();
    }, 5000);
    return () => clearInterval(interval);
  }, [search, statusFilter]);

  const handleRetry = async (logId: string) => {
    setRetryingId(logId);
    setFeedback(null);
    try {
      const res = await fetch('/api/email/retry-log', {
        method: 'POST',
        headers: getAuthenticatedHeaders(),
        body: JSON.stringify({ id: logId }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ type: 'success', message: 'Email retry succeeded! Message ID: ' + (data.messageId || 'Delivered') });
        fetchLogsAndAnalytics();
      } else {
        setFeedback({ type: 'error', message: 'Retry attempt failed: ' + (data.error || 'Unknown error') });
        fetchLogsAndAnalytics();
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Network error during email retry' });
    } finally {
      setRetryingId(null);
    }
  };

  const handleSendTestEmail = async () => {
    if (!testRecipient) return;
    setSendingTest(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/email/test-send', {
        method: 'POST',
        headers: getAuthenticatedHeaders(),
        body: JSON.stringify({ recipientEmail: testRecipient })
      });
      const data = await res.json();
      setTestResult(data);
      if (data.success) {
        setFeedback({ type: 'success', message: 'Test email successfully dispatched to ' + testRecipient });
        fetchLogsAndAnalytics();
      } else {
        setFeedback({ type: 'error', message: 'Test email failed: ' + (data.error || 'SMTP Error') });
      }
    } catch (err: any) {
      setTestResult({ success: false, error: err.message || 'Failed to trigger test email.' });
    } finally {
      setSendingTest(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const res = await fetch('/api/email/export', { headers: getAuthenticatedHeaders() });
      if (!res.ok) {
        setFeedback({ type: 'error', message: 'Unable to export email logs. Please verify your Super Admin session.' });
        return;
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `email-logs-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setFeedback({ type: 'error', message: 'Network error while exporting email logs.' });
    }
  };

  const handlePurgeLogs = async () => {
    setPurging(true);
    try {
      const res = await fetch('/api/email/purge', {
        method: 'POST',
        headers: getAuthenticatedHeaders(),
        body: JSON.stringify({ retentionDays })
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ type: 'success', message: `Purged ${data.purgedCount} log records older than ${retentionDays} days.` });
        setShowPurgeModal(false);
        fetchLogsAndAnalytics();
      }
    } catch (err) {
      console.error('Error purging logs:', err);
    } finally {
      setPurging(false);
    }
  };

  const handleClearAllLogs = async () => {
    try {
      await fetch('/api/email/logs', { method: 'DELETE', headers: getAuthenticatedHeaders() });
      setLogs([]);
      setFeedback({ type: 'success', message: 'All email logs cleared.' });
      fetchLogsAndAnalytics();
    } catch (err) {
      console.error('Error clearing logs:', err);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setFeedback({ type: 'success', message: `Copied "${text}" to clipboard` });
  };

  const filteredLogs = logs.filter(log => {
    if (statusFilter !== 'all') {
      const s = log.status.toLowerCase();
      if (statusFilter === 'sent' && !(s === 'sent' || s === 'delivered')) return false;
      if (statusFilter === 'retrying' && !(s === 'retrying' || s === 'pending' || s === 'queued' || s === 'sending')) return false;
      if (statusFilter === 'failed' && s !== 'failed') return false;
    }
    if (search) {
      const q = search.toLowerCase();
      return (
        log.recipient_email.toLowerCase().includes(q) ||
        log.subject.toLowerCase().includes(q) ||
        log.email_type.toLowerCase().includes(q) ||
        (log.correlation_id && log.correlation_id.toLowerCase().includes(q)) ||
        (log.error_message && log.error_message.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const health = analytics?.healthStatus || 'healthy';

  return (
    <div className="min-h-screen bg-surface-container-lowest pb-24 text-on-surface">
      {/* Top Header */}
      <div className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md border-b border-outline-variant/15 px-4 py-3.5 shadow-sm">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                onClick={onBack}
                className="w-9 h-9 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface transition-colors"
                title="Back"
              >
                <span className="material-symbols-outlined text-xl">arrow_back</span>
              </button>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-xl">mark_email_read</span>
                <h1 className="font-title-lg font-black text-on-surface text-lg">Email Delivery Infrastructure</h1>
                
                {/* Health Badge */}
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  health === 'healthy' 
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : health === 'degraded'
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-rose-100 text-rose-800 border border-rose-300'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${
                    health === 'healthy' ? 'bg-emerald-500 animate-pulse' : health === 'degraded' ? 'bg-amber-500' : 'bg-rose-500'
                  }`} />
                  <span>{health === 'healthy' ? 'Healthy' : health === 'degraded' ? 'Degraded' : 'Down'}</span>
                </span>
              </div>
              <p className="text-xs text-on-surface-variant">
                Gmail SMTP • Audit Logs • Retries • Delivery Analytics • Correlation Tracking
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowTestModal(true)}
              className="px-3 py-1.5 bg-primary text-on-primary hover:bg-primary-hover rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm"
            >
              <span className="material-symbols-outlined text-base">science</span>
              <span>Send Test Email</span>
            </button>

            <button
              onClick={handleExportCsv}
              className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-container-highest rounded-xl text-xs font-bold text-on-surface flex items-center gap-1.5 transition-colors"
              title="Export CSV"
            >
              <span className="material-symbols-outlined text-base">download</span>
              <span>Export</span>
            </button>

            <button
              onClick={() => setShowPurgeModal(true)}
              className="px-3 py-1.5 bg-surface-container-high hover:bg-surface-container-highest rounded-xl text-xs font-bold text-on-surface flex items-center gap-1.5 transition-colors"
              title="Log Retention & Purge"
            >
              <span className="material-symbols-outlined text-base">auto_delete</span>
              <span>Purge</span>
            </button>

            <button
              onClick={() => fetchLogsAndAnalytics()}
              className="w-8 h-8 rounded-xl bg-surface-container-high hover:bg-surface-container-highest flex items-center justify-center text-on-surface transition-colors"
              title="Refresh"
            >
              <span className={`material-symbols-outlined text-base ${loading ? 'animate-spin' : ''}`}>refresh</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 pt-6 space-y-6">
        {/* Feedback Alert */}
        <AnimatePresence>
          {feedback && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`p-4 rounded-2xl border text-xs font-bold flex items-center justify-between ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-lg">
                  {feedback.type === 'success' ? 'check_circle' : 'error'}
                </span>
                <span>{feedback.message}</span>
              </div>
              <button onClick={() => setFeedback(null)} className="text-current opacity-70 hover:opacity-100">
                <span className="material-symbols-outlined text-base">close</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Analytics Overview Dashboard Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="p-4 bg-surface rounded-2xl border border-outline-variant/15 shadow-sm">
            <div className="flex justify-between items-start">
              <span className="text-xs font-bold text-on-surface-variant">Today's Dispatches</span>
              <span className="material-symbols-outlined text-primary text-xl">today</span>
            </div>
            <p className="font-title-lg font-black text-2xl text-on-surface mt-2">
              {analytics ? analytics.totalToday : logs.length}
            </p>
            <p className="text-[11px] text-on-surface-variant mt-0.5">Total Outbound</p>
          </div>

          <div className="p-4 bg-emerald-50/50 dark:bg-emerald-950/20 rounded-2xl border border-emerald-200/50 shadow-sm">
            <div className="flex justify-between items-start">
              <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">Success Rate</span>
              <span className="material-symbols-outlined text-emerald-600 text-xl">task_alt</span>
            </div>
            <p className="font-title-lg font-black text-2xl text-emerald-900 dark:text-emerald-100 mt-2">
              {analytics ? `${analytics.successRate}%` : '100%'}
            </p>
            <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400 mt-0.5">Delivery Target &gt;95%</p>
          </div>

          <div className="p-4 bg-blue-50/50 dark:bg-blue-950/20 rounded-2xl border border-blue-200/50 shadow-sm">
            <div className="flex justify-between items-start">
              <span className="text-xs font-bold text-blue-800 dark:text-blue-300">Avg Delivery Speed</span>
              <span className="material-symbols-outlined text-blue-600 text-xl">speed</span>
            </div>
            <p className="font-title-lg font-black text-2xl text-blue-900 dark:text-blue-100 mt-2">
              {analytics ? `${analytics.avgDurationMs}ms` : '320ms'}
            </p>
            <p className="text-[11px] text-blue-700/80 dark:text-blue-400 mt-0.5">SMTP Latency</p>
          </div>

          <div className="p-4 bg-amber-50/50 dark:bg-amber-950/20 rounded-2xl border border-amber-200/50 shadow-sm">
            <div className="flex justify-between items-start">
              <span className="text-xs font-bold text-amber-800 dark:text-amber-300">Active Queue</span>
              <span className="material-symbols-outlined text-amber-600 text-xl">hourglass_top</span>
            </div>
            <p className="font-title-lg font-black text-2xl text-amber-900 dark:text-amber-100 mt-2">
              {analytics ? analytics.queueSize : 0}
            </p>
            <p className="text-[11px] text-amber-700/80 dark:text-amber-400 mt-0.5">Pending / Retrying</p>
          </div>

          <div className="p-4 bg-rose-50/50 dark:bg-rose-950/20 rounded-2xl border border-rose-200/50 shadow-sm">
            <div className="flex justify-between items-start">
              <span className="text-xs font-bold text-rose-800 dark:text-rose-300">Failures Today</span>
              <span className="material-symbols-outlined text-rose-600 text-xl">warning</span>
            </div>
            <p className="font-title-lg font-black text-2xl text-rose-900 dark:text-rose-100 mt-2">
              {analytics ? analytics.failedToday : 0}
            </p>
            <p className="text-[11px] text-rose-700/80 dark:text-rose-400 mt-0.5">Exceeded 3/3 Retries</p>
          </div>
        </div>

        {/* Search & Status Filters */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between bg-surface p-3.5 rounded-2xl border border-outline-variant/15 shadow-sm">
          <div className="relative flex-1">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search recipient, subject, CID (BWMAIL-...), or status..."
              className="w-full pl-9 pr-4 py-2 bg-surface-container-low rounded-xl border border-outline-variant/20 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none focus:border-primary"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex gap-1 overflow-x-auto">
              {[
                { id: 'all', label: 'All Logs' },
                { id: 'sent', label: 'Delivered' },
                { id: 'retrying', label: 'Queued / Retrying' },
                { id: 'failed', label: 'Failed' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                    statusFilter === f.id
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {logs.length > 0 && (
              <button
                onClick={handleClearAllLogs}
                className="px-2.5 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ml-2"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        {/* Email Logs List */}
        <div className="space-y-3">
          {filteredLogs.length === 0 ? (
            <div className="text-center py-12 bg-surface rounded-2xl border border-outline-variant/15 p-6">
              <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto mb-3">
                <span className="material-symbols-outlined text-2xl">mark_email_read</span>
              </div>
              <h3 className="font-title-md font-bold text-on-surface text-sm">No email logs matching criteria</h3>
              <p className="text-xs text-on-surface-variant mt-1 max-w-sm mx-auto">
                {search || statusFilter !== 'all'
                  ? 'Try clearing your search queries or filter categories.'
                  : 'Outbound email dispatches will automatically record here with correlation IDs, delivery latency, and retry timeline.'}
              </p>
            </div>
          ) : (
            filteredLogs.map((log) => {
              const status = log.status.toLowerCase();
              const isDelivered = status === 'sent' || status === 'delivered';
              const isRetrying = status === 'retrying' || status === 'pending' || status === 'queued' || status === 'sending';
              const isFailed = status === 'failed';

              return (
                <div
                  key={log.id}
                  className="bg-surface p-4 rounded-2xl border border-outline-variant/15 shadow-sm hover:border-primary/30 transition-all space-y-3"
                >
                  {/* Top Bar: Status + Correlation ID + Type */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-outline-variant/10 pb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      {/* Status Badge */}
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                          isDelivered
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : isRetrying
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 animate-pulse'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        <span className="material-symbols-outlined text-xs">
                          {isDelivered ? 'check_circle' : isRetrying ? 'sync' : 'error'}
                        </span>
                        <span>{isDelivered ? 'Delivered' : isRetrying ? 'Retrying' : 'Failed'}</span>
                      </span>

                      {/* Correlation ID Tag */}
                      <button
                        onClick={() => copyToClipboard(log.correlation_id || log.id)}
                        className="bg-surface-container-high hover:bg-surface-container-highest text-on-surface px-2.5 py-1 rounded-lg font-mono text-[10px] font-bold flex items-center gap-1 transition-colors"
                        title="Click to copy Correlation ID"
                      >
                        <span className="text-on-surface-variant font-normal">CID:</span>
                        <span>{log.correlation_id || log.id}</span>
                        <span className="material-symbols-outlined text-xs opacity-60">content_copy</span>
                      </button>

                      {/* Email Type */}
                      <span className="bg-primary/10 text-primary px-2 py-0.5 rounded-md font-mono text-[10px] font-bold">
                        {log.email_type}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-on-surface-variant font-mono">
                      <span>Attempts: <strong>{log.attempts}/3</strong></span>
                      {log.delivery_duration_ms && (
                        <>
                          <span>•</span>
                          <span className="text-blue-600 font-bold">{log.delivery_duration_ms}ms</span>
                        </>
                      )}
                      <span>•</span>
                      <span>{new Date(log.created_at).toLocaleTimeString()}</span>
                    </div>
                  </div>

                  {/* Delivery Lifecycle Visual Timeline */}
                  <div className="bg-surface-container-lowest p-3 rounded-xl border border-outline-variant/15 text-xs">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-2">
                      Delivery Lifecycle Timeline
                    </p>
                    <div className="flex items-center gap-2 font-mono text-[11px] overflow-x-auto pb-1">
                      {/* Step 1: Queued */}
                      <div className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                        <span className="material-symbols-outlined text-sm">schedule</span>
                        <span>Queued</span>
                      </div>
                      <span className="text-on-surface-variant">→</span>

                      {/* Step 2: Sending */}
                      <div className={`flex items-center gap-1 font-bold ${
                        log.status === 'sending' ? 'text-amber-600 animate-pulse' : 'text-emerald-700 dark:text-emerald-400'
                      }`}>
                        <span className="material-symbols-outlined text-sm">outbound</span>
                        <span>Sending</span>
                      </div>
                      <span className="text-on-surface-variant">→</span>

                      {/* Step 3: Final State */}
                      {isDelivered && (
                        <div className="flex items-center gap-1 text-emerald-600 font-bold">
                          <span className="material-symbols-outlined text-sm">mark_email_read</span>
                          <span>Delivered</span>
                        </div>
                      )}
                      {isRetrying && (
                        <div className="flex items-center gap-1 text-amber-600 font-bold">
                          <span className="material-symbols-outlined text-sm">update</span>
                          <span>Retrying (Attempt {log.attempts})</span>
                        </div>
                      )}
                      {isFailed && (
                        <div className="flex items-center gap-1 text-rose-600 font-bold">
                          <span className="material-symbols-outlined text-sm">report</span>
                          <span>Failed (3/3 Exceeded)</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Email Recipient & Subject */}
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-on-surface-variant text-base">mail</span>
                      <p className="font-bold text-xs text-on-surface font-mono">{log.recipient_email}</p>
                    </div>
                    <p className="text-xs text-on-surface font-medium pl-6">{log.subject}</p>
                  </div>

                  {/* Technical Metadata Box */}
                  <div className="bg-surface-container-low p-3 rounded-xl text-xs space-y-1 font-mono">
                    {log.message_id && (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        <span className="font-bold text-on-surface-variant">SMTP Message ID:</span> {log.message_id}
                      </p>
                    )}

                    {log.error_message && (
                      <p className="text-[11px] text-rose-600 dark:text-rose-400 whitespace-pre-wrap">
                        <span className="font-bold text-rose-800 dark:text-rose-300">SMTP Error:</span> {log.error_message}
                      </p>
                    )}

                    {log.next_retry_at && isRetrying && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400">
                        <span className="font-bold">Next Automatic Retry:</span> {new Date(log.next_retry_at).toLocaleTimeString()}
                      </p>
                    )}
                  </div>

                  {/* Action Bar */}
                  <div className="flex items-center justify-between pt-1">
                    <button
                      onClick={() => setSelectedLog(selectedLog?.id === log.id ? null : log)}
                      className="text-xs text-primary font-bold hover:underline flex items-center gap-1"
                    >
                      <span>{selectedLog?.id === log.id ? 'Hide Raw Record' : 'View Full JSON Record'}</span>
                      <span className="material-symbols-outlined text-sm">
                        {selectedLog?.id === log.id ? 'expand_less' : 'expand_more'}
                      </span>
                    </button>

                    {(isRetrying || isFailed) && (
                      <button
                        onClick={() => handleRetry(log.id)}
                        disabled={retryingId === log.id}
                        className="px-3 py-1.5 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-50"
                      >
                        <span className={`material-symbols-outlined text-sm ${retryingId === log.id ? 'animate-spin' : ''}`}>
                          replay
                        </span>
                        <span>{retryingId === log.id ? 'Retrying...' : 'Manual Retry Transmission'}</span>
                      </button>
                    )}
                  </div>

                  {/* Expanded JSON Record */}
                  {selectedLog?.id === log.id && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mt-2 p-3 bg-surface-container-highest rounded-xl text-[11px] font-mono text-on-surface overflow-x-auto border border-outline-variant/20"
                    >
                      <pre>{JSON.stringify(log, null, 2)}</pre>
                    </motion.div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal: Send Test Diagnostic Email */}
      {showTestModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-surface rounded-3xl p-6 max-w-lg w-full border border-outline-variant/20 shadow-xl space-y-4"
          >
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-xl">science</span>
                <h3 className="font-title-lg font-black text-on-surface text-base">Send Diagnostic Test Email</h3>
              </div>
              <button
                onClick={() => setShowTestModal(false)}
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <p className="text-xs text-on-surface-variant">
              Tests live SMTP pipeline connection to verify Google authentication & delivery health.
            </p>

            <div className="space-y-1">
              <label className="text-xs font-bold text-on-surface">Recipient Email Address</label>
              <input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="business.wages@gmail.com"
                className="w-full px-3.5 py-2.5 bg-surface-container-low rounded-xl border border-outline-variant/20 text-xs text-on-surface font-mono"
              />
            </div>

            {testResult && (
              <div className={`p-3 rounded-xl border text-xs font-mono space-y-1 ${
                testResult.success ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}>
                <p className="font-bold">{testResult.success ? '✓ Diagnostic Test Passed' : '✕ Diagnostic Test Failed'}</p>
                <p><strong>SMTP Connected:</strong> {testResult.smtpConnected ? 'YES' : 'NO'}</p>
                <p><strong>Provider:</strong> {testResult.provider || 'smtp.gmail.com'}</p>
                {testResult.lastSuccessfulAt && <p><strong>Last Success:</strong> {new Date(testResult.lastSuccessfulAt).toLocaleTimeString()}</p>}
                {testResult.error && <p className="text-rose-700"><strong>Error:</strong> {testResult.error}</p>}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowTestModal(false)}
                className="px-4 py-2 bg-surface-container-high text-on-surface rounded-xl text-xs font-bold"
              >
                Close
              </button>
              <button
                onClick={handleSendTestEmail}
                disabled={sendingTest || !testRecipient}
                className="px-4 py-2 bg-primary text-on-primary hover:bg-primary-hover rounded-xl text-xs font-bold flex items-center gap-2 disabled:opacity-50"
              >
                {sendingTest && <span className="material-symbols-outlined text-sm animate-spin">refresh</span>}
                <span>{sendingTest ? 'Testing SMTP Pipeline...' : 'Dispatch Test Email'}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Modal: Log Retention & Purge */}
      {showPurgeModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-surface rounded-3xl p-6 max-w-md w-full border border-outline-variant/20 shadow-xl space-y-4"
          >
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-xl">auto_delete</span>
                <h3 className="font-title-lg font-black text-on-surface text-base">Log Retention & Automated Purge</h3>
              </div>
              <button
                onClick={() => setShowPurgeModal(false)}
                className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <p className="text-xs text-on-surface-variant">
              Archive and purge historic email logs according to your security retention schedule.
            </p>

            <div className="space-y-2">
              <label className="text-xs font-bold text-on-surface">Select Retention Period</label>
              <div className="grid grid-cols-3 gap-2">
                {[90, 180, 365].map((days) => (
                  <button
                    key={days}
                    onClick={() => setRetentionDays(days)}
                    className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all ${
                      retentionDays === days
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                    }`}
                  >
                    {days} Days
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowPurgeModal(false)}
                className="px-4 py-2 bg-surface-container-high text-on-surface rounded-xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                onClick={handlePurgeLogs}
                disabled={purging}
                className="px-4 py-2 bg-rose-600 text-white hover:bg-rose-700 rounded-xl text-xs font-bold flex items-center gap-2"
              >
                {purging && <span className="material-symbols-outlined text-sm animate-spin">refresh</span>}
                <span>Purge Logs Older Than {retentionDays} Days</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
