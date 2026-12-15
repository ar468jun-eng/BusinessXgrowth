import React, { useEffect, useState } from 'react';
import adminApiClient from '../../services/adminApiClient';

interface LedgerRow {
  id: string;
  stream: 'subscription' | 'service';
  invoiceNumber: string;
  paymentReference: string;
  businessCode: string;
  businessName: string;
  amount: number;
  currency: string;
  paymentDate: string;
  submittedAt: string;
  paymentMethod: string;
  proofUrl: string | null;
  proofNote: string | null;
  status: 'pending_verification' | 'approved' | 'rejected';
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export default function SuperAdminRazorpayPayments() {
  const [streamFilter, setStreamFilter] = useState<'all' | 'subscription' | 'service'>('all');
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<LedgerRow[]>([]);
  const [subMetrics, setSubMetrics] = useState<{ totalCollectedUsd: number; pendingCount: number; approvedCount: number }>({
    totalCollectedUsd: 0,
    pendingCount: 0,
    approvedCount: 0,
  });
  const [svcMetrics, setSvcMetrics] = useState<{ revenueByCurrency: Record<string, number>; pendingCount: number; approvedCount: number }>({
    revenueByCurrency: {},
    pendingCount: 0,
    approvedCount: 0,
  });
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadLedger = async (stream: 'all' | 'subscription' | 'service' = streamFilter) => {
    setLoading(true);
    try {
      const res = await adminApiClient.get(`/api/admin/payments/ledger?stream=${stream}`);
      if (res?.success) {
        setPayments(res.payments || []);
        if (res.subscriptionMetrics) setSubMetrics(res.subscriptionMetrics);
        if (res.serviceMetrics) setSvcMetrics(res.serviceMetrics);
      } else {
        showToast('error', res?.error || 'Failed to load payment ledger.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error loading payment ledger.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLedger(streamFilter);
  }, [streamFilter]);

  const handleDecision = async (row: LedgerRow, decision: 'approve' | 'reject') => {
    const endpoint =
      row.stream === 'subscription'
        ? `/api/admin/subscriptions/payments/${encodeURIComponent(row.id)}/review`
        : `/api/admin/services/payments/${encodeURIComponent(row.id)}/review`;

    try {
      const res = await adminApiClient.post(endpoint, { decision });
      if (res?.success) {
        showToast('success', res.message || `Payment ${decision}d.`);
        await loadLedger(streamFilter);
      } else {
        showToast('error', res?.error || 'Failed to review payment.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error reviewing payment.');
    }
  };

  const svcRevEntries = Object.entries(svcMetrics.revenueByCurrency || {}) as Array<[string, number]>;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-emerald-600 text-2xl">payments</span>
            <h2 className="text-xl font-bold font-serif text-on-surface">
              Payments &amp; Wise Verification Ledger
            </h2>
          </div>
          <p className="text-xs text-on-surface-variant mt-1">
            Strictly separated financial ledgers for <strong>Software Subscriptions ($19.99 USD/month)</strong> and{' '}
            <strong>On-Demand Professional Services (Custom Multi-Currency)</strong>.
          </p>
        </div>

        <button
          onClick={() => loadLedger(streamFilter)}
          className="px-3.5 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-xl text-xs font-bold border border-outline-variant flex items-center gap-1.5 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">refresh</span>
          <span>Refresh Ledger</span>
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

      {/* Separated Revenue Stream Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-surface p-5 rounded-3xl border border-emerald-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              Stream 1: Software Subscriptions (USD Only)
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
              $19.99 USD / mo
            </span>
          </div>
          <div className="text-2xl font-black font-mono text-slate-900">
            ${subMetrics.totalCollectedUsd.toFixed(2)} USD
          </div>
          <p className="text-xs text-on-surface-variant">
            <strong>{subMetrics.approvedCount}</strong> approved ·{' '}
            <strong className="text-amber-700">{subMetrics.pendingCount}</strong> pending Wise verification
          </p>
        </div>

        <div className="bg-surface p-5 rounded-3xl border border-indigo-200 shadow-2xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-800">
              Stream 2: On-Demand Professional Services
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
              Custom Quotes
            </span>
          </div>
          <div className="text-xl font-black font-mono text-slate-900">
            {svcRevEntries.length === 0
              ? '$0.00'
              : svcRevEntries.map(([cur, amt]) => `${amt.toLocaleString()} ${cur}`).join(' · ')}
          </div>
          <p className="text-xs text-on-surface-variant">
            <strong>{svcMetrics.approvedCount}</strong> approved ·{' '}
            <strong className="text-amber-700">{svcMetrics.pendingCount}</strong> pending verification
          </p>
        </div>
      </div>

      {/* Separated Filter Tabs + Payment Records Table */}
      <section className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all' as const, label: 'All Payments' },
              { id: 'subscription' as const, label: 'Software Subscriptions (USD)' },
              { id: 'service' as const, label: 'On-Demand Services' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setStreamFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                  streamFilter === tab.id
                    ? 'bg-purple-600 text-white'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-xs text-on-surface-variant font-semibold">
            {payments.length} {payments.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-on-surface-variant">Loading payment records…</div>
        ) : payments.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-surface-container-low text-xs text-on-surface-variant">
            No payment records found in this stream.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-[10px] uppercase font-bold text-on-surface-variant">
                  <th className="py-2.5 px-3">Stream</th>
                  <th className="py-2.5 px-3">Invoice / Ref</th>
                  <th className="py-2.5 px-3">Business</th>
                  <th className="py-2.5 px-3">Amount &amp; Currency</th>
                  <th className="py-2.5 px-3">Payment Date</th>
                  <th className="py-2.5 px-3">Method</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {payments.map((row) => (
                  <tr key={`${row.stream}-${row.id}`}>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          row.stream === 'subscription'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-indigo-100 text-indigo-800'
                        }`}
                      >
                        {row.stream === 'subscription' ? 'Subscription' : 'On-Demand Service'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-mono font-bold text-on-surface">{row.invoiceNumber}</div>
                      <div className="font-mono text-[10px] text-primary">{row.paymentReference}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-mono font-bold">{row.businessCode}</div>
                      <div className="text-[11px] text-on-surface-variant">{row.businessName}</div>
                    </td>
                    <td className="py-3 px-3 font-mono font-black whitespace-nowrap">
                      {row.amount.toLocaleString()} {row.currency}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {new Date(row.paymentDate).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-3 text-on-surface-variant capitalize">
                      {row.paymentMethod.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          row.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : row.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {row.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      {row.status === 'pending_verification' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => handleDecision(row, 'approve')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => handleDecision(row, 'reject')}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] cursor-pointer"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-on-surface-variant">
                          {row.reviewedBy ? `By ${row.reviewedBy}` : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
