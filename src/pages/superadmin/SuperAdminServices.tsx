import React, { useEffect, useState } from 'react';
import adminApiClient from '../../services/adminApiClient';

const ALL_REQUEST_STATUSES = [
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
] as const;

export default function SuperAdminServices() {
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<any>(null);
  const [requests, setRequests] = useState<any[]>([]);
  const [quotations, setQuotations] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Quotation modal state
  const [quotingRequest, setQuotingRequest] = useState<any | null>(null);
  const [pricingModel, setPricingModel] = useState<'project' | 'hourly' | 'task' | 'recurring'>('project');
  const [quoteAmount, setQuoteAmount] = useState('');
  const [quoteCurrency, setQuoteCurrency] = useState('USD');
  const [quoteScope, setQuoteScope] = useState('');
  const [quoteDeliverables, setQuoteDeliverables] = useState('');
  const [quoteValidDays, setQuoteValidDays] = useState('14');
  const [sendingQuote, setSendingQuote] = useState(false);

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadServices = async () => {
    setLoading(true);
    try {
      const res = await adminApiClient.get('/api/admin/services/overview');
      if (res?.success) {
        setMetrics(res.metrics || null);
        setRequests(res.requests || []);
        setQuotations(res.quotations || []);
        setInvoices(res.invoices || []);
        setPayments(res.payments || []);
      } else {
        showToast('error', res?.error || 'Failed to load on-demand services overview.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error loading on-demand services.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, []);

  const handleStatusChange = async (requestId: string, status: string) => {
    try {
      const res = await adminApiClient.patch(`/api/admin/services/requests/${encodeURIComponent(requestId)}`, {
        status,
      });
      if (res?.success) {
        showToast('success', res.message);
        await loadServices();
      } else {
        showToast('error', res?.error || 'Could not update request status.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error updating request status.');
    }
  };

  const handleSendQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quotingRequest) return;
    setSendingQuote(true);
    try {
      const deliverables = quoteDeliverables
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const res = await adminApiClient.post(
        `/api/admin/services/requests/${encodeURIComponent(quotingRequest.id)}/quotations`,
        {
          pricingModel,
          amount: Number(quoteAmount),
          currency: quoteCurrency,
          scopeSummary: quoteScope.trim(),
          deliverables,
          validDays: Number(quoteValidDays || 14),
        }
      );

      if (res?.success) {
        showToast('success', res.message);
        setQuotingRequest(null);
        setQuoteAmount('');
        setQuoteScope('');
        setQuoteDeliverables('');
        await loadServices();
      } else {
        showToast('error', res?.error || 'Failed to send quotation.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error sending quotation.');
    } finally {
      setSendingQuote(false);
    }
  };

  const handleReviewServicePayment = async (paymentId: string, decision: 'approve' | 'reject') => {
    try {
      const res = await adminApiClient.post(
        `/api/admin/services/payments/${encodeURIComponent(paymentId)}/review`,
        {
          decision,
          reviewNote: reviewNotes[paymentId] || undefined,
        }
      );
      if (res?.success) {
        showToast('success', res.message);
        await loadServices();
      } else {
        showToast('error', res?.error || 'Failed to review service payment.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error reviewing service payment.');
    }
  };

  const pendingServicePayments = payments.filter((p) => p.status === 'pending_verification');
  const revenueEntries = Object.entries(metrics?.revenueByCurrency || {}) as Array<[string, number]>;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-indigo-600 text-2xl">work</span>
            <h2 className="text-xl font-bold font-serif text-on-surface">
              On-Demand Professional Services Management
            </h2>
          </div>
          <p className="text-xs text-on-surface-variant mt-1">
            Custom multi-currency quotations, separate service invoices, manual payment verification &amp; delivery workflow — completely independent from software subscriptions.
          </p>
        </div>
        <button
          onClick={loadServices}
          className="px-3.5 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-xl text-xs font-bold border border-outline-variant flex items-center gap-1.5 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">refresh</span>
          <span>Refresh</span>
        </button>
      </div>

      {toast && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="material-symbols-outlined text-base">
            {toast.type === 'success' ? 'check_circle' : 'error'}
          </span>
          <span>{toast.text}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          { label: 'New Requests', value: metrics?.submitted ?? 0, tone: 'text-slate-900' },
          { label: 'Reviewing', value: metrics?.reviewing ?? 0, tone: 'text-blue-700' },
          { label: 'Quotations Sent', value: metrics?.quotationSent ?? 0, tone: 'text-indigo-700' },
          { label: 'Accepted', value: metrics?.accepted ?? 0, tone: 'text-teal-700' },
          { label: 'Payment Pending', value: metrics?.paymentPending ?? 0, tone: 'text-amber-700' },
          { label: 'In Progress', value: metrics?.inProgress ?? 0, tone: 'text-purple-700' },
          { label: 'Completed', value: metrics?.completed ?? 0, tone: 'text-emerald-700' },
          {
            label: 'Service Revenue',
            value:
              revenueEntries.length === 0
                ? '$0.00'
                : revenueEntries.map(([cur, amt]) => `${amt.toLocaleString()} ${cur}`).join(' · '),
            tone: 'text-emerald-800',
          },
        ].map((card) => (
          <div key={card.label} className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
              {card.label}
            </span>
            <div className={`text-lg font-black font-mono mt-1 ${card.tone}`}>
              {loading ? '…' : card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Pending Service Payment Verification Queue */}
      <section className="bg-surface p-6 rounded-3xl border border-indigo-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-on-surface">
            Pending On-Demand Service Payments ({pendingServicePayments.length})
          </h3>
          <span className="text-[11px] text-on-surface-variant">
            Approving service payments NEVER alters software subscription status
          </span>
        </div>

        {pendingServicePayments.length === 0 ? (
          <div className="p-4 text-center rounded-2xl bg-surface-container-low text-xs text-on-surface-variant">
            No pending on-demand service payments awaiting review.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingServicePayments.map((pay) => (
              <div
                key={pay.id}
                className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono font-bold text-slate-900">
                      {pay.invoiceNumber} · {pay.businessCode || 'STANDALONE'}
                    </div>
                    <div className="text-[11px] text-slate-700">
                      Ref: <strong className="font-mono text-primary">{pay.paymentReference}</strong> · Method:{' '}
                      <strong>{pay.paymentMethod}</strong> · Sender: <strong>{pay.senderName || '—'}</strong>
                    </div>
                    {pay.proofUrl && (
                      <a
                        href={pay.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary font-bold hover:underline inline-flex items-center gap-1 mt-1"
                      >
                        <span>Inspect Proof Link</span>
                        <span className="material-symbols-outlined text-xs">open_in_new</span>
                      </a>
                    )}
                  </div>
                  <div className="font-mono font-black text-base text-slate-900">
                    {pay.amount.toLocaleString()} {pay.currency}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-indigo-200/70">
                  <input
                    type="text"
                    value={reviewNotes[pay.id] || ''}
                    onChange={(e) => setReviewNotes((p) => ({ ...p, [pay.id]: e.target.value }))}
                    placeholder="Optional verification note..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-white border border-indigo-300 text-xs"
                  />
                  <button
                    onClick={() => handleReviewServicePayment(pay.id, 'approve')}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                  >
                    Approve Service Payment
                  </button>
                  <button
                    onClick={() => handleReviewServicePayment(pay.id, 'reject')}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Service Requests Table */}
      <section className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs space-y-4">
        <h3 className="text-sm font-extrabold text-on-surface">
          Service Requests ({requests.length})
        </h3>

        {requests.length === 0 ? (
          <div className="p-6 text-center rounded-2xl bg-surface-container-low text-xs text-on-surface-variant">
            No on-demand service requests received yet.
          </div>
        ) : (
          <div className="space-y-3">
            {requests.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/60 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-indigo-700">{r.requestNumber}</span>
                      <span className="font-extrabold text-sm text-on-surface">{r.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-200 text-slate-800">
                        {r.businessCode || 'STANDALONE'}
                      </span>
                    </div>
                    <p className="text-on-surface-variant">{r.description}</p>
                    <div className="text-[11px] text-on-surface-variant flex flex-wrap gap-3">
                      <span>Requester: <strong>{r.requesterName}</strong> ({r.requesterEmail})</span>
                      <span>Category: <strong>{r.serviceType.replace(/_/g, ' ')}</strong></span>
                      <span>Preferred Currency: <strong>{r.preferredCurrency}</strong></span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={r.status}
                      onChange={(e) => handleStatusChange(r.id, e.target.value)}
                      className="px-2.5 py-1.5 rounded-xl bg-surface border border-outline-variant font-bold text-xs"
                    >
                      {ALL_REQUEST_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st.replace('_', ' ')}
                        </option>
                      ))}
                    </select>

                    <button
                      onClick={() => {
                        setQuotingRequest(r);
                        setQuoteCurrency(r.preferredCurrency || 'USD');
                        setQuoteScope(r.description || '');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer"
                    >
                      Create Custom Quote
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Custom Quotation Modal */}
      {quotingRequest && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-3xl border border-outline-variant max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <div>
                <h3 className="text-base font-extrabold text-on-surface">
                  Send Custom Quotation — {quotingRequest.requestNumber}
                </h3>
                <p className="text-[11px] text-on-surface-variant">{quotingRequest.title}</p>
              </div>
              <button
                onClick={() => setQuotingRequest(null)}
                className="p-1 rounded-lg hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSendQuotation} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold mb-1">Pricing Model</label>
                  <select
                    value={pricingModel}
                    onChange={(e) => setPricingModel(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
                  >
                    <option value="project">Project</option>
                    <option value="hourly">Hourly</option>
                    <option value="task">Task</option>
                    <option value="recurring">Recurring</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Agreed Amount *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={quoteAmount}
                    onChange={(e) => setQuoteAmount(e.target.value)}
                    placeholder="e.g. 450"
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Agreed Currency *</label>
                  <select
                    value={quoteCurrency}
                    onChange={(e) => setQuoteCurrency(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant font-mono"
                  >
                    {['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'SGD', 'AED'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Scope Summary *</label>
                <textarea
                  rows={3}
                  required
                  value={quoteScope}
                  onChange={(e) => setQuoteScope(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
                />
              </div>

              <div>
                <label className="block font-bold mb-1">Deliverables (one per line)</label>
                <textarea
                  rows={3}
                  value={quoteDeliverables}
                  onChange={(e) => setQuoteDeliverables(e.target.value)}
                  placeholder="Responsive 5-page B2B site&#10;SEO metadata setup&#10;Deployment handover"
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
                />
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <label className="font-bold">Valid (days):</label>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={quoteValidDays}
                    onChange={(e) => setQuoteValidDays(e.target.value)}
                    className="w-20 px-2.5 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant font-mono"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuotingRequest(null)}
                    className="px-4 py-2 rounded-xl border border-outline-variant font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sendingQuote}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer disabled:opacity-50"
                  >
                    {sendingQuote ? 'Sending…' : 'Send Custom Quotation'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quotations & Separate Service Invoices Summary */}
      {(quotations.length > 0 || invoices.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-surface p-5 rounded-3xl border border-outline-variant shadow-xs space-y-3">
            <h3 className="text-sm font-extrabold text-on-surface">Quotations ({quotations.length})</h3>
            <div className="space-y-2 text-xs">
              {quotations.slice(0, 10).map((q) => (
                <div key={q.id} className="p-3 rounded-xl bg-surface-container-low flex justify-between items-center">
                  <div>
                    <div className="font-mono font-bold">{q.quotationNumber}</div>
                    <div className="text-[11px] text-on-surface-variant capitalize">
                      {q.pricingModel} · {q.status}
                    </div>
                  </div>
                  <div className="font-mono font-black">
                    {q.amount.toLocaleString()} {q.currency}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-surface p-5 rounded-3xl border border-outline-variant shadow-xs space-y-3">
            <h3 className="text-sm font-extrabold text-on-surface">
              Separate Service Invoices ({invoices.length})
            </h3>
            <div className="space-y-2 text-xs">
              {invoices.slice(0, 10).map((inv) => (
                <div key={inv.id} className="p-3 rounded-xl bg-surface-container-low flex justify-between items-center">
                  <div>
                    <div className="font-mono font-bold">{inv.invoiceNumber}</div>
                    <div className="text-[11px] text-on-surface-variant">
                      Ref: <span className="font-mono">{inv.paymentReference}</span> · {inv.status.replace('_', ' ')}
                    </div>
                  </div>
                  <div className="font-mono font-black">
                    {inv.amount.toLocaleString()} {inv.currency}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
