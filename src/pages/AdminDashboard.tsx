import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Worker, Attendance, LiveActivity, LeaveRequest, WageSettings } from '../types';
import { workerService, attendanceService, requestService, notificationService } from '../services/supabase';
import { wageService } from '../services/wageService';
import { useAuth } from '../providers/AuthProvider';
import NotificationCenter from '../components/NotificationCenter';
import ExportEmployeeRecordsButton from '../components/ExportEmployeeRecordsButton';
import { computeEmployeeAttendanceStatus, isAfterAttendanceCutoff } from '../utils/attendanceStatus';
import {
  subscriptionService,
  SubscriptionDetails,
  SubscriptionPayment,
  WisePaymentRecord,
} from '../services/subscriptionService';
import { geofenceService } from '../services/geofenceService';
import WeeklyWorkingHoursChart from '../components/WeeklyWorkingHoursChart';

interface AdminDashboardProps {
  userDetails: any;
  onNavigate: (route: string) => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

const getLocalDateString = (d: Date = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function getDurationText(checkInStr: string, checkOutStr?: string): string {
  if (!checkInStr) return 'Not Started';
  const end = checkOutStr ? checkOutStr : new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  
  try {
    const parseTime = (timeStr: string) => {
      const [time, modifier] = timeStr.split(' ');
      let [hours, minutes] = time.split(':').map(Number);
      if (modifier === 'PM' && hours < 12) hours += 12;
      if (modifier === 'AM' && hours === 12) hours = 0;
      return { hours, minutes };
    };

    const t1 = parseTime(checkInStr);
    const t2 = parseTime(end);

    let diffMins = (t2.hours * 60 + t2.minutes) - (t1.hours * 60 + t1.minutes);
    if (diffMins < 0) diffMins += 24 * 60;
    
    const h = Math.floor(diffMins / 60);
    const m = diffMins % 60;
    return `${h}h ${m}m`;
  } catch (e) {
    return '—';
  }
}

function parseDurationToHours(durationText: string): number {
  if (!durationText || durationText === 'Not Started' || durationText === '—') return 0;
  const match = durationText.match(/(\d+)\s*h\s*(\d+)\s*m/i) || durationText.match(/(\d+)\s*h/i);
  if (match) {
    const hours = parseInt(match[1], 10) || 0;
    const minutes = match[2] ? parseInt(match[2], 10) : 0;
    return hours + (minutes / 60);
  }
  return 0;
}

export default function AdminDashboard({ 
  userDetails, 
  onNavigate, 
  activeTab,
  setActiveTab
}: AdminDashboardProps) {
  const { businessCode, user } = useAuth();
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [todayAttendance, setTodayAttendance] = useState<Attendance[]>([]);
  const [pendingCorrectionsCount, setPendingCorrectionsCount] = useState(0);
  const [pendingExceptionsCount, setPendingExceptionsCount] = useState(0);
  const [pendingLeavesCount, setPendingLeavesCount] = useState(0);
  const [pendingLeavesList, setPendingLeavesList] = useState<LeaveRequest[]>([]);
  const [showLeaveReviewModal, setShowLeaveReviewModal] = useState(false);
  const [liveActivities, setLiveActivities] = useState<LiveActivity[]>([]);
  const [wageSettings, setWageSettings] = useState<WageSettings | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // FAB Speed Dial state
  const [showFabMenu, setShowFabMenu] = useState(false);

  // Quick Communication Modals
  const [showIndNotifyModal, setShowIndNotifyModal] = useState(false);
  const [showBcastNotifyModal, setShowBcastNotifyModal] = useState(false);
  const [notifyWorkerId, setNotifyWorkerId] = useState('');
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');
  const [isSendingNotif, setIsSendingNotif] = useState(false);

  // Subscription state (USD $19.99/month + 7-day trial + Wise Payment Link)
  const [subscription, setSubscription] = useState<SubscriptionDetails | null>(null);
  const [subscriptionPayments, setSubscriptionPayments] = useState<SubscriptionPayment[]>([]);
  const [wisePaymentRecords, setWisePaymentRecords] = useState<WisePaymentRecord[]>([]);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // Greeting helper
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good Morning';
    if (hour < 17) return 'Good Afternoon';
    return 'Good Evening';
  };

  // Format date and day
  const formattedDate = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long' });
  const formattedDay = new Date().toLocaleDateString('en-US', { weekday: 'long' });

  const fetchData = async (silent = false, background = false) => {
    if (!businessCode) return;
    try {
      if (!silent) setIsLoading(true);
      else if (!background) setIsRefreshing(true);
      
      const workersList = await workerService.getByBusiness(businessCode);
      setWorkers(workersList);
      
      const todayDate = getLocalDateString();
      const attendanceList = await attendanceService.getBusinessAttendanceForDate(businessCode, todayDate);
      setTodayAttendance(attendanceList);

      // Fetch actual correction requests strictly for this business
      const allCorrections = await requestService.getCorrections(businessCode);
      const workerIds = new Set(workersList.map(w => w.id));
      const pendingCount = allCorrections.filter(c => c.status === 'Pending' && workerIds.has(c.workerId)).length;
      setPendingCorrectionsCount(pendingCount);

      // Fetch actual leave requests strictly for this business
      const allLeaves = await requestService.getLeaveRequests(businessCode);
      const pendingLeaves = allLeaves.filter(l => l.status === 'Pending' && workerIds.has(l.workerId));
      setPendingLeavesCount(pendingLeaves.length);
      setPendingLeavesList(pendingLeaves);

      // Fetch live activities
      const activities = await notificationService.getLiveActivities(businessCode);
      setLiveActivities(activities);

      // Fetch wage settings
      const settings = await wageService.getSettings(businessCode);
      setWageSettings(settings);

      // Fetch geofencing exceptions
      try {
        const exceptions = await geofenceService.getExceptions(businessCode);
        setPendingExceptionsCount(exceptions.filter(e => e.status === 'PENDING').length);
      } catch (e) {
        // non-blocking
      }

      // Fetch USD subscription status & Wise payment history
      const subBundle = await subscriptionService.getSubscriptionBundle(businessCode);
      setSubscription(subBundle.subscription);
      setSubscriptionPayments(subBundle.payments || []);
      setWisePaymentRecords(subBundle.wisePaymentRecords || []);
    } catch (err) {
      console.error('Error fetching admin dashboard data:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => {
      fetchData(true, true);
    }, 5000);
    return () => clearInterval(interval);
  }, [businessCode]);

