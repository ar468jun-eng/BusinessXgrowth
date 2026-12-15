import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'motion/react';
import { Attendance, AppNotification, Workplace, GeofenceSettings } from '../types';
import { attendanceService, notificationService, requestService, supabase } from '../services/supabase';
import { wageService } from '../services/wageService';
import { geofenceService } from '../services/geofenceService';
import { useAuth } from '../providers/AuthProvider';
import NotificationCenter from '../components/NotificationCenter';
import { isAfterAttendanceCutoff } from '../utils/attendanceStatus';
import { formatDistance } from '../utils/geoUtils';

interface WorkerDashboardProps {
  userDetails: any;
  onNavigate: (route: string) => void;
  onLogout: () => void;
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

const getLocalDateString = (d: Date = new Date()) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function calculateElapsedSeconds(checkInStr: string, dateStr: string): number {
  try {
    const [time, modifier] = checkInStr.split(' ');
    let [hours, minutes] = time.split(':').map(Number);
    if (modifier === 'PM' && hours < 12) {
      hours += 12;
    }
    if (modifier === 'AM' && hours === 12) {
      hours = 0;
    }
    const [year, month, day] = dateStr.split('-').map(Number);
    const checkInDate = new Date(year, month - 1, day, hours, minutes, 0, 0);
    const diffMs = Date.now() - checkInDate.getTime();
    return diffMs > 0 ? Math.floor(diffMs / 1000) : 0;
  } catch (e) {
    console.error('Failed to parse checkIn time:', e);
    return 0;
  }
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const hrs = Math.floor(mins / 60);
  const m = mins % 60;
  return `${hrs}h ${m}m`;
}

function formatTotalDuration(durationStr: string): string {
  if (!durationStr) return '0h 0m';
  if (durationStr.includes('h') && durationStr.includes('m')) {
    return durationStr;
  }
  if (durationStr.includes(':')) {
    const parts = durationStr.replace('h', '').split(':');
    const h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1], 10) || 0;
    return `${h}h ${m}`;
  }
  if (durationStr.endsWith('h')) {
    const h = parseInt(durationStr.replace('h', ''), 10) || 0;
    return `${h}h 0m`;
  }
  return durationStr;
}

