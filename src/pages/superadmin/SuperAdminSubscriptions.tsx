import React, { useEffect, useState } from 'react';
import adminApiClient from '../../services/adminApiClient';

interface SubscriptionMetrics {
  totalBusinesses: number;
  trialing: number;
  active: number;
  pendingVerification: number;
  paymentRequired: number;
  pastDue: number;
  suspended: number;
  cancelled: number;
  expired: number;
  expiredOrCancelled: number;
  mrrUsd: number;
  totalCollectedUsd: number;
}

interface WiseSettingsForm {
  beneficiaryName: string;
  bankName: string;
  bankAddress: string;
  accountType: string;
  routingNumber: string;
  accountNumber: string;
  swiftBic: string;
  referenceInstructions: string;
  isEnabled: boolean;
}

export default function SuperAdminSubscriptions() {
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<SubscriptionMetrics | null>(null);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [wiseForm, setWiseForm] = useState<WiseSettingsForm>({
    beneficiaryName: '',
    bankName: '',
    bankAddress: '',
    accountType: 'Checking',
    routingNumber: '',
    accountNumber: '',
    swiftBic: '',
    referenceInstructions: '',
    isEnabled: false,
  });

  const [statusFilter, setStatusFilter] = useState('all');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [savingWise, setSavingWise] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  };

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await adminApiClient.get('/api/admin/subscriptions/overview');
      if (res?.success) {
        setMetrics(res.metrics || null);
        setSubscriptions(res.subscriptions || []);
        setPayments(res.payments || []);
        setReminders(res.reminders || []);
        if (res.wiseSettings) {
          setWiseForm({
            beneficiaryName: res.wiseSettings.beneficiaryName || '',
            bankName: res.wiseSettings.bankName || '',
            bankAddress: res.wiseSettings.bankAddress || '',
            accountType: res.wiseSettings.accountType || 'Checking',
            routingNumber: res.wiseSettings.routingNumber || '',
            accountNumber: res.wiseSettings.accountNumber || '',
            swiftBic: res.wiseSettings.swiftBic || '',
            referenceInstructions: res.wiseSettings.referenceInstructions || '',
            isEnabled: Boolean(res.wiseSettings.isEnabled),
          });
        }
      } else {
        showToast('error', res?.error || 'Failed to load USD subscriptions overview.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error loading USD subscriptions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleReviewPayment = async (paymentId: string, decision: 'approve' | 'reject') => {
    try {
      const res = await adminApiClient.post(
        `/api/admin/subscriptions/payments/${encodeURIComponent(paymentId)}/review`,
        {
          decision,
          reviewNote: reviewNotes[paymentId] || undefined,
        }
      );
      if (res?.success) {
        showToast('success', res.message || `Payment ${decision}d.`);
        await loadOverview();
      } else {
        showToast('error', res?.error || 'Failed to process payment decision.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error processing payment review.');
    }
  };

  const handleExtendTrial = async (businessCode: string, days: number = 7) => {
    try {
      const res = await adminApiClient.post(
        `/api/admin/subscriptions/${encodeURIComponent(businessCode)}/extend-trial`,
        {
          days,
          reason: `Super Admin extended trial by +${days} days`,
        }
      );
      if (res?.success) {
        showToast('success', res.message);
        await loadOverview();
      } else {
        showToast('error', res?.error || 'Failed to extend trial.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error extending trial.');
    }
  };

  const handleStatusAction = async (
    businessCode: string,
    action: 'activate_manual' | 'suspend' | 'cancel' | 'mark_expired'
  ) => {
    try {
      const res = await adminApiClient.post(
        `/api/admin/subscriptions/${encodeURIComponent(businessCode)}/status`,
        {
          action,
          days: action === 'activate_manual' ? 30 : undefined,
          reason: `Super Admin action: ${action}`,
        }
      );
      if (res?.success) {
        showToast('success', res.message);
        await loadOverview();
      } else {
        showToast('error', res?.error || 'Failed to update subscription status.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error updating subscription status.');
    }
  };

  const handleSaveWise = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWise(true);
    try {
      const res = await adminApiClient.post('/api/admin/wise-settings', wiseForm);
      if (res?.success) {
        showToast('success', res.message || 'Wise USD bank transfer instructions saved.');
        await loadOverview();
      } else {
        showToast('error', res?.error || 'Failed to save Wise settings.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Error saving Wise settings.');
    } finally {
      setSavingWise(false);
    }
  };

  const handleRunReminders = async () => {
    setRunningReminders(true);
    try {
      const res = await adminApiClient.post('/api/admin/subscriptions/reminders/run', {});
      if (res?.success) {
        showToast(
          'success',
          `Checked ${res.checkedCount} workspaces; triggered ${res.triggered?.length || 0} Day 5/6/7 trial or billing reminders.`
        );
        await loadOverview();
      } else {
        showToast('error', res?.error || 'Failed to evaluate reminders.');
      }
    } finally {
      setRunningReminders(false);
    }
  };

  const pendingPayments = payments.filter((p) => p.status === 'pending_verification');
  const filteredSubs =
    statusFilter === 'all'
      ? subscriptions
      : subscriptions.filter((s) => s.status === statusFilter);

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-purple-600 text-2xl">loyalty</span>
            <h2 className="text-xl font-bold font-serif text-on-surface">
              Software Subscription Management (USD Only)
            </h2>
          </div>
          <p className="text-xs text-on-surface-variant mt-1">
            Flat <strong>$19.99 USD/business/month</strong> · <strong>7-day one-time free trial</strong> · Manual Wise USD bank transfer verification · Strictly separate from On-Demand Services.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleRunReminders}
            disabled={runningReminders}
            className="px-3.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-base">notifications_active</span>
            <span>{runningReminders ? 'Checking…' : 'Run Day 5/6/7 Trial Reminders'}</span>
          </button>
          <button
            onClick={loadOverview}
            className="px-3.5 py-2 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-xl text-xs font-bold border border-outline-variant flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            <span>Refresh</span>
          </button>
        </div>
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
          { label: 'Total Businesses', value: metrics?.totalBusinesses ?? 0, tone: 'text-slate-900' },
          { label: 'Free Trial (7-Day)', value: metrics?.trialing ?? 0, tone: 'text-blue-700' },
          { label: 'Active ($19.99/mo)', value: metrics?.active ?? 0, tone: 'text-emerald-700' },
          { label: 'Pending Verification', value: metrics?.pendingVerification ?? 0, tone: 'text-amber-700' },
          { label: 'Payment Required', value: metrics?.paymentRequired ?? 0, tone: 'text-rose-700' },
          { label: 'Past Due', value: metrics?.pastDue ?? 0, tone: 'text-rose-700' },
          { label: 'Expired / Cancelled', value: metrics?.expiredOrCancelled ?? 0, tone: 'text-slate-700' },
          {
            label: 'Monthly Recurring Revenue',
            value: `$${(metrics?.mrrUsd ?? 0).toFixed(2)} USD`,
            tone: 'text-emerald-800',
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

      {/* Pending Wise Payment Verification Queue */}
      <section className="bg-surface p-6 rounded-3xl border border-amber-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-amber-600">verified</span>
            <h3 className="text-sm font-extrabold text-on-surface">
              Pending Wise USD Subscription Payments ({pendingPayments.length})
            </h3>
          </div>
          <span className="text-[11px] text-on-surface-variant">
            Approve activates +30 days · Reject never activates subscription
          </span>
        </div>

        {pendingPayments.length === 0 ? (
          <div className="p-5 text-center rounded-2xl bg-surface-container-low text-xs text-on-surface-variant">
            No pending Wise subscription payment submissions awaiting verification.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingPayments.map((pay) => (
              <div
                key={pay.id}
                className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">{pay.businessCode}</span>
                      <span className="text-slate-600">{pay.businessName}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-950">
                        PENDING VERIFICATION
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-700">
                      Invoice: <strong className="font-mono">{pay.invoiceNumber}</strong> · Wise Ref:{' '}
                      <strong className="font-mono text-primary">{pay.paymentReference}</strong> · Sender:{' '}
                      <strong>{pay.senderName || '—'}</strong> · Transfer Date:{' '}
                      <strong>{pay.transferDate || new Date(pay.submittedAt).toLocaleDateString()}</strong>
                    </div>
                    {pay.proofNote && <p className="text-slate-700">Note: {pay.proofNote}</p>}
                    {pay.proofUrl && (
                      <a
                        href={pay.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary font-bold hover:underline inline-flex items-center gap-1"
                      >
                        <span>Inspect Submitted Proof Link</span>
                        <span className="material-symbols-outlined text-xs">open_in_new</span>
                      </a>
                    )}
                  </div>
                  <div className="text-right font-mono font-black text-base text-slate-900">
                    $19.99 USD
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-amber-200/70">
                  <input
                    type="text"
                    value={reviewNotes[pay.id] || ''}
                    onChange={(e) => setReviewNotes((prev) => ({ ...prev, [pay.id]: e.target.value }))}
                    placeholder="Optional verification note / rejection reason..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs"
                  />
                  <button
                    onClick={() => handleReviewPayment(pay.id, 'approve')}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                  >
                    Approve &amp; Activate (+30d)
                  </button>
                  <button
                    onClick={() => handleReviewPayment(pay.id, 'reject')}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer"
                  >
                    Reject Payment
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Subscriptions Directory & Manual Controls */}
      <section className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-extrabold text-on-surface">
            Business Subscriptions ({filteredSubs.length})
          </h3>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {[
              'all',
              'trialing',
              'active',
              'pending_verification',
              'payment_required',
              'past_due',
              'suspended',
              'cancelled',
              'expired',
            ].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg font-bold capitalize cursor-pointer ${
                  statusFilter === st
                    ? 'bg-purple-600 text-white'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {filteredSubs.length === 0 ? (
          <div className="p-6 text-center rounded-2xl bg-surface-container-low text-xs text-on-surface-variant">
            No subscriptions match the selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-[10px] uppercase font-bold text-on-surface-variant">
                  <th className="py-2.5 px-3">Business</th>
                  <th className="py-2.5 px-3">Plan</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Trial / Period End</th>
                  <th className="py-2.5 px-3 text-right">Admin Actions (Zero Data Deletion)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/40">
                {filteredSubs.map((sub) => (
                  <tr key={sub.businessCode}>
                    <td className="py-3 px-3">
                      <div className="font-mono font-bold text-on-surface">{sub.businessCode}</div>
                      <div className="text-[11px] text-on-surface-variant">{sub.ownerEmail || sub.businessName}</div>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold">$19.99 USD/mo</td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-800">
                        {sub.status.replace('_', ' ')}
                      </span>
                      {sub.status === 'trialing' && (
                        <div className="text-[10px] text-blue-700 font-semibold mt-0.5">
                          {sub.trialDaysRemaining}d left
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      {sub.currentPeriodEnd
                        ? new Date(sub.currentPeriodEnd).toLocaleDateString()
                        : sub.trialEndsAt
                          ? `Trial: ${new Date(sub.trialEndsAt).toLocaleDateString()}`
                          : '—'}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        onClick={() => handleExtendTrial(sub.businessCode, 7)}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 font-bold text-[11px] cursor-pointer"
                      >
                        +7d Trial
                      </button>
                      <button
                        onClick={() => handleStatusAction(sub.businessCode, 'activate_manual')}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-bold text-[11px] cursor-pointer"
                      >
                        +30d Active
                      </button>
                      <button
                        onClick={() => handleStatusAction(sub.businessCode, 'suspend')}
                        className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[11px] cursor-pointer"
                      >
                        Suspend
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Wise USD Bank Transfer Configuration (Super Admin Only, Server-Side Storage) */}
      <section className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs space-y-4">
        <div className="border-b border-outline-variant pb-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-emerald-600">account_balance</span>
            <h3 className="text-sm font-extrabold text-on-surface">
              Wise USD Bank Transfer Instructions (Super Admin Configuration)
            </h3>
          </div>
          <p className="text-[11px] text-on-surface-variant mt-0.5">
            Stored strictly server-side (never hardcoded in source files). Displayed only to authenticated business customers inside their Billing and Services portals.
          </p>
        </div>

        <form onSubmit={handleSaveWise} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-bold mb-1">Beneficiary Name *</label>
            <input
              type="text"
              value={wiseForm.beneficiaryName}
              onChange={(e) => setWiseForm((p) => ({ ...p, beneficiaryName: e.target.value }))}
              placeholder="Business & Wages LLC"
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Bank Name *</label>
            <input
              type="text"
              value={wiseForm.bankName}
              onChange={(e) => setWiseForm((p) => ({ ...p, bankName: e.target.value }))}
              placeholder="Community Federal Savings Bank (via Wise)"
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-bold mb-1">Bank Address</label>
            <input
              type="text"
              value={wiseForm.bankAddress}
              onChange={(e) => setWiseForm((p) => ({ ...p, bankAddress: e.target.value }))}
              placeholder="Bank street address, city, state, postal code, USA"
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">Account Type</label>
            <input
              type="text"
              value={wiseForm.accountType}
              onChange={(e) => setWiseForm((p) => ({ ...p, accountType: e.target.value }))}
              placeholder="Checking"
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">ACH / Domestic Wire Routing Number</label>
            <input
              type="text"
              value={wiseForm.routingNumber}
              onChange={(e) => setWiseForm((p) => ({ ...p, routingNumber: e.target.value }))}
              placeholder="9-digit US routing number"
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">USD Account Number</label>
            <input
              type="text"
              value={wiseForm.accountNumber}
              onChange={(e) => setWiseForm((p) => ({ ...p, accountNumber: e.target.value }))}
              placeholder="Wise USD account number"
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant font-mono"
            />
          </div>
          <div>
            <label className="block font-bold mb-1">SWIFT / BIC (International USD Wires)</label>
            <input
              type="text"
              value={wiseForm.swiftBic}
              onChange={(e) => setWiseForm((p) => ({ ...p, swiftBic: e.target.value }))}
              placeholder="e.g. CMFGUS33"
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-bold mb-1">Payment Reference Instructions</label>
            <textarea
              rows={2}
              value={wiseForm.referenceInstructions}
              onChange={(e) => setWiseForm((p) => ({ ...p, referenceInstructions: e.target.value }))}
              className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
            />
          </div>

          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-2">
            <label className="flex items-center gap-2 font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={wiseForm.isEnabled}
                onChange={(e) => setWiseForm((p) => ({ ...p, isEnabled: e.target.checked }))}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Publish Wise USD transfer instructions to authenticated customers</span>
            </label>

            <button
              type="submit"
              disabled={savingWise}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              {savingWise ? 'Saving…' : 'Save Wise Bank Settings'}
            </button>
          </div>
        </form>
      </section>

      {/* Recent Trial & Overdue Reminder Log */}
      {reminders.length > 0 && (
        <section className="bg-surface p-6 rounded-3xl border border-outline-variant shadow-xs space-y-3">
          <h3 className="text-sm font-extrabold text-on-surface">
            Recent Trial (Day 5/6/7) &amp; Billing Reminders ({reminders.length})
          </h3>
          <div className="space-y-2 text-xs">
            {reminders.slice(0, 10).map((rem) => (
              <div
                key={rem.id}
                className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/50 flex flex-wrap justify-between gap-2"
              >
                <div>
                  <span className="font-mono font-bold text-purple-700 mr-2">{rem.businessCode}</span>
                  <span className="font-bold text-on-surface">{rem.subject}</span>
                </div>
                <span className="text-[11px] text-on-surface-variant">
                  {new Date(rem.sentAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
