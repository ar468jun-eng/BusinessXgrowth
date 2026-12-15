import React, { useState, useEffect } from 'react';
import { Business, WageSnapshot, EmployeeWageSnapshot, WagePaymentRecord } from '../../types';
import { wageService } from '../../services/wageService';
import { superAdminService } from '../../services/superAdminService';

interface Props {
  business: Business;
  superAdminEmail: string;
  onRefresh: () => void;
}

export default function BusinessManagementPayroll({ business, superAdminEmail, onRefresh }: Props) {
  const [selectedMonth, setSelectedMonth] = useState<string>(new Date().toISOString().slice(0, 7));
  const [wageSnapshot, setWageSnapshot] = useState<WageSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  // Payment Recording Modal
  const [payingWorker, setPayingWorker] = useState<EmployeeWageSnapshot | null>(null);
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque'>('Bank Transfer');
  const [paymentNotes, setPaymentNotes] = useState('Processed via Super Admin Override');

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadPayroll = async () => {
    setLoading(true);
    try {
      let snapshot = await wageService.getWagePeriod(business.code, selectedMonth);
      if (!snapshot) {
        snapshot = await wageService.generateWages(business.code, selectedMonth);
      }
      setWageSnapshot(snapshot);
    } catch (err) {
      console.error('Error loading payroll data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayroll();
  }, [business.code, selectedMonth]);

  const handleRecalculatePayroll = async () => {
    setLoading(true);
    try {
      const regenerated = await wageService.regenerateWages(business.code, selectedMonth);
      setWageSnapshot(regenerated);

      superAdminService.logAudit(
        'PAYROLL_RECALCULATED',
        `Recalculated wages for ${business.code} for month ${selectedMonth}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { newValue: selectedMonth }
      );

      setMessage({ type: 'success', text: `Payroll for ${selectedMonth} recalculated successfully.` });
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to recalculate payroll.' });
    } finally {
      setLoading(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingWorker || !wageSnapshot) return;

    try {
      const paymentObj: Omit<WagePaymentRecord, 'id'> = {
        paymentDate: new Date().toISOString().split('T')[0],
        amount: Number(paymentAmount),
        paymentMethod,
        remarks: paymentNotes
      };

      await wageService.recordWagePayment(business.code, selectedMonth, payingWorker.workerId, paymentObj);

      superAdminService.logAudit(
        'PAYROLL_PAYMENT_RECORDED',
        `Recorded ₹${paymentAmount} payment for ${payingWorker.workerName} (${payingWorker.workerId}) via ${paymentMethod}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: payingWorker.workerId, newValue: `₹${paymentAmount}` }
      );

      setMessage({ type: 'success', text: `Recorded payment of ₹${paymentAmount} for ${payingWorker.workerName}.` });
      setPayingWorker(null);
      loadPayroll();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to record payment.' });
    }
  };

  const handleApprovePayroll = async () => {
    if (!wageSnapshot) return;
    try {
      const updatedSnapshot: WageSnapshot = {
        ...wageSnapshot,
        status: 'Final'
      };

      await wageService.saveWagePeriodDraft(updatedSnapshot);

      superAdminService.logAudit(
        'PAYROLL_APPROVED',
        `Approved final wage snapshot for ${business.code} - ${selectedMonth}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { newValue: selectedMonth }
      );

      setMessage({ type: 'success', text: `Payroll for ${selectedMonth} marked as Final/Approved.` });
      loadPayroll();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to approve payroll.' });
    }
  };

  const getTotalPayrollAmount = () => {
    if (!wageSnapshot?.employeeWages) return 0;
    return wageSnapshot.employeeWages.reduce((acc, w) => acc + (w.finalWage || 0), 0);
  };

  const getTotalPaidAmount = () => {
    if (!wageSnapshot?.employeeWages) return 0;
    return wageSnapshot.employeeWages.reduce((acc, w) => acc + (w.paidAmount || 0), 0);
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

      {/* Control Header */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-surface p-4 rounded-2xl border border-outline-variant">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-on-surface-variant">Payroll Month:</label>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="px-3 py-1.5 bg-surface-container-low border border-outline-variant rounded-xl text-xs font-mono font-bold text-on-surface focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRecalculatePayroll}
            className="px-3 py-1.5 bg-surface-container-low hover:bg-surface-container border border-outline-variant text-on-surface font-semibold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            <span>Recalculate Payroll</span>
          </button>
          {wageSnapshot?.status !== 'Final' && (
            <button
              onClick={handleApprovePayroll}
              className="px-4 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-xs cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">verified</span>
              <span>Mark Final / Approve</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="p-4 bg-surface rounded-2xl border border-outline-variant space-y-1">
          <span className="text-[11px] text-on-surface-variant font-semibold">Total Net Wages</span>
          <div className="text-xl font-bold font-mono text-purple-700">₹{getTotalPayrollAmount().toLocaleString('en-IN')}</div>
        </div>
        <div className="p-4 bg-surface rounded-2xl border border-outline-variant space-y-1">
          <span className="text-[11px] text-on-surface-variant font-semibold">Total Paid</span>
          <div className="text-xl font-bold font-mono text-emerald-700">₹{getTotalPaidAmount().toLocaleString('en-IN')}</div>
        </div>
        <div className="p-4 bg-surface rounded-2xl border border-outline-variant space-y-1">
          <span className="text-[11px] text-on-surface-variant font-semibold">Outstanding Balance</span>
          <div className="text-xl font-bold font-mono text-rose-700">₹{(getTotalPayrollAmount() - getTotalPaidAmount()).toLocaleString('en-IN')}</div>
        </div>
        <div className="p-4 bg-surface rounded-2xl border border-outline-variant space-y-1">
          <span className="text-[11px] text-on-surface-variant font-semibold">Status</span>
          <div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
              wageSnapshot?.status === 'Final' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
            }`}>
              {wageSnapshot?.status || 'Draft'}
            </span>
          </div>
        </div>
      </div>

      {/* Payroll Table */}
      <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
              <tr>
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Pay Structure</th>
                <th className="py-3 px-4">Days Present / Payable</th>
                <th className="py-3 px-4">Calculated Wage</th>
                <th className="py-3 px-4">Paid Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {loading ? (
                <tr><td colSpan={7} className="py-8 text-center text-on-surface-variant">Calculating payroll snapshot...</td></tr>
              ) : !wageSnapshot || wageSnapshot.employeeWages.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-on-surface-variant">No employee wage details found for {selectedMonth}.</td></tr>
              ) : (
                wageSnapshot.employeeWages.map((empWage) => (
                  <tr key={empWage.workerId} className="hover:bg-surface-container-low/50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-on-surface">{empWage.workerName}</div>
                      <div className="text-[10px] text-on-surface-variant font-mono">{empWage.workerId}</div>
                    </td>
                    <td className="py-3 px-4 font-medium">
                      {empWage.paymentType}
                      <span className="text-[10px] text-on-surface-variant font-mono block">₹{empWage.rate}</span>
                    </td>
                    <td className="py-3 px-4 font-mono">
                      {empWage.presentDays} / {empWage.payableDays} days
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-purple-700">₹{empWage.finalWage}</td>
                    <td className="py-3 px-4 font-mono font-bold text-emerald-700">₹{empWage.paidAmount}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        empWage.paymentStatus === 'Paid' ? 'bg-emerald-100 text-emerald-800' :
                        empWage.paymentStatus === 'Partially Paid' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {empWage.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => {
                          setPayingWorker(empWage);
                          setPaymentAmount(empWage.finalWage - empWage.paidAmount);
                        }}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] rounded-lg shadow-xs cursor-pointer"
                      >
                        Record Payment
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* RECORD PAYMENT MODAL */}
      {payingWorker && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface border border-outline-variant rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-bold font-serif text-base text-on-surface">Record Wage Payment</h3>
              <button onClick={() => setPayingWorker(null)} className="p-1 hover:bg-surface-container rounded-lg cursor-pointer">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
              <div className="p-3 bg-surface-container-low rounded-xl border border-outline-variant space-y-1">
                <div className="font-bold text-on-surface">{payingWorker.workerName}</div>
                <div className="flex justify-between font-mono text-[11px]">
                  <span>Net Wage: ₹{payingWorker.finalWage}</span>
                  <span className="text-emerald-700">Paid: ₹{payingWorker.paidAmount}</span>
                </div>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Payment Amount (₹) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-on-surface font-bold text-sm"
                />
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as any)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="UPI">UPI / GPay / PhonePe</option>
                  <option value="Cash">Cash</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Transaction Notes</label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => setPayingWorker(null)}
                  className="px-4 py-2 border border-outline-variant rounded-xl text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-700 cursor-pointer"
                >
                  Confirm Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
