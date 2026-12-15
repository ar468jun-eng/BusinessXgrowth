import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { usePricing } from '../../hooks/usePricing';
import { SubscriptionDetails } from '../../services/subscriptionService';
import { useAuth } from '../../providers/AuthProvider';
import { launchRazorpayCheckout } from '../../services/razorpayClient';

interface RazorpayCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessCode: string;
  businessName: string;
  onPaymentSuccess?: (subscription: SubscriptionDetails) => void;
}

export default function RazorpayCheckoutModal({
  isOpen,
  onClose,
  businessCode,
  businessName,
  onPaymentSuccess,
}: RazorpayCheckoutModalProps) {
  const { user } = useAuth();
  const { pricing } = usePricing();
  const [isProcessing, setIsProcessing] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{
    orderId: string;
    paymentId: string;
    amount: number;
    currency: string;
    newExpiresAt?: string;
  } | null>(null);

  if (!isOpen) return null;

  // Standard plan amount: 9900 paise (₹99.00)
  const amountInPaise = pricing?.amount ? Math.round(pricing.amount * 100) : 9900;
  const displayAmount = (amountInPaise / 100).toFixed(0);

  const handlePayNow = () => {
    if (isProcessing) return;
    setIsProcessing(true);
    setPaymentError(null);

    launchRazorpayCheckout({
      amountInPaise,
      currency: 'INR',
      businessCode,
      businessName,
      customerName: user?.email?.split('@')[0] || 'Business Owner',
      customerEmail: user?.email || '',
      onSuccess: (result) => {
        setIsProcessing(false);
        setSuccessData({
          orderId: result.order_id || result.razorpay_order_id,
          paymentId: result.payment_id || result.razorpay_payment_id,
          amount: amountInPaise / 100,
          currency: 'INR',
          newExpiresAt: result.subscription?.expiresAt,
        });

        if (result.subscription && onPaymentSuccess) {
          onPaymentSuccess(result.subscription);
        }
      },
      onError: (errMessage) => {
        setIsProcessing(false);
        setPaymentError(errMessage);
      },
      onDismiss: () => {
        setIsProcessing(false);
      },
    });
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="bg-surface rounded-3xl shadow-2xl border border-outline-variant/30 max-w-md w-full overflow-hidden"
          role="dialog"
          aria-modal="true"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 p-6 text-white relative">
            <button
              onClick={onClose}
              disabled={isProcessing}
              className="absolute top-4 right-4 p-2 rounded-full hover:bg-white/20 text-white/80 hover:text-white transition cursor-pointer disabled:opacity-50"
              aria-label="Close checkout modal"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>

            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-white font-bold">
                <span className="material-symbols-outlined text-2xl">payments</span>
              </div>
              <div>
                <span className="text-xs uppercase font-bold tracking-wider text-blue-200">
                  Razorpay Checkout
                </span>
                <h2 className="text-xl font-bold font-serif text-white">Renew Workspace</h2>
              </div>
            </div>

            <p className="text-xs text-blue-100">
              Workspace: <span className="font-mono font-semibold">{businessCode}</span> ({businessName || 'Business'})
            </p>
          </div>

          {/* Content */}
          <div className="p-6 space-y-6">
            {successData ? (
              // Success Screen
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-4 text-center py-2"
              >
                <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                  <span className="material-symbols-outlined text-3xl font-bold">check_circle</span>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-on-surface">Payment Verified!</h3>
                  <p className="text-xs text-on-surface-variant mt-1">
                    Your workspace subscription has been extended by +30 days.
                  </p>
                </div>

                <div className="bg-surface-container rounded-2xl p-4 text-xs font-mono space-y-1.5 text-left border border-outline-variant/30">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Order ID:</span>
                    <span className="font-semibold text-on-surface truncate max-w-[180px]">
                      {successData.orderId}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Payment ID:</span>
                    <span className="font-semibold text-emerald-600 truncate max-w-[180px]">
                      {successData.paymentId}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Amount Paid:</span>
                    <span className="font-semibold text-on-surface">
                      ₹{successData.amount} {successData.currency}
                    </span>
                  </div>
                  {successData.newExpiresAt && (
                    <div className="flex justify-between">
                      <span className="text-on-surface-variant">New Expiry:</span>
                      <span className="font-semibold text-on-surface">
                        {new Date(successData.newExpiresAt).toLocaleDateString()}
                      </span>
                    </div>
                  )}
                </div>

                <button
                  onClick={onClose}
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition cursor-pointer shadow-md"
                >
                  Done
                </button>
              </motion.div>
            ) : (
              // Checkout Details & Action
              <>
                {/* Plan Highlights */}
                <div className="bg-surface-container rounded-2xl p-4 border border-outline-variant/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-on-surface">Standard Business Plan</h4>
                      <p className="text-xs text-on-surface-variant">30 Days Full Workspace Access</p>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-black text-primary font-mono">₹{displayAmount}</div>
                      <div className="text-[10px] text-on-surface-variant font-medium">One-Time (INR)</div>
                    </div>
                  </div>

                  <hr className="border-outline-variant/20" />

                  <ul className="text-xs space-y-1.5 text-on-surface-variant">
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-sm text-emerald-600">check</span>
                      <span>Unlimited employees, punch attendance &amp; shifts</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-sm text-emerald-600">check</span>
                      <span>Automated payroll computation &amp; wage registers</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-sm text-emerald-600">check</span>
                      <span>Geofencing boundary validation &amp; GPS verification</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-sm text-emerald-600">check</span>
                      <span>Instant signature verification &amp; renewal credit</span>
                    </li>
                  </ul>
                </div>

                {/* Error Banner */}
                {paymentError && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2"
                  >
                    <span className="material-symbols-outlined text-base shrink-0 mt-0.5">error</span>
                    <div>
                      <p className="font-semibold">Payment Incomplete</p>
                      <p>{paymentError}</p>
                    </div>
                  </motion.div>
                )}

                {/* Checkout CTA */}
                <div className="space-y-3">
                  <button
                    onClick={handlePayNow}
                    disabled={isProcessing}
                    className="w-full py-3.5 px-4 rounded-xl bg-[#0055ff] hover:bg-[#0044cc] text-white font-bold text-sm transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-blue-500/20 active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                  >
                    {isProcessing ? (
                      <>
                        <span className="material-symbols-outlined animate-spin text-lg">sync</span>
                        <span>Connecting to Razorpay...</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-lg">lock</span>
                        <span>Pay ₹{displayAmount} with Razorpay</span>
                      </>
                    )}
                  </button>

                  <div className="flex items-center justify-center gap-3 text-[11px] text-on-surface-variant font-medium">
                    <span className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-emerald-600">shield</span>
                      256-Bit SSL Encrypted
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-blue-600">verified</span>
                      Razorpay Standard Checkout
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
