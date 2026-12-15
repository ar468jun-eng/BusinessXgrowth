import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import {
  subscriptionService,
  BusinessSubscriptionBundle,
  SubscriptionStatus,
  WisePaymentRecord,
  WISE_HOSTED_PAYMENT_URL,
} from '../services/subscriptionService';

const STATUS_META: Record<
  SubscriptionStatus,
  { label: string; badgeClass: string; icon: string }
> = {
  trialing: {
    label: '7-Day Free Trial',
    badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
    icon: 'verified_user',
  },
  active: {
    label: 'Active Subscription',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    icon: 'check_circle',
  },
  pending_verification: {
    label: 'Pending Verification',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
    icon: 'hourglass_top',
  },
  payment_required: {
    label: 'Payment Required',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: 'payments',
  },
  past_due: {
    label: 'Past Due',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: 'warning',
  },
  suspended: {
    label: 'Suspended',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: 'block',
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-slate-200 text-slate-800 border-slate-300',
    icon: 'cancel',
  },
  expired: {
    label: 'Expired',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: 'event_busy',
  },
};

export default function SubscriptionPage() {
  const navigate = useNavigate();
  const { user, businessCode: authBizCode } = useAuth();
  const businessCode = (authBizCode || user?.businessCode || '').toUpperCase().trim();

  const [bundle, setBundle] = useState<BusinessSubscriptionBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [submittingProof, setSubmittingProof] = useState(false);

  // Pay with Wise hosted link state
  const [initiatingWiseLink, setInitiatingWiseLink] = useState(false);
  const [justReturnedFromWise, setJustReturnedFromWise] = useState(false);
  const [activeWiseRecord, setActiveWiseRecord] = useState<WisePaymentRecord | null>(null);
  const [wiseCustomerRef, setWiseCustomerRef] = useState('');
  const [wiseCustomerNote, setWiseCustomerNote] = useState('');
  const [submittingWiseRef, setSubmittingWiseRef] = useState(false);

  // Bank transfer proof form (preserved)
  const [paymentReference, setPaymentReference] = useState('');
  const [senderName, setSenderName] = useState('');
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [proofUrl, setProofUrl] = useState('');
  const [proofNote, setProofNote] = useState('');

  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 6000);
  };

  const loadData = async () => {
    if (!businessCode) return;
    setLoading(true);
    try {
      const data = await subscriptionService.getSubscriptionBundle(businessCode);
      setBundle(data);
      if (data.openInvoice && !paymentReference) {
        setPaymentReference(data.openInvoice.paymentReference);
      }
      const pendingWise = (data.wisePaymentRecords || []).find((r) => r.paymentStatus === 'pending') || null;
      setActiveWiseRecord(pendingWise);
    } catch {
      showToast('error', 'Failed to load software subscription details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [businessCode]);

  const handlePayWithWiseClick = async () => {
    if (!businessCode || initiatingWiseLink) return;
    setInitiatingWiseLink(true);
    setJustReturnedFromWise(true);
    try {
      const res = await subscriptionService.initiateWisePayment(businessCode);
      if (res.success && res.record) {
        setActiveWiseRecord(res.record);
        showToast(
          'success',
          `Wise payment attempt ${res.record.paymentReference} created. Complete $19.99 USD in the Wise tab, then submit your Wise confirmation reference below.`
        );
        await loadData();
      } else {
        showToast('error', res.error || 'Could not record Wise payment attempt.');
      }
    } finally {
      setInitiatingWiseLink(false);
    }
  };

  const handleSubmitWiseLinkReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessCode) return;
    if (wiseCustomerRef.trim().length < 3) {
      showToast('error', 'Please enter your Wise transaction or confirmation reference (at least 3 characters).');
      return;
    }
    setSubmittingWiseRef(true);
    try {
      const res = await subscriptionService.submitWiseReference(businessCode, {
        recordId: activeWiseRecord?.id,
        customerSubmittedReference: wiseCustomerRef.trim(),
        customerNote: wiseCustomerNote.trim() || undefined,
      });
      if (res.success) {
        showToast('success', 'Payment pending verification. Our billing administrator will verify your Wise transfer shortly.');
        setWiseCustomerRef('');
        setWiseCustomerNote('');
        setJustReturnedFromWise(true);
        await loadData();
      } else {
        showToast('error', res.error || 'Failed to submit Wise payment reference.');
      }
    } finally {
      setSubmittingWiseRef(false);
    }
  };

  const handleGenerateInvoice = async () => {
    if (!businessCode) return;
    setGeneratingInvoice(true);
    try {
      const res = await subscriptionService.generateInvoice(businessCode);
      if (res.success && res.invoice) {
        setPaymentReference(res.invoice.paymentReference);
        showToast('success', `Generated $19.99 USD invoice ${res.invoice.invoiceNumber}.`);
        await loadData();
      } else {
        showToast('error', res.error || 'Could not generate invoice.');
      }
    } finally {
      setGeneratingInvoice(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessCode) return;
    setSubmittingProof(true);
    try {
      const res = await subscriptionService.submitWisePaymentProof(businessCode, {
        invoiceId: bundle?.openInvoice?.id,
        paymentReference: paymentReference.trim(),
        senderName: senderName.trim() || undefined,
        transferDate: transferDate || undefined,
        proofUrl: proofUrl.trim() || undefined,
        proofNote: proofNote.trim() || undefined,
      });

      if (res.success) {
        showToast(
          'success',
          res.message ||
            'Payment pending verification. Your subscription will activate once Super Admin verifies the Wise transfer.'
        );
        setSenderName('');
        setProofUrl('');
        setProofNote('');
        await loadData();
      } else {
        showToast('error', res.error || 'Failed to submit payment proof.');
      }
    } finally {
      setSubmittingProof(false);
    }
  };

  const copyText = (val: string, label: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => {});
    showToast('success', `Copied ${label}.`);
  };

  const sub = bundle?.subscription;
  const openInvoice = bundle?.openInvoice;
  const wise = bundle?.wiseInstructions;
  const wiseRecords = bundle?.wisePaymentRecords || [];
  const latestWiseRecord = wiseRecords[0] || null;
  const wisePaymentUrl = bundle?.wisePaymentUrl || WISE_HOSTED_PAYMENT_URL;
  const statusMeta = sub ? STATUS_META[sub.status] || STATUS_META.payment_required : STATUS_META.payment_required;

  const isExpiredOrDue =
    sub?.status === 'expired' ||
    sub?.status === 'past_due' ||
    sub?.status === 'payment_required' ||
    sub?.status === 'suspended';

  const paymentMethodLabel =
    sub?.lastPaymentMethod === 'wise_payment_link'
      ? 'Wise (Advance Payment — Non-Recurring)'
      : 'Wise USD Payment (Advance — Non-Recurring)';

  const wiseStatusLabel = latestWiseRecord
    ? latestWiseRecord.paymentStatus === 'pending'
      ? 'Pending Verification'
      : latestWiseRecord.paymentStatus === 'approved'
        ? 'Approved'
        : 'Rejected'
    : 'No Wise Payment Yet';

  return (
    <div className="min-h-screen bg-background text-on-background pb-24">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-surface border-b border-outline-variant/20 px-4 py-3.5 shadow-2xs">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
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
                Software Subscription &amp; Billing (USD)
              </h1>
              <p className="text-[11px] text-on-surface-variant">
                Workspace <span className="font-mono font-bold">{businessCode || '—'}</span> · $19.99 USD / 30 days · Advance Payment
              </p>
            </div>
          </div>

          <button
            onClick={() => navigate('/admin/services')}
            className="px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm">work</span>
            <span className="hidden sm:inline">On-Demand Services</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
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

        {loading ? (
          <div className="bg-surface rounded-3xl border border-outline-variant/20 p-10 text-center space-y-3">
            <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-xs font-semibold text-on-surface-variant">Loading USD subscription status…</p>
          </div>
        ) : (
          <>
            {/* 1. Current Software Subscription Overview */}
            <section className="bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-outline-variant/15 pb-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-primary">
                    Workforce &amp; Wage Management Software
                  </span>
                  <h2 className="text-xl font-extrabold text-on-surface mt-0.5">
                    {sub?.planName || 'Business & Wages Monthly'}
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Unlimited employees included. Payment required in advance for each 30-day billing period.
                  </p>
                </div>

                <div className="flex flex-col items-start sm:items-end gap-1.5">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold border inline-flex items-center gap-1.5 ${statusMeta.badgeClass}`}
                  >
                    <span className="material-symbols-outlined text-sm">{statusMeta.icon}</span>
                    <span>{statusMeta.label}</span>
                  </span>
                  <div className="text-right">
                    <span className="text-2xl font-black font-mono text-on-surface">$19.99</span>
                    <span className="text-xs font-semibold text-on-surface-variant"> USD / 30 days</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/15">
                  <span className="text-[10px] uppercase font-bold text-on-surface-variant block">
                    Subscription Status
                  </span>
                  <strong className="text-sm font-black text-on-surface">
                    {sub?.status === 'trialing'
                      ? `Free Trial (${sub.trialDaysRemaining}d left)`
                      : statusMeta.label}
                  </strong>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/15">
                  <span className="text-[10px] uppercase font-bold text-on-surface-variant block">
                    Paid-Through Date
                  </span>
                  <strong className="text-sm font-mono font-bold text-on-surface">
                    {sub?.currentPeriodEnd
                      ? new Date(sub.currentPeriodEnd).toLocaleDateString()
                      : sub?.status === 'trialing' && sub.trialEndsAt
                        ? `Trial: ${new Date(sub.trialEndsAt).toLocaleDateString()}`
                        : '—'}
                  </strong>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/15">
                  <span className="text-[10px] uppercase font-bold text-on-surface-variant block">
                    Next Renewal Date
                  </span>
                  <strong className="text-sm font-mono font-bold text-on-surface">
                    {sub?.nextChargeAt || sub?.nextBillingAt
                      ? new Date((sub.nextChargeAt || sub.nextBillingAt)!).toLocaleDateString()
                      : 'Upon verification'}
                  </strong>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/15">
                  <span className="text-[10px] uppercase font-bold text-on-surface-variant block">
                    Payment Method
                  </span>
                  <strong className="text-xs font-bold text-on-surface leading-snug block mt-0.5">
                    {paymentMethodLabel}
                  </strong>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant/15">
                  <span className="text-[10px] uppercase font-bold text-on-surface-variant block">
                    Wise Payment Status
                  </span>
                  <strong
                    className={`text-sm font-black block mt-0.5 ${
                      latestWiseRecord?.paymentStatus === 'approved'
                        ? 'text-emerald-700'
                        : latestWiseRecord?.paymentStatus === 'rejected'
                          ? 'text-rose-700'
                          : latestWiseRecord?.paymentStatus === 'pending'
                            ? 'text-amber-700'
                            : 'text-on-surface-variant'
                    }`}
                  >
                    {wiseStatusLabel}
                  </strong>
                </div>
              </div>

              {/* Clear Required Status Messages */}
              {sub?.status === 'trialing' && (
                <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-blue-700">schedule</span>
                    <span>
                      7-Day Free Trial Active — {sub.trialDaysRemaining}{' '}
                      {sub.trialDaysRemaining === 1 ? 'day' : 'days'} remaining (ends{' '}
                      {sub.trialEndsAt ? new Date(sub.trialEndsAt).toLocaleDateString() : ''})
                    </span>
                  </div>
                  <p>
                    No payment details are required during your 7-day trial. After the trial, pay $19.99 USD in advance via Wise to activate your 30-day paid subscription period.
                  </p>
                </div>
              )}

              {(latestWiseRecord?.paymentStatus === 'pending' || sub?.status === 'pending_verification' || justReturnedFromWise) && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-amber-700">hourglass_top</span>
                    <span>Payment pending verification.</span>
                  </div>
                  <p>
                    Wise payments are verified manually against our Wise account before activating or extending your 30-day period.
                    {activeWiseRecord?.paymentReference && (
                      <>
                        {' '}
                        Your tracked reference is{' '}
                        <strong className="font-mono">{activeWiseRecord.paymentReference}</strong>.
                      </>
                    )}{' '}
                    Submit your Wise transaction confirmation reference below if you have already completed the transfer.
                  </p>
                </div>
              )}

              {latestWiseRecord?.paymentStatus === 'approved' && sub?.status === 'active' && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-1">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-emerald-700">check_circle</span>
                    <span>Payment approved; subscription activated.</span>
                  </div>
                  <p>
                    Verified Wise payment <strong className="font-mono">{latestWiseRecord.paymentReference}</strong> ($19.99 USD).
                    Your workspace is paid through{' '}
                    <strong>{sub.currentPeriodEnd ? new Date(sub.currentPeriodEnd).toLocaleDateString() : '—'}</strong>.
                    Next renewal date is calculated from the verified payment date (30 days). Wise does not auto-charge.
                  </p>
                </div>
              )}

              {latestWiseRecord?.paymentStatus === 'rejected' && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-950 space-y-1">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-rose-700">error</span>
                    <span>Payment rejected; please contact support.</span>
                  </div>
                  <p>
                    Payment reference <strong className="font-mono">{latestWiseRecord.paymentReference}</strong> could not be verified
                    {latestWiseRecord.adminRejectionReason || latestWiseRecord.adminReviewNote
                      ? ` (${latestWiseRecord.adminRejectionReason || latestWiseRecord.adminReviewNote})`
                      : ''}. Your subscription was not activated. Please email{' '}
                    <strong className="underline">business.wages@gmail.com</strong> with your Wise receipt or submit a new payment below.
                  </p>
                </div>
              )}

              {isExpiredOrDue && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-950 space-y-1">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-rose-700">event_busy</span>
                    <span>Subscription expired; payment required to restore access.</span>
                  </div>
                  <p>
                    All of your business, employee, attendance, and wage records remain safely preserved and are never deleted. Pay $19.99 USD via Wise below and submit your payment reference to restore 30-day access upon verification.
                  </p>
                </div>
              )}
            </section>

            {/* 2. Pay with Wise Hosted Checkout ($19.99 USD / 30 Days / Advance Payment) */}
            <section className="bg-surface rounded-3xl border-2 border-emerald-500/40 p-6 shadow-xs space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-outline-variant/15 pb-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                    Hosted Wise Payment Link · Manual Verification
                  </span>
                  <h3 className="text-lg font-extrabold text-on-surface">
                    Pay with Wise
                  </h3>
                  <p className="text-xs text-on-surface-variant max-w-2xl">
                    Pay <strong>$19.99 USD</strong> in advance for a <strong>30-day</strong> billing period using the official Business &amp; Wages Wise payment link. Wise is <strong>not</strong> an automatic recurring payment provider — you remain in complete control of each 30-day renewal.
                  </p>
                </div>
                <div className="px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-right">
                  <div className="text-lg font-black font-mono text-emerald-950">$19.99 USD</div>
                  <div className="text-[10px] font-bold uppercase text-emerald-800">30 Days · Advance Payment</div>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Step A: Open Hosted Wise Link in New Tab */}
                <div className="lg:col-span-6 p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                  <div className="space-y-2 text-xs text-slate-700">
                    <div className="font-extrabold text-slate-900 text-sm">
                      Step 1 — Complete $19.99 USD Advance Payment in Wise
                    </div>
                    <ul className="space-y-1.5 list-disc pl-4">
                      <li><strong>Subscription:</strong> $19.99 USD</li>
                      <li><strong>Billing period:</strong> 30 days (starts from verified payment date)</li>
                      <li><strong>Payment required in advance</strong> before paid access is activated or extended</li>
                      <li><strong>Non-recurring:</strong> Wise will never auto-charge your account</li>
                    </ul>
                  </div>

                  {activeWiseRecord && (
                    <div className="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Your Unique Payment Reference
                        </span>
                        <span className="font-mono font-bold text-primary">
                          {activeWiseRecord.paymentReference}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText(activeWiseRecord.paymentReference, 'Wise Payment Reference')}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-xs">content_copy</span>
                        <span>Copy</span>
                      </button>
                    </div>
                  )}

                  <a
                    href={wisePaymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handlePayWithWiseClick}
                    className="w-full py-3.5 px-5 rounded-xl bg-[#163300] hover:bg-[#1e4600] text-[#9fe870] font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
                    id="btn_pay_with_wise_hosted"
                  >
                    <span className="material-symbols-outlined text-lg">open_in_new</span>
                    <span>
                      {initiatingWiseLink
                        ? 'Preparing Wise Payment Reference…'
                        : 'Pay with Wise ($19.99 USD)'}
                    </span>
                  </a>

                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Opens the hosted Wise payment page in a new browser tab. Clicking this link does not activate your subscription — return here after paying to submit your Wise transaction reference for verification.
                  </p>
                </div>

                {/* Step B: Submit Wise Confirmation Reference */}
                <form
                  onSubmit={handleSubmitWiseLinkReference}
                  className="lg:col-span-6 p-5 rounded-2xl bg-white border border-outline-variant/30 space-y-3.5 text-xs"
                >
                  <div>
                    <div className="font-extrabold text-on-surface text-sm">
                      Step 2 — Submit Your Wise Payment Reference
                    </div>
                    <p className="text-[11px] text-on-surface-variant mt-0.5">
                      After completing your $19.99 USD Wise transfer, enter your Wise transfer/confirmation ID below. Status remains <strong>Pending Verification</strong> until approved by <strong>business.wages@gmail.com</strong>.
                    </p>
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      Wise Transaction / Confirmation Reference *
                    </label>
                    <input
                      type="text"
                      required
                      value={wiseCustomerRef}
                      onChange={(e) => setWiseCustomerRef(e.target.value)}
                      placeholder="e.g. Wise Transfer #123456789 or receipt reference"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      Optional Note (Payer Name / Date)
                    </label>
                    <input
                      type="text"
                      value={wiseCustomerNote}
                      onChange={(e) => setWiseCustomerNote(e.target.value)}
                      placeholder="Optional note to help billing match your transfer"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingWiseRef}
                    className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                    id="btn_submit_wise_reference"
                  >
                    <span className="material-symbols-outlined text-base">verified</span>
                    <span>
                      {submittingWiseRef
                        ? 'Submitting for Verification…'
                        : 'Submit Payment Reference for Verification'}
                    </span>
                  </button>
                </form>
              </div>
            </section>

            {/* 3. Wise Payment Link History */}
            <section className="bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-extrabold text-on-surface">
                  Wise Payment History ($19.99 USD / 30-Day Cycles)
                </h3>
                <p className="text-[11px] text-on-surface-variant">
                  Every Pay with Wise attempt, customer-submitted transaction reference, and Super Admin verification outcome.
                </p>
              </div>

              {wiseRecords.length === 0 ? (
                <div className="p-6 text-center rounded-2xl bg-surface-container-low border border-outline-variant/15 text-xs text-on-surface-variant">
                  No Wise payment attempts recorded yet. Click <strong>Pay with Wise ($19.99 USD)</strong> above when ready to subscribe or renew.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant/25 text-[10px] uppercase font-bold text-on-surface-variant">
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Payment Reference</th>
                        <th className="py-2.5 px-3">Submitted Wise Ref</th>
                        <th className="py-2.5 px-3">Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Verified / Period</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/15">
                      {wiseRecords.map((rec) => (
                        <tr key={rec.id}>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {new Date(rec.createdAt).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-primary">
                            {rec.paymentReference}
                          </td>
                          <td className="py-3 px-3 font-mono">
                            {rec.customerSubmittedReference || (
                              <span className="text-on-surface-variant italic">Not submitted yet</span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono font-bold">$19.99 USD</td>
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
                              {rec.paymentStatus === 'pending' ? 'Pending Verification' : rec.paymentStatus}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-on-surface-variant">
                            {rec.paymentStatus === 'approved' && rec.servicePeriodEnd
                              ? `Active through ${new Date(rec.servicePeriodEnd).toLocaleDateString()}`
                              : rec.adminRejectionReason || rec.adminReviewNote || 'Awaiting billing review'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* 4. Existing Monthly USD Invoice & Direct Bank Transfer Option (Preserved) */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Open Invoice + Wise Bank Details */}
              <div className="lg:col-span-6 bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-5">
                <div className="flex items-center justify-between gap-2 border-b border-outline-variant/15 pb-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-on-surface">
                      Alternative: Direct USD Bank Transfer &amp; Invoice
                    </h3>
                    <p className="text-[11px] text-on-surface-variant">
                      Software subscription billing only — strictly separate from on-demand services
                    </p>
                  </div>
                </div>

                {openInvoice ? (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-700">Open Subscription Invoice</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-blue-100 text-blue-800">
                        {openInvoice.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Invoice Number</span>
                      <span className="font-mono font-bold text-slate-900">{openInvoice.invoiceNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Amount Due</span>
                      <span className="font-mono font-black text-slate-900">$19.99 USD</span>
                    </div>
                    <div className="flex justify-between items-center gap-2 pt-1 border-t border-slate-200">
                      <span className="text-slate-500">Unique Payment Reference</span>
                      <button
                        type="button"
                        onClick={() => copyText(openInvoice.paymentReference, 'Payment Reference')}
                        className="font-mono font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span>{openInvoice.paymentReference}</span>
                        <span className="material-symbols-outlined text-sm">content_copy</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant/20 space-y-3 text-xs">
                    <p className="text-on-surface-variant">
                      Need a formal $19.99 USD monthly invoice for direct bank wire / ACH records?
                    </p>
                    <button
                      type="button"
                      onClick={handleGenerateInvoice}
                      disabled={generatingInvoice}
                      className="w-full py-2.5 px-4 rounded-xl bg-primary hover:bg-primary/90 text-on-primary font-bold text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-base">receipt_long</span>
                      <span>{generatingInvoice ? 'Generating Invoice…' : 'Generate $19.99 USD Subscription Invoice'}</span>
                    </button>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-base text-emerald-700">account_balance</span>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-on-surface">
                      Wise USD Bank Transfer Instructions
                    </h4>
                  </div>

                  {wise?.configured ? (
                    <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2 text-xs">
                      {[
                        { label: 'Beneficiary Name', val: wise.beneficiaryName },
                        { label: 'Bank Name', val: wise.bankName },
                        { label: 'Bank Address', val: wise.bankAddress },
                        { label: 'Account Type', val: wise.accountType },
                        { label: 'ACH / Wire Routing Number', val: wise.routingNumber },
                        { label: 'USD Account Number', val: wise.accountNumber },
                        { label: 'SWIFT / BIC', val: wise.swiftBic },
                      ]
                        .filter((r) => Boolean(r.val))
                        .map((row) => (
                          <div key={row.label} className="flex items-start justify-between gap-3 py-1 border-b border-emerald-200/60 last:border-b-0">
                            <span className="text-emerald-900/70 font-medium">{row.label}</span>
                            <button
                              type="button"
                              onClick={() => copyText(row.val, row.label)}
                              className="font-mono font-bold text-emerald-950 text-right hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <span>{row.val}</span>
                              <span className="material-symbols-outlined text-xs">content_copy</span>
                            </button>
                          </div>
                        ))}
                      {wise.referenceInstructions && (
                        <p className="pt-2 text-[11px] text-emerald-900 leading-relaxed">
                          <strong>Important:</strong> {wise.referenceInstructions}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                      Use the <strong>Pay with Wise ($19.99 USD)</strong> button above for the fastest hosted checkout, or email{' '}
                      <strong className="underline">business.wages@gmail.com</strong> for direct USD bank transfer details.
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Direct Bank Transfer Proof Form */}
              <div className="lg:col-span-6 bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-4">
                <div className="border-b border-outline-variant/15 pb-3">
                  <h3 className="text-sm font-extrabold text-on-surface">
                    Submit Direct Bank Transfer Proof ($19.99 USD)
                  </h3>
                  <p className="text-[11px] text-on-surface-variant">
                    For direct bank wire / ACH transfers. Status becomes <strong>Pending Verification</strong> until approved.
                  </p>
                </div>

                <form onSubmit={handleSubmitProof} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      Transfer Reference / ID *
                    </label>
                    <input
                      type="text"
                      required
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder={openInvoice?.paymentReference || 'e.g. BW-SUB-XXXXXX-202612'}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface font-mono"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-on-surface mb-1">Sender / Account Name</label>
                      <input
                        type="text"
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        placeholder="Name on transfer"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-on-surface mb-1">Transfer Date</label>
                      <input
                        type="date"
                        value={transferDate}
                        onChange={(e) => setTransferDate(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">
                      Receipt / Proof URL (https://...)
                    </label>
                    <input
                      type="url"
                      value={proofUrl}
                      onChange={(e) => setProofUrl(e.target.value)}
                      placeholder="https://... (optional link to receipt)"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-on-surface mb-1">Notes for Billing Review</label>
                    <textarea
                      rows={2}
                      value={proofNote}
                      onChange={(e) => setProofNote(e.target.value)}
                      placeholder="Optional memo or confirmation details..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingProof}
                    className="w-full py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xs flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-base">upload_file</span>
                    <span>
                      {submittingProof
                        ? 'Submitting for Verification…'
                        : 'Submit Direct Bank Transfer Proof'}
                    </span>
                  </button>
                </form>
              </div>
            </section>

            {/* 5. Bank Transfer History (Preserved) */}
            {bundle?.payments && bundle.payments.length > 0 && (
              <section className="bg-surface rounded-3xl border border-outline-variant/20 p-6 shadow-xs space-y-4">
                <div>
                  <h3 className="text-sm font-extrabold text-on-surface">
                    Direct Bank Transfer Submissions (USD)
                  </h3>
                  <p className="text-[11px] text-on-surface-variant">
                    On-demand service invoices and payments are tracked separately in the On-Demand Services section.
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant/25 text-[10px] uppercase font-bold text-on-surface-variant">
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Invoice</th>
                        <th className="py-2.5 px-3">Reference</th>
                        <th className="py-2.5 px-3">Amount</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3">Review Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/15">
                      {bundle.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {new Date(p.submittedAt).toLocaleDateString()}
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold">{p.invoiceNumber}</td>
                          <td className="py-3 px-3 font-mono text-primary">{p.paymentReference}</td>
                          <td className="py-3 px-3 font-mono font-bold">$19.99 USD</td>
                          <td className="py-3 px-3">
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
                          <td className="py-3 px-3 text-on-surface-variant">{p.reviewNote || '—'}</td>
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
