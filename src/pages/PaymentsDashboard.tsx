import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../providers/AuthProvider';
import { wageService } from '../services/wageService';
import { employeeService } from '../services/employeeService';
import { WageSnapshot, EmployeeWageSnapshot, WageSettings, WageAdjustment, WagePaymentRecord, Worker } from '../types';

export default function PaymentsDashboard() {
  const { user, role, businessCode } = useAuth();
  
  // Current period (Month selector, defaulting to July 2026 based on current local time)
  const [selectedMonth, setSelectedMonth] = useState('2026-07');
  const [snapshot, setSnapshot] = useState<WageSnapshot | null>(null);
  const [settings, setSettings] = useState<WageSettings | null>(null);
  const [employees, setEmployees] = useState<Worker[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  
  // Settings Modal State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsApprovedLeave, setSettingsApprovedLeave] = useState(false);
  const [settingsWeeklyOffs, setSettingsWeeklyOffs] = useState<string[]>(['Sunday']);
  const [settingsCurrency, setSettingsCurrency] = useState('$');

  // Attendance change warning state
  const [showDriftWarning, setShowDriftWarning] = useState(false);
  const [driftIgnoredMonth, setDriftIgnoredMonth] = useState<string | null>(null);

  // Tab filter for owner view
  const [ownerFilterTab, setOwnerFilterTab] = useState<'All' | 'Unpaid' | 'Partially Paid' | 'Paid'>('All');
  
  // Expanded employee detail card ID
  const [expandedEmployeeId, setExpandedEmployeeId] = useState<string | null>(null);

  // Manual Adjustment Modal/Drawer State for a specific employee
  const [showAdjustmentDialog, setShowAdjustmentDialog] = useState(false);
  const [selectedWorkerForAdjustment, setSelectedWorkerForAdjustment] = useState<EmployeeWageSnapshot | null>(null);
  const [adjustmentType, setAdjustmentType] = useState<'positive' | 'negative'>('positive');
  const [adjustmentTitle, setAdjustmentTitle] = useState('');
  const [adjustmentAmount, setAdjustmentAmount] = useState('');
  const [adjustmentRemarks, setAdjustmentRemarks] = useState('');

  // Payment Recording Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [selectedWorkerForPayment, setSelectedWorkerForPayment] = useState<EmployeeWageSnapshot | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Bank Transfer' | 'UPI' | 'Cheque' | 'Other'>('Bank Transfer');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState('2026-07-13'); // default to local mock date
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentRemarks, setPaymentRemarks] = useState('');
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);

  // Trigger Toast Alert
  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // 1. Fetch settings, employees, and period snapshot
  const loadDashboardData = async (monthStr: string) => {
    if (!businessCode) return;
    setIsLoading(true);
    try {
      const bizSettings = await wageService.getSettings(businessCode);
      setSettings(bizSettings);
      
      // Load current snapshot
      const snap = await wageService.getWagePeriod(businessCode, monthStr);
      setSnapshot(snap);

      // Load employees list to verify profiles
      const list = await employeeService.getByBusiness(businessCode);
      setEmployees(list);

      // Check if attendance changed compared to frozen stats
      if (snap.status !== 'Draft' && driftIgnoredMonth !== monthStr) {
        const hasDrift = await wageService.checkAttendanceChanged(snap);
        setShowDriftWarning(hasDrift);
      } else {
        setShowDriftWarning(false);
      }
    } catch (err) {
      console.error('Error loading wages dashboard data:', err);
      triggerToast('Failed to load wages data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (businessCode) {
      loadDashboardData(selectedMonth);
    }
  }, [businessCode, selectedMonth, driftIgnoredMonth]);

  // Handle Save Settings
  const handleSaveSettings = async () => {
    if (!businessCode) return;
    try {
      const newSettings: WageSettings = {
        approvedLeavePaid: settingsApprovedLeave,
        weeklyOffDays: settingsWeeklyOffs,
        currency: settingsCurrency
      };
      await wageService.saveSettings(businessCode, newSettings);
      setSettings(newSettings);
      setShowSettingsModal(false);
      triggerToast('Wage settings updated successfully');
      loadDashboardData(selectedMonth);
    } catch (e) {
      triggerToast('Failed to save settings');
    }
  };

  // Open settings modal prefilled
  const openSettings = () => {
    if (settings) {
      setSettingsApprovedLeave(settings.approvedLeavePaid);
      setSettingsWeeklyOffs(settings.weeklyOffDays);
      setSettingsCurrency(settings.currency);
    }
    setShowSettingsModal(true);
  };

  const toggleWeeklyOff = (day: string) => {
    if (settingsWeeklyOffs.includes(day)) {
      setSettingsWeeklyOffs(settingsWeeklyOffs.filter(d => d !== day));
    } else {
      setSettingsWeeklyOffs([...settingsWeeklyOffs, day]);
    }
  };

  // Handle Generate Wages (Transition to Generated)
  const handleGenerateWages = async () => {
    if (!businessCode || !snapshot) return;
    try {
      setIsLoading(true);
      const generated = await wageService.generateWages(businessCode, selectedMonth);
      setSnapshot(generated);
      triggerToast(`Wages successfully generated for ${selectedMonth}!`);
      loadDashboardData(selectedMonth);
    } catch (e) {
      console.error(e);
      triggerToast('Failed to generate wages');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Regenerate Wages (Transition back to Draft)
  const handleRegenerateWages = async () => {
    if (!businessCode || !snapshot) return;
    try {
      setIsLoading(true);
      const draft = await wageService.regenerateWages(businessCode, selectedMonth);
      setSnapshot(draft);
      setShowDriftWarning(false);
      setDriftIgnoredMonth(null);
      triggerToast('Wages calculations reset to Draft for revision');
      loadDashboardData(selectedMonth);
    } catch (e) {
      triggerToast('Failed to regenerate wages');
    } finally {
      setIsLoading(false);
    }
  };

  // Save manual adjustments changes
  const handleAddAdjustment = async () => {
    if (!snapshot || !selectedWorkerForAdjustment) return;
    const amountNum = parseFloat(adjustmentAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      triggerToast('Please enter a valid positive amount');
      return;
    }
    if (!adjustmentTitle.trim()) {
      triggerToast('Please enter an adjustment title');
      return;
    }

    try {
      const newAdjustment: WageAdjustment = {
        id: `adj-${Date.now()}`,
        type: adjustmentType,
        title: adjustmentTitle.trim(),
        amount: amountNum,
        remarks: adjustmentRemarks.trim() || undefined
      };

      const updatedWages = snapshot.employeeWages.map(emp => {
        if (emp.workerId === selectedWorkerForAdjustment.workerId) {
          return {
            ...emp,
            adjustments: [...(emp.adjustments || []), newAdjustment]
          };
        }
        return emp;
      });

      const updatedSnapshot: WageSnapshot = {
        ...snapshot,
        employeeWages: updatedWages
      };

      const saved = await wageService.saveWagePeriodDraft(updatedSnapshot);
      setSnapshot(saved);
      setShowAdjustmentDialog(false);
      
      // reset forms
      setAdjustmentTitle('');
      setAdjustmentAmount('');
      setAdjustmentRemarks('');
      triggerToast(`Adjustment "${newAdjustment.title}" added to ${selectedWorkerForAdjustment.workerName}`);
    } catch (err) {
      triggerToast('Failed to save adjustment');
    }
  };

  const handleDeleteAdjustment = async (workerId: string, adjId: string) => {
    if (!snapshot || snapshot.status !== 'Draft') return;
    try {
      const updatedWages = snapshot.employeeWages.map(emp => {
        if (emp.workerId === workerId) {
          return {
            ...emp,
            adjustments: (emp.adjustments || []).filter(a => a.id !== adjId)
          };
        }
        return emp;
      });

      const updatedSnapshot: WageSnapshot = {
        ...snapshot,
        employeeWages: updatedWages
      };

      const saved = await wageService.saveWagePeriodDraft(updatedSnapshot);
      setSnapshot(saved);
      triggerToast('Adjustment removed');
    } catch (err) {
      triggerToast('Failed to delete adjustment');
    }
  };

  // Record Wage Payment
  const handleOpenPaymentModal = (workerWage: EmployeeWageSnapshot) => {
    setSelectedWorkerForPayment(workerWage);
    const pendingBalance = Math.max(0, Math.round((workerWage.finalWage - workerWage.paidAmount) * 100) / 100);
    setPaymentAmount(pendingBalance.toString());
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPaymentReference('');
    setPaymentRemarks('');
    setShowPaymentModal(true);
  };

  const handleRecordPayment = async () => {
    if (!businessCode || !snapshot || !selectedWorkerForPayment) return;
    const amountNum = parseFloat(paymentAmount);
    const pendingBalance = Math.max(0, Math.round((selectedWorkerForPayment.finalWage - selectedWorkerForPayment.paidAmount) * 100) / 100);
    
    if (isNaN(amountNum) || amountNum <= 0) {
      triggerToast('Please enter a valid positive payment amount');
      return;
    }

    if (amountNum > pendingBalance + 0.05) { // allow small floating point slack
      triggerToast(`Payment amount cannot exceed the pending balance (${settings?.currency || '$'}${pendingBalance})`);
      return;
    }

    setIsProcessingPayment(true);
    try {
      const updatedSnap = await wageService.recordWagePayment(
        businessCode,
        selectedMonth,
        selectedWorkerForPayment.workerId,
        {
          paymentDate,
          amount: amountNum,
          paymentMethod,
          referenceNumber: paymentReference.trim() || undefined,
          remarks: paymentRemarks.trim() || undefined
        }
      );
      setSnapshot(updatedSnap);
      setShowPaymentModal(false);
      triggerToast(`Recorded payment of ${settings?.currency || '$'}${amountNum} for ${selectedWorkerForPayment.workerName}`);
    } catch (e) {
      console.error(e);
      triggerToast('Failed to record payment');
    } finally {
      setIsProcessingPayment(false);
    }
  };

  // Helper to format months gracefully (e.g. "2026-07" to "July 2026")
  const formatMonthLabel = (mStr: string) => {
    try {
      const [year, month] = mStr.split('-');
      const monthNames = [
        'January', 'February', 'March', 'April', 'May', 'June',
        'July', 'August', 'September', 'October', 'November', 'December'
      ];
      return `${monthNames[parseInt(month, 10) - 1]} ${year}`;
    } catch (e) {
      return mStr;
    }
  };

  // Calculations for report summaries
  const report = snapshot ? wageService.getWageSummaryReport(snapshot) : null;

  // Filter wages for display
  const displayedWages = snapshot
    ? snapshot.employeeWages.filter(emp => {
        if (role !== 'admin' && emp.workerId !== user?.id) return false;
        
        if (role === 'admin') {
          if (ownerFilterTab === 'Unpaid') return emp.paymentStatus === 'Unpaid';
          if (ownerFilterTab === 'Partially Paid') return emp.paymentStatus === 'Partially Paid';
          if (ownerFilterTab === 'Paid') return emp.paymentStatus === 'Paid';
        }
        return true;
      })
    : [];

  const employeeSpecificWage = snapshot && role === 'worker'
    ? snapshot.employeeWages.find(w => w.workerId === user?.id)
    : null;

  return (
    <motion.div 
      id="payments-dashboard-page"
      className="bg-background text-on-background min-h-screen pb-32 select-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* Top Header App Bar */}
      <header className="fixed top-0 w-full z-40 bg-surface flex justify-between items-center h-16 px-margin-mobile shadow-sm border-b border-outline-variant/10">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary text-2xl">payments</span>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Wages Engine</h1>
        </div>
        
        <div className="flex items-center gap-2">
          {/* Month Navigator */}
          <div className="flex items-center bg-surface-container rounded-full px-2 py-1 shadow-inner">
            <button 
              onClick={() => {
                const [y, m] = selectedMonth.split('-');
                let prevYear = parseInt(y, 10);
                let prevMonth = parseInt(m, 10) - 1;
                if (prevMonth === 0) {
                  prevMonth = 12;
                  prevYear -= 1;
                }
                setSelectedMonth(`${prevYear}-${String(prevMonth).padStart(2, '0')}`);
              }}
              className="w-8 h-8 flex items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">chevron_left</span>
            </button>
            <span className="text-xs font-bold text-on-surface px-2 truncate min-w-[90px] text-center">
              {formatMonthLabel(selectedMonth)}
            </span>
            <button 
              onClick={() => {
                const [y, m] = selectedMonth.split('-');
                let nextYear = parseInt(y, 10);
                let nextMonth = parseInt(m, 10) + 1;
                if (nextMonth === 13) {
                  nextMonth = 1;
                  nextYear += 1;
                }
                setSelectedMonth(`${nextYear}-${String(nextMonth).padStart(2, '0')}`);
              }}
              className="w-8 h-8 flex items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">chevron_right</span>
            </button>
          </div>

          {/* Wage Settings Button (Owner Only) */}
          {role === 'admin' && (
            <button 
              onClick={openSettings}
              className="w-10 h-10 flex items-center justify-center rounded-full bg-surface-container hover:bg-surface-container-high transition-all text-primary cursor-pointer shadow-sm"
              title="Configure Wage Settings"
            >
              <span className="material-symbols-outlined text-xl">settings_applications</span>
            </button>
          )}
        </div>
      </header>

      {/* Floating Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[150]">
            <motion.div 
              className="bg-primary text-on-primary px-lg py-sm rounded-full shadow-lg font-label-lg font-bold flex items-center gap-2"
              initial={{ y: 50, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 50, opacity: 0 }}
            >
              <span className="material-symbols-outlined text-sm">info</span>
              <span>{toastMessage}</span>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <main className="mt-20 px-margin-mobile space-y-md max-w-screen-md mx-auto">
        
        {/* Attendance Drift Warning */}
        {showDriftWarning && role === 'admin' && (
          <section className="bg-amber-50 border border-amber-200 p-md rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-md shadow-sm">
            <div className="flex gap-2">
              <span className="material-symbols-outlined text-amber-600">warning</span>
              <div className="space-y-0.5">
                <p className="font-title-sm text-amber-900 font-bold text-sm">Attendance Drift Detected</p>
                <p className="text-amber-800 text-xs font-semibold leading-relaxed">
                  Attendance records or approved leaves have been changed after these wages were generated.
                </p>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <button 
                onClick={() => setDriftIgnoredMonth(selectedMonth)}
                className="px-3 py-1.5 rounded-full text-xs font-bold text-amber-800 hover:bg-amber-100 transition-colors"
              >
                Ignore
              </button>
              <button 
                onClick={handleRegenerateWages}
                className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-1.5 rounded-full text-xs font-bold shadow-sm transition-colors"
              >
                Regenerate Wages
              </button>
            </div>
          </section>
        )}

        {/* -------------------- OWNER / ADMIN VIEW -------------------- */}
        {role === 'admin' && (
          <>
            {/* Reusable Report Summaries cards */}
            {report && (
              <section className="grid grid-cols-2 md:grid-cols-4 gap-md">
                <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/15 shadow-sm flex flex-col justify-between min-h-[90px]">
                  <span className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">Total Outflow</span>
                  <p className="font-headline-md text-primary font-black leading-none">{settings?.currency || '$'}{report.totalWages.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                  <span className="text-[10px] text-on-surface-variant font-semibold">For {report.totalEmployees} employee(s)</span>
                </div>

                <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/15 shadow-sm flex flex-col justify-between min-h-[90px]">
                  <span className="text-[10px] text-emerald-800 font-bold uppercase tracking-wider">Total Paid</span>
                  <p className="font-headline-md text-emerald-700 font-black leading-none">{settings?.currency || '$'}{report.totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                  <span className="text-[10px] text-emerald-600 font-bold flex items-center gap-0.5">
                    <span className="material-symbols-outlined text-[12px]">check_circle</span> {report.paidCount} cleared
                  </span>
                </div>

                <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/15 shadow-sm flex flex-col justify-between min-h-[90px]">
                  <span className="text-[10px] text-amber-800 font-bold uppercase tracking-wider">Total Pending</span>
                  <p className="font-headline-md text-amber-600 font-black leading-none">{settings?.currency || '$'}{report.totalPending.toLocaleString('en-US', { minimumFractionDigits: 2 })}</p>
                  <span className="text-[10px] text-amber-600 font-bold flex items-center gap-0.5">
                    <span className="material-symbols-outlined text-[12px]">schedule</span> {report.unpaidCount + report.partialCount} outstanding
                  </span>
                </div>

                <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/15 shadow-sm flex flex-col justify-between min-h-[90px]">
                  <span className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">Period Status</span>
                  <p className={`font-headline-sm font-black leading-none capitalize ${
                    snapshot?.status === 'Draft' ? 'text-outline' :
                    snapshot?.status === 'Generated' ? 'text-primary' : 'text-emerald-600'
                  }`}>{snapshot?.status}</p>
                  <span className="text-[10px] text-on-surface-variant font-semibold">Calculations frozen</span>
                </div>
              </section>
            )}

            {/* Run Operations Block */}
            {snapshot?.status === 'Draft' && (
              <section className="bg-primary-fixed/20 p-md rounded-2xl border border-primary/10 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-md">
                <div className="space-y-1">
                  <h4 className="font-title-sm text-primary font-bold text-sm">Wages Calculations in Draft</h4>
                  <p className="text-on-surface-variant text-xs font-semibold leading-relaxed">
                    Attendance, leaves, and corrections are currently editable. Generating wages will freeze calculations and create a historical pay sheet snapshot.
                  </p>
                </div>
                <button 
                  onClick={handleGenerateWages}
                  className="bg-primary text-on-primary font-bold text-xs px-6 py-3 rounded-full hover:bg-primary-container shadow-md hover:scale-105 active:scale-95 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-sm">check_circle</span>
                  <span>Generate Wages</span>
                </button>
              </section>
            )}

            {/* Employee Wages List Filter Tabs */}
            <section className="space-y-sm">
              <div className="flex justify-between items-center">
                <h3 className="font-title-lg text-on-surface font-bold text-sm uppercase tracking-wider">Employee Pay Sheets</h3>
                <span className="text-xs text-on-surface-variant font-bold">
                  {displayedWages.length} row(s)
                </span>
              </div>

              {/* Status Filter Tabs */}
              <div className="flex bg-surface-container rounded-2xl sm:rounded-full p-1 shadow-inner max-w-full sm:max-w-md overflow-x-auto no-scrollbar">
                {(['All', 'Unpaid', 'Partially Paid', 'Paid'] as const).map(tab => (
                  <button
                    key={tab}
                    onClick={() => setOwnerFilterTab(tab)}
                    className={`px-2.5 py-1.5 rounded-xl sm:rounded-full text-[11px] sm:text-xs font-bold transition-all cursor-pointer flex-1 text-center whitespace-nowrap ${
                      ownerFilterTab === tab 
                        ? 'bg-surface text-primary shadow-sm' 
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>

              {/* Employees Pay Sheet List */}
              {isLoading ? (
                <div className="py-12 flex justify-center text-outline">
                  <span className="material-symbols-outlined animate-spin text-primary text-2xl">progress_activity</span>
                </div>
              ) : displayedWages.length === 0 ? (
                <div className="text-center py-10 bg-surface-container-lowest rounded-3xl border border-outline-variant/20 p-6 space-y-2">
                  <div className="w-12 h-12 bg-surface-container rounded-full flex items-center justify-center mx-auto text-on-surface-variant">
                    <span className="material-symbols-outlined text-2xl">receipt_long</span>
                  </div>
                  <div className="space-y-1">
                    <p className="font-bold text-on-surface text-xs">No Wage Sheets Found</p>
                    <p className="text-[11px] text-on-surface-variant max-w-xs mx-auto leading-normal">
                      No employee wage sheets match this status filter. Register daily working hours or approve shift logs to populate payroll items.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-sm">
                  {displayedWages.map(emp => {
                    const isExpanded = expandedEmployeeId === emp.workerId;
                    const employeeProfile = employees.find(w => w.id === emp.workerId);
                    const pendingAmount = Math.max(0, Math.round((emp.finalWage - emp.paidAmount) * 100) / 100);

                    return (
                      <div 
                        key={emp.workerId}
                        className="bg-surface-container-lowest rounded-2xl border border-outline-variant/15 shadow-sm hover:shadow-md transition-all overflow-hidden"
                      >
                        {/* Summary Header */}
                        <div 
                          onClick={() => setExpandedEmployeeId(isExpanded ? null : emp.workerId)}
                          className="p-md flex items-center justify-between cursor-pointer"
                        >
                          <div className="flex items-center gap-md min-w-0">
                            {/* Avatar */}
                            <img 
                              src={employeeProfile?.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'} 
                              alt={emp.workerName} 
                              className="w-10 h-10 rounded-full object-cover border border-outline-variant/15"
                              referrerPolicy="no-referrer"
                            />
                            <div className="space-y-0.5 min-w-0">
                              <h4 className="font-bold text-sm text-on-surface truncate">{emp.workerName}</h4>
                              <p className="text-[10px] text-on-surface-variant font-bold flex items-center gap-1">
                                <span className="bg-surface-container px-2 py-0.5 rounded-full font-mono">
                                  {emp.paymentType}
                                </span>
                                <span>{settings?.currency || '$'}{emp.rate.toLocaleString()}{emp.paymentType === 'Hourly' ? '/hr' : emp.paymentType === 'Daily' ? '/day' : '/mo'}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-md text-right">
                            <div className="space-y-0.5">
                              <h4 className="font-black text-sm text-on-surface">
                                {settings?.currency || '$'}{emp.finalWage.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                              </h4>
                              <span className={`px-2 py-0.5 rounded-full font-label-sm uppercase tracking-tight text-[9px] font-extrabold ${
                                emp.paymentStatus === 'Paid' ? 'bg-emerald-100 text-[#1b5e20]' :
                                emp.paymentStatus === 'Partially Paid' ? 'bg-amber-100 text-[#e65100]' : 'bg-surface-container text-on-surface-variant'
                              }`}>
                                {emp.paymentStatus}
                              </span>
                            </div>
                            <span className={`material-symbols-outlined text-outline transition-transform duration-200 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}>
                              expand_more
                            </span>
                          </div>
                        </div>

                        {/* Expandable Detail Drawer */}
                        {isExpanded && (
                          <div className="border-t border-outline-variant/15 bg-surface-container-lowest/40 p-md space-y-md text-xs animate-fade-in">
                            {/* Math Breakdown Breakdown */}
                            <div className="grid grid-cols-2 gap-md p-sm bg-surface-container rounded-xl">
                              <div className="space-y-1">
                                <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Time Statistics</p>
                                <div className="space-y-0.5 font-semibold text-on-surface text-[11px]">
                                  <div className="flex justify-between">
                                    <span>Days in Month:</span>
                                    <span>{emp.daysInMonth}</span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Weekly Offs:</span>
                                    <span>{emp.weeklyOffs}</span>
                                  </div>
                                  <div className="flex justify-between font-bold text-primary">
                                    <span>Working Days:</span>
                                    <span>{emp.workingDays}</span>
                                  </div>
                                </div>
                              </div>

                              <div className="space-y-1 border-l border-outline-variant/15 pl-md">
                                <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Calculated Presence</p>
                                <div className="space-y-0.5 font-semibold text-on-surface text-[11px]">
                                  <div className="flex justify-between">
                                    <span>Present Days:</span>
                                    <span>{emp.presentDays}</span>
                                  </div>
                                  <div className="flex justify-between">
                                    <span>Approved Leaves:</span>
                                    <span>{emp.approvedLeaves} {settings?.approvedLeavePaid ? '(Paid)' : '(Unpaid)'}</span>
                                  </div>
                                  {emp.paymentType === 'Hourly' ? (
                                    <div className="flex justify-between font-bold text-tertiary">
                                      <span>Hours Worked:</span>
                                      <span>{emp.hoursWorked} hrs</span>
                                    </div>
                                  ) : (
                                    <div className="flex justify-between font-bold text-primary">
                                      <span>Payable Days:</span>
                                      <span>{emp.payableDays}</span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Calculated vs Final breakdown */}
                            <div className="flex justify-between items-center py-1 font-semibold">
                              <span className="text-on-surface-variant">Calculated Wage:</span>
                              <span className="font-bold text-on-surface">
                                {settings?.currency || '$'}{emp.calculatedWage.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                              </span>
                            </div>

                            {/* MANUAL ADJUSTMENTS BLOCK */}
                            <div className="space-y-sm">
                              <div className="flex justify-between items-center">
                                <h5 className="font-bold text-primary text-[11px] uppercase tracking-wider">Owner Adjustments</h5>
                                {snapshot.status === 'Draft' && (
                                  <button 
                                    onClick={() => {
                                      setSelectedWorkerForAdjustment(emp);
                                      setAdjustmentType('positive');
                                      setAdjustmentTitle('');
                                      setAdjustmentAmount('');
                                      setAdjustmentRemarks('');
                                      setShowAdjustmentDialog(true);
                                    }}
                                    className="text-primary font-bold text-xs flex items-center gap-0.5 hover:underline"
                                  >
                                    <span className="material-symbols-outlined text-[14px]">add_circle</span>
                                    <span>Add Adjustment</span>
                                  </button>
                                )}
                              </div>

                              {emp.adjustments && emp.adjustments.length > 0 ? (
                                <div className="space-y-xs">
                                  {emp.adjustments.map(adj => {
                                    const isPositive = adj.type === 'positive';
                                    return (
                                      <div 
                                        key={adj.id} 
                                        className="flex items-center justify-between p-sm bg-surface-container rounded-lg border border-outline-variant/10"
                                      >
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                          <div className="flex items-center gap-1.5">
                                            <span className={`w-1.5 h-1.5 rounded-full ${isPositive ? 'bg-emerald-500' : 'bg-rose-500'}`}></span>
                                            <p className="font-bold text-on-surface truncate">{adj.title}</p>
                                          </div>
                                          {adj.remarks && <p className="text-[10px] text-on-surface-variant italic truncate">{adj.remarks}</p>}
                                        </div>
                                        <div className="flex items-center gap-md ml-4">
                                          <span className={`font-black ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                                            {isPositive ? '+' : '-'}{settings?.currency || '$'}{adj.amount.toLocaleString()}
                                          </span>
                                          {snapshot.status === 'Draft' && (
                                            <button 
                                              onClick={() => handleDeleteAdjustment(emp.workerId, adj.id)}
                                              className="text-error hover:bg-error/10 p-1 rounded-full transition-colors"
                                              title="Delete Adjustment"
                                            >
                                              <span className="material-symbols-outlined text-[16px]">delete</span>
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <p className="text-on-surface-variant italic text-[10px]">No manual adjustments added.</p>
                              )}
                            </div>

                            {/* WAGE PAYMENTS AND HISTORY RECORDING */}
                            <div className="space-y-sm pt-2 border-t border-outline-variant/10">
                              <h5 className="font-bold text-primary text-[11px] uppercase tracking-wider">Payment Records</h5>
                              
                              {emp.payments && emp.payments.length > 0 ? (
                                <div className="space-y-xs">
                                  {emp.payments.map(pay => (
                                    <div 
                                      key={pay.id}
                                      className="flex justify-between items-center p-sm bg-emerald-50/40 border border-emerald-100 rounded-lg text-[11px]"
                                    >
                                      <div>
                                        <p className="font-bold text-emerald-900">{pay.paymentMethod}</p>
                                        <p className="text-[10px] text-emerald-800">{pay.paymentDate} {pay.referenceNumber ? `• Ref: ${pay.referenceNumber}` : ''}</p>
                                        {pay.remarks && <p className="text-[10px] text-emerald-700 italic">{pay.remarks}</p>}
                                      </div>
                                      <span className="font-black text-emerald-700 font-mono">
                                        +{settings?.currency || '$'}{pay.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-on-surface-variant italic text-[10px]">No payments recorded yet.</p>
                              )}

                              {emp.paidAmount > 0 && (
                                <div className="flex justify-between text-on-surface font-semibold pt-1 border-t border-outline-variant/5 text-[11px]">
                                  <span>Total Paid:</span>
                                  <span className="text-emerald-700">
                                    {settings?.currency || '$'}{emp.paidAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Expanded card footer actions */}
                            <div className="pt-sm border-t border-outline-variant/10 flex justify-end gap-md">
                              {snapshot.status !== 'Draft' && emp.paymentStatus !== 'Paid' && (
                                <button 
                                  onClick={() => handleOpenPaymentModal(emp)}
                                  className="bg-primary text-on-primary text-xs font-bold px-4 py-2 rounded-full shadow-sm hover:scale-105 transition-transform flex items-center gap-1 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-[16px]">payments</span>
                                  <span>Record Payment</span>
                                </button>
                              )}

                              {snapshot.status !== 'Draft' && (
                                <button 
                                  onClick={handleRegenerateWages}
                                  className="border border-outline-variant text-on-surface-variant hover:bg-surface-container text-xs font-bold px-4 py-2 rounded-full flex items-center gap-1 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-[16px]">restart_alt</span>
                                  <span>Regenerate</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* -------------------- EMPLOYEE / WORKER VIEW -------------------- */}
        {role === 'worker' && (
          <section className="space-y-lg">
            {isLoading ? (
              <div className="py-12 flex justify-center text-outline">
                <span className="material-symbols-outlined animate-spin text-primary text-2xl">progress_activity</span>
              </div>
            ) : !snapshot || snapshot.status === 'Draft' ? (
              <div className="bg-surface-container-lowest p-xl rounded-2xl border border-outline-variant/15 shadow-sm text-center space-y-md py-12">
                <span className="material-symbols-outlined text-outline text-5xl animate-pulse">lock_person</span>
                <div className="space-y-1">
                  <h3 className="font-title-lg text-on-surface font-extrabold text-lg">Wages Are Being Calculated</h3>
                  <p className="text-on-surface-variant text-xs leading-relaxed max-w-sm mx-auto font-medium">
                    The management is currently drafting calculations for {formatMonthLabel(selectedMonth)}. You will be notified as soon as they are generated and approved!
                  </p>
                </div>
              </div>
            ) : !employeeSpecificWage ? (
              <div className="text-center py-12 bg-surface-container-lowest rounded-3xl border border-outline-variant/20 p-8 space-y-3">
                <div className="w-16 h-16 bg-surface-container rounded-full flex items-center justify-center mx-auto text-on-surface-variant">
                  <span className="material-symbols-outlined text-3xl">credit_card_off</span>
                </div>
                <div className="space-y-1">
                  <h3 className="font-title-md text-on-surface font-bold text-sm">No Payroll Record Found</h3>
                  <p className="text-xs text-on-surface-variant max-w-sm mx-auto leading-relaxed">
                    No active wage or payment record was registered for your profile during {formatMonthLabel(selectedMonth)}. If you did work during this period, please reach out to your Business Owner to verify your shifts.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-md">
                
                {/* Employee Salary Card */}
                <div className="bg-surface-container-lowest p-lg rounded-2xl border border-outline-variant/15 shadow-sm space-y-md">
                  <div className="flex justify-between items-start">
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Payroll Period</span>
                      <h3 className="font-title-lg text-on-surface font-black text-lg">{formatMonthLabel(selectedMonth)}</h3>
                    </div>
                    <span className={`px-3 py-1 rounded-full font-label-lg uppercase tracking-tight text-[11px] font-extrabold ${
                      employeeSpecificWage.paymentStatus === 'Paid' ? 'bg-emerald-100 text-[#1b5e20]' :
                      employeeSpecificWage.paymentStatus === 'Partially Paid' ? 'bg-amber-100 text-[#e65100]' : 'bg-surface-container text-on-surface-variant'
                    }`}>
                      {employeeSpecificWage.paymentStatus === 'Paid' ? 'Paid' : 'Pending Payment'}
                    </span>
                  </div>

                  <div className="p-md bg-surface-container/60 rounded-xl space-y-1 text-center">
                    <span className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest">Net Payable Wages</span>
                    <p className="font-headline-lg text-primary font-black text-3xl">
                      {settings?.currency || '$'}{employeeSpecificWage.finalWage.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                    {employeeSpecificWage.paidAmount > 0 && (
                      <p className="text-xs text-emerald-600 font-bold">
                        Already Cleared: {settings?.currency || '$'}{employeeSpecificWage.paidAmount.toLocaleString()}
                      </p>
                    )}
                  </div>

                  {/* Mathematical breakdowns */}
                  <div className="space-y-sm text-xs font-semibold">
                    <h5 className="font-bold text-primary text-[10px] uppercase tracking-wider">Time Card summary</h5>
                    <div className="grid grid-cols-2 gap-md p-sm bg-surface-container/30 rounded-lg">
                      <div className="space-y-0.5">
                        <div className="flex justify-between text-on-surface-variant">
                          <span>Days in Month:</span>
                          <span className="text-on-surface font-bold">{employeeSpecificWage.daysInMonth}</span>
                        </div>
                        <div className="flex justify-between text-on-surface-variant">
                          <span>Weekly Offs:</span>
                          <span className="text-on-surface font-bold">{employeeSpecificWage.weeklyOffs}</span>
                        </div>
                      </div>
                      <div className="space-y-0.5 border-l border-outline-variant/15 pl-md">
                        <div className="flex justify-between text-on-surface-variant">
                          <span>Present Days:</span>
                          <span className="text-on-surface font-bold">{employeeSpecificWage.presentDays}</span>
                        </div>
                        {employeeSpecificWage.paymentType === 'Hourly' ? (
                          <div className="flex justify-between text-on-surface-variant">
                            <span>Hours Worked:</span>
                            <span className="text-on-surface font-bold">{employeeSpecificWage.hoursWorked} hrs</span>
                          </div>
                        ) : (
                          <div className="flex justify-between text-on-surface-variant">
                            <span>Payable Days:</span>
                            <span className="text-on-surface font-bold">{employeeSpecificWage.payableDays}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Calculated raw vs manual adjustments */}
                  <div className="space-y-sm pt-2 border-t border-outline-variant/10 text-xs">
                    <h5 className="font-bold text-primary text-[10px] uppercase tracking-wider">Wages Details</h5>
                    
                    <div className="space-y-xs font-semibold">
                      <div className="flex justify-between text-on-surface-variant">
                        <span>Base Calculated Wages ({employeeSpecificWage.paymentType}):</span>
                        <span className="text-on-surface font-bold">
                          {settings?.currency || '$'}{employeeSpecificWage.calculatedWage.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </span>
                      </div>

                      {employeeSpecificWage.adjustments && employeeSpecificWage.adjustments.length > 0 && (
                        <div className="space-y-xs pt-1">
                          {employeeSpecificWage.adjustments.map(adj => {
                            const isPos = adj.type === 'positive';
                            return (
                              <div key={adj.id} className="flex justify-between text-[11px]">
                                <span className="text-on-surface-variant italic pl-2">• {adj.title} {adj.remarks ? `(${adj.remarks})` : ''}:</span>
                                <span className={isPos ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                                  {isPos ? '+' : '-'}{settings?.currency || '$'}{adj.amount.toLocaleString()}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                </div>

                {/* Employee Payments history */}
                <div className="bg-surface-container-lowest p-lg rounded-2xl border border-outline-variant/15 shadow-sm space-y-md">
                  <h4 className="font-title-md text-on-surface font-bold text-sm uppercase tracking-wider">Payout History</h4>

                  {employeeSpecificWage.payments && employeeSpecificWage.payments.length > 0 ? (
                    <div className="space-y-sm">
                      {employeeSpecificWage.payments.map(pay => (
                        <div 
                          key={pay.id}
                          className="p-md bg-emerald-50/40 border border-emerald-100 rounded-xl flex items-center justify-between"
                        >
                          <div className="space-y-1">
                            <p className="font-bold text-emerald-900 text-sm">{pay.paymentMethod}</p>
                            <div className="flex items-center gap-1.5 text-[10px] text-emerald-800 font-semibold">
                              <span>Received: {pay.paymentDate}</span>
                              {pay.referenceNumber && (
                                <>
                                  <span>•</span>
                                  <span className="font-mono">Ref: {pay.referenceNumber}</span>
                                </>
                              )}
                            </div>
                            {pay.remarks && <p className="text-[10px] text-emerald-700 italic">{pay.remarks}</p>}
                          </div>
                          <span className="font-black text-emerald-800 text-sm">
                            +{settings?.currency || '$'}{pay.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-6 bg-surface-container rounded-2xl p-4 border border-outline-variant/10 space-y-1">
                      <p className="font-bold text-on-surface text-xs">No Payments Disbursed Yet</p>
                      <p className="text-[11px] text-on-surface-variant max-w-xs mx-auto leading-normal">
                        No payments have been registered for this wage sheet yet. Recorded transactions will display here once processed.
                      </p>
                    </div>
                  )}
                </div>

              </div>
            )}
          </section>
        )}

        {/* Global Compliance Disclaimer */}
        <section className="bg-surface-container/30 p-md rounded-2xl text-center border border-outline-variant/10 text-[10px] text-on-surface-variant leading-relaxed font-medium">
          Wages are calculated using attendance and your configured wage settings. Taxes, statutory deductions and labour-law compliance are not included. Please verify final payroll according to your local regulations.
        </section>

      </main>

      {/* -------------------- WAGE SETTINGS MODAL -------------------- */}
      <AnimatePresence>
        {showSettingsModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div 
              className="bg-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-lg space-y-lg shadow-2xl relative border border-outline-variant/20 max-h-[90vh] overflow-y-auto"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 180 }}
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b border-outline-variant/20 pb-md">
                <h3 className="font-headline-sm text-on-surface font-extrabold text-sm md:text-base uppercase tracking-wider">Wage Settings</h3>
                <button 
                  onClick={() => setShowSettingsModal(false)}
                  className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center hover:bg-surface-container-high transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-on-surface-variant">close</span>
                </button>
              </div>

              {/* Body */}
              <div className="space-y-md text-xs font-semibold">
                
                {/* Leave Paid configuration */}
                <div className="flex justify-between items-center py-2">
                  <div className="space-y-0.5">
                    <p className="font-body-md text-on-surface font-bold text-xs">Approved Leave is Paid</p>
                    <p className="text-on-surface-variant text-[10px] leading-tight font-medium">Include approved leave days in monthly payable days</p>
                  </div>
                  <button 
                    onClick={() => setSettingsApprovedLeave(!settingsApprovedLeave)}
                    className={`w-12 h-6 rounded-full transition-all flex items-center p-0.5 cursor-pointer ${
                      settingsApprovedLeave ? 'bg-primary justify-end' : 'bg-outline-variant justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-sm"></span>
                  </button>
                </div>

                {/* Weekly offs configuration */}
                <div className="space-y-sm pt-2 border-t border-outline-variant/10">
                  <p className="font-bold text-on-surface text-xs">Default Weekly Offs</p>
                  <p className="text-on-surface-variant text-[10px] leading-tight font-medium">Select which days of the week are default weekly rest days</p>
                  <div className="flex flex-wrap gap-xs pt-1">
                    {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day => {
                      const isSelected = settingsWeeklyOffs.includes(day);
                      return (
                        <button
                          key={day}
                          onClick={() => toggleWeeklyOff(day)}
                          className={`px-3 py-1.5 rounded-full text-[10px] font-bold border transition-all cursor-pointer ${
                            isSelected 
                              ? 'bg-primary border-primary text-on-primary shadow-sm' 
                              : 'bg-surface border-outline text-on-surface hover:bg-surface-container'
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Currency selection */}
                <div className="space-y-sm pt-2 border-t border-outline-variant/10">
                  <p className="font-bold text-on-surface text-xs">Preferred Currency Symbol</p>
                  <div className="flex gap-sm">
                    {['$', '₹', '€', '£', '¥', 'Other'].map(cur => {
                      const isSelected = settingsCurrency === cur || (cur === 'Other' && !['$', '₹', '€', '£', '¥'].includes(settingsCurrency));
                      return (
                        <button
                          key={cur}
                          onClick={() => {
                            if (cur !== 'Other') {
                              setSettingsCurrency(cur);
                            } else {
                              const custom = prompt('Enter currency symbol (e.g. AED, SGD, ₱):');
                              if (custom) setSettingsCurrency(custom);
                            }
                          }}
                          className={`w-12 h-10 rounded-xl border flex items-center justify-center font-black text-sm transition-all cursor-pointer ${
                            isSelected 
                              ? 'bg-primary-container border-primary text-primary shadow-sm' 
                              : 'bg-surface border-outline text-on-surface-variant hover:bg-surface-container'
                          }`}
                        >
                          {cur}
                        </button>
                      );
                    })}
                  </div>
                </div>

              </div>

              {/* Action Footer */}
              <div className="flex gap-md pt-md border-t border-outline-variant/20">
                <button 
                  onClick={() => setShowSettingsModal(false)}
                  className="flex-1 h-12 bg-surface-container-high text-on-surface font-bold text-xs rounded-full cursor-pointer hover:bg-surface-container"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleSaveSettings}
                  className="flex-1 h-12 bg-primary text-on-primary font-bold text-xs rounded-full cursor-pointer hover:bg-primary-container shadow-sm"
                >
                  Save Settings
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* -------------------- ADD ADJUSTMENT MODAL -------------------- */}
      <AnimatePresence>
        {showAdjustmentDialog && selectedWorkerForAdjustment && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div 
              className="bg-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-lg space-y-lg shadow-2xl relative border border-outline-variant/20 max-h-[90vh] overflow-y-auto"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 180 }}
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b border-outline-variant/20 pb-md">
                <div>
                  <h3 className="font-headline-sm text-on-surface font-extrabold text-sm uppercase tracking-wider">Add Manual Adjustment</h3>
                  <p className="text-[10px] text-on-surface-variant font-semibold">For {selectedWorkerForAdjustment.workerName}</p>
                </div>
                <button 
                  onClick={() => setShowAdjustmentDialog(false)}
                  className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center hover:bg-surface-container-high transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-on-surface-variant">close</span>
                </button>
              </div>

              {/* Body */}
              <div className="space-y-md text-xs font-semibold">
                
                {/* Type Selection */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Adjustment Category</p>
                  <div className="flex gap-md">
                    <button
                      onClick={() => setAdjustmentType('positive')}
                      className={`flex-1 h-12 rounded-xl border flex items-center justify-center gap-1.5 font-bold transition-all cursor-pointer ${
                        adjustmentType === 'positive' 
                          ? 'bg-emerald-100 border-emerald-400 text-emerald-800 shadow-sm' 
                          : 'bg-surface border-outline text-on-surface-variant hover:bg-surface-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-emerald-600">add_circle</span>
                      <span>Positive (Bonus/Allowance)</span>
                    </button>
                    <button
                      onClick={() => setAdjustmentType('negative')}
                      className={`flex-1 h-12 rounded-xl border flex items-center justify-center gap-1.5 font-bold transition-all cursor-pointer ${
                        adjustmentType === 'negative' 
                          ? 'bg-rose-100 border-rose-400 text-rose-800 shadow-sm' 
                          : 'bg-surface border-outline text-on-surface-variant hover:bg-surface-container'
                      }`}
                    >
                      <span className="material-symbols-outlined text-rose-600">remove_circle</span>
                      <span>Negative (Advance/Deduction)</span>
                    </button>
                  </div>
                </div>

                {/* Title */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Title / Concept</p>
                  <input
                    type="text"
                    value={adjustmentTitle}
                    onChange={(e) => setAdjustmentTitle(e.target.value)}
                    placeholder={adjustmentType === 'positive' ? 'e.g., Performance Bonus, Travel Allowance' : 'e.g., Wage Advance, Shortage Penalty'}
                    className="w-full bg-surface-container border border-outline rounded-xl px-4 py-2.5 outline-none focus:border-primary text-on-surface text-xs font-semibold"
                  />
                </div>

                {/* Amount */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Amount ({settings?.currency || '$'})</p>
                  <input
                    type="number"
                    value={adjustmentAmount}
                    onChange={(e) => setAdjustmentAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-surface-container border border-outline rounded-xl px-4 py-2.5 outline-none focus:border-primary text-on-surface text-xs font-semibold"
                  />
                </div>

                {/* Remarks */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Remarks (Optional)</p>
                  <textarea
                    value={adjustmentRemarks}
                    onChange={(e) => setAdjustmentRemarks(e.target.value)}
                    placeholder="Provide supplementary notes..."
                    rows={2}
                    className="w-full bg-surface-container border border-outline rounded-xl px-4 py-2.5 outline-none focus:border-primary text-on-surface text-xs font-semibold resize-none"
                  />
                </div>

              </div>

              {/* Action Footer */}
              <div className="flex gap-md pt-md border-t border-outline-variant/20">
                <button 
                  onClick={() => setShowAdjustmentDialog(false)}
                  className="flex-1 h-12 bg-surface-container-high text-on-surface font-bold text-xs rounded-full cursor-pointer hover:bg-surface-container"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleAddAdjustment}
                  className="flex-1 h-12 bg-primary text-on-primary font-bold text-xs rounded-full cursor-pointer hover:bg-primary-container shadow-sm"
                >
                  Apply Adjustment
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* -------------------- RECORD PAYMENT MODAL -------------------- */}
      <AnimatePresence>
        {showPaymentModal && selectedWorkerForPayment && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div 
              className="bg-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-lg space-y-lg shadow-2xl relative border border-outline-variant/20 max-h-[90vh] overflow-y-auto"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 180 }}
            >
              {/* Header */}
              <div className="flex justify-between items-center border-b border-outline-variant/20 pb-md">
                <div>
                  <h3 className="font-headline-sm text-on-surface font-extrabold text-sm uppercase tracking-wider">Record Wage Payment</h3>
                  <p className="text-[10px] text-on-surface-variant font-semibold">For {selectedWorkerForPayment.workerName} • Net: {settings?.currency || '$'}{selectedWorkerForPayment.finalWage}</p>
                </div>
                <button 
                  onClick={() => setShowPaymentModal(false)}
                  className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center hover:bg-surface-container-high transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-on-surface-variant">close</span>
                </button>
              </div>

              {/* Body */}
              <div className="space-y-md text-xs font-semibold">
                
                {/* Outstanding Outflow Alert banner */}
                <div className="p-sm bg-primary-fixed/10 border border-primary/10 rounded-xl text-[11px] flex justify-between font-bold">
                  <span className="text-on-surface-variant">Outstanding balance:</span>
                  <span className="text-primary">{settings?.currency || '$'}{(selectedWorkerForPayment.finalWage - selectedWorkerForPayment.paidAmount).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                </div>

                {/* Payment Amount */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Payment Amount ({settings?.currency || '$'})</p>
                  <input
                    type="number"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-surface-container border border-outline rounded-xl px-4 py-2.5 outline-none focus:border-primary text-on-surface text-xs font-semibold"
                  />
                </div>

                {/* Payment Method */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Payment Method</p>
                  <select
                    value={paymentMethod}
                    onChange={(e: any) => setPaymentMethod(e.target.value)}
                    className="w-full bg-surface-container border border-outline rounded-xl px-4 py-2.5 outline-none focus:border-primary text-on-surface text-xs font-semibold cursor-pointer"
                  >
                    <option value="Bank Transfer">Bank Transfer / Direct Deposit</option>
                    <option value="Cash">Cash Handout</option>
                    <option value="UPI">UPI Instant Payment</option>
                    <option value="Cheque">Bank Cheque</option>
                    <option value="Other">Other Mode</option>
                  </select>
                </div>

                {/* Payment Date */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Payment Date</p>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full bg-surface-container border border-outline rounded-xl px-4 py-2.5 outline-none focus:border-primary text-on-surface text-xs font-semibold cursor-pointer"
                  />
                </div>

                {/* Reference Number */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Reference Number (Optional)</p>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="e.g., TXN12839210"
                    className="w-full bg-surface-container border border-outline rounded-xl px-4 py-2.5 outline-none focus:border-primary text-on-surface text-xs font-semibold"
                  />
                </div>

                {/* Remarks */}
                <div className="space-y-xs">
                  <p className="text-[10px] text-on-surface-variant uppercase font-bold tracking-tight">Remarks (Optional)</p>
                  <input
                    type="text"
                    value={paymentRemarks}
                    onChange={(e) => setPaymentRemarks(e.target.value)}
                    placeholder="e.g., Paid full final settlement"
                    className="w-full bg-surface-container border border-outline rounded-xl px-4 py-2.5 outline-none focus:border-primary text-on-surface text-xs font-semibold"
                  />
                </div>

              </div>

              {/* Action Footer */}
              <div className="flex gap-md pt-md border-t border-outline-variant/20">
                <button 
                  onClick={() => setShowPaymentModal(false)}
                  disabled={isProcessingPayment}
                  className="flex-1 h-12 bg-surface-container-high text-on-surface font-bold text-xs rounded-full cursor-pointer hover:bg-surface-container"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleRecordPayment}
                  disabled={isProcessingPayment}
                  className="flex-1 h-12 bg-primary text-on-primary font-bold text-xs rounded-full cursor-pointer hover:bg-primary-container flex items-center justify-center gap-1 shadow-sm"
                >
                  {isProcessingPayment ? (
                    <>
                      <span className="material-symbols-outlined animate-spin text-[16px]">progress_activity</span>
                      <span>Recording...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[16px]">check_circle</span>
                      <span>Record Payout</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </motion.div>
  );
}