export default function WorkerDashboard({ 
  userDetails, 
  onNavigate, 
  onLogout,
  activeTab,
  setActiveTab
}: WorkerDashboardProps) {
  const { businessCode: authBusinessCode } = useAuth();
  const businessCode = authBusinessCode || userDetails?.businessCode || '';

  const [isPunchedIn, setIsPunchedIn] = useState(false);
  const [isPunchedOut, setIsPunchedOut] = useState(false);
  const [isAutoCheckedOut, setIsAutoCheckedOut] = useState(false);
  const [showSuccessScreen, setShowSuccessScreen] = useState(false);
  const [punchTime, setPunchTime] = useState<string | null>(null);
  const [punchOutTime, setPunchOutTime] = useState<string | null>(null);
  const [todayHours, setTodayHours] = useState('0h 0m');
  const [secondsActive, setSecondsActive] = useState(0);
  const [currentTime, setCurrentTime] = useState('');
  const [currentDate, setCurrentDate] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [attendanceHistory, setAttendanceHistory] = useState<Attendance[]>([]);

  // Real-Time Estimated Pay state
  const [estimatedPay, setEstimatedPay] = useState<number>(0);
  const [currencySymbol, setCurrencySymbol] = useState<string>('₹');

  // Employee Notifications State
  const [dashboardNotifications, setDashboardNotifications] = useState<AppNotification[]>([]);
  const [dashboardUnreadCount, setDashboardUnreadCount] = useState<number>(0);
  const [selectedNotif, setSelectedNotif] = useState<AppNotification | null>(null);

  const activeWorkerId = userDetails?.id || userDetails?.workerId || '';

  // Geofencing & Work Locations State
  const [geofenceSettings, setGeofenceSettings] = useState<GeofenceSettings | null>(null);
  const [availableWorkplaces, setAvailableWorkplaces] = useState<Workplace[]>([]);
  const [selectedWorkplaceId, setSelectedWorkplaceId] = useState<string>('');
  const [isFieldDuty, setIsFieldDuty] = useState(false);
  const [clientVisitPurpose, setClientVisitPurpose] = useState('');
  const [locationCheckingStatus, setLocationCheckingStatus] = useState<string | null>(null);
  const [locationAlertModal, setLocationAlertModal] = useState<{
    title: string;
    message: string;
    type: 'ERROR' | 'WARNING' | 'INFO';
    confirmLabel?: string;
    onConfirm?: () => void;
  } | null>(null);

  // Load geofence settings & workplaces
  useEffect(() => {
    const loadGeofenceData = async () => {
      if (!businessCode) return;
      try {
        const [settings, workplaces, assignments] = await Promise.all([
          geofenceService.getSettings(businessCode),
          geofenceService.getWorkplaces(businessCode),
          geofenceService.getAssignments(businessCode)
        ]);
        setGeofenceSettings(settings);

        const activeWps = workplaces.filter(w => w.isActive);
        setAvailableWorkplaces(activeWps);

        // Check if there is an active temporary assignment for today
        const todayStr = getLocalDateString();
        const activeAssignment = assignments.find(a => 
          a.workerId === activeWorkerId &&
          a.startDate <= todayStr &&
          a.endDate >= todayStr
        );

        if (activeAssignment) {
          setSelectedWorkplaceId(activeAssignment.workplaceId);
        } else {
          // Find workplace where employee is assigned or default
          const assigned = activeWps.find(w => w.assignedWorkerIds.includes(activeWorkerId)) ||
                           activeWps.find(w => w.assignedWorkerIds.length === 0) ||
                           activeWps[0];
          if (assigned) {
            setSelectedWorkplaceId(assigned.id);
          }
        }
      } catch (err) {
        console.warn('Failed to load geofence setup on worker dashboard:', err);
      }
    };
    loadGeofenceData();
  }, [businessCode, activeWorkerId]);

  const loadDashboardNotifications = useCallback(async () => {
    if (!activeWorkerId || !businessCode) return;
    try {
      const notifs = await notificationService.getNotifications(activeWorkerId, 'worker', businessCode);
      setDashboardNotifications(notifs.slice(0, 5));
      const unread = notifs.filter(n => !n.isRead).length;
      setDashboardUnreadCount(unread);
    } catch (err) {
      console.warn('Failed to load employee notifications on dashboard:', err);
    }
  }, [activeWorkerId, businessCode]);

  useEffect(() => {
    loadDashboardNotifications();

    const unsub = notificationService.subscribe(loadDashboardNotifications);

    // Supabase Realtime for instant notification arrival
    let channel: any = null;
    if (supabase && businessCode) {
      channel = supabase
        .channel(`public:worker_dash_notifs:${businessCode}:${activeWorkerId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications' },
          () => {
            loadDashboardNotifications();
          }
        )
        .subscribe();
    }

    const pollTimer = setInterval(loadDashboardNotifications, 5000);

    return () => {
      unsub();
      clearInterval(pollTimer);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [loadDashboardNotifications, businessCode, activeWorkerId]);

  const handleOpenNotification = async (notif: AppNotification) => {
    setSelectedNotif(notif);
    if (!notif.isRead) {
      await notificationService.markAsRead(notif.id);
      loadDashboardNotifications();
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Update live clock
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setCurrentDate(now.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }));
      setCurrentTime(now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fetch today's state on mount
  useEffect(() => {
    const fetchAttendanceData = async () => {
      const workerId = userDetails?.id || userDetails?.workerId || '';
      if (!workerId) return;
      try {
        setIsLoading(true);
        if (businessCode) {
          await attendanceService.processAutoCheckouts(businessCode);
        }

        const todayDate = getLocalDateString();
        // Fetch today's record authoritatively from Supabase
        const todayRec = await attendanceService.getTodayAttendance(workerId, todayDate);

        // Fetch recent attendance history
        const history = await attendanceService.getByWorker(workerId);
        setAttendanceHistory(history);

        if (todayRec) {
          const autoChecked = Boolean(todayRec.autoCheckedOut || todayRec.managerNotes?.includes('Auto Checked Out'));
          setIsAutoCheckedOut(autoChecked);

          if (todayRec.checkIn && !todayRec.checkOut) {
            setIsPunchedIn(true);
            setIsPunchedOut(false);
            setPunchTime(todayRec.checkIn);
            setPunchOutTime(null);
            const elapsed = calculateElapsedSeconds(todayRec.checkIn, todayRec.date);
            setSecondsActive(elapsed);
            setTodayHours(formatDuration(elapsed));
          } else if (todayRec.checkIn && todayRec.checkOut) {
            setIsPunchedIn(false);
            setIsPunchedOut(true);
            setPunchTime(todayRec.checkIn);
            setPunchOutTime(todayRec.checkOut);
            setTodayHours(todayRec.totalDuration ? formatTotalDuration(todayRec.totalDuration) : '0h 0m');
          }
        } else {
          setIsPunchedIn(false);
          setIsPunchedOut(false);
          setIsAutoCheckedOut(false);
          setPunchTime(null);
          setPunchOutTime(null);
          setTodayHours('0h 0m');
        }
      } catch (err) {
        console.error('Error fetching today\'s attendance:', err);
      } finally {
        setIsLoading(false);
      }
    };
    fetchAttendanceData();
  }, [userDetails?.id, userDetails?.workerId, businessCode]);

  // Today's active duration ticking - Updates every minute
  useEffect(() => {
    let timer: any;
    if (isPunchedIn && punchTime) {
      const elapsed = calculateElapsedSeconds(punchTime, getLocalDateString());
      setSecondsActive(elapsed);
      setTodayHours(formatDuration(elapsed));

      timer = setInterval(() => {
        const nextElapsed = calculateElapsedSeconds(punchTime, getLocalDateString());
        setSecondsActive(nextElapsed);
        setTodayHours(formatDuration(nextElapsed));
      }, 60000);
    }
    return () => clearInterval(timer);
  }, [isPunchedIn, punchTime]);

  // Real-Time Dynamic Estimated Pay Calculation
  useEffect(() => {
    const calculateDynamicPay = async () => {
      if (!userDetails) return;
      try {
        const bizCode = businessCode || userDetails.businessCode || '';
        let curr = '₹';
        let weeklyOffDays = ['Sunday'];
        let approvedLeavePaid = false;

        if (bizCode) {
          const bizSettings = await wageService.getSettings(bizCode);
          curr = bizSettings.currency || '₹';
          weeklyOffDays = bizSettings.weeklyOffDays || ['Sunday'];
          approvedLeavePaid = bizSettings.approvedLeavePaid || false;
        }
        setCurrencySymbol(curr);

        const salaryAmount = userDetails.salaryAmount || userDetails.rate || 0;
        const paymentType = userDetails.paymentType || 'Monthly';
        const workerId = userDetails.id || userDetails.workerId || '';

        const now = new Date();
        const year = now.getFullYear();
        const monthNum = now.getMonth() + 1;
        const todayDay = now.getDate();
        const daysInMonth = new Date(year, monthNum, 0).getDate();

        // count weekly offs in full month
        let weeklyOffs = 0;
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        for (let d = 1; d <= daysInMonth; d++) {
          const dt = new Date(year, monthNum - 1, d);
          if (weeklyOffDays.includes(dayNames[dt.getDay()])) {
            weeklyOffs++;
          }
        }
        const workingDays = Math.max(1, daysInMonth - weeklyOffs);

        const currentMonthStr = `${year}-${String(monthNum).padStart(2, '0')}`;
        const todayStr = `${currentMonthStr}-${String(todayDay).padStart(2, '0')}`;

        const monthlyAtt = attendanceHistory.filter(a => a.date >= `${currentMonthStr}-01` && a.date <= todayStr);

        let presentDays = 0;
        let totalHours = 0;

        monthlyAtt.forEach(att => {
          if (att.status === 'Present') {
            presentDays += 1;
          } else if (att.status === 'Half Day') {
            if (paymentType === 'Monthly') {
              presentDays += 0.5;
            }
          }

          if (att.totalDuration) {
            const match = att.totalDuration.match(/(\d+)\s*h\s*(\d+)\s*m/i) || att.totalDuration.match(/(\d+)\s*h/i);
            if (match) {
              const h = parseInt(match[1], 10) || 0;
              const m = match[2] ? parseInt(match[2], 10) : 0;
              totalHours += h + (m / 60);
            } else {
              const raw = parseFloat(att.totalDuration);
              if (!isNaN(raw)) totalHours += raw;
            }
          }
        });

        if (isPunchedIn) {
          totalHours += (secondsActive / 3600);
        }

        const leaves = workerId ? await requestService.getLeavesByWorker(workerId) : [];
        const approvedLeaves = leaves.filter(l => {
          if (l.status !== 'Approved') return false;
          return l.startDate <= todayStr && l.endDate >= `${currentMonthStr}-01`;
        }).length;

        const payableDays = presentDays + (approvedLeavePaid ? approvedLeaves : 0);

        let calculated = 0;
        if (paymentType === 'Monthly') {
          const dailyRate = salaryAmount / workingDays;
          calculated = dailyRate * payableDays;
        } else if (paymentType === 'Daily') {
          calculated = salaryAmount * payableDays;
        } else if (paymentType === 'Hourly') {
          calculated = salaryAmount * totalHours;
        }

        setEstimatedPay(Math.max(0, Math.round(calculated * 100) / 100));
      } catch (err) {
        console.error('Error calculating real-time estimated pay:', err);
      }
    };

    calculateDynamicPay();
  }, [userDetails, attendanceHistory, isPunchedIn, secondsActive, businessCode]);

  const handlePunchIn = async (bypassApprovalPrompt = false) => {
    // Prevent double clicking / concurrent requests
    if (isSubmittingRef.current || isPunchedIn || isPunchedOut) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setLocationCheckingStatus(null);

    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    const todayDate = getLocalDateString(now);
    const workerId = userDetails?.id || userDetails?.workerId || '';
    const targetBusinessCode = businessCode || userDetails?.businessCode || '';

    if (!workerId) {
      showToast('Unable to identify employee ID. Please re-login.');
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    try {
      let locationPayload: any = undefined;

      // 1. Geofencing check if enabled
      if (geofenceSettings?.enabled) {
        setLocationCheckingStatus('Acquiring high-precision GPS position...');
        let position: { latitude: number; longitude: number; accuracy: number; timestamp: number } | null = null;

        try {
          position = await geofenceService.getCurrentPosition();
        } catch (geoErr: any) {
          console.warn('[WorkerDashboard] GPS acquisition error:', geoErr);
          setLocationCheckingStatus(null);

          if (geofenceSettings.gpsUnavailableAction === 'BLOCK') {
            setLocationAlertModal({
              title: 'GPS Location Required',
              message: geoErr.message || 'Location permission was denied. Geofencing is required by your workplace policy. Please enable location permissions in browser settings to check in.',
              type: 'ERROR'
            });
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            return;
          }

          if (geofenceSettings.gpsUnavailableAction === 'REQUIRE_APPROVAL' && !bypassApprovalPrompt) {
            setLocationAlertModal({
              title: 'Location Unavailable',
              message: `${geoErr.message || 'Unable to detect GPS position.'}\n\nWorkplace policy requires manager review when location cannot be verified. Would you like to submit your check-in for manager approval?`,
              type: 'WARNING',
              confirmLabel: 'Submit for Review',
              onConfirm: () => {
                setLocationAlertModal(null);
                isSubmittingRef.current = false;
                setIsSubmitting(false);
                handlePunchIn(true);
              }
            });
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            return;
          }

          // If ALLOW_WITH_WARNING or user confirmed submit for review
          locationPayload = {
            workplaceId: selectedWorkplaceId || undefined,
            workplaceName: availableWorkplaces.find(w => w.id === selectedWorkplaceId)?.name,
            withinGeofence: false,
            status: geoErr.message?.includes('denied') ? 'PERMISSION_DENIED' : 'LOCATION_UNAVAILABLE',
            approvalStatus: geofenceSettings.gpsUnavailableAction === 'REQUIRE_APPROVAL' ? 'PENDING_APPROVAL' : 'APPROVED',
            approvalReason: geoErr.message || 'GPS location was unavailable at check-in',
            isFieldDuty,
            clientVisitPurpose: isFieldDuty ? clientVisitPurpose : undefined,
          };
        }

        // If GPS position was acquired
        if (position) {
          setLocationCheckingStatus('Verifying distance to workplace perimeter...');
          const validation = await geofenceService.validatePunch({
            businessCode: targetBusinessCode,
            workerId,
            latitude: position.latitude,
            longitude: position.longitude,
            accuracy: position.accuracy,
            workplaceId: selectedWorkplaceId,
            type: 'CHECK_IN',
            isFieldDuty,
            clientVisitPurpose: isFieldDuty ? clientVisitPurpose : undefined,
          });

          const currentWorkplace = availableWorkplaces.find(w => w.id === selectedWorkplaceId);

          if (validation.action === 'BLOCK') {
            setLocationAlertModal({
              title: 'Outside Workplace Geofence',
              message: `You are ${validation.distanceMetres} metres away from ${currentWorkplace?.name || 'your authorized workplace'}. Authorized radius is ${validation.radiusMetres} metres.\n\nCheck-in is blocked by your business geofencing policy. Please move inside the workplace perimeter.`,
              type: 'ERROR'
            });
            setLocationCheckingStatus(null);
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            return;
          }

          const isPending = validation.action === 'REQUIRE_APPROVAL';
          locationPayload = {
            workplaceId: currentWorkplace?.id,
            workplaceName: currentWorkplace?.name,
            latitude: position.latitude,
            longitude: position.longitude,
            accuracy: position.accuracy,
            distance: validation.distanceMetres,
            withinGeofence: validation.isWithinGeofence,
            status: validation.status === 'INSUFFICIENT_ACCURACY'
              ? 'INSUFFICIENT_ACCURACY'
              : validation.isWithinGeofence ? 'VERIFIED' : 'OUTSIDE_RADIUS',
            approvalStatus: isPending ? 'PENDING_APPROVAL' : 'APPROVED',
            approvalReason: isPending ? validation.message : undefined,
            isFieldDuty,
            clientVisitPurpose: isFieldDuty ? clientVisitPurpose : undefined,
          };

          if (isPending) {
            await geofenceService.logException(targetBusinessCode, {
              workerId,
              workerName: userDetails.fullName || userDetails.name || 'Employee',
              workplaceId: currentWorkplace?.id || 'unknown',
              workplaceName: currentWorkplace?.name || 'Default Workplace',
              punchType: 'CHECK_IN',
              latitude: position.latitude,
              longitude: position.longitude,
              accuracy: position.accuracy,
              distanceMetres: validation.distanceMetres,
              radiusMetres: validation.radiusMetres,
              reason: validation.message,
              status: 'PENDING',
              isFieldDuty,
              clientVisitPurpose: isFieldDuty ? clientVisitPurpose : undefined,
            });
          }
        }
      }

      setLocationCheckingStatus(null);

      // Authoritative punch in directly in Supabase
      const record = await attendanceService.punchIn(workerId, targetBusinessCode, todayDate, timeStr, locationPayload);
      
      setIsPunchedIn(true);
      setIsPunchedOut(false);
      setIsAutoCheckedOut(false);
      setPunchTime(record.checkIn || timeStr);
      setPunchOutTime(null);
      setSecondsActive(0);
      setTodayHours('0h 0m');
      
      const updatedHistory = await attendanceService.getByWorker(workerId);
      setAttendanceHistory(updatedHistory);
      
      if (locationPayload?.approvalStatus === 'PENDING_APPROVAL') {
        showToast(`Attendance recorded · Submitted for manager approval (${locationPayload.distance !== undefined ? `${locationPayload.distance} m` : 'Location exception'})`);
      } else if (locationPayload?.withinGeofence) {
        showToast(`Attendance Recorded Successfully · Verified within workplace radius (${locationPayload.distance || 0} m)`);
      } else {
        showToast('Attendance Recorded Successfully');
      }
    } catch (err: any) {
      console.error('Error logging punch in:', err);
      setLocationCheckingStatus(null);
      showToast(err?.message || 'Punch in failed. Please try again.');
    } finally {
      setLocationCheckingStatus(null);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handlePunchOut = async () => {
    // Prevent double clicking / concurrent requests
    if (isSubmittingRef.current || !isPunchedIn || isPunchedOut) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setLocationCheckingStatus(null);

    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
    const todayDate = getLocalDateString(now);
    const workerId = userDetails?.id || userDetails?.workerId || '';
    const targetBusinessCode = businessCode || userDetails?.businessCode || '';

    if (!workerId) {
      showToast('Unable to identify employee ID. Please re-login.');
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    try {
      let locationPayload: any = undefined;

      if (geofenceSettings?.enabled && geofenceSettings.clockOutPolicy !== 'NO_GEOFENCE') {
        setLocationCheckingStatus('Verifying clock-out location...');
        try {
          const position = await geofenceService.getCurrentPosition({ timeout: 6000 });
          const validation = await geofenceService.validatePunch({
            businessCode: targetBusinessCode,
            workerId,
            latitude: position.latitude,
            longitude: position.longitude,
            accuracy: position.accuracy,
            workplaceId: selectedWorkplaceId,
            type: 'CHECK_OUT',
          });

          if (geofenceSettings.clockOutPolicy === 'STRICT_GEOFENCE' && validation.action === 'BLOCK') {
            setLocationAlertModal({
              title: 'Clock-Out Outside Geofence Blocked',
              message: `You are ${validation.distanceMetres} metres away from the workplace perimeter. Clock-out is blocked by your business strict geofencing policy.`,
              type: 'ERROR'
            });
            setLocationCheckingStatus(null);
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            return;
          }

          locationPayload = {
            workplaceId: selectedWorkplaceId,
            latitude: position.latitude,
            longitude: position.longitude,
            accuracy: position.accuracy,
            distance: validation.distanceMetres,
            withinGeofence: validation.isWithinGeofence,
            status: validation.isWithinGeofence ? 'VERIFIED' : 'OUTSIDE_RADIUS',
          };
        } catch (geoErr) {
          console.warn('[WorkerDashboard] Optional clock out GPS check skipped:', geoErr);
        }
      }

      setLocationCheckingStatus(null);

      // Authoritative punch out directly in Supabase
      const updatedRec = await attendanceService.punchOut(workerId, targetBusinessCode, todayDate, timeStr, locationPayload);
      
      setIsPunchedIn(false);
      setIsPunchedOut(true);
      setPunchOutTime(updatedRec.checkOut || timeStr);
      if (updatedRec.totalDuration) {
        setTodayHours(formatTotalDuration(updatedRec.totalDuration));
      }
      
      const history = await attendanceService.getByWorker(workerId);
      setAttendanceHistory(history);

      showToast('Attendance Completed Successfully');
      setShowSuccessScreen(true);
    } catch (err: any) {
      console.error('Error logging punch out:', err);
      setLocationCheckingStatus(null);
      showToast(err?.message || 'Punch out failed. Please try again.');
    } finally {
      setLocationCheckingStatus(null);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (showSuccessScreen) {
    return (
      <motion.div 
        className="bg-background text-on-background min-h-screen pb-24 select-none"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.3 }}
      >
        <header className="bg-surface sticky top-0 z-40 flex justify-between items-center w-full px-margin-mobile h-16 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary-container flex items-center justify-center overflow-hidden border border-outline-variant/30">
              {userDetails.avatarUrl ? (
                <img src={userDetails.avatarUrl} alt="Avatar" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <span className="material-symbols-outlined text-primary text-xl">person</span>
              )}
            </div>
            <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Business &amp; Wages</h1>
          </div>
        </header>

        {toastMessage && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-5 py-3 rounded-full shadow-lg flex items-center gap-2 text-sm font-semibold max-w-[90%] border border-outline-variant/20 animate-bounce">
            <span className="material-symbols-outlined text-[18px] text-tertiary">check_circle</span>
            <span>{toastMessage}</span>
          </div>
        )}

        <main className="px-margin-mobile pt-12 max-w-sm mx-auto space-y-6">
          <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/20 shadow-lg text-center space-y-6">
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
              <span className="material-symbols-outlined text-[36px]" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
            </div>

            <div className="space-y-2">
              <h2 className="font-headline-md text-headline-md text-on-surface font-extrabold text-xl">
                Attendance Completed
              </h2>
              <p className="text-sm text-on-surface-variant font-medium leading-snug">
                Today's attendance has been recorded successfully.
              </p>
            </div>

            <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant/10 text-left space-y-3.5">
              <div className="flex justify-between items-center">
                <span className="text-xs text-on-surface-variant font-bold">Punch In Time</span>
                <span className="text-sm font-extrabold text-on-surface">{punchTime}</span>
              </div>
              
              <div className="flex justify-between items-center">
                <span className="text-xs text-on-surface-variant font-bold">Punch Out Time</span>
                <span className="text-sm font-extrabold text-on-surface">{punchOutTime}</span>
              </div>
              
              <div className="flex justify-between items-center pt-2 border-t border-outline-variant/10">
                <span className="text-xs text-on-surface-variant font-bold">Total Hours Worked</span>
                <span className="text-sm font-black text-primary bg-primary/10 px-2.5 py-0.5 rounded">{todayHours}</span>
              </div>
            </div>

            <button 
              onClick={() => setShowSuccessScreen(false)}
              className="w-full h-12 rounded-full bg-primary text-on-primary font-bold shadow-md shadow-primary/25 hover:bg-primary/95 transition-all flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
            >
              <span>Continue</span>
              <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
            </button>
          </div>
        </main>
      </motion.div>
    );
  }

  return (
    <motion.div 
      className="bg-background text-on-background min-h-screen pb-24 select-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* Top App Bar */}
      <header className="bg-surface sticky top-0 z-40 flex justify-between items-center w-full px-margin-mobile h-16 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-primary-container flex items-center justify-center overflow-hidden border border-outline-variant/30">
            {userDetails.avatarUrl ? (
              <img src={userDetails.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
            ) : (
              <span className="material-symbols-outlined text-primary text-xl">person</span>
            )}
          </div>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Business &amp; Wages</h1>
        </div>
        <NotificationCenter 
          userId={userDetails.id || userDetails.workerId || ''} 
          role="worker" 
          businessCode={businessCode} 
        />
      </header>

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-5 py-3 rounded-full shadow-lg flex items-center gap-2 text-sm font-semibold max-w-[90%] border border-outline-variant/20 animate-bounce">
          <span className="material-symbols-outlined text-[18px] text-tertiary">check_circle</span>
          <span>{toastMessage}</span>
        </div>
      )}

      <main className="px-margin-mobile pt-4 space-y-4 max-w-screen-md mx-auto">
        
        {/* Welcome Header: Greeting & Current Date */}
        <section className="space-y-xs bg-surface-container-low p-4 rounded-2xl border border-outline-variant/10">
          <div className="flex justify-between items-end">
            <div>
              <p className="font-body-md text-on-surface-variant text-xs font-medium">Good day,</p>
              <h2 className="font-headline-md text-headline-md text-on-surface font-extrabold text-lg">
                {userDetails.fullName || userDetails.name || 'Employee'}
              </h2>
            </div>
            <div className="text-right">
              <p className="font-label-lg text-primary font-bold text-sm">{currentDate}</p>
              <p className="font-title-lg text-on-surface-variant tabular-nums text-xs font-semibold">{currentTime}</p>
            </div>
          </div>
          {userDetails.businessName && (
            <div className="flex flex-col gap-1 pt-2 border-t border-outline-variant/20 mt-2">
              <p className="font-label-sm text-on-surface-variant flex items-center gap-1 text-xs font-semibold">
                <span className="material-symbols-outlined text-[16px]">apartment</span>
                {userDetails.businessName}
              </p>
            </div>
          )}
        </section>

        {/* Today's Attendance Card (Punch In / Punch Out, Working Status, Started Time) */}
        <section className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/20 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-title-md text-on-surface font-extrabold text-base flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">fingerprint</span>
              Today's Attendance
            </h3>
            {!isPunchedIn && !isPunchedOut && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>
                NOT PUNCHED IN
              </span>
            )}
            {isPunchedIn && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                PUNCHED IN
              </span>
            )}
            {isPunchedOut && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>
                WORKDAY COMPLETED
              </span>
            )}
          </div>

          {/* Stepper visual workflow indicator */}
          <div className="grid grid-cols-3 gap-1 bg-surface p-2 rounded-xl border border-outline-variant/10 text-center text-[10px] font-bold">
            <div className={`py-1.5 px-1 rounded-lg transition-colors ${
              !isPunchedIn && !isPunchedOut 
                ? 'bg-amber-100 text-amber-900 border border-amber-300 font-extrabold shadow-xs' 
                : 'text-on-surface-variant/60'
            }`}>
              1. Not Punched In
            </div>
            <div className={`py-1.5 px-1 rounded-lg transition-colors ${
              isPunchedIn 
                ? 'bg-emerald-100 text-emerald-900 border border-emerald-300 font-extrabold shadow-xs' 
                : 'text-on-surface-variant/60'
            }`}>
              2. Punched In
            </div>
            <div className={`py-1.5 px-1 rounded-lg transition-colors ${
              isPunchedOut 
                ? 'bg-blue-100 text-blue-900 border border-blue-300 font-extrabold shadow-xs' 
                : 'text-on-surface-variant/60'
            }`}>
              3. Workday Completed
            </div>
          </div>

          {/* Status Description / Details */}
          {!isPunchedIn && !isPunchedOut && (
            <div className="bg-surface p-3.5 rounded-xl border border-outline-variant/10 text-center">
              <p className="text-xs text-on-surface-variant font-medium">
                You haven't punched in yet today. Ready to start your shift?
              </p>
            </div>
          )}

          {isPunchedIn && (
            <div className="grid grid-cols-2 gap-3 bg-surface p-3.5 rounded-xl border border-outline-variant/10">
              <div>
                <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">Started At</p>
                <p className="text-sm font-extrabold text-on-surface mt-0.5">{punchTime}</p>
              </div>
              <div>
                <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-wider">Live Working Hours</p>
                <p className="text-sm font-extrabold text-primary mt-0.5 tabular-nums">{todayHours}</p>
              </div>
            </div>
          )}

          {isPunchedOut && (
            <div className="space-y-3">
              <div className="bg-emerald-50/70 border border-emerald-200 p-3 rounded-xl text-center">
                <p className="text-xs font-extrabold text-emerald-800">
                  Today's attendance is already completed.
                </p>
                <p className="text-[11px] text-emerald-600 font-semibold mt-0.5">
                  {isAutoCheckedOut 
                    ? 'Shift ended via auto checkout after max shift duration.' 
                    : 'Your shift has ended and attendance is logged in Supabase.'}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2 bg-surface p-3 rounded-xl border border-outline-variant/10 text-center">
                <div>
                  <p className="text-[10px] text-on-surface-variant font-bold uppercase">Punch In</p>
                  <p className="text-xs font-extrabold text-on-surface mt-0.5">{punchTime || '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] text-on-surface-variant font-bold uppercase">Punch Out</p>
                  <p className="text-xs font-extrabold text-on-surface mt-0.5">{punchOutTime || '—'}</p>
                </div>
                <div>
                  <p className="text-[10px] text-on-surface-variant font-bold uppercase">Total Hours</p>
                  <p className="text-xs font-black text-primary mt-0.5">{todayHours || '—'}</p>
                </div>
              </div>
            </div>
          )}
          {/* Geofencing Workplace Badge & Controls */}
          {geofenceSettings?.enabled && (
            <div className="bg-surface p-3.5 rounded-xl border border-outline-variant/15 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-primary text-[18px]">location_on</span>
                  Workplace Geofence
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                  Active
                </span>
              </div>

              {availableWorkplaces.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-on-surface-variant font-medium">Assigned Workplace:</span>
                    {availableWorkplaces.length > 1 && !isPunchedIn && !isPunchedOut ? (
                      <select
                        value={selectedWorkplaceId}
                        onChange={(e) => setSelectedWorkplaceId(e.target.value)}
                        className="bg-surface-container text-xs font-bold px-2 py-1 rounded-lg border border-outline-variant/30 text-on-surface max-w-[170px]"
                      >
                        {availableWorkplaces.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.radius} m)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <strong className="text-on-surface">
                        {availableWorkplaces.find((w) => w.id === selectedWorkplaceId)?.name || 'Default Workplace'}
                      </strong>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-on-surface-variant font-medium">
                    <span>Allowed Perimeter:</span>
                    <strong className="text-primary font-mono font-bold">
                      {availableWorkplaces.find((w) => w.id === selectedWorkplaceId)?.radius || 200} m radius
                    </strong>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded-lg border border-amber-200 font-medium">
                  Default 200 m workplace perimeter configured.
                </p>
              )}

              {/* Field Duty / Client Visit toggle if allowed */}
              {geofenceSettings.allowClientVisits && !isPunchedIn && !isPunchedOut && (
                <div className="pt-2 border-t border-outline-variant/10 space-y-1.5">
                  <label className="flex items-center gap-2 text-xs font-medium text-on-surface cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isFieldDuty}
                      onChange={(e) => setIsFieldDuty(e.target.checked)}
                      className="rounded text-primary focus:ring-primary w-4 h-4 cursor-pointer"
                    />
                    <span>Off-site Field Duty / Client Visit</span>
                  </label>
                  {isFieldDuty && (
                    <input
                      type="text"
                      placeholder="Client name or site visit purpose..."
                      value={clientVisitPurpose}
                      onChange={(e) => setClientVisitPurpose(e.target.value)}
                      className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-outline-variant/30 bg-surface-container-low text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:border-primary"
                    />
                  )}
                </div>
              )}

              {/* Active GPS status banner */}
              {locationCheckingStatus && (
                <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold flex items-center gap-2 animate-pulse">
                  <span className="material-symbols-outlined text-[16px] animate-spin">sync</span>
                  <span>{locationCheckingStatus}</span>
                </div>
              )}
            </div>
          )}

          {/* Action Buttons Matrix: Enforcing Punch In / Punch Out disabled rules */}
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* PUNCH IN BUTTON */}
              <button 
                onClick={handlePunchIn}
                disabled={isPunchedIn || isPunchedOut || isSubmitting || isLoading}
                className={`w-full h-12 rounded-xl font-bold flex items-center justify-center gap-2 transition-all shadow-sm ${
                  !isPunchedIn && !isPunchedOut && !isSubmitting && !isLoading
                    ? 'bg-primary text-on-primary hover:bg-primary/95 shadow-primary/20 active:scale-98 cursor-pointer'
                    : 'bg-surface-container-high text-on-surface-variant/50 cursor-not-allowed opacity-60 border border-outline-variant/20'
                }`}
              >
                {isSubmitting && !isPunchedIn ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[18px]">sync</span>
                    <span>Punching In...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[18px]">login</span>
                    <span>{isPunchedIn || isPunchedOut ? 'Punched In ✓' : 'PUNCH IN'}</span>
                  </>
                )}
              </button>

              {/* PUNCH OUT BUTTON */}
              <button 
                onClick={handlePunchOut}
                disabled={!isPunchedIn || isPunchedOut || isSubmitting || isLoading}
                className={`w-full h-12 rounded-xl font-bold flex items-center justify-center gap-2 transition-all shadow-sm ${
                  isPunchedIn && !isSubmitting && !isLoading
                    ? 'bg-rose-600 text-white hover:bg-rose-700 shadow-rose-600/20 active:scale-98 cursor-pointer'
                    : 'bg-surface-container-high text-on-surface-variant/50 cursor-not-allowed opacity-60 border border-outline-variant/20'
                }`}
              >
                {isSubmitting && isPunchedIn ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[18px]">sync</span>
                    <span>Punching Out...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-[18px]">logout</span>
                    <span>{isPunchedOut ? 'Punched Out ✓' : 'PUNCH OUT'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Explanatory helper state messages */}
            {!isPunchedIn && !isPunchedOut && (
              <p className="text-center text-[11px] text-on-surface-variant font-semibold">
                Punch Out disabled · <span className="text-amber-700 font-bold">Please Punch In first.</span>
              </p>
            )}
            {isPunchedIn && (
              <p className="text-center text-[11px] text-emerald-700 font-semibold">
                Shift in progress · Tap <span className="font-bold text-rose-700">PUNCH OUT</span> when your workday is done.
              </p>
            )}
            {isPunchedOut && (
              <p className="text-center text-[11px] text-blue-700 font-bold">
                Today's attendance is already completed.
              </p>
            )}
          </div>
        </section>

        {/* Real-Time Estimated Pay Card */}
        <section className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/20 shadow-sm space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-extrabold uppercase tracking-wider text-on-surface-variant">Estimated Pay</p>
            <span className="material-symbols-outlined text-tertiary text-[20px]">payments</span>
          </div>
          <p className="font-headline-lg font-black text-2xl sm:text-3xl text-primary">
            {currencySymbol} {estimatedPay.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <div className="pt-2 border-t border-outline-variant/15 space-y-0.5">
            <p className="text-xs font-bold text-on-surface">Based on attendance up to today</p>
            <p className="text-[11px] text-on-surface-variant font-medium">This is only an estimate until payroll is finalized.</p>
          </div>
        </section>

        {/* Notifications Section */}
        <section className="bg-surface-container-lowest p-5 rounded-2xl border border-outline-variant/20 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base font-bold">🔔</span>
              <h3 className="font-title-md text-on-surface font-extrabold text-sm">
                Notifications {dashboardUnreadCount > 0 ? `(${dashboardUnreadCount})` : ''}
              </h3>
            </div>
            <button
              onClick={() => setActiveTab('messages')}
              className="text-primary text-xs font-bold hover:underline cursor-pointer flex items-center gap-0.5"
            >
              <span>View All</span>
              <span className="material-symbols-outlined text-sm">chevron_right</span>
            </button>
          </div>

          {dashboardNotifications.length === 0 ? (
            <div className="py-6 text-center text-xs text-on-surface-variant space-y-1">
              <span className="material-symbols-outlined text-on-surface-variant/40 text-3xl block mx-auto">notifications_none</span>
              <p className="font-semibold">No notifications</p>
              <p className="text-[11px] text-on-surface-variant/70">Messages from your business owner will appear here.</p>
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/10">
              {dashboardNotifications.map((n) => (
                <div 
                  key={n.id}
                  onClick={() => handleOpenNotification(n)}
                  className="py-3 cursor-pointer hover:bg-surface-container-low/60 rounded-xl px-2 transition-colors flex items-start gap-2.5 text-left"
                >
                  <span className={`text-xs mt-0.5 font-bold ${!n.isRead ? 'text-primary' : 'text-on-surface-variant/30'}`}>
                    {!n.isRead ? '●' : '○'}
                  </span>
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className={`text-xs font-bold truncate ${!n.isRead ? 'text-on-surface font-extrabold' : 'text-on-surface-variant'}`}>
                        {n.title}
                      </p>
                      <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full whitespace-nowrap ${
                        !n.isRead ? 'bg-primary/10 text-primary' : 'bg-surface-container text-on-surface-variant/70'
                      }`}>
                        {!n.isRead ? 'Unread' : 'Read'}
                      </span>
                    </div>
                    <p className="text-[11px] text-on-surface-variant line-clamp-1 leading-snug">
                      {n.message}
                    </p>
                    <div className="flex items-center justify-between text-[10px] text-on-surface-variant/60 pt-0.5">
                      <span>From: {n.createdBy || 'Business Owner'}</span>
                      <span>{n.createdAt}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Shortcuts Section (Profile, Payments & Messages) */}
        <section className="space-y-2 pt-1">
          <h3 className="font-title-md text-on-surface font-extrabold text-sm">Shortcuts</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <button 
              onClick={() => setActiveTab('payments')} 
              className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/20 shadow-sm flex items-center gap-3 hover:bg-surface-container-low transition-all cursor-pointer text-left"
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                <span className="material-symbols-outlined">account_balance_wallet</span>
              </div>
              <div>
                <p className="font-bold text-sm text-on-surface">Payments</p>
                <p className="text-[11px] text-on-surface-variant">View payroll &amp; status</p>
              </div>
            </button>

            <button 
              onClick={() => setActiveTab('messages')} 
              className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/20 shadow-sm flex items-center gap-3 hover:bg-surface-container-low transition-all cursor-pointer text-left"
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                <span className="material-symbols-outlined">forum</span>
              </div>
              <div>
                <p className="font-bold text-sm text-on-surface">Live Chat</p>
                <p className="text-[11px] text-on-surface-variant">Owner Chat &amp; Inbox</p>
              </div>
            </button>

            <button 
              onClick={() => onNavigate('profile')} 
              className="p-4 rounded-2xl bg-surface-container-lowest border border-outline-variant/20 shadow-sm flex items-center gap-3 hover:bg-surface-container-low transition-all cursor-pointer text-left col-span-2 sm:col-span-1"
            >
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
                <span className="material-symbols-outlined">person</span>
              </div>
              <div>
                <p className="font-bold text-sm text-on-surface">Profile</p>
                <p className="text-[11px] text-on-surface-variant">View profile details</p>
              </div>
            </button>
          </div>
        </section>

      </main>

      {/* Notification Reader Modal */}
      {selectedNotif && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface rounded-3xl border border-outline-variant/30 shadow-2xl max-w-sm w-full p-6 space-y-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary px-2 py-0.5 rounded-full bg-primary/10">
                  {selectedNotif.recipientType === 'broadcast' ? 'Broadcast Announcement' : 'Direct Message'}
                </span>
                <h3 className="font-title-lg font-bold text-on-surface text-base">
                  {selectedNotif.title}
                </h3>
              </div>
              <button 
                onClick={() => setSelectedNotif(null)}
                className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            </div>

            <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant/15 text-xs text-on-surface font-normal leading-relaxed whitespace-pre-wrap">
              {selectedNotif.message}
            </div>

            <div className="flex items-center justify-between text-[11px] text-on-surface-variant font-medium pt-1">
              <span>From: <strong>{selectedNotif.createdBy || 'Business Owner'}</strong></span>
              <span>{selectedNotif.createdAt}</span>
            </div>

            <button
              onClick={() => setSelectedNotif(null)}
              className="w-full h-11 rounded-full bg-primary text-on-primary font-bold text-xs hover:bg-primary/90 transition-all cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
      {/* Geofence Location Alert Modal */}
      {locationAlertModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface rounded-3xl border border-outline-variant/30 shadow-2xl max-w-sm w-full p-6 space-y-4 text-left">
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${
                locationAlertModal.type === 'ERROR'
                  ? 'bg-rose-100 text-rose-700'
                  : locationAlertModal.type === 'WARNING'
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-blue-100 text-blue-700'
              }`}>
                <span className="material-symbols-outlined text-xl">
                  {locationAlertModal.type === 'ERROR' ? 'block' : locationAlertModal.type === 'WARNING' ? 'warning' : 'info'}
                </span>
              </div>
              <div className="min-w-0">
                <h3 className="font-title-lg font-bold text-on-surface text-base">
                  {locationAlertModal.title}
                </h3>
              </div>
            </div>

            <div className="bg-surface-container-low p-3.5 rounded-2xl border border-outline-variant/15 text-xs text-on-surface font-normal leading-relaxed whitespace-pre-line">
              {locationAlertModal.message}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => setLocationAlertModal(null)}
                className="px-4 py-2 rounded-xl border border-outline-variant text-xs font-bold text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                {locationAlertModal.confirmLabel ? 'Cancel' : 'Dismiss'}
              </button>
              {locationAlertModal.onConfirm && (
                <button
                  onClick={locationAlertModal.onConfirm}
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary/95 cursor-pointer"
                >
                  {locationAlertModal.confirmLabel || 'Proceed'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
