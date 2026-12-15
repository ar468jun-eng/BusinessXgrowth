import React, { useEffect, useState } from 'react';
import adminApiClient from '../../services/adminApiClient';

interface WiseAdminRecord {
  id: string;
  userId: string;
  customerEmail: string;
  businessCode: string;
  businessName: string;
  subscriptionId: string | null;
  paymentReference: string;
  amount: number;
  currency: 'USD';
  paymentStatus: 'pending' | 'approved' | 'rejected';
  customerSubmittedReference: string | null;
  customerSubmittedAt: string | null;
  customerNote: string | null;
  adminVerifiedBy: string | null;
  adminVerifiedByEmail?: string | null;
  adminVerifiedAt: string | null;
  adminRejectionReason?: string | null;
  adminReviewNote: string | null;
  servicePeriodStart: string | null;
  servicePeriodEnd: string | null;
  subscriptionStatus?: string;
  subscriptionPaidThrough?: string | null;
  subscriptionNextRenewal?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface WiseMetrics {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  verifiedRevenueUsd: number;
}

export default function SuperAdminWisePayments() {
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<WiseAdminRecord[]>([]);
  const [metrics, setMetrics] = useState<WiseMetrics>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    verifiedRevenueUsd: 0,
  });
  const [canApprove, setCanApprove] = useState(false);
  const [currentAdminEmail, setCurrentAdminEmail] = useState('');
  const [authorizedEmail, setAuthorizedEmail] = useState('business.wages@gmail.com');

  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Explicit confirmation modal state (prevents accidental or duplicate approval/rejection)
  const [confirmModal, setConfirmModal] = useState<{
    record: WiseAdminRecord;
    decision: 'approve' | 'reject';
    note: string;
    wiseChecked: boolean;
  } | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 6000);
  };

  const loadRecords = async (
    nextStatus: 'all' | 'pending' | 'approved' | 'rejected' = statusFilter,
    nextSearch: string = search
  ) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (nextStatus !== 'all') qs.set('status', nextStatus);
      if (nextSearch.trim()) qs.set('search', nextSearch.trim());
      const res = await adminApiClient.get(`/api/admin/wise-payments?${qs.toString()}`);
      if (res?.success) {
        setRecords(Array.isArray(res.records) ? res.records : []);
        setMetrics(
          res.metrics || { total: 0, pending: 0, approved: 0, rejected: 0, verifiedRevenueUsd: 0 }
        );
        setCanApprove(Boolean(res.canApprove));
        setCurrentAdminEmail(res.currentAdminEmail || '');
        if (res.authorizedApproverEmail) setAuthorizedEmail(res.authorizedApproverEmail);
      } else {
        showToast('error', res?.error || 'Failed to load Wise payment records.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Network error loading Wise payment records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
  }, []);

  const handleConfirmDecision = async () => {
    if (!confirmModal || processingId) return;
    if (confirmModal.decision === 'approve' && !confirmModal.wiseChecked) {
      showToast('error', 'Please confirm you verified $19.99 USD receipt in your Wise account before approving.');
      return;
    }

    const { record, decision, note } = confirmModal;
    setProcessingId(record.id);
    try {
      const endpoint =
        decision === 'approve'
          ? `/api/admin/wise-payments/${encodeURIComponent(record.id)}/approve`
          : `/api/admin/wise-payments/${encodeURIComponent(record.id)}/reject`;
      const res = await adminApiClient.post(endpoint, {
        reviewNote: note.trim() || undefined,
      });

      if (res?.success) {
        showToast('success', res.message || `Wise payment ${decision}d.`);
        setConfirmModal(null);
        await loadRecords();
      } else {
        showToast('error', res?.error || `Failed to ${decision} Wise payment.`);
      }
    } catch (err: any) {
      showToast('error', err?.message || `Error processing Wise payment ${decision}.`);
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-emerald-700 text-2xl">
              account_balance_wallet
            </span>
            <h2 className="text-xl font-bold font-serif text-on-surface">
              Wise Payments — Manual Verification Queue
            </h2>
          </div>
          <p className="text-xs text-on-surface-variant mt-1">
            Hosted Wise Payment Link ($19.99 USD / 30 days advance payment). Approvals activate or extend subscriptions by 30 days from the verified payment date.
          </p>
        </div>

        <button
          onClick={() => loadRecords()}
          className="px-3.5 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-xl text-xs font-bold border border-outline-variant flex items-center gap-1.5 cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">refresh</span>
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Strict Approver Notice */}
      {!loading && !canApprove && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
          <span className="material-symbols-outlined text-amber-700 text-lg shrink-0">lock</span>
          <div>
            <strong>Read-Only View:</strong> You are signed in as <span className="font-mono">{currentAdminEmail}</span>. Only the authorized Super Admin account{' '}
            <strong className="font-mono">{authorizedEmail}</strong> can approve or reject Wise payments.
          </div>
        </div>
      )}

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
          { label: 'Pending Verification', value: metrics.pending, tone: 'text-amber-700' },
          { label: 'Approved Payments', value: metrics.approved, tone: 'text-emerald-700' },
          { label: 'Rejected Payments', value: metrics.rejected, tone: 'text-rose-700' },
          {
            label: 'Verified Wise Revenue',
            value: `$${metrics.verifiedRevenueUsd.toFixed(2)} USD`,
            tone: 'text-emerald-900',
          },
        ].map((card) => (
          <div key={card.label} className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
              {card.label}
            </span>
            <div className={`text-xl font-black font-mono mt-1 ${card.tone}`}>
              {loading ? '…' : card.value}
            </div>
          </div>
        ))}
      </div>

      {/* Filters & Search */}
      <section className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((st) => (
              <button
                key={st}
                onClick={() => {
                  setStatusFilter(st);
                  loadRecords(st, search);
                }}
                className={`px-3 py-1.5 rounded-xl font-bold capitalize cursor-pointer ${
                  statusFilter === st
                    ? 'bg-purple-600 text-white'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadRecords(statusFilter, search);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search email, ref, workspace..."
              className="px-3.5 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant text-xs w-56"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              Search
            </button>
          </form>
        </div>

        {/* Wise Payment Records Table */}
        {loading ? (
          <div className="p-8 text-center text-xs text-on-surface-variant">Loading Wise payment records…</div>
        ) : records.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-surface-container-low text-xs text-on-surface-variant">
            No Wise payment records found for this filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-[10px] uppercase font-bold text-on-surface-variant">
                  <th className="py-2.5 px-3">Customer Email &amp; Workspace</th>
                  <th className="py-2.5 px-3">Payment Reference</th>
                  <th className="py-2.5 px-3">Customer-Submitted Ref</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3">Subscription</th>
                  <th className="py-2.5 px-3">Payment Date</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {records.map((rec) => (
                  <tr key={rec.id} className="align-top">
                    <td className="py-3 px-3">
                      <div className="font-bold text-on-surface">{rec.customerEmail}</div>
                      <div className="text-[11px] font-mono text-on-surface-variant">
                        {rec.businessCode} · {rec.businessName}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-primary whitespace-nowrap">
                      {rec.paymentReference}
                    </td>
                    <td className="py-3 px-3">
                      {rec.customerSubmittedReference ? (
                        <div>
                          <div className="font-mono font-bold text-on-surface">
                            {rec.customerSubmittedReference}
                          </div>
                          {rec.customerNote && (
                            <div className="text-[11px] text-on-surface-variant mt-0.5">
                              {rec.customerNote}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-on-surface-variant italic">Awaiting customer ref</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono font-black whitespace-nowrap">
                      ${rec.amount.toFixed(2)} {rec.currency}
                    </td>
                    <td className="py-3 px-3 text-[11px]">
                      <div className="font-bold capitalize text-on-surface">
                        {(rec.subscriptionStatus || '—').replace('_', ' ')}
                      </div>
                      {rec.subscriptionPaidThrough && (
                        <div className="text-on-surface-variant font-mono">
                          Through {new Date(rec.subscriptionPaidThrough).toLocaleDateString()}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-[11px]">
                      <div>{new Date(rec.createdAt).toLocaleDateString()}</div>
                      <div className="text-on-surface-variant">
                        {new Date(rec.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          rec.paymentStatus === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : rec.paymentStatus === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {rec.paymentStatus}
                      </span>
                      {(rec.adminVerifiedByEmail || rec.adminVerifiedBy) && (
                        <div className="text-[10px] text-on-surface-variant mt-1">
                          By {rec.adminVerifiedByEmail || rec.adminVerifiedBy}
                          {rec.adminVerifiedAt && (
                            <> · {new Date(rec.adminVerifiedAt).toLocaleDateString()}</>
                          )}
                        </div>
                      )}
                      {(rec.adminRejectionReason || rec.adminReviewNote) && (
                        <div className="text-[10px] text-slate-600 mt-0.5">
                          {rec.paymentStatus === 'rejected' ? 'Reason' : 'Note'}:{' '}
                          {rec.adminRejectionReason || rec.adminReviewNote}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                      {rec.paymentStatus === 'pending' ? (
                        <>
                          <button
                            type="button"
                            disabled={!canApprove || processingId === rec.id}
                            onClick={() =>
                              setConfirmModal({
                                record: rec,
                                decision: 'approve',
                                note: '',
                                wiseChecked: false,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={!canApprove || processingId === rec.id}
                            onClick={() =>
                              setConfirmModal({
                                record: rec,
                                decision: 'reject',
                                note: '',
                                wiseChecked: true,
                              })
                            }
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] font-semibold text-on-surface-variant">
                          Processed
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

      {/* Confirmation Modal */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface rounded-3xl border border-outline-variant shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-on-surface">
                  {confirmModal.decision === 'approve'
                    ? 'Confirm Wise Payment Approval'
                    : 'Confirm Wise Payment Rejection'}
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  {confirmModal.record.customerEmail} ·{' '}
                  <span className="font-mono font-bold">{confirmModal.record.paymentReference}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="p-1 rounded-lg hover:bg-surface-container text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/40 text-xs space-y-1">
              <div>
                <strong>Workspace:</strong> {confirmModal.record.businessName} (
                <span className="font-mono">{confirmModal.record.businessCode}</span>)
              </div>
              <div>
                <strong>Amount:</strong> $19.99 USD (30-day advance subscription)
              </div>
              <div>
                <strong>Customer-Submitted Reference:</strong>{' '}
                <span className="font-mono font-bold">
                  {confirmModal.record.customerSubmittedReference || 'Not submitted'}
                </span>
              </div>
            </div>

            {confirmModal.decision === 'approve' ? (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmModal.wiseChecked}
                  onChange={(e) =>
                    setConfirmModal((prev) => (prev ? { ...prev, wiseChecked: e.target.checked } : null))
                  }
                  className="mt-0.5 w-4 h-4 accent-emerald-600"
                />
                <span>
                  I confirm I have verified actual receipt of <strong>$19.99 USD</strong> in our Wise account and authorize activating/extending this subscription by <strong>30 days</strong>.
                </span>
              </label>
            ) : (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
                Rejecting this payment will mark it <strong>rejected</strong> and will <strong>NOT</strong> activate or extend the customer&apos;s subscription.
              </div>
            )}

            <div className="text-xs">
              <label className="block font-bold text-on-surface mb-1">
                {confirmModal.decision === 'approve'
                  ? 'Verification Note (Optional)'
                  : 'Rejection Reason (Shown to Customer)'}
              </label>
              <textarea
                rows={2}
                value={confirmModal.note}
                onChange={(e) =>
                  setConfirmModal((prev) => (prev ? { ...prev, note: e.target.value } : null))
                }
                placeholder={
                  confirmModal.decision === 'approve'
                    ? 'e.g. Verified $19.99 USD in Wise statement'
                    : 'e.g. No matching $19.99 USD transfer found in Wise account'
                }
                className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                disabled={Boolean(processingId)}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDecision}
                disabled={
                  Boolean(processingId) ||
                  (confirmModal.decision === 'approve' && !confirmModal.wiseChecked)
                }
                className={`px-4 py-2 rounded-xl text-white font-bold text-xs cursor-pointer disabled:opacity-40 ${
                  confirmModal.decision === 'approve'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {processingId
                  ? 'Processing…'
                  : confirmModal.decision === 'approve'
                    ? 'Confirm Approve (+30 Days)'
                    : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
