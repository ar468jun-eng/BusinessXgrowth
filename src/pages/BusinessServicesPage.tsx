import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import {
  onDemandServiceClient,
  BusinessServicesBundle,
  ServiceRequestStatus,
} from '../services/onDemandServiceClient';

const REQUEST_STATUS_STYLES: Record<ServiceRequestStatus, string> = {
  submitted: 'bg-slate-100 text-slate-800 border-slate-200',
  reviewing: 'bg-blue-100 text-blue-800 border-blue-200',
  quotation_sent: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  accepted: 'bg-teal-100 text-teal-800 border-teal-200',
  rejected: 'bg-rose-100 text-rose-800 border-rose-200',
  payment_pending: 'bg-amber-100 text-amber-900 border-amber-200',
  paid: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  in_progress: 'bg-purple-100 text-purple-800 border-purple-200',
  completed: 'bg-emerald-200 text-emerald-950 border-emerald-300',
  cancelled: 'bg-slate-200 text-slate-700 border-slate-300',
};

export default function BusinessServicesPage() {
  const navigate = useNavigate();
  const { user, businessCode: authBizCode } = useAuth();
  const businessCode = (authBizCode || user?.businessCode || '').toUpperCase().trim();

  const [bundle, setBundle] = useState<BusinessServicesBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // New Request form
  const [serviceType, setServiceType] = useState('website_development');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [desiredTimeline, setDesiredTimeline] = useState('');
  const [preferredCurrency, setPreferredCurrency] = useState('USD');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Service payment proof modal/inline state
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);
  const [payRef, setPayRef] = useState('');
  const [paySender, setPaySender] = useState('');
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payProofUrl, setPayProofUrl] = useState('');
  const [payNote, setPayNote] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadServices = async () => {
    if (!businessCode) return;
    setLoading(true);
    try {
      const data = await onDemandServiceClient.getBusinessServices(businessCode);
      setBundle(data);
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to load on-demand services.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadServices();
  }, [businessCode]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessCode) return;
    setSubmittingReq(true);
    try {
      const res = await onDemandServiceClient.createBusinessServiceRequest(businessCode, {
        requesterName: user?.ownerName || user?.name || businessCode,
        requesterEmail: user?.email || '',
        businessName: user?.businessName || businessCode,
        serviceType,
        title: title.trim(),
        description: description.trim(),
        desiredTimeline: desiredTimeline.trim() || undefined,
        preferredCurrency,
      });
      showToast('success', res.message);
      setTitle('');
      setDescription('');
      setDesiredTimeline('');
      await loadServices();
    } catch (err: any) {
      showToast('error', err?.message || 'Could not submit service request.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleQuotationDecision = async (quotationId: string, decision: 'accept' | 'reject') => {
    if (!businessCode) return;
    try {
      const res = await onDemandServiceClient.respondToQuotation(businessCode, quotationId, decision);
      showToast('success', res.message);
      await loadServices();
    } catch (err: any) {
      showToast('error', err?.message || 'Could not respond to quotation.');
    }
  };

  const handleSubmitServicePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessCode || !activeInvoiceId) return;
    setSubmittingPay(true);
    try {
      const res = await onDemandServiceClient.submitServicePaymentProof(businessCode, activeInvoiceId, {
        paymentReference: payRef.trim(),
        senderName: paySender.trim() || undefined,
        transferDate: payDate || undefined,
        proofUrl: payProofUrl.trim() || undefined,
        proofNote: payNote.trim() || undefined,
      });
      showToast('success', res.message);
      setActiveInvoiceId(null);
      setPayRef('');
      setPaySender('');
      setPayProofUrl('');
      setPayNote('');
      await loadServices();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to submit service payment proof.');
    } finally {
      setSubmittingPay(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-on-background pb-24">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-surface border-b border-outline-variant/20 px-4 py-3.5 shadow-2xs">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/admin/dashboard')}
              className="w-9 h-9 rounded-full hover:bg-surface-container flex items-center justify-center text-on-surface-variant cursor-pointer"
              aria-label="Back to Dashboard"
            >
              <span className="material-symbols-outlined">arrow_back</span>
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-on-surface">
                On-Demand Professional Services
              </h1>
              <p className="text-[11px] text-on-surface-variant">
                Custom-quoted digital &amp; back-office services — billed independently from your $19.99 USD software subscription
              </p>
            </div>
          </div>

          <button
            onClick={() => navigate('/admin/subscription')}
            className="px-3 py-1.5 rounded-xl border border-outline-variant bg-surface-container-low hover:bg-surface-container text-on-surface text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">loyalty</span>
            <span className="hidden sm:inline">Software Subscription</span>
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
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

        {/* Strict Separation Notice */}
        <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex items-start gap-2.5">
          <span className="material-symbols-outlined text-indigo-700 text-lg shrink-0">account_tree</span>
          <div>
            <strong>Independent Service Billing:</strong> On-demand services (website development, digital marketing, local SEO, back-office support, data entry, inventory &amp; invoice processing) are scoped and quoted individually in your agreed currency. Service invoices are never combined with your $19.99 USD monthly software subscription.
          </div>
        </div>

        {/* 1. Request an On-Demand Service */}
        <section className="bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-4">
          <div className="border-b border-outline-variant/15 pb-3">
            <h2 className="text-sm font-extrabold text-on-surface">Request a New On-Demand Service</h2>
            <p className="text-[11px] text-on-surface-variant">
              Describe your requirement below. Our team will review your request and send a custom written quotation.
            </p>
          </div>

          <form onSubmit={handleSubmitRequest} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-on-surface mb-1">Service Category *</label>
              <select
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
              >
                {(bundle?.catalog || [
                  { code: 'website_development', label: 'Website Development & Software' },
                  { code: 'digital_marketing', label: 'Digital Marketing' },
                  { code: 'local_seo', label: 'Local SEO & Search Visibility' },
                  { code: 'back_office_support', label: 'Back-Office & Virtual Assistant Support' },
                  { code: 'data_entry', label: 'Data Entry & Reporting' },
                  { code: 'inventory_management', label: 'Inventory & Product Management' },
                  { code: 'invoice_processing', label: 'Invoice Processing & Accounts Admin' },
                  { code: 'other_business_support', label: 'Other Digital / Business Support' },
                ]).map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-on-surface mb-1">Preferred Quotation Currency</label>
              <select
                value={preferredCurrency}
                onChange={(e) => setPreferredCurrency(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
              >
                {['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'INR', 'SGD', 'AED'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-on-surface mb-1">Project / Task Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Company Website Redesign or Monthly Invoice Processing"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
              />
            </div>

            <div>
              <label className="block font-bold text-on-surface mb-1">Desired Timeline</label>
              <input
                type="text"
                value={desiredTimeline}
                onChange={(e) => setDesiredTimeline(e.target.value)}
                placeholder="e.g. 2 weeks, Ongoing monthly, Urgent"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-on-surface mb-1">Detailed Scope &amp; Requirements *</label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Outline deliverables, monthly workload, target market, or specific tools..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
              />
            </div>

            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={submittingReq}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-base">send</span>
                <span>{submittingReq ? 'Submitting…' : 'Submit Service Request for Custom Quote'}</span>
              </button>
            </div>
          </form>
        </section>

        {loading ? (
          <div className="p-8 text-center text-xs text-on-surface-variant">Loading your requests and quotations…</div>
        ) : (
          <>
            {/* 2. Quotations Requiring Your Decision */}
            {bundle && bundle.quotations.length > 0 && (
              <section className="bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-4">
                <h2 className="text-sm font-extrabold text-on-surface">Custom Service Quotations</h2>
                <div className="space-y-3">
                  {bundle.quotations.map((q) => {
                    const req = bundle.requests.find((r) => r.id === q.serviceRequestId);
                    return (
                      <div
                        key={q.id}
                        className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/20 space-y-3 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-indigo-700">{q.quotationNumber}</span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-100 text-indigo-800">
                                {q.pricingModel}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-200 text-slate-800">
                                {q.status}
                              </span>
                            </div>
                            <h3 className="font-bold text-sm text-on-surface mt-1">
                              {req?.title || 'On-Demand Service Quotation'}
                            </h3>
                          </div>
                          <div className="text-right">
                            <div className="text-xl font-black font-mono text-on-surface">
                              {q.amount.toLocaleString()} {q.currency}
                            </div>
                            {q.validUntil && (
                              <span className="text-[10px] text-on-surface-variant">
                                Valid until {new Date(q.validUntil).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="text-on-surface-variant leading-relaxed">{q.scopeSummary}</p>

                        {q.deliverables && q.deliverables.length > 0 && (
                          <ul className="list-disc pl-5 space-y-1 text-on-surface">
                            {q.deliverables.map((d, idx) => (
                              <li key={idx}>{d}</li>
                            ))}
                          </ul>
                        )}

                        {q.status === 'sent' && (
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-outline-variant/15">
                            <button
                              type="button"
                              onClick={() => handleQuotationDecision(q.id, 'accept')}
                              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                            >
                              Accept Quotation &amp; Generate Service Invoice
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuotationDecision(q.id, 'reject')}
                              className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs cursor-pointer"
                            >
                              Decline Quotation
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 3. Separate Service Invoices & Payment Proof */}
            {bundle && bundle.invoices.length > 0 && (
              <section className="bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-4">
                <div>
                  <h2 className="text-sm font-extrabold text-on-surface">
                    On-Demand Service Invoices (Separate from Software Subscription)
                  </h2>
                  <p className="text-[11px] text-on-surface-variant">
                    Service invoices reflect your accepted custom quotation price and agreed currency.
                  </p>
                </div>

                <div className="space-y-3">
                  {bundle.invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/20 space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-mono font-bold text-on-surface">{inv.invoiceNumber}</div>
                          <div className="text-[11px] text-on-surface-variant">
                            Payment Reference: <strong className="font-mono text-primary">{inv.paymentReference}</strong> · Due{' '}
                            {new Date(inv.dueDate).toLocaleDateString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-black text-base text-on-surface">
                            {inv.amount.toLocaleString()} {inv.currency}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              inv.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : inv.status === 'pending_verification'
                                  ? 'bg-amber-100 text-amber-900'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {inv.status.replace('_', ' ')}
                          </span>
                        </div>
                      </div>

                      {inv.status !== 'paid' && (
                        <div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveInvoiceId(activeInvoiceId === inv.id ? null : inv.id);
                              setPayRef(inv.paymentReference);
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-primary text-on-primary font-bold text-xs cursor-pointer"
                          >
                            {activeInvoiceId === inv.id ? 'Close Payment Form' : 'Submit Service Payment Proof'}
                          </button>

                          {activeInvoiceId === inv.id && (
                            <form
                              onSubmit={handleSubmitServicePayment}
                              className="mt-3 p-4 rounded-2xl bg-surface border border-outline-variant/25 space-y-3"
                            >
                              {bundle.wiseInstructions?.configured && (
                                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900">
                                  <strong>Wise Bank Transfer:</strong> {bundle.wiseInstructions.beneficiaryName} ·{' '}
                                  {bundle.wiseInstructions.bankName} · Acct {bundle.wiseInstructions.accountNumber} · Routing{' '}
                                  {bundle.wiseInstructions.routingNumber}
                                </div>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <input
                                  type="text"
                                  required
                                  value={payRef}
                                  onChange={(e) => setPayRef(e.target.value)}
                                  placeholder="Transfer / Payment Reference *"
                                  className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40 font-mono"
                                />
                                <input
                                  type="text"
                                  value={paySender}
                                  onChange={(e) => setPaySender(e.target.value)}
                                  placeholder="Sender Name"
                                  className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40"
                                />
                                <input
                                  type="date"
                                  value={payDate}
                                  onChange={(e) => setPayDate(e.target.value)}
                                  className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40"
                                />
                                <input
                                  type="url"
                                  value={payProofUrl}
                                  onChange={(e) => setPayProofUrl(e.target.value)}
                                  placeholder="Receipt Proof URL (https://...)"
                                  className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40"
                                />
                              </div>
                              <input
                                type="text"
                                value={payNote}
                                onChange={(e) => setPayNote(e.target.value)}
                                placeholder="Optional note for billing verification"
                                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40"
                              />
                              <button
                                type="submit"
                                disabled={submittingPay}
                                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
                              >
                                {submittingPay ? 'Submitting…' : 'Submit Service Payment Proof'}
                              </button>
                            </form>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 4. Submitted Service Requests & Progress Tracking */}
            <section className="bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-4">
              <h2 className="text-sm font-extrabold text-on-surface">
                Submitted Service Requests &amp; Delivery Status ({bundle?.requests.length || 0})
              </h2>

              {!bundle?.requests || bundle.requests.length === 0 ? (
                <div className="p-6 text-center rounded-2xl bg-surface-container-low border border-outline-variant/15 text-xs text-on-surface-variant">
                  You have not submitted any on-demand service requests yet. Use the form above to request a custom quote.
                </div>
              ) : (
                <div className="space-y-3">
                  {bundle.requests.map((r) => (
                    <div
                      key={r.id}
                      className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/20 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-primary">{r.requestNumber}</span>
                          <span className="font-bold text-on-surface">{r.title}</span>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            REQUEST_STATUS_STYLES[r.status] || REQUEST_STATUS_STYLES.submitted
                          }`}
                        >
                          {r.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-on-surface-variant">{r.description}</p>
                      <div className="flex flex-wrap items-center gap-4 text-[11px] text-on-surface-variant">
                        <span>Category: <strong>{r.serviceType.replace(/_/g, ' ')}</strong></span>
                        <span>Preferred Currency: <strong>{r.preferredCurrency}</strong></span>
                        <span>Submitted: {new Date(r.createdAt).toLocaleDateString()}</span>
                      </div>
                      {r.deliveryNotes && (
                        <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                          <strong>Delivery Update:</strong> {r.deliveryNotes}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 5. Service Payment History */}
            {bundle && bundle.payments.length > 0 && (
              <section className="bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-3">
                <h2 className="text-sm font-extrabold text-on-surface">On-Demand Service Payment History</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant/25 text-[10px] uppercase font-bold text-on-surface-variant">
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Invoice</th>
                        <th className="py-2 px-3">Reference</th>
                        <th className="py-2 px-3">Amount</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/15">
                      {bundle.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 px-3">{new Date(p.submittedAt).toLocaleDateString()}</td>
                          <td className="py-2.5 px-3 font-mono font-semibold">{p.invoiceNumber}</td>
                          <td className="py-2.5 px-3 font-mono text-primary">{p.paymentReference}</td>
                          <td className="py-2.5 px-3 font-mono font-bold">
                            {p.amount.toLocaleString()} {p.currency}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                p.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : p.status === 'rejected'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {p.status.replace('_', ' ')}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