  // Live Summary Stats Calculation
  const activeWorkers = workers.filter(w => w.status !== 'Archived' && w.status !== 'Deactivated' && w.status !== 'Suspended');
  const todayStr = getLocalDateString();

  // Working: checkIn exists and no checkOut yet
  const workingCount = todayAttendance.filter(a => a.checkIn && !a.checkOut).length;
  // Finished: checkIn exists and checkOut exists
  const finishedCount = todayAttendance.filter(a => a.checkIn && a.checkOut).length;

  // On Leave: workers with approved leave covering today
  const onLeaveCount = pendingLeavesList.filter(l => 
    l.status === 'Approved' && todayStr >= l.startDate && todayStr <= l.endDate
  ).length;

  // Not Checked In: active workers who are not working, finished, or on leave
  const notCheckedInCount = Math.max(0, activeWorkers.length - (workingCount + finishedCount + onLeaveCount));

  // Today's Estimated Payroll calculation
  const calculateTodayPayroll = () => {
    const currencySymbol = wageSettings?.currency || '₹';
    let totalEstimated = 0;
    let employeesIncluded = 0;

    activeWorkers.forEach(worker => {
      const workerAttendance = todayAttendance.find(a => a.workerId === worker.id);
      const isOnLeave = pendingLeavesList.some(l => 
        l.workerId === worker.id && 
        l.status === 'Approved' && 
        todayStr >= l.startDate && 
        todayStr <= l.endDate
      );

      if (workerAttendance && workerAttendance.checkIn) {
        employeesIncluded++;
        const salary = worker.salaryAmount || 0;
        if (worker.paymentType === 'Daily') {
          totalEstimated += salary;
        } else if (worker.paymentType === 'Hourly') {
          const hours = parseDurationToHours(getDurationText(workerAttendance.checkIn, workerAttendance.checkOut));
          totalEstimated += (hours > 0 ? hours : 8) * salary;
        } else {
          // Monthly - default 26 working days
          totalEstimated += (salary / 26);
        }
      } else if (isOnLeave && wageSettings?.approvedLeavePaid) {
        employeesIncluded++;
        const salary = worker.salaryAmount || 0;
        if (worker.paymentType === 'Daily') {
          totalEstimated += salary;
        } else if (worker.paymentType === 'Hourly') {
          totalEstimated += 8 * salary;
        } else {
          totalEstimated += (salary / 26);
        }
      }
    });

    return {
      formattedAmount: `${currencySymbol} ${totalEstimated.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      employeesIncluded
    };
  };

  const todayPayrollInfo = calculateTodayPayroll();

  // Send Individual Notification Handler
  const handleSendIndividual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyWorkerId || !notifyTitle.trim() || !notifyMessage.trim() || !businessCode) return;
    setIsSendingNotif(true);
    try {
      const targetWorker = workers.find(w => w.id === notifyWorkerId);
      await notificationService.sendNotificationToWorker({
        businessCode,
        workerId: notifyWorkerId,
        workerName: targetWorker?.fullName || 'Employee',
        title: notifyTitle.trim(),
        message: notifyMessage.trim(),
        createdBy: userDetails?.ownerName || userDetails?.name || 'Business Owner'
      });
      showToast(`Notification sent to ${targetWorker?.fullName || 'employee'}!`);
      setShowIndNotifyModal(false);
      setNotifyTitle('');
      setNotifyMessage('');
      fetchData(true, true);
    } catch (err) {
      console.error('Failed to send notification:', err);
      showToast('Failed to deliver notification.');
    } finally {
      setIsSendingNotif(false);
    }
  };

  // Send Broadcast Notification Handler
  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyTitle.trim() || !notifyMessage.trim() || !businessCode) return;
    setIsSendingNotif(true);
    try {
      await notificationService.sendBroadcastNotification({
        businessCode,
        activeWorkers: activeWorkers.map(w => ({ id: w.id, fullName: w.fullName })),
        title: notifyTitle.trim(),
        message: notifyMessage.trim(),
        createdBy: userDetails?.ownerName || userDetails?.name || 'Business Owner'
      });
      showToast(`Broadcast announcement sent to all ${activeWorkers.length} active employees!`);
      setShowBcastNotifyModal(false);
      setNotifyTitle('');
      setNotifyMessage('');
      fetchData(true, true);
    } catch (err) {
      console.error('Failed to send broadcast:', err);
      showToast('Failed to send broadcast announcement.');
    } finally {
      setIsSendingNotif(false);
    }
  };

  // Live Roll Call Filtered Workers
  const filteredRollCall = activeWorkers.filter(w => 
    w.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    w.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="bg-background text-on-background min-h-screen pb-32 select-none relative">
      
      {/* Top App Bar */}
      <header className="fixed top-0 left-0 right-0 h-16 bg-surface z-40 px-margin-mobile flex items-center justify-between shadow-xs border-b border-outline-variant/10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-black text-sm">
            {(userDetails?.businessName || 'B').charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="font-title-md font-extrabold text-on-surface text-sm leading-tight">
              {userDetails?.businessName || 'Business & Wages'}
            </h1>
            <p className="text-[10px] text-on-surface-variant font-bold tracking-wide">
              {businessCode ? `Code: ${businessCode}` : 'Owner Portal'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Notification Center Bell & Dropdown */}
          <NotificationCenter
            userId={userDetails?.id || userDetails?.workerId || 'owner'}
            role="owner"
            userRole="owner"
            businessCode={businessCode}
          />

          {/* Manual Sync Button */}
          <button 
            type="button"
            onClick={() => fetchData(true)}
            disabled={isRefreshing}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-surface-container transition-all cursor-pointer text-on-surface-variant"
            title="Refresh Live Data"
          >
            <span className={`material-symbols-outlined text-xl ${isRefreshing ? 'animate-spin text-primary' : ''}`}>
              refresh
            </span>
          </button>
        </div>
      </header>

      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 text-xs font-bold border border-outline-variant/20">
          <span className="material-symbols-outlined text-emerald-400 text-base">check_circle</span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Content Area */}
      <main className="pt-20 px-margin-mobile max-w-screen-md mx-auto space-y-6">

        {/* 1. Welcome Section */}
        <div className="bg-gradient-to-br from-surface-container to-surface-container-low p-5 rounded-3xl border border-outline-variant/20 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-primary">
              <span className="material-symbols-outlined text-base">wb_sunny</span>
              <span>{getGreeting()}, {userDetails?.ownerName || userDetails?.name || 'Owner'}</span>
            </div>
            <h2 className="font-headline-sm text-headline-sm font-extrabold text-on-surface mt-1">
              {formattedDay}, {formattedDate}
            </h2>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            {businessCode && (
              <ExportEmployeeRecordsButton businessCode={businessCode} />
            )}
            <div className="bg-surface/80 backdrop-blur-xs px-3.5 py-1.5 rounded-2xl border border-outline-variant/15 text-right">
              <p className="text-[10px] font-bold text-on-surface-variant uppercase tracking-wider">Active Business</p>
              <p className="text-xs font-black text-on-surface">{userDetails?.businessName || 'Business & Wages'}</p>
            </div>
          </div>
        </div>

        {/* 2. Quick Action Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <button
            onClick={() => onNavigate('add_worker')}
            className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/20 shadow-2xs hover:border-primary/40 hover:shadow-xs transition-all text-left group cursor-pointer flex flex-col justify-between h-28"
          >
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
              <span className="material-symbols-outlined text-lg">person_add</span>
            </div>
            <div>
              <p className="font-title-sm font-extrabold text-on-surface text-xs group-hover:text-primary transition-colors">Add Employee</p>
              <p className="text-[10px] text-on-surface-variant font-medium mt-0.5">Register new team member</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate('communications')}
            className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/20 shadow-2xs hover:border-primary/40 hover:shadow-xs transition-all text-left group cursor-pointer flex flex-col justify-between h-28"
          >
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
              <span className="material-symbols-outlined text-lg">campaign</span>
            </div>
            <div>
              <p className="font-title-sm font-extrabold text-on-surface text-xs group-hover:text-primary transition-colors">Communications</p>
              <p className="text-[10px] text-on-surface-variant font-medium mt-0.5">Notifications & announcements</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate('attendance')}
            className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/20 shadow-2xs hover:border-primary/40 hover:shadow-xs transition-all text-left group cursor-pointer flex flex-col justify-between h-28"
          >
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
              <span className="material-symbols-outlined text-lg">calendar_month</span>
            </div>
            <div>
              <p className="font-title-sm font-extrabold text-on-surface text-xs group-hover:text-primary transition-colors">Attendance</p>
              <p className="text-[10px] text-on-surface-variant font-medium mt-0.5">View & verify punch logs</p>
            </div>
          </button>

          <button
            onClick={() => onNavigate('payments')}
            className="bg-surface-container-lowest p-4 rounded-2xl border border-outline-variant/20 shadow-2xs hover:border-primary/40 hover:shadow-xs transition-all text-left group cursor-pointer flex flex-col justify-between h-28"
          >
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
              <span className="material-symbols-outlined text-lg">payments</span>
            </div>
            <div>
              <p className="font-title-sm font-extrabold text-on-surface text-xs group-hover:text-primary transition-colors">Payroll</p>
              <p className="text-[10px] text-on-surface-variant font-medium mt-0.5">Calculate & disburse wages</p>
            </div>
          </button>
        </div>

        {/* Software Subscription Section (USD Only — $19.99/month) */}
        <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-xs space-y-4" id="owner_subscription_card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-xl">loyalty</span>
              </div>
              <div>
                <h3 className="font-title-md font-extrabold text-on-surface text-sm">Software Subscription (USD)</h3>
                <p className="text-[11px] text-on-surface-variant font-medium">
                  {subscription?.planName || 'Business & Wages Monthly'} · $19.99 USD/month
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider flex items-center gap-1 border ${
                  subscription?.status === 'active'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : subscription?.status === 'trialing'
                      ? 'bg-blue-100 text-blue-900 border-blue-200'
                      : subscription?.status === 'pending_verification'
                        ? 'bg-amber-100 text-amber-900 border-amber-200'
                        : 'bg-rose-100 text-rose-800 border-rose-200'
                }`}
                id="owner_sub_status_badge"
              >
                <span className="material-symbols-outlined text-xs">
                  {subscription?.status === 'active'
                    ? 'check_circle'
                    : subscription?.status === 'trialing'
                      ? 'verified_user'
                      : subscription?.status === 'pending_verification'
                        ? 'hourglass_top'
                        : 'payments'}
                </span>
                <span>{(subscription?.status || 'payment_required').replace('_', ' ')}</span>
              </span>

              <button
                onClick={() => onNavigate('subscription')}
                className="px-3 py-1 text-xs font-bold rounded-xl border border-outline-variant hover:bg-surface-container text-on-surface-variant transition-colors cursor-pointer"
                id="owner_manage_subscription_btn"
              >
                Manage Billing
              </button>
            </div>
          </div>

          {/* Details Row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-surface-container-low/70 p-3.5 rounded-2xl border border-outline-variant/15 text-xs">
            <div>
              <span className="text-[10px] uppercase font-bold text-on-surface-variant block">30-Day Plan</span>
              <strong className="font-mono font-black text-on-surface">$19.99 USD</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-on-surface-variant block">
                {subscription?.status === 'trialing' ? 'Trial Expiry' : 'Paid-Through Date'}
              </span>
              <strong className="text-on-surface font-mono font-bold">
                {subscription?.currentPeriodEnd
                  ? new Date(subscription.currentPeriodEnd).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
                  : subscription?.status === 'trialing' && subscription.trialEndsAt
                    ? new Date(subscription.trialEndsAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
                    : '—'}
              </strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-on-surface-variant block">Next Renewal Date</span>
              <strong className="text-on-surface font-mono font-bold">
                {subscription?.nextBillingAt
                  ? new Date(subscription.nextBillingAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
                  : 'Upon verification'}
              </strong>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-on-surface-variant block">Payment Method</span>
              <span className="text-on-surface font-semibold">Wise (Advance)</span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-on-surface-variant block">Wise Status</span>
              <strong
                className={`font-black capitalize ${
                  wisePaymentRecords[0]?.paymentStatus === 'approved'
                    ? 'text-emerald-700'
                    : wisePaymentRecords[0]?.paymentStatus === 'rejected'
                      ? 'text-rose-700'
                      : wisePaymentRecords[0]?.paymentStatus === 'pending'
                        ? 'text-amber-700'
                        : 'text-on-surface-variant'
                }`}
              >
                {wisePaymentRecords[0]?.paymentStatus === 'pending'
                  ? 'Pending Verification'
                  : wisePaymentRecords[0]?.paymentStatus || 'None'}
              </strong>
            </div>
          </div>

          {/* Clear Wise / Expiry Status Message */}
          {wisePaymentRecords[0]?.paymentStatus === 'pending' && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 font-semibold">
              Payment pending verification. Reference: <span className="font-mono">{wisePaymentRecords[0].paymentReference}</span>
            </div>
          )}
          {wisePaymentRecords[0]?.paymentStatus === 'rejected' && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-950 font-semibold">
              Payment rejected; please contact support (<span className="underline">business.wages@gmail.com</span>).
            </div>
          )}
          {(subscription?.status === 'expired' || subscription?.status === 'past_due' || subscription?.status === 'payment_required') && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-950 font-semibold">
              Subscription expired; payment required to restore access.
            </div>
          )}

          {/* Contextual Action Row */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
            <div className="text-[11px] text-on-surface-variant">
              <strong>$19.99 USD / 30 days</strong> advance payment via Wise (non-recurring). Employees never require separate subscriptions.
            </div>

            <button
              onClick={() => onNavigate('subscription')}
              className="w-full sm:w-auto px-4 py-2.5 bg-[#163300] hover:bg-[#1e4600] text-[#9fe870] rounded-xl font-black text-xs shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              id="dashboard_subscribe_now_btn"
            >
              <span className="material-symbols-outlined text-sm">account_balance_wallet</span>
              <span>
                {subscription?.status === 'pending_verification' || wisePaymentRecords[0]?.paymentStatus === 'pending'
                  ? 'Submit / View Wise Payment Reference'
                  : 'Pay with Wise ($19.99 USD)'}
              </span>
            </button>
          </div>

          {/* Subscription Payment History (Wise Payment Link + Bank Transfers) */}
          <div className="pt-3 border-t border-outline-variant/15 space-y-3" id="owner_subscription_history_section">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-sm text-primary">receipt_long</span>
                <span className="text-xs font-bold text-on-surface">Subscription Payment History (USD)</span>
                <span className="text-[10px] font-semibold text-on-surface-variant bg-surface-container px-2 py-0.5 rounded-full">
                  {wisePaymentRecords.length + subscriptionPayments.length}{' '}
                  {wisePaymentRecords.length + subscriptionPayments.length === 1 ? 'Record' : 'Records'}
                </span>
              </div>
              {wisePaymentRecords.length + subscriptionPayments.length > 2 && (
                <button
                  onClick={() => setShowAllHistory(!showAllHistory)}
                  className="text-[11px] font-bold text-primary hover:underline cursor-pointer"
                >
                  {showAllHistory ? 'Show Less' : `View All (${wisePaymentRecords.length + subscriptionPayments.length})`}
                </button>
              )}
            </div>

            {wisePaymentRecords.length === 0 && subscriptionPayments.length === 0 ? (
              <div className="text-center py-3.5 bg-surface-container-low/40 rounded-xl border border-outline-variant/15 text-xs text-on-surface-variant">
                No Wise subscription payments submitted yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-outline-variant/30 text-on-surface-variant font-bold text-[10px] uppercase tracking-wider">
                      <th className="py-2 px-2.5">Date</th>
                      <th className="py-2 px-2.5">Amount</th>
                      <th className="py-2 px-2.5">Status</th>
                      <th className="py-2 px-2.5">Wise Reference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/15">
                    {(showAllHistory
                      ? [
                          ...wisePaymentRecords.map((w) => ({
                            id: w.id,
                            date: w.createdAt,
                            status: w.paymentStatus,
                            ref: w.customerSubmittedReference
                              ? `${w.paymentReference} (${w.customerSubmittedReference})`
                              : w.paymentReference,
                          })),
                          ...subscriptionPayments.map((p) => ({
                            id: p.id,
                            date: p.submittedAt,
                            status: p.status,
                            ref: p.paymentReference,
                          })),
                        ]
                      : [
                          ...wisePaymentRecords.map((w) => ({
                            id: w.id,
                            date: w.createdAt,
                            status: w.paymentStatus,
                            ref: w.customerSubmittedReference
                              ? `${w.paymentReference} (${w.customerSubmittedReference})`
                              : w.paymentReference,
                          })),
                          ...subscriptionPayments.map((p) => ({
                            id: p.id,
                            date: p.submittedAt,
                            status: p.status,
                            ref: p.paymentReference,
                          })),
                        ].slice(0, 3)
                    ).map((item) => (
                      <tr key={item.id} className="hover:bg-surface-container-low/50 transition-colors">
                        <td className="py-2.5 px-2.5 font-medium text-on-surface whitespace-nowrap">
                          {new Date(item.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                        </td>
                        <td className="py-2.5 px-2.5 font-mono font-bold text-on-surface whitespace-nowrap">
                          $19.99 USD
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            item.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : item.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-900'
                          }`}>
                            {item.status === 'pending' ? 'Pending Verification' : item.status.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-[10px] text-primary truncate max-w-[200px]">
                          {item.ref}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pt-1 flex items-center justify-between text-[11px] text-on-surface-variant">
              <span>Pay with Wise or submit your payment reference:</span>
              <button
                onClick={() => onNavigate('subscription')}
                className="font-bold text-primary hover:underline flex items-center gap-0.5 cursor-pointer"
                id="link_full_subscription_page"
              >
                <span>Manage Subscription &amp; Wise Billing</span>
                <span className="material-symbols-outlined text-xs">arrow_forward</span>
              </button>
            </div>
          </div>
        </div>

        {/* Visually & Financially Separate On-Demand Professional Services Card */}
        <div className="bg-gradient-to-br from-indigo-50/80 to-surface-container-lowest p-5 rounded-3xl border border-indigo-200/70 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4" id="owner_ondemand_services_card">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-xl">work</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-title-md font-extrabold text-on-surface text-sm">On-Demand Professional Services</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-indigo-100 text-indigo-800 border border-indigo-200">
                  Separate Billing
                </span>
              </div>
              <p className="text-[11px] text-on-surface-variant mt-0.5 leading-relaxed">
                Request custom-quoted website development, digital marketing, local SEO, back-office support, data entry, inventory, or invoice processing. Quotations and service invoices are completely separate from your software subscription.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('services')}
            className="shrink-0 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-extrabold text-xs shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            id="owner_open_services_btn"
          >
            <span className="material-symbols-outlined text-sm">request_quote</span>
            <span>Open Services &amp; Quotes</span>
          </button>
        </div>

        {/* 3. Today Summary */}
        <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-xs space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-title-md font-extrabold text-on-surface text-sm">Today Summary</h3>
            <span className="text-[10px] font-bold text-on-surface-variant bg-surface-container px-2.5 py-1 rounded-full border border-outline-variant/15">
              {activeWorkers.length} Total Active Employees
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2 pt-1">
            <div className="bg-emerald-50/60 p-3 rounded-2xl border border-emerald-200/50 text-center">
              <p className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">Working</p>
              <p className="font-headline-md font-black text-emerald-900 text-lg md:text-2xl mt-1">{workingCount}</p>
            </div>

            <div className="bg-blue-50/60 p-3 rounded-2xl border border-blue-200/50 text-center">
              <p className="text-[10px] font-bold text-blue-800 uppercase tracking-wider">Completed</p>
              <p className="font-headline-md font-black text-blue-900 text-lg md:text-2xl mt-1">{finishedCount}</p>
            </div>

            <div className="bg-purple-50/60 p-3 rounded-2xl border border-purple-200/50 text-center">
              <p className="text-[10px] font-bold text-purple-800 uppercase tracking-wider">On Leave</p>
              <p className="font-headline-md font-black text-purple-900 text-lg md:text-2xl mt-1">{onLeaveCount}</p>
            </div>

            {isAfterAttendanceCutoff(todayStr) ? (
              <div className="bg-rose-50/60 p-3 rounded-2xl border border-rose-200/50 text-center">
                <p className="text-[10px] font-bold text-rose-800 uppercase tracking-wider">Absent</p>
                <p className="font-headline-md font-black text-rose-900 text-lg md:text-2xl mt-1">{notCheckedInCount}</p>
              </div>
            ) : (
              <div className="bg-amber-50/60 p-3 rounded-2xl border border-amber-200/50 text-center">
                <p className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">Not Checked In</p>
                <p className="font-headline-md font-black text-amber-900 text-lg md:text-2xl mt-1">{notCheckedInCount}</p>
              </div>
            )}
          </div>
        </div>

        {/* 4. Today's Estimated Payroll Card */}
        <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-extrabold text-primary">
              <span className="material-symbols-outlined text-base">account_balance_wallet</span>
              <span>Today's Estimated Payroll</span>
            </div>
            <p className="font-headline-md text-headline-md font-black text-on-surface tracking-tight text-2xl md:text-3xl">
              {todayPayrollInfo.formattedAmount}
            </p>
            <p className="text-xs text-on-surface-variant font-medium">
              Employees Included: <strong className="text-on-surface">{todayPayrollInfo.employeesIncluded} employees</strong>
            </p>
            <p className="text-[11px] text-on-surface-variant/70 italic">Calculated using today's attendance.</p>
          </div>

          <button
            onClick={() => onNavigate('payments')}
            className="w-full md:w-auto px-5 py-3 bg-primary/10 text-primary hover:bg-primary hover:text-on-primary rounded-2xl font-bold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer border border-primary/20"
          >
            <span>View Payroll</span>
            <span className="material-symbols-outlined text-base">arrow_forward</span>
          </button>
        </div>

        {/* Weekly Working Hours Visual Summary (Recharts) */}
        {businessCode && (
          <WeeklyWorkingHoursChart
            businessCode={businessCode}
            onWorkerClick={() => onNavigate('attendance')}
          />
        )}

        {/* 5. Live Roll Call */}
        <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <div>
              <h3 className="font-title-md font-extrabold text-on-surface text-sm">Live Roll Call</h3>
              <p className="text-[11px] text-on-surface-variant font-medium">Real-time attendance & working status roster.</p>
            </div>

            {/* Search Filter */}
            <div className="relative w-full sm:w-48">
              <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant text-base">search</span>
              <input 
                type="text"
                placeholder="Search employee..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-surface border border-outline-variant/30 rounded-xl pl-8 pr-3 py-1.5 text-xs text-on-surface focus:outline-none focus:border-primary font-medium"
              />
            </div>
          </div>

          <div className="divide-y divide-outline-variant/10 max-h-[320px] overflow-y-auto">
            {isLoading ? (
              <div className="py-8 text-center text-xs text-on-surface-variant">Loading roll call...</div>
            ) : filteredRollCall.length === 0 ? (
              <div className="py-8 text-center text-xs text-on-surface-variant">No employees match search filter.</div>
            ) : (
              filteredRollCall.map(worker => {
                const att = todayAttendance.find(a => a.workerId === worker.id);
                const statusInfo = computeEmployeeAttendanceStatus(worker.id, todayStr, todayAttendance, pendingLeavesList);
                const statusLabel = statusInfo.status;
                const statusClass = statusInfo.statusClass;

                return (
                  <div key={worker.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-primary/10 text-primary overflow-hidden flex items-center justify-center font-bold text-xs flex-shrink-0 border border-primary/20">
                        {worker.avatarUrl ? (
                          <img src={worker.avatarUrl} alt={worker.fullName} className="w-full h-full object-cover" />
                        ) : (
                          worker.fullName.trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-on-surface truncate">{worker.fullName}</p>
                        <p className="text-[10px] text-on-surface-variant font-medium">
                          {att?.checkIn ? `Checked In: ${att.checkIn}` : 'No check-in today'}
                        </p>
                      </div>
                    </div>

                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider flex-shrink-0 ${statusClass}`}>
                      {statusLabel}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* 6. Communication Card */}
        <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-xl">campaign</span>
            <div>
              <h3 className="font-title-md font-extrabold text-on-surface text-sm">Communications</h3>
              <p className="text-[11px] text-on-surface-variant font-medium">Notify employees instantly.</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              onClick={() => {
                if (activeWorkers.length > 0) {
                  setNotifyWorkerId(activeWorkers[0].id);
                }
                setShowIndNotifyModal(true);
              }}
              className="px-4 py-2.5 bg-surface-container text-primary hover:bg-primary/10 rounded-2xl font-extrabold text-xs transition-all border border-outline-variant/20 cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-base">person</span>
              <span>Notify Employee</span>
            </button>

            <button
              onClick={() => setShowBcastNotifyModal(true)}
              className="px-4 py-2.5 bg-primary text-on-primary hover:bg-primary/95 rounded-2xl font-extrabold text-xs transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
            >
              <span className="material-symbols-outlined text-base">campaign</span>
              <span>Notify Everyone</span>
            </button>
          </div>
        </div>

        {/* 7. Today's Activity */}
        <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-xs space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-title-md font-extrabold text-on-surface text-sm">Today's Activity</h3>
            <span className="text-[10px] font-bold text-on-surface-variant">Live Audit Log</span>
          </div>

          <div className="divide-y divide-outline-variant/10 max-h-[250px] overflow-y-auto">
            {liveActivities.length === 0 ? (
              <div className="py-8 text-center text-xs text-on-surface-variant font-medium">
                No activities recorded today.
              </div>
            ) : (
              liveActivities.map(act => (
                <div key={act.id} className="py-2.5 flex justify-between items-start gap-2">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-on-surface">{act.activity}</p>
                    <p className="text-[10px] text-on-surface-variant font-medium">Worker: {act.workerName}</p>
                  </div>
                  <span className="text-[10px] text-on-surface-variant font-bold flex-shrink-0">{act.time}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 8. Pending Actions */}
        <div className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/20 shadow-xs space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="font-title-md font-extrabold text-on-surface text-sm">Pending Actions</h3>
            {(pendingLeavesCount > 0 || pendingCorrectionsCount > 0 || pendingExceptionsCount > 0) && (
              <span className="bg-amber-100 text-amber-900 text-[10px] font-black px-2.5 py-0.5 rounded-full">
                {pendingLeavesCount + pendingCorrectionsCount + pendingExceptionsCount} Action Required
              </span>
            )}
          </div>

          {pendingLeavesCount === 0 && pendingCorrectionsCount === 0 && pendingExceptionsCount === 0 ? (
            <div className="py-6 text-center text-xs text-on-surface-variant font-medium space-y-1">
              <span className="material-symbols-outlined text-emerald-600 text-3xl block">check_circle</span>
              <p className="font-bold text-on-surface">All caught up!</p>
              <p className="text-[11px] text-on-surface-variant/70">No pending actions require your attention.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pendingExceptionsCount > 0 && (
                <div className="p-3.5 bg-rose-50/70 border border-rose-200/60 rounded-2xl flex justify-between items-center gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-rose-900">{pendingExceptionsCount} Geofence Exception(s) Pending Review</p>
                    <p className="text-[10px] text-rose-800 font-medium">Employees clocked in/out outside authorized workplace perimeter.</p>
                  </div>
                  <button
                    onClick={() => onNavigate('geofencing')}
                    className="px-3 py-1.5 bg-rose-800 text-white rounded-xl text-xs font-bold hover:bg-rose-900 cursor-pointer flex-shrink-0"
                  >
                    Review
                  </button>
                </div>
              )}

              {pendingLeavesCount > 0 && (
                <div className="p-3.5 bg-amber-50/70 border border-amber-200/60 rounded-2xl flex justify-between items-center gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-amber-900">{pendingLeavesCount} Leave Request(s) Pending Review</p>
                    <p className="text-[10px] text-amber-800 font-medium">Employees waiting for leave approval.</p>
                  </div>
                  <button
                    onClick={() => setShowLeaveReviewModal(true)}
                    className="px-3 py-1.5 bg-amber-800 text-white rounded-xl text-xs font-bold hover:bg-amber-900 cursor-pointer flex-shrink-0"
                  >
                    Review
                  </button>
                </div>
              )}

              {pendingCorrectionsCount > 0 && (
                <div className="p-3.5 bg-blue-50/70 border border-blue-200/60 rounded-2xl flex justify-between items-center gap-3">
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-blue-900">{pendingCorrectionsCount} Attendance Correction(s) Pending</p>
                    <p className="text-[10px] text-blue-800 font-medium">Punch-in/out adjustments pending owner decision.</p>
                  </div>
                  <button
                    onClick={() => onNavigate('admin_corrections')}
                    className="px-3 py-1.5 bg-blue-800 text-white rounded-xl text-xs font-bold hover:bg-blue-900 cursor-pointer flex-shrink-0"
                  >
                    Review
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

      </main>

      {/* Floating Action Button (FAB) with Speed Dial */}
      <div className="fixed bottom-24 right-6 z-40 flex flex-col items-end gap-2">
        {showFabMenu && (
          <motion.div 
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="bg-surface p-2 rounded-2xl shadow-xl border border-outline-variant/30 flex flex-col gap-1.5 min-w-[180px]"
          >
            <button
              onClick={() => { setShowFabMenu(false); onNavigate('add_worker'); }}
              className="px-3 py-2 text-left text-xs font-bold text-on-surface hover:bg-surface-container rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-primary text-base">person_add</span>
              <span>Add Employee</span>
            </button>

            <button
              onClick={() => { setShowFabMenu(false); onNavigate('attendance'); }}
              className="px-3 py-2 text-left text-xs font-bold text-on-surface hover:bg-surface-container rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-primary text-base">calendar_month</span>
              <span>Record Attendance</span>
            </button>

            <button
              onClick={() => { setShowFabMenu(false); onNavigate('payments'); }}
              className="px-3 py-2 text-left text-xs font-bold text-on-surface hover:bg-surface-container rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-primary text-base">payments</span>
              <span>Payroll</span>
            </button>

            <button
              onClick={() => { setShowFabMenu(false); onNavigate('communications'); }}
              className="px-3 py-2 text-left text-xs font-bold text-on-surface hover:bg-surface-container rounded-xl flex items-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-primary text-base">campaign</span>
              <span>Notify Employees</span>
            </button>

            <button
              onClick={() => { setShowFabMenu(false); onNavigate('geofencing'); }}
              className="px-3 py-2 text-left text-xs font-bold text-on-surface hover:bg-surface-container rounded-xl flex items-center gap-2 cursor-pointer border-t border-outline-variant/15 pt-2"
            >
              <span className="material-symbols-outlined text-primary text-base">location_on</span>
              <span>Geofencing &amp; Locations</span>
            </button>
          </motion.div>
        )}

        <button
          onClick={() => setShowFabMenu(!showFabMenu)}
          className="w-14 h-14 bg-primary text-on-primary rounded-full shadow-xl flex items-center justify-center hover:scale-105 active:scale-95 transition-all cursor-pointer font-bold"
          title="Quick Actions"
        >
          <span className="material-symbols-outlined text-2xl">{showFabMenu ? 'close' : 'add'}</span>
        </button>
      </div>

      {/* Individual Notification Modal */}
      {showIndNotifyModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface p-6 rounded-3xl border border-outline-variant/30 shadow-2xl max-w-md w-full space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-title-lg font-bold text-on-surface text-base">Notify Employee</h3>
              <button onClick={() => setShowIndNotifyModal(false)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <form onSubmit={handleSendIndividual} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">Employee</label>
                <select
                  value={notifyWorkerId}
                  onChange={(e) => setNotifyWorkerId(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-xl p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary font-bold"
                >
                  {activeWorkers.map(w => (
                    <option key={w.id} value={w.id}>{w.fullName} ({w.id})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">Title</label>
                <input 
                  type="text"
                  placeholder="Notification title..."
                  value={notifyTitle}
                  onChange={(e) => setNotifyTitle(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-xl p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">Message</label>
                <textarea 
                  rows={3}
                  placeholder="Message content..."
                  value={notifyMessage}
                  onChange={(e) => setNotifyMessage(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-xl p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary resize-none font-medium"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowIndNotifyModal(false)}
                  className="px-4 py-2 border border-outline rounded-full text-xs font-bold text-on-surface hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSendingNotif}
                  className="px-5 py-2 bg-primary text-on-primary rounded-full text-xs font-bold hover:bg-primary/90 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {isSendingNotif ? 'Sending...' : 'Send'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Broadcast Notification Modal */}
      {showBcastNotifyModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface p-6 rounded-3xl border border-outline-variant/30 shadow-2xl max-w-md w-full space-y-4">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2 text-primary">
                <span className="material-symbols-outlined text-2xl">campaign</span>
                <h3 className="font-title-lg font-bold text-on-surface text-base">Notify Everyone</h3>
              </div>
              <button onClick={() => setShowBcastNotifyModal(false)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <p className="text-xs text-on-surface-variant font-medium">
              Broadcast an announcement to all <strong>{activeWorkers.length} active employees</strong>.
            </p>

            <form onSubmit={handleSendBroadcast} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">Announcement Title</label>
                <input 
                  type="text"
                  placeholder="Announcement title..."
                  value={notifyTitle}
                  onChange={(e) => setNotifyTitle(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-xl p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">Announcement Message</label>
                <textarea 
                  rows={3}
                  placeholder="Type broadcast announcement message..."
                  value={notifyMessage}
                  onChange={(e) => setNotifyMessage(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-xl p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary resize-none font-medium"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBcastNotifyModal(false)}
                  className="px-4 py-2 border border-outline rounded-full text-xs font-bold text-on-surface hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSendingNotif}
                  className="px-5 py-2 bg-primary text-on-primary rounded-full text-xs font-bold hover:bg-primary/90 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {isSendingNotif ? 'Sending...' : 'Send Broadcast'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Leave Review Modal */}
      {showLeaveReviewModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface p-6 rounded-3xl border border-outline-variant/30 shadow-2xl max-w-lg w-full space-y-4 max-h-[80vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-title-lg font-bold text-on-surface text-base">Review Pending Leave Requests</h3>
              <button onClick={() => setShowLeaveReviewModal(false)} className="text-on-surface-variant hover:text-on-surface">
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <div className="space-y-3 divide-y divide-outline-variant/10">
              {pendingLeavesList.map(leave => (
                <div key={leave.id} className="pt-3 first:pt-0 space-y-2">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-xs font-black text-on-surface">{leave.workerName}</p>
                      <p className="text-[11px] text-on-surface-variant font-medium">Type: {leave.type}</p>
                      <p className="text-[11px] text-on-surface-variant font-medium">Dates: {leave.startDate} to {leave.endDate}</p>
                      <p className="text-[11px] text-on-surface-variant italic mt-1">"{leave.reason}"</p>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      onClick={async () => {
                        await requestService.updateLeaveStatus(leave.id, 'Rejected');
                        showToast(`Leave request rejected.`);
                        fetchData(true, true);
                      }}
                      className="px-3 py-1 bg-rose-100 text-rose-800 rounded-lg text-xs font-bold hover:bg-rose-200 cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      onClick={async () => {
                        await requestService.updateLeaveStatus(leave.id, 'Approved');
                        showToast(`Leave request approved.`);
                        fetchData(true, true);
                      }}
                      className="px-3 py-1 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                    >
                      Approve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
