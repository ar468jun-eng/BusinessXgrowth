import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { useAuth } from '../providers/AuthProvider';
import { UpdateService, CURRENT_VERSION } from '../services/updateService';
import { ReleaseService, ReleaseInfo } from '../services/releaseService';
import { 
  businessService, 
  workerService, 
  getLocalData, 
  setLocalData, 
  hashPin,
  setActiveAuthSession,
  emailService
} from '../services/supabase';
import wageService from '../services/wageService';
import { Business, WageSettings } from '../types';
import { usePWAInstall } from '../utils/usePWAInstall';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { usePricing } from '../hooks/usePricing';
import { subscriptionService, SubscriptionDetails } from '../services/subscriptionService';
import GeofencingPage from './GeofencingPage';

interface SettingsProps {
  onLogout: () => void;
  role: 'admin' | 'worker';
}

const CURRENCIES = [
  { symbol: '$', name: 'US Dollar ($)' },
  { symbol: '₹', name: 'Indian Rupee (₹)' },
  { symbol: '€', name: 'Euro (€)' },
  { symbol: '£', name: 'British Pound (£)' },
  { symbol: '¥', name: 'Yen / Yuan (¥)' },
];

const TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Asia/Singapore',
  'Australia/Sydney',
  'Asia/Dubai',
];

const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Settings({ onLogout, role }: SettingsProps) {
  const navigate = useNavigate();
  const { user, businessCode } = useAuth();
  const { isInstalled } = usePWAInstall();
  const { pricing, loading: pricingLoading, error: pricingError, retry: retryPricing } = usePricing();
  const [subscription, setSubscription] = useState<SubscriptionDetails | null>(null);

  useEffect(() => {
    if (businessCode) {
      subscriptionService.getSubscription(businessCode).then(setSubscription);
    }
  }, [businessCode]);
  
  // App Preferences State (Original features preserved)
  const [payCycle, setPayCycle] = useState('Bi-Weekly');
  const [gracePeriod, setGracePeriod] = useState(10); // in minutes
  const [overtimeRate, setOvertimeRate] = useState(1.5); // multiplier
  const [darkMode, setDarkMode] = useState(false);
  const [notifications, setNotifications] = useState(true);

  // Business Profile State (Owners only)
  const [bizName, setBizName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [currency, setCurrency] = useState('$');
  const [weeklyOffs, setWeeklyOffs] = useState<string[]>(['Sunday']);
  const [approvedLeavePaid, setApprovedLeavePaid] = useState(false);
  const [defaultPaymentType, setDefaultPaymentType] = useState<'Monthly' | 'Daily' | 'Hourly'>('Monthly');
  const [dateFormat, setDateFormat] = useState('YYYY-MM-DD');
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [pushNotifications, setPushNotifications] = useState(true);
  const [payrollRules, setPayrollRules] = useState('Default Standard');
  const [taxRules, setTaxRules] = useState('Default Standard');
  const [regionalPrefs, setRegionalPrefs] = useState('Default English');
  const [maxShiftDuration, setMaxShiftDuration] = useState<number>(14);

  // Password / PIN Change State
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);

  // Loading & Action Status
  const [loading, setLoading] = useState(true);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingPin, setIsSavingPin] = useState(false);
  
  // Custom toast notification state
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Interactive Legal Modals
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showTerms, setShowTerms] = useState(false);

  // File input reference for Restore Backup
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Real-time backend gateway status
  const [backendStatus, setBackendStatus] = useState<'Checking' | 'Online' | 'Offline'>('Checking');

  // Reusable Update Check System State (Version 1 Foundation)
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<any>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [activeRelease, setActiveRelease] = useState<ReleaseInfo | null>(null);

  useEffect(() => {
    async function loadRelease() {
      try {
        const release = await ReleaseService.getCurrentRelease();
        setActiveRelease(release);
      } catch (err) {
        console.error('[Settings] Error loading release info:', err);
      }
    }
    loadRelease();
  }, []);

  const displayEdition = activeRelease ? activeRelease.edition : CURRENT_VERSION.edition;
  const displayVersionName = activeRelease ? activeRelease.latest_version : CURRENT_VERSION.versionName;
  const displayBuildNumber = activeRelease ? activeRelease.build_number : CURRENT_VERSION.buildNumber;
  const displayReleaseId = activeRelease ? activeRelease.release_id : CURRENT_VERSION.releaseId;
  const displayReleaseDate = activeRelease ? activeRelease.release_date : CURRENT_VERSION.releaseDate;

  // Dynamic Last Update Check tracking
  const [lastCheckTime, setLastCheckTime] = useState<string | null>(() => {
    return localStorage.getItem('last_update_check_time') || null;
  });

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    setUpdateResult(null);
    try {
      const result = await UpdateService.checkForUpdates();
      setUpdateResult(result);

      // Persist check timestamp
      const nowIso = new Date().toISOString();
      localStorage.setItem('last_update_check_time', nowIso);
      setLastCheckTime(nowIso);

      if (result.maintenanceModeActive) {
        triggerToast('System maintenance notice received', 'error');
      } else if (result.updateAvailable) {
        if (result.isMandatory) {
          triggerToast(`Required Security Update: v${result.latestVersion}`, 'error');
        } else {
          triggerToast(`New update found: v${result.latestVersion}`, 'success');
        }
      } else {
        triggerToast("You are using the latest version", 'success');
      }
    } catch (err: any) {
      setUpdateError('Failed to fetch update metadata. Please check connection and try again.');
      triggerToast('Check for updates failed', 'error');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleUpdateNow = async () => {
    if (!updateResult) return;

    const githubReleasesUrl = 'https://github.com/ar468jun-eng/business-wages/releases/latest';
    const downloadUrl = updateResult.apkDownloadUrl?.trim();

    // Preserve existing toast message
    triggerToast('Download started for v' + updateResult.latestVersion, 'success');

    const openUrl = async (url: string) => {
      const isCapacitorNative = Capacitor.isNativePlatform();
      if (isCapacitorNative) {
        await Browser.open({ url });
      } else {
        const win = window.open(url, '_blank', 'noopener,noreferrer');
        if (!win && typeof window !== 'undefined') {
          window.location.href = url;
        }
      }
    };

    if (!downloadUrl) {
      try {
        await openUrl(githubReleasesUrl);
      } catch (err) {
        console.error('[Update] Failed to open GitHub Releases page:', err);
        triggerToast('Unable to start download. Opening GitHub Releases instead.', 'error');
      }
      return;
    }

    try {
      await openUrl(downloadUrl);
    } catch (err) {
      console.error('[Update] Failed to open download URL:', err);
      triggerToast('Unable to start download. Opening GitHub Releases instead.', 'error');
      try {
        await openUrl(githubReleasesUrl);
      } catch (fallbackErr) {
        console.error('[Update] Failed to open fallback Releases page:', fallbackErr);
      }
    }
  };

  const formatLastCheckTime = (timeStr: string | null) => {
    if (!timeStr) return 'Never';
    try {
      const dateObj = new Date(timeStr);
      if (isNaN(dateObj.getTime())) {
        return timeStr;
      }
      const today = new Date();
      const isToday = dateObj.getDate() === today.getDate() &&
                      dateObj.getMonth() === today.getMonth() &&
                      dateObj.getFullYear() === today.getFullYear();
      const isYesterday = new Date(today.getTime() - 86400000).getDate() === dateObj.getDate();

      const timeFormatted = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (isToday) {
        return `Today at ${timeFormatted}`;
      } else if (isYesterday) {
        return `Yesterday at ${timeFormatted}`;
      } else {
        return `${dateObj.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${timeFormatted}`;
      }
    } catch {
      return timeStr;
    }
  };

  useEffect(() => {
    async function checkBackend() {
      try {
        const response = await fetch('/api/health');
        if (response.ok) {
          setBackendStatus('Online');
        } else {
          setBackendStatus('Offline');
        }
      } catch {
        setBackendStatus('Offline');
      }
    }
    checkBackend();
  }, []);

  const triggerToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    async function loadData() {
      if (!businessCode) {
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        
        // 1. Load Business Details
        const biz = await businessService.getByCode(businessCode);
        if (biz) {
          setBizName(biz.name || '');
          if (role === 'admin') {
            setOwnerName(biz.ownerName || '');
            setMobile(biz.mobile || '');
            setEmail(biz.email || '');
            setTimezone(biz.timezone || 'UTC');
          }
        }
        
        // 2. Load Wage Settings
        const settings = await wageService.getSettings(businessCode);
        if (settings) {
          setDefaultPaymentType(settings.defaultPaymentType || biz?.defaultPaymentType || 'Monthly');
          if (role === 'admin') {
            setCurrency(settings.currency || '$');
            setWeeklyOffs(settings.weeklyOffDays || ['Sunday']);
            setApprovedLeavePaid(settings.approvedLeavePaid ?? false);
            setDateFormat(settings.dateFormat || 'YYYY-MM-DD');
            setTimezone(settings.timezone || biz?.timezone || 'UTC');
            setEmailNotifications(settings.notificationPreferences?.email ?? true);
            setPushNotifications(settings.notificationPreferences?.push ?? true);
            setMaxShiftDuration(settings.maxShiftDurationHours ?? 14);
            setPayrollRules(typeof settings.futurePayrollRules === 'string' ? settings.futurePayrollRules : 'Default Standard');
            setTaxRules(typeof settings.futureTaxRules === 'string' ? settings.futureTaxRules : 'Default Standard');
            setRegionalPrefs(typeof settings.futureRegionalPreferences === 'string' ? settings.futureRegionalPreferences : 'Default English');
          }
        }
      } catch (err) {
        console.error('Error loading settings details:', err);
        triggerToast('Failed to load profile settings', 'error');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [businessCode, role]);

  // Handle saving edited Business Profile info
  const handleSaveBusinessProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessCode) return;
    try {
      setIsSavingProfile(true);
      
      // Update business details (only identity/basic profile in businesses)
      await businessService.updateBusiness(businessCode, {
        name: bizName,
        ownerName: ownerName,
        mobile: mobile,
        email: email,
        timezone: timezone,
        defaultPaymentType: defaultPaymentType
      });

      // Update business operational settings (wage_settings structure)
      await wageService.saveSettings(businessCode, {
        approvedLeavePaid: approvedLeavePaid,
        weeklyOffDays: weeklyOffs,
        currency: currency,
        defaultPaymentType: defaultPaymentType,
        dateFormat: dateFormat,
        timezone: timezone,
        maxShiftDurationHours: maxShiftDuration,
        notificationPreferences: { email: emailNotifications, push: pushNotifications },
        futurePayrollRules: payrollRules,
        futureTaxRules: taxRules,
        futureRegionalPreferences: regionalPrefs
      });

      triggerToast('Business profile updated successfully');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to save business profile', 'error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Handle changing user PIN/Password
  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (newPin.length !== 6 || confirmPin.length !== 6) {
        triggerToast('Password must be exactly 6 digits', 'error');
        return;
      }
      if (newPin !== confirmPin) {
        triggerToast('New Password and Confirmation do not match', 'error');
        return;
      }

      setIsSavingPin(true);

      if (role === 'admin') {
        if (!businessCode) return;
        const biz = await businessService.getByCode(businessCode);
        if (!biz) {
          triggerToast('Business profile not found', 'error');
          return;
        }

        // Verify Current Password
        const hashedCurrentInput = hashPin(currentPin);
        if (biz.pin && biz.pin !== hashedCurrentInput) {
          triggerToast('Current Password is incorrect', 'error');
          return;
        }

        // Save new Owner Password
        await businessService.updateOwnerPin(businessCode, newPin);

        // Dispatch security alert email notification
        try {
          await emailService.sendPasswordChangedEmail(biz.ownerEmail, biz.ownerName, 'Business Owner');
        } catch (emailErr) {
          console.warn('[Settings] Failed to dispatch password change notification:', emailErr);
        }
      } else {
        // Worker Role Password Change
        if (!user || !user.id) return;
        const worker = await workerService.getWorkerById(user.id);
        if (!worker) {
          triggerToast('Employee profile not found', 'error');
          return;
        }

        // Verify Current Password
        const hashedCurrentInput = hashPin(currentPin);
        if (worker.pin && worker.pin !== hashedCurrentInput) {
          triggerToast('Current Password is incorrect', 'error');
          return;
        }

        // Save new Worker Password
        await workerService.updateWorkerPin(user.id, newPin);

        // Dispatch security alert email notification
        try {
          await emailService.sendPasswordChangedEmail(worker.emailAddress, worker.fullName, 'Employee');
        } catch (emailErr) {
          console.warn('[Settings] Failed to dispatch password change notification:', emailErr);
        }
      }

      triggerToast('Security Password changed successfully');
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (err: any) {
      triggerToast(err.message || 'Failed to update Password', 'error');
    } finally {
      setIsSavingPin(false);
    }
  };

  // BACKUP & RESTORE: EXPORT BACKUP
  const handleExportBackup = () => {
    try {
      const backup = {
        app: 'Business & Wages',
        version: '0.5.1',
        exportedAt: new Date().toISOString(),
        businesses: getLocalData<Business[]>('businesses', []),
        workers: getLocalData<any[]>('workers', []),
        attendance: getLocalData<any[]>('attendance', []),
        leaves: getLocalData<any[]>('leaves', []),
        corrections: getLocalData<any[]>('corrections', []),
        payments: getLocalData<any[]>('payments', []),
        extraKeys: {} as Record<string, any>
      };

      // Gather other related configurations in localStorage
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('bw_wages_')) {
          const rawKey = key.replace('bw_wages_', '');
          if (!['businesses', 'workers', 'attendance', 'leaves', 'corrections', 'payments'].includes(rawKey)) {
            const val = localStorage.getItem(key);
            if (val) {
              try {
                backup.extraKeys[rawKey] = JSON.parse(val);
              } catch (e) {
                backup.extraKeys[rawKey] = val;
              }
            }
          }
        }
      }

      const fileData = JSON.stringify(backup, null, 2);
      const blob = new Blob([fileData], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `business_wages_backup_${businessCode || 'export'}_${new Date().toISOString().split('T')[0]}.json`;
      link.click();
      URL.revokeObjectURL(url);
      triggerToast('Backup exported successfully');
    } catch (err: any) {
      triggerToast(err.message || 'Backup export failed', 'error');
    }
  };

  // BACKUP & RESTORE: RESTORE BACKUP
  const handleRestoreBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const reader = new FileReader();
    if (e.target.files && e.target.files[0]) {
      reader.readAsText(e.target.files[0], 'UTF-8');
      reader.onload = (event) => {
        try {
          const content = event.target?.result;
          if (!content) throw new Error('Empty backup file');
          
          const parsed = JSON.parse(content as string);
          
          // Validation checks
          if (!parsed || typeof parsed !== 'object') {
            throw new Error('Invalid JSON format');
          }
          if (!Array.isArray(parsed.businesses)) {
            throw new Error('Missing or invalid business records');
          }
          if (!Array.isArray(parsed.workers)) {
            throw new Error('Missing or invalid employee records');
          }

          const confirmed = window.confirm(
            'Are you sure you want to restore this backup? This action will overwrite all local settings, attendance sheets, and payroll logs.'
          );
          if (!confirmed) return;

          // Write back to local storage
          setLocalData('businesses', parsed.businesses);
          setLocalData('workers', parsed.workers);
          if (Array.isArray(parsed.attendance)) {
            setLocalData('attendance', parsed.attendance);
          }
          if (Array.isArray(parsed.leaves)) {
            setLocalData('leaves', parsed.leaves);
          }
          if (Array.isArray(parsed.corrections)) {
            setLocalData('corrections', parsed.corrections);
          }
          if (Array.isArray(parsed.payments)) {
            setLocalData('payments', parsed.payments);
          }

          // Restore extra custom elements
          if (parsed.extraKeys && typeof parsed.extraKeys === 'object') {
            Object.entries(parsed.extraKeys).forEach(([k, v]) => {
              setLocalData(k, v);
            });
          }

          triggerToast('Backup verified and restored successfully! Reloading...');
          setTimeout(() => {
            window.location.reload();
          }, 1500);
        } catch (err: any) {
          triggerToast(`Validation Failed: ${err.message}`, 'error');
        }
      };
    }
  };

  // DANGER ZONE: PURGE ALL LOCAL STATE DATA
  const handleDeleteAllData = () => {
    const confirmation = window.prompt(
      'WARNING: This will permanently purge all local records from this device. To proceed, please type exactly:\nDELETE ALL DATA'
    );
    if (confirmation === 'DELETE ALL DATA') {
      const keysToClear: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('bw_wages_')) {
          keysToClear.push(key);
        }
      }
      keysToClear.forEach(key => localStorage.removeItem(key));
      setActiveAuthSession(null);
      triggerToast('All business data cleared successfully. Logging out.');
      setTimeout(() => {
        onLogout();
      }, 1500);
    } else if (confirmation !== null) {
      triggerToast('Incorrect confirmation text. Purge cancelled.', 'error');
    }
  };

  return (
    <motion.div 
      className="bg-background text-on-background min-h-screen pb-32 select-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      id="settings_container"
    >
      {/* Top App Bar */}
      <header className="fixed top-0 w-full z-50 bg-surface flex justify-between items-center h-16 px-margin-mobile shadow-sm border-b border-outline-variant/10">
        <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Settings</h1>
        <button 
          onClick={onLogout}
          className="text-error font-label-lg text-label-lg font-bold hover:underline cursor-pointer flex items-center gap-1"
          id="btn_header_logout"
        >
          <span className="material-symbols-outlined text-[18px]">logout</span>
          <span>Logout</span>
        </button>
      </header>

      <main className="mt-20 px-margin-mobile space-y-lg max-w-screen-md mx-auto">

        {/* LOADING SHIMMER SKELETON */}
        {loading ? (
          <div className="space-y-md animate-pulse">
            <div className="h-48 bg-surface-container rounded-2xl"></div>
            <div className="h-32 bg-surface-container rounded-2xl"></div>
          </div>
        ) : role === 'worker' ? (
          /* REDESIGNED MINIMAL MATERIAL DESIGN 3 EMPLOYEE PROFILE PAGE */
          <div className="space-y-6">
            {/* Profile Header Summary */}
            <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/15 shadow-xs flex flex-col items-center text-center space-y-3" id="worker_profile_header">
              <div className="w-20 h-20 rounded-full bg-primary/10 text-primary flex items-center justify-center font-black text-2xl border-2 border-primary/20 shadow-xs">
                {(user?.name || user?.fullName || 'E').slice(0, 2).toUpperCase()}
              </div>
              <div>
                <h2 className="font-headline-sm font-extrabold text-on-surface text-lg sm:text-xl" id="worker_profile_name">
                  {user?.name || user?.fullName || 'Employee'}
                </h2>
                <span className="inline-block mt-1 px-3 py-0.5 bg-primary/10 text-primary font-bold text-xs rounded-full">
                  Employee Profile
                </span>
              </div>
            </div>

            {/* Section 1: Profile Details */}
            <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_worker_profile_info">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wider text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-lg">person</span>
                <span>Profile</span>
              </h3>

              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="worker_emp_id_row">
                  <span className="text-on-surface-variant font-bold">Employee ID</span>
                  <span className="text-on-surface font-extrabold font-mono bg-surface-container px-2.5 py-1 rounded-lg">
                    {user?.workerId ? (user.workerId.startsWith('EMP-') ? user.workerId : `EMP-${user.workerId.slice(-6).toUpperCase()}`) : (user?.id ? `EMP-${user.id.slice(-6).toUpperCase()}` : 'EMP-001')}
                  </span>
                </div>

                <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="worker_business_row">
                  <span className="text-on-surface-variant font-bold">Business</span>
                  <span className="text-on-surface font-extrabold">
                    {bizName || user?.businessName || 'Business Workspace'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="worker_mobile_row">
                  <span className="text-on-surface-variant font-bold">Mobile</span>
                  <span className="text-on-surface font-extrabold">
                    {user?.mobile || user?.mobileNumber || mobile || 'Not Provided'}
                  </span>
                </div>

                <div className="flex justify-between items-center py-2" id="worker_email_row">
                  <span className="text-on-surface-variant font-bold">Email</span>
                  <span className="text-on-surface font-extrabold">
                    {user?.email || user?.emailAddress || email || 'Not Provided'}
                  </span>
                </div>
              </div>
            </section>

            {/* Section 2: Security */}
            <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_worker_security">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wider text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-lg">lock</span>
                <span>Security</span>
              </h3>

              <form onSubmit={handleSavePin} className="space-y-3 text-xs" id="worker_pin_form">
                <p className="font-bold text-on-surface text-xs">Change PIN</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Current PIN */}
                  <div className="flex flex-col gap-1">
                    <label className="text-on-surface-variant font-bold text-[11px]">Current 6-Digit PIN</label>
                    <div className="relative border border-outline-variant/40 rounded-xl flex items-center px-3 bg-surface-container">
                      <input 
                        type={showCurrentPin ? 'text' : 'password'}
                        maxLength={6}
                        required
                        value={currentPin}
                        onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full bg-transparent py-2.5 text-xs font-bold focus:outline-none text-on-surface tracking-widest font-mono"
                        placeholder="Current PIN"
                        id="worker_current_pin_input"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPin(!showCurrentPin)}
                        className="material-symbols-outlined text-outline-variant hover:text-primary transition-colors focus:outline-none cursor-pointer text-base"
                      >
                        {showCurrentPin ? 'visibility_off' : 'visibility'}
                      </button>
                    </div>
                  </div>

                  {/* New PIN */}
                  <div className="flex flex-col gap-1">
                    <label className="text-on-surface-variant font-bold text-[11px]">New 6-Digit PIN</label>
                    <div className="relative border border-outline-variant/40 rounded-xl flex items-center px-3 bg-surface-container">
                      <input 
                        type={showNewPin ? 'text' : 'password'}
                        maxLength={6}
                        required
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full bg-transparent py-2.5 text-xs font-bold focus:outline-none text-on-surface tracking-widest font-mono"
                        placeholder="New PIN"
                        id="worker_new_pin_input"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPin(!showNewPin)}
                        className="material-symbols-outlined text-outline-variant hover:text-primary transition-colors focus:outline-none cursor-pointer text-base"
                      >
                        {showNewPin ? 'visibility_off' : 'visibility'}
                      </button>
                    </div>
                  </div>

                  {/* Confirm PIN */}
                  <div className="flex flex-col gap-1">
                    <label className="text-on-surface-variant font-bold text-[11px]">Confirm New PIN</label>
                    <div className="relative border border-outline-variant/40 rounded-xl flex items-center px-3 bg-surface-container">
                      <input 
                        type={showConfirmPin ? 'text' : 'password'}
                        maxLength={6}
                        required
                        value={confirmPin}
                        onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full bg-transparent py-2.5 text-xs font-bold focus:outline-none text-on-surface tracking-widest font-mono"
                        placeholder="Confirm PIN"
                        id="worker_confirm_pin_input"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPin(!showConfirmPin)}
                        className="material-symbols-outlined text-outline-variant hover:text-primary transition-colors focus:outline-none cursor-pointer text-base"
                      >
                        {showConfirmPin ? 'visibility_off' : 'visibility'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button 
                    type="submit"
                    disabled={isSavingPin}
                    className="px-5 py-2.5 bg-primary text-on-primary font-bold text-xs rounded-full cursor-pointer hover:bg-primary/90 shadow-xs flex items-center gap-1.5 active:scale-95 transition-all"
                    id="btn_worker_change_pin"
                  >
                    <span className="material-symbols-outlined text-base">lock_reset</span>
                    <span>{isSavingPin ? 'Updating...' : 'Change PIN'}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* Section 3: Notifications */}
            <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_worker_notifications">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wider text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-lg">notifications</span>
                <span>Notifications</span>
              </h3>

              <div className="flex justify-between items-center py-2">
                <div className="space-y-0.5">
                  <p className="font-bold text-on-surface text-xs">Push Notifications</p>
                  <p className="text-on-surface-variant text-[11px] leading-tight font-medium">Instant alerts on shift updates, wage payments, and announcements</p>
                </div>
                <button 
                  type="button"
                  onClick={() => setNotifications(!notifications)}
                  className={`w-12 h-6 rounded-full transition-all flex items-center p-0.5 cursor-pointer ${
                    notifications ? 'bg-primary justify-end' : 'bg-outline-variant justify-start'
                  }`}
                  id="btn_worker_toggle_notifications"
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs"></span>
                </button>
              </div>
            </section>

            {/* Section 4: Help & Support */}
            <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_worker_help">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wider text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-lg">help</span>
                <span>Help &amp; Support</span>
              </h3>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Access guides, FAQs, and support resources for attendance, leaves, and wage records.
              </p>
              <button 
                type="button"
                onClick={() => navigate('/worker/help')}
                className="w-full h-11 bg-primary/10 border border-primary/20 hover:bg-primary/20 text-primary font-bold text-xs rounded-2xl flex items-center justify-between px-4 transition-all cursor-pointer"
                id="btn_worker_goto_help"
              >
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-lg">support_agent</span>
                  <span>Open Guides &amp; Support Desk</span>
                </span>
                <span className="material-symbols-outlined text-lg">arrow_forward</span>
              </button>
            </section>

            {/* Section 5: About */}
            <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_worker_about">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wider text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-lg">info</span>
                <span>About</span>
              </h3>

              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="worker_business_wages_row">
                  <span className="text-on-surface-variant font-bold">Business &amp; Wages</span>
                  <span className="text-on-surface font-extrabold">
                    {user?.paymentType || defaultPaymentType || 'Monthly Salary'} Payout Edition
                  </span>
                </div>

                <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="worker_version_row">
                  <span className="text-on-surface-variant font-bold">Version</span>
                  <span className="text-on-surface font-extrabold font-mono">v{displayVersionName}</span>
                </div>

                <div className="flex justify-between items-center pt-2" id="worker_updates_row">
                  <div>
                    <p className="font-bold text-on-surface text-xs">Application Updates</p>
                    <p className="text-[11px] text-on-surface-variant">Check for app updates</p>
                  </div>
                  <button
                    type="button"
                    disabled={checkingUpdate}
                    onClick={handleCheckUpdates}
                    className="px-4 py-2 bg-primary text-on-primary hover:bg-primary/90 disabled:opacity-50 font-bold text-xs rounded-full flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                    id="btn_worker_check_updates"
                  >
                    {checkingUpdate ? (
                      <>
                        <span className="animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full" />
                        <span>Checking...</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-base">update</span>
                        <span>check for updates</span>
                      </>
                    )}
                  </button>
                </div>

                {updateResult && (
                  <div className="p-3 bg-surface-container rounded-2xl text-xs text-on-surface font-medium border border-outline-variant/10 mt-2">
                    {updateResult.message || 'You are running the latest version of Business & Wages.'}
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : (
          <>
            {/* WORKSPACE SUBSCRIPTION & RENEWAL SECTION (Admin only) */}
            {role === 'admin' && (
              <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_subscription_management">
                <div className="flex items-center justify-between border-b border-outline-variant/10 pb-2">
                  <h3 className="font-title-md text-primary font-bold uppercase tracking-wide text-xs flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-amber-500">workspace_premium</span>
                    <span>Workspace Subscription &amp; Access</span>
                  </h3>
                  <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                    subscription?.status === 'EXPIRED'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    {subscription?.status === 'EXPIRED' ? 'Expired' : 'Active Subscription'}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant/20 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-on-surface text-sm">Standard Business Plan</p>
                      <p className="text-xs text-on-surface-variant">
                        {subscription?.expiresAt ? (
                          <>Valid until: <strong className="text-on-surface">{new Date(subscription.expiresAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</strong> ({subscription.daysRemaining} days remaining)</>
                        ) : (
                          'Active Access'
                        )}
                      </p>
                    </div>

                    {/* Flat USD Software Plan Price */}
                    <div className="text-left sm:text-right">
                      <div>
                        <span className="font-black text-lg text-primary">$19.99</span>
                        <span className="text-xs text-on-surface-variant"> USD / month</span>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-on-surface-variant">
                    Software subscriptions are billed in USD only ($19.99/month) via Wise USD bank transfer with Super Admin verification. Your business records, employee rosters, and payroll currency settings remain completely preserved.
                  </p>

                  <div className="pt-1 flex flex-col sm:flex-row gap-2">
                    <button
                      type="button"
                      onClick={() => navigate('/admin/subscription')}
                      className="px-4 py-2.5 bg-primary hover:bg-primary/90 text-on-primary text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-xs cursor-pointer"
                      id="btn_renew_subscription"
                    >
                      <span className="material-symbols-outlined text-base">account_balance</span>
                      <span>Manage Subscription &amp; Wise Billing ($19.99 USD)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate('/admin/services')}
                      className="px-4 py-2.5 bg-surface border border-outline-variant hover:bg-surface-container text-on-surface text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-base">work</span>
                      <span>On-Demand Services</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* BUSINESS PROFILE SECTION (Admin only) */}
            {role === 'admin' && (
              <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_business_profile">
                <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wide text-xs flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">business</span>
                  <span>Business Profile Settings</span>
                </h3>

                <form onSubmit={handleSaveBusinessProfile} className="space-y-sm text-sm">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-sm">
                    {/* Read-Only Business Code */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Business Code (Read-Only)</label>
                      <input 
                        type="text" 
                        readOnly 
                        value={businessCode || ''} 
                        className="bg-surface-container/60 border border-outline-variant/40 rounded-xl py-2 px-3 text-xs font-mono font-bold text-on-surface-variant cursor-not-allowed outline-none"
                        id="biz_code_input"
                      />
                    </div>

                    {/* Business Name */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Business Name</label>
                      <input 
                        type="text" 
                        required
                        value={bizName} 
                        onChange={(e) => setBizName(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface"
                        placeholder="Logistics Ltd."
                        id="biz_name_input"
                      />
                    </div>

                    {/* Owner Name */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Owner Name</label>
                      <input 
                        type="text" 
                        required
                        value={ownerName} 
                        onChange={(e) => setOwnerName(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface"
                        placeholder="Full Name"
                        id="biz_owner_input"
                      />
                    </div>

                    {/* Mobile */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Mobile Number</label>
                      <input 
                        type="tel" 
                        required
                        value={mobile} 
                        onChange={(e) => setMobile(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface"
                        placeholder="Phone Number"
                        id="biz_mobile_input"
                      />
                    </div>

                    {/* Email (Optional) */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Business Email (Optional)</label>
                      <input 
                        type="email" 
                        value={email} 
                        onChange={(e) => setEmail(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface"
                        placeholder="contact@business.com"
                        id="biz_email_input"
                      />
                    </div>

                    {/* Timezone Selection */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Timezone</label>
                      <select 
                        value={timezone} 
                        onChange={(e) => setTimezone(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface cursor-pointer"
                        id="biz_timezone_select"
                      >
                        {TIMEZONES.map(tz => (
                          <option key={tz} value={tz}>{tz}</option>
                        ))}
                      </select>
                    </div>

                    {/* Currency Selection */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Default Currency</label>
                      <select 
                        value={currency} 
                        onChange={(e) => setCurrency(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface cursor-pointer"
                        id="biz_currency_select"
                      >
                        {CURRENCIES.map(curr => (
                          <option key={curr.symbol} value={curr.symbol}>{curr.name}</option>
                        ))}
                      </select>
                    </div>

                    {/* Default Payment Type */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Default Payment Type</label>
                      <select 
                        value={defaultPaymentType} 
                        onChange={(e) => setDefaultPaymentType(e.target.value as any)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface cursor-pointer"
                        id="biz_default_payment_type_select"
                      >
                        <option value="Monthly">Monthly Salary</option>
                        <option value="Daily">Daily Wage</option>
                        <option value="Hourly">Hourly Wage</option>
                      </select>
                    </div>

                    {/* Date Format */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Date Format</label>
                      <select 
                        value={dateFormat} 
                        onChange={(e) => setDateFormat(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface cursor-pointer"
                        id="biz_date_format_select"
                      >
                        <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2026-07-14)</option>
                        <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 14/07/2026)</option>
                        <option value="MM/DD/YYYY">MM/DD/YYYY (e.g. 07/14/2026)</option>
                      </select>
                    </div>

                    {/* Maximum Shift Duration */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Maximum Shift Duration</label>
                      <select 
                        value={maxShiftDuration} 
                        onChange={(e) => setMaxShiftDuration(parseInt(e.target.value, 10) || 14)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface cursor-pointer"
                        id="biz_max_shift_duration_select"
                      >
                        <option value={8}>8 hours</option>
                        <option value={10}>10 hours</option>
                        <option value={12}>12 hours</option>
                        <option value={14}>14 hours (Default)</option>
                        <option value={16}>16 hours</option>
                      </select>
                    </div>

                    {/* Email Notifications */}
                    <div className="flex items-center justify-between py-2 border-t border-outline-variant/10 md:border-t-0 md:pt-4">
                      <div className="space-y-0.5">
                        <p className="font-body-md text-on-surface font-semibold text-xs">Email Notifications</p>
                        <p className="text-on-surface-variant text-[10px] leading-tight font-medium">Receive weekly payroll reports via email</p>
                      </div>
                      <button 
                        type="button"
                        onClick={() => setEmailNotifications(!emailNotifications)}
                        className={`w-11 h-5 rounded-full transition-all flex items-center p-0.5 cursor-pointer ${
                          emailNotifications ? 'bg-primary justify-end' : 'bg-outline-variant justify-start'
                        }`}
                        id="toggle_email_notif"
                      >
                        <span className="w-4 h-4 rounded-full bg-white shadow-sm"></span>
                      </button>
                    </div>

                    {/* Push Notifications */}
                    <div className="flex items-center justify-between py-2 border-t border-outline-variant/10 md:border-t-0 md:pt-4">
                      <div className="space-y-0.5">
                        <p className="font-body-md text-on-surface font-semibold text-xs">Push Notifications</p>
                        <p className="text-on-surface-variant text-[10px] leading-tight font-medium">Receive real-time alerts on mobile device</p>
                      </div>
                      <button 
                        type="button"
                        onClick={() => setPushNotifications(!pushNotifications)}
                        className={`w-11 h-5 rounded-full transition-all flex items-center p-0.5 cursor-pointer ${
                          pushNotifications ? 'bg-primary justify-end' : 'bg-outline-variant justify-start'
                        }`}
                        id="toggle_push_notif"
                      >
                        <span className="w-4 h-4 rounded-full bg-white shadow-sm"></span>
                      </button>
                    </div>

                    {/* Future Payroll Rules */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Payroll Integration Rules (Future)</label>
                      <input 
                        type="text" 
                        value={payrollRules} 
                        onChange={(e) => setPayrollRules(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface"
                        placeholder="e.g. Standard Rules"
                        id="biz_payroll_rules_input"
                      />
                    </div>

                    {/* Future Tax Rules */}
                    <div className="flex flex-col gap-1">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Tax &amp; Statutory Rules (Future)</label>
                      <input 
                        type="text" 
                        value={taxRules} 
                        onChange={(e) => setTaxRules(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface"
                        placeholder="e.g. Standard Tax"
                        id="biz_tax_rules_input"
                      />
                    </div>

                    {/* Future Regional Preferences */}
                    <div className="flex flex-col gap-1 md:col-span-2">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Regional Preferences (Future)</label>
                      <input 
                        type="text" 
                        value={regionalPrefs} 
                        onChange={(e) => setRegionalPrefs(e.target.value)}
                        className="bg-surface-container border border-outline rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary text-on-surface"
                        placeholder="e.g. English - Metric"
                        id="biz_regional_prefs_input"
                      />
                    </div>

                    {/* Approved Leaves Setup */}
                    <div className="flex items-center justify-between py-2 border-t border-outline-variant/10 md:border-t-0 md:pt-4">
                      <div className="space-y-0.5">
                        <p className="font-body-md text-on-surface font-semibold text-xs">Approved Leave is Paid</p>
                        <p className="text-on-surface-variant text-[10px] leading-tight font-medium">Auto-include approved leaves in payable days</p>
                      </div>
                      <button 
                        type="button"
                        onClick={() => setApprovedLeavePaid(!approvedLeavePaid)}
                        className={`w-11 h-5 rounded-full transition-all flex items-center p-0.5 cursor-pointer ${
                          approvedLeavePaid ? 'bg-primary justify-end' : 'bg-outline-variant justify-start'
                        }`}
                        id="toggle_leave_paid"
                      >
                        <span className="w-4 h-4 rounded-full bg-white shadow-sm"></span>
                      </button>
                    </div>
                  </div>

                  {/* Weekly Off Settings */}
                  <div className="space-y-2 pt-2 border-t border-outline-variant/10">
                    <div className="space-y-0.5">
                      <label className="text-on-surface-variant font-bold text-xs uppercase tracking-wide">Weekly Off Settings</label>
                      <p className="text-on-surface-variant text-[10px] leading-tight font-medium">Select non-working weekend days for proper monthly calculations</p>
                    </div>
                    
                    <div className="flex flex-wrap gap-2 pt-1">
                      {DAYS_OF_WEEK.map(day => {
                        const isSelected = weeklyOffs.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => {
                              if (isSelected) {
                                setWeeklyOffs(weeklyOffs.filter(d => d !== day));
                              } else {
                                setWeeklyOffs([...weeklyOffs, day]);
                              }
                            }}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer border ${
                              isSelected 
                                ? 'bg-primary border-primary text-on-primary shadow-sm' 
                                : 'bg-surface-container border-outline-variant text-on-surface-variant hover:bg-surface-container-high'
                            }`}
                            id={`weekly_off_btn_${day}`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Save Button */}
                  <div className="pt-2 flex justify-end">
                    <button 
                      type="submit"
                      disabled={isSavingProfile}
                      className="px-6 py-2.5 bg-primary text-on-primary font-bold text-xs rounded-full cursor-pointer hover:bg-primary-container shadow-sm flex items-center gap-1.5 active:scale-95 transition-all"
                      id="submit_save_profile"
                    >
                      <span className="material-symbols-outlined text-[16px]">save</span>
                      <span>{isSavingProfile ? 'Saving...' : 'Save Profile Settings'}</span>
                    </button>
                  </div>
                </form>
              </section>
            )}

            {/* GEOFENCING & WORK LOCATIONS SECTION (Admin only) */}
            {role === 'admin' && (
              <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_geofencing_settings">
                <GeofencingPage embedded={true} />
              </section>
            )}

            {/* PREFERENCES SECTION (Original preserved) */}
            {role === 'admin' && (
              <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_enterprise_pref">
                <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wide text-xs">
                  Enterprise Configuration
                </h3>

                <div className="space-y-sm text-sm">
                  {/* Pay cycle */}
                  <div className="flex justify-between items-center py-2">
                    <div className="space-y-0.5">
                      <p className="font-body-md text-on-surface font-semibold text-sm">Default Pay Cycle</p>
                      <p className="text-on-surface-variant text-[11px] leading-tight font-medium">Configure payout frequency for employees</p>
                    </div>
                    <select 
                      value={payCycle} 
                      onChange={(e) => setPayCycle(e.target.value)}
                      className="bg-surface-container border border-outline rounded px-2.5 py-1 text-xs font-semibold cursor-pointer outline-none focus:border-primary text-on-surface"
                      id="select_pay_cycle"
                    >
                      <option value="Weekly">Weekly</option>
                      <option value="Bi-Weekly">Bi-Weekly</option>
                      <option value="Monthly">Monthly</option>
                      <option value="Daily">Daily</option>
                    </select>
                  </div>

                  {/* Grace Entry Period */}
                  <div className="flex justify-between items-center py-2 border-t border-outline-variant/10">
                    <div className="space-y-0.5">
                      <p className="font-body-md text-on-surface font-semibold text-sm">Clock-in Grace Period</p>
                      <p className="text-on-surface-variant text-[11px] leading-tight font-medium">Permissible delay before marking worker late</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input 
                        type="number" 
                        value={gracePeriod}
                        onChange={(e) => setGracePeriod(parseInt(e.target.value) || 0)}
                        className="w-16 bg-surface-container border border-outline rounded px-2.5 py-1 text-xs font-semibold text-center text-on-surface"
                        id="input_grace_period"
                      />
                      <span className="text-xs text-on-surface-variant font-bold">mins</span>
                    </div>
                  </div>

                  {/* Worked Hours rate */}
                  <div className="flex justify-between items-center py-2 border-t border-outline-variant/10">
                    <div className="space-y-0.5">
                      <p className="font-body-md text-on-surface font-semibold text-sm">Worked Hours Rate Setup</p>
                      <p className="text-on-surface-variant text-[11px] leading-tight font-medium">Hourly rate multiplier after standard shift</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input 
                        type="number" 
                        step="0.1"
                        value={overtimeRate}
                        onChange={(e) => setOvertimeRate(parseFloat(e.target.value) || 1.0)}
                        className="w-16 bg-surface-container border border-outline rounded px-2.5 py-1 text-xs font-semibold text-center text-on-surface"
                        id="input_overtime_rate"
                      />
                      <span className="text-xs text-on-surface-variant font-bold">x Rate</span>
                    </div>
                  </div>

                  {/* Maximum Shift Duration */}
                  <div className="flex justify-between items-center py-2 border-t border-outline-variant/10">
                    <div className="space-y-0.5">
                      <p className="font-body-md text-on-surface font-semibold text-sm">Maximum Shift Duration</p>
                      <p className="text-on-surface-variant text-[11px] leading-tight font-medium">Auto checkout employees continuously checked in beyond limit</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <select 
                        value={maxShiftDuration} 
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10) || 14;
                          setMaxShiftDuration(val);
                          if (businessCode) {
                            wageService.saveSettings(businessCode, {
                              approvedLeavePaid,
                              weeklyOffDays: weeklyOffs,
                              currency,
                              defaultPaymentType,
                              dateFormat,
                              timezone,
                              maxShiftDurationHours: val,
                              notificationPreferences: { email: emailNotifications, push: pushNotifications }
                            }).then(() => triggerToast('Maximum shift duration updated')).catch(() => {});
                          }
                        }}
                        className="bg-surface-container border border-outline rounded px-2.5 py-1 text-xs font-semibold cursor-pointer outline-none focus:border-primary text-on-surface"
                        id="select_enterprise_max_shift"
                      >
                        <option value={8}>8 hours</option>
                        <option value={10}>10 hours</option>
                        <option value={12}>12 hours</option>
                        <option value={14}>14 hours (Default)</option>
                        <option value={16}>16 hours</option>
                      </select>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ACCOUNT SECTION (Owner/Worker PIN Change and registration stats) */}
            <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_user_account">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wide text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">manage_accounts</span>
                <span>Account Security &amp; Credentials</span>
              </h3>

              {/* Read-Only Credentials Info */}
              <div className="space-y-2 text-xs border-b border-outline-variant/10 pb-3">
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center py-1 gap-1">
                  <span className="text-on-surface-variant font-bold uppercase tracking-wider">Registered Mobile Number</span>
                  <span className="text-on-surface font-black bg-surface-container px-2.5 py-1 rounded-lg text-xs" id="acc_mobile_display">
                    {user?.mobile || user?.mobileNumber || 'Not configured'}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center py-1 gap-1">
                  <span className="text-on-surface-variant font-bold uppercase tracking-wider">Registered Email Address</span>
                  <span className="text-on-surface font-black bg-surface-container px-2.5 py-1 rounded-lg text-xs" id="acc_email_display">
                    {user?.email || user?.emailAddress || 'Not configured'}
                  </span>
                </div>
              </div>

              {/* Password Reset Form */}
              <form onSubmit={handleSavePin} className="space-y-sm text-sm">
                <h4 className="font-bold text-on-surface text-xs uppercase tracking-tight">Change Security Password</h4>
                
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-sm">
                  {/* Current Password */}
                  <div className="flex flex-col gap-1">
                    <label className="text-on-surface-variant font-bold text-xs">Current 6-Digit Password</label>
                    <div className="relative border border-outline rounded-xl flex items-center px-3 bg-surface-container">
                      <input 
                        type={showCurrentPin ? 'text' : 'password'}
                        maxLength={6}
                        required
                        value={currentPin}
                        onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full bg-transparent py-2 text-xs font-semibold focus:outline-none text-on-surface tracking-widest font-mono"
                        placeholder="Current Password"
                        id="input_current_pin"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPin(!showCurrentPin)}
                        className="material-symbols-outlined text-outline-variant hover:text-primary transition-colors focus:outline-none cursor-pointer"
                      >
                        {showCurrentPin ? 'visibility_off' : 'visibility'}
                      </button>
                    </div>
                  </div>

                  {/* New Password */}
                  <div className="flex flex-col gap-1">
                    <label className="text-on-surface-variant font-bold text-xs">New 6-Digit Password</label>
                    <div className="relative border border-outline rounded-xl flex items-center px-3 bg-surface-container">
                      <input 
                        type={showNewPin ? 'text' : 'password'}
                        maxLength={6}
                        required
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full bg-transparent py-2 text-xs font-semibold focus:outline-none text-on-surface tracking-widest font-mono"
                        placeholder="New Password"
                        id="input_new_pin"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPin(!showNewPin)}
                        className="material-symbols-outlined text-outline-variant hover:text-primary transition-colors focus:outline-none cursor-pointer"
                      >
                        {showNewPin ? 'visibility_off' : 'visibility'}
                      </button>
                    </div>
                  </div>

                  {/* Confirm Password */}
                  <div className="flex flex-col gap-1">
                    <label className="text-on-surface-variant font-bold text-xs">Confirm New Password</label>
                    <div className="relative border border-outline rounded-xl flex items-center px-3 bg-surface-container">
                      <input 
                        type={showConfirmPin ? 'text' : 'password'}
                        maxLength={6}
                        required
                        value={confirmPin}
                        onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full bg-transparent py-2 text-xs font-semibold focus:outline-none text-on-surface tracking-widest font-mono"
                        placeholder="Confirm Password"
                        id="input_confirm_pin"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPin(!showConfirmPin)}
                        className="material-symbols-outlined text-outline-variant hover:text-primary transition-colors focus:outline-none cursor-pointer"
                      >
                        {showConfirmPin ? 'visibility_off' : 'visibility'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button 
                    type="submit"
                    disabled={isSavingPin}
                    className="px-6 py-2 bg-primary text-on-primary font-bold text-xs rounded-full cursor-pointer hover:bg-primary-container shadow-sm flex items-center gap-1 hover:shadow active:scale-95 transition-all"
                    id="submit_save_pin"
                  >
                    <span className="material-symbols-outlined text-[16px]">lock_reset</span>
                    <span>{isSavingPin ? 'Updating...' : 'Change Security Password'}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* PREFERENCES (Toggles) */}
            <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_app_pref">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wide text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">notifications</span>
                <span>Notifications &amp; Preferences</span>
              </h3>

              <div className="space-y-sm">
                {/* Toggle Push */}
                <div className="flex justify-between items-center py-2">
                  <div className="space-y-0.5">
                    <p className="font-body-md text-on-surface font-semibold text-sm">Push Notifications</p>
                    <p className="text-on-surface-variant text-[11px] leading-tight font-medium">Instant alerts on clocks, leaves, and direct deposits</p>
                  </div>
                  <button 
                    onClick={() => setNotifications(!notifications)}
                    className={`w-12 h-6 rounded-full transition-all flex items-center p-0.5 cursor-pointer ${
                      notifications ? 'bg-primary justify-end' : 'bg-outline-variant justify-start'
                    }`}
                    id="toggle_push_notifications"
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow-sm"></span>
                  </button>
                </div>

              </div>
            </section>

            {/* BACKUP & RESTORE SECTION (Admin only) */}
            {role === 'admin' && (
              <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_backup_restore">
                <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wide text-xs flex items-center gap-2">
                  <span className="material-symbols-outlined text-[18px]">backup</span>
                  <span>Data Backup &amp; Restore</span>
                </h3>

                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Safeguard your enterprise workspace records. Backup files contain secure copies of employee registries, rosters, shift attendances, leaves, manual corrections, generated wages, and payment receipts.
                </p>

                <div className="flex flex-col sm:flex-row gap-md pt-2">
                  {/* Export Backup */}
                  <button 
                    type="button"
                    onClick={handleExportBackup}
                    className="flex-1 py-3 bg-surface-container-high border border-outline-variant hover:bg-surface-container-highest rounded-xl text-xs font-bold text-on-surface flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                    id="btn_export_backup"
                  >
                    <span className="material-symbols-outlined text-[18px]">download</span>
                    <span>Export Secure JSON Backup</span>
                  </button>

                  {/* Restore Backup */}
                  <div className="flex-1 relative">
                    <input 
                      type="file" 
                      accept=".json"
                      ref={fileInputRef}
                      onChange={handleRestoreBackup}
                      className="hidden"
                      id="input_file_restore"
                    />
                    <button 
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-3 bg-primary/10 border border-primary/25 hover:bg-primary/15 rounded-xl text-xs font-bold text-primary flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                      id="btn_trigger_restore"
                    >
                      <span className="material-symbols-outlined text-[18px]">upload</span>
                      <span>Upload &amp; Restore JSON Backup</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* HELP & SUPPORT DESK */}
            <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_help_support_desk">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wide text-xs flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">help</span>
                <span>Support Desk &amp; Playbooks</span>
              </h3>
              <p className="text-[11px] text-on-surface-variant leading-relaxed">
                Access interactive onboarding workflows, FAQs regarding passcode security, system logs, direct email support, and database restore procedures.
              </p>
              <button 
                type="button"
                onClick={() => navigate(role === 'admin' ? '/admin/help' : '/worker/help')}
                className="w-full h-11 bg-primary hover:bg-primary/95 text-on-primary font-bold text-xs rounded-full flex items-center justify-center gap-2 transition-all cursor-pointer"
                id="btn_settings_goto_help"
              >
                <span className="material-symbols-outlined text-[18px]">support_agent</span>
                <span>Open Guides &amp; Help Desk</span>
              </button>
            </section>

            {/* ABOUT & SYSTEM DIAGNOSTICS */}
            <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md" id="sec_about_system">
              <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wide text-xs flex items-center gap-2 select-none">
                <span className="material-symbols-outlined text-[18px]">info</span>
                <span>About &amp; Version Management</span>
              </h3>

              <div className="space-y-sm text-xs leading-relaxed text-on-surface-variant">
                <div className="flex justify-between border-b border-outline-variant/5 pb-1">
                  <span className="font-semibold">Application Name:</span>
                  <span className="text-on-surface font-black">{CURRENT_VERSION.appName}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1">
                  <span className="font-semibold">Edition:</span>
                  <span className="text-primary font-bold">{displayEdition}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1 select-none">
                  <span className="font-semibold">Version:</span>
                  <span className="text-on-surface font-black">v{displayVersionName}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1">
                  <span className="font-semibold">Build Number:</span>
                  <span className="text-on-surface font-mono font-bold">#{displayBuildNumber}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1 select-none">
                  <span className="font-semibold">Release ID:</span>
                  <span className="text-on-surface font-mono font-bold">{displayReleaseId}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1">
                  <span className="font-semibold">Release Date:</span>
                  <span className="text-on-surface font-semibold">{displayReleaseDate}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1">
                  <span className="font-semibold">Business Code:</span>
                  <span className="text-on-surface font-mono font-bold bg-surface-container px-2 py-0.5 rounded text-[10px]">{businessCode || 'N/A'}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1">
                  <span className="font-semibold">License:</span>
                  <span className="text-on-surface font-semibold">{CURRENT_VERSION.license}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1 items-center">
                  <span className="font-semibold">Database:</span>
                  <div className="flex items-center gap-1">
                    <span className={`w-2 h-2 rounded-full ${backendStatus === 'Online' ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'}`} />
                    <span className="text-on-surface font-bold text-[10px] uppercase">
                      {backendStatus === 'Online' ? 'Connected' : 'Offline Ready'}
                    </span>
                  </div>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1 items-center">
                  <span className="font-semibold">Email Service:</span>
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span className="text-on-surface font-bold text-[10px] uppercase">Operational</span>
                  </div>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1 items-center">
                  <span className="font-semibold">Application Mode:</span>
                  <span className="text-primary font-bold">{isInstalled ? 'Installed PWA (Standalone)' : 'Web Application'}</span>
                </div>
                <div className="flex justify-between border-b border-outline-variant/5 pb-1">
                  <span className="font-semibold">Last Update Check:</span>
                  <span className="text-on-surface font-semibold">{formatLastCheckTime(lastCheckTime)}</span>
                </div>
              </div>

              {!isInstalled && (
                <div className="pt-2">
                  <PWAInstallButton variant="primary" className="w-full justify-center py-3 rounded-xl" />
                </div>
              )}

              {/* Release Notes for Current Version */}
              <div className="bg-surface-container p-3 rounded-xl space-y-1">
                <h4 className="font-bold text-[10px] text-primary uppercase tracking-wider">Current Release Notes</h4>
                <p className="text-[10px] text-on-surface-variant whitespace-pre-line leading-relaxed">
                  {"• Baseline support for local-first operations\n• Secure employee PIN registries & attendance sheets\n• Automated daily wage computation & PDF payroll sheets"}
                </p>
              </div>

              {/* Version & Update Checking Controls */}
              <div className="pt-2 border-t border-outline-variant/10 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-surface-container/30 p-3 rounded-xl">
                  <div className="space-y-0.5">
                    <h4 className="font-bold text-xs text-on-surface">System Updates</h4>
                    <p className="text-[10px] text-on-surface-variant leading-tight">Check for remote application updates, security releases, and APK binaries.</p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <button
                      type="button"
                      disabled={checkingUpdate}
                      onClick={handleCheckUpdates}
                      className="px-5 py-2 bg-primary hover:bg-primary/90 disabled:bg-primary/50 text-on-primary font-bold text-xs rounded-full flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
                      id="btn_check_for_updates"
                    >
                      {checkingUpdate ? (
                        <>
                          <span className="animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full" />
                          <span>Checking...</span>
                        </>
                      ) : (
                        <>
                          <span className="material-symbols-outlined text-[16px]">update</span>
                          <span>Check for Updates</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Display Update Results */}
                <AnimatePresence mode="wait">
                  {updateError && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="bg-red-500/10 border border-red-500/20 text-red-600 p-3 rounded-xl text-[11px] leading-relaxed flex items-start gap-2"
                    >
                      <span className="material-symbols-outlined text-sm mt-0.5">error</span>
                      <span>{updateError}</span>
                    </motion.div>
                  )}

                  {updateResult && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="space-y-3"
                    >
                      {updateResult.maintenanceModeActive ? (
                        <div className="bg-amber-500/10 border border-amber-500/20 text-amber-900 p-4 rounded-xl space-y-2">
                          <div className="flex items-center gap-2 font-bold text-xs text-amber-950">
                            <span className="material-symbols-outlined text-[18px]">engineering</span>
                            <span>System Maintenance in Progress</span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-amber-900">
                            {updateResult.maintenanceMessage || 'System upgrade in progress. Core offline operations remain fully active and secured.'}
                          </p>
                        </div>
                      ) : !updateResult.updateAvailable ? (
                        <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 p-3 rounded-xl text-xs font-bold flex items-center gap-2">
                          <span className="material-symbols-outlined text-[18px]">check_circle</span>
                          <span>You're using the latest version.</span>
                        </div>
                      ) : (
                        <div className={`${updateResult.isMandatory ? 'bg-red-500/10 border border-red-500/20' : 'bg-blue-500/10 border border-blue-500/20'} p-4 rounded-xl space-y-3`}>
                          <div className="flex justify-between items-start">
                            <div className="space-y-1">
                              <span className={`${updateResult.isMandatory ? 'bg-red-600' : 'bg-blue-600'} text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider`}>
                                {updateResult.isMandatory ? 'Forced Security Release' : 'Update Available'}
                              </span>
                              <h5 className={`font-bold text-sm ${updateResult.isMandatory ? 'text-red-950' : 'text-blue-950'}`}>
                                {updateResult.isMandatory ? 'Your version is no longer supported.' : `New Version: v${updateResult.latestVersion}`}
                              </h5>
                              <p className={`text-[10px] opacity-80 font-mono ${updateResult.isMandatory ? 'text-red-900' : 'text-blue-900'}`}>
                                Build: #{updateResult.latestBuild} • Released: {updateResult.latestReleaseDate}
                              </p>
                            </div>
                            {updateResult.isMandatory && (
                              <span className="bg-rose-600 text-white text-[9px] font-black px-2.5 py-1 rounded uppercase tracking-wider animate-pulse">Required</span>
                            )}
                          </div>

                          <div className="space-y-1 text-xs">
                            <h6 className={`font-bold text-[10px] uppercase tracking-wide ${updateResult.isMandatory ? 'text-red-950' : 'text-blue-950'}`}>New Features &amp; Changes:</h6>
                            <p className={`text-[11px] leading-relaxed whitespace-pre-line bg-surface-container/30 p-2.5 rounded-lg font-medium border border-outline-variant/10 ${updateResult.isMandatory ? 'text-red-900' : 'text-blue-900'}`}>
                              {updateResult.releaseNotes}
                            </p>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              onClick={handleUpdateNow}
                              className={`flex-1 py-2.5 ${updateResult.isMandatory ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'} text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer`}
                            >
                              <span className="material-symbols-outlined text-[16px]">download</span>
                              <span>Update Now</span>
                            </button>

                            {!updateResult.isMandatory && (
                              <button
                                type="button"
                                onClick={() => setUpdateResult(null)}
                                className="px-4 py-2.5 bg-surface-container hover:bg-surface-container-high border border-outline-variant text-on-surface font-bold text-xs rounded-lg flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer"
                              >
                                <span>Later</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Legal documents trigger chips */}
              <div className="flex gap-md pt-1">
                <button 
                  type="button"
                  onClick={() => setShowPrivacy(true)}
                  className="flex-1 py-2 bg-surface-container-high rounded-lg text-[10px] font-bold text-on-surface hover:bg-surface-container-highest transition-colors cursor-pointer text-center"
                  id="btn_trigger_privacy"
                >
                  View Privacy Policy
                </button>
                <button 
                  type="button"
                  onClick={() => setShowTerms(true)}
                  className="flex-1 py-2 bg-surface-container-high rounded-lg text-[10px] font-bold text-on-surface hover:bg-surface-container-highest transition-colors cursor-pointer text-center"
                  id="btn_trigger_terms"
                >
                  View Terms of Service
                </button>
              </div>

              {/* Professional Legal Compliance Section */}
              <div className="bg-rose-500/5 border border-rose-500/20 rounded-xl p-4 mt-2 space-y-2" id="about_legal_disclaimer">
                <h4 className="font-bold text-[11px] text-rose-800 uppercase tracking-wide flex items-center gap-1">
                  <span className="material-symbols-outlined text-[15px]">gavel</span>
                  <span>Compliance &amp; Legal Disclaimer</span>
                </h4>
                <p className="text-[10px] text-rose-900 leading-normal">
                  <strong className="text-rose-950 font-bold">Business &amp; Wages</strong> assists businesses with attendance and wage management. 
                  Employers remain responsible for complying with all applicable labour laws, payroll regulations, statutory deductions, tax obligations, overtime requirements (where applicable), and employment laws in their jurisdiction. 
                  Business &amp; Wages does not provide legal, accounting, tax or payroll advice.
                </p>
                <p className="text-[9px] text-on-surface-variant font-mono pt-1">
                  © 2026 Tejastra Tech Distributors. All rights reserved.
                </p>
              </div>
            </section>

            {/* DANGER ZONE (Admin only) */}
            {role === 'admin' && (
              <section className="bg-red-50 border border-red-200 p-md rounded-2xl shadow-sm space-y-md" id="sec_danger_zone">
                <div className="space-y-1">
                  <h3 className="font-title-md text-red-900 font-extrabold text-xs uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[18px]">dangerous</span>
                    <span>Danger Zone</span>
                  </h3>
                  <p className="text-red-800 text-[11px] font-medium leading-relaxed">
                    Once deleted, your business registry, employee history logs, and past wage cycles cannot be restored. Take an export backup prior to purge.
                  </p>
                </div>
                
                <button 
                  type="button"
                  onClick={handleDeleteAllData}
                  className="w-full h-11 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-full flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                  id="btn_purge_data"
                >
                  <span className="material-symbols-outlined text-[18px]">delete_forever</span>
                  <span>Delete All Business Data</span>
                </button>
              </section>
            )}
          </>
        )}

        {/* Global Action Sign Out */}
        <div className="pt-4 pb-12">
          <button 
            onClick={onLogout}
            className="w-full bg-error/10 border border-error/20 hover:bg-error/15 text-error py-4 rounded-full font-title-md text-title-md font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
            id="btn_footer_logout"
          >
            <span className="material-symbols-outlined">logout</span>
            <span>Sign Out of Account</span>
          </button>
        </div>

      </main>

      {/* TOAST NOTIFICATION CONTAINER */}
      <AnimatePresence>
        {toast && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50">
            <motion.div 
              className={`px-4 py-3 rounded-2xl shadow-xl text-white font-bold text-xs flex items-center gap-2 ${
                toast.type === 'success' ? 'bg-emerald-600' : 'bg-rose-600'
              }`}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ type: 'spring', stiffness: 300, damping: 25 }}
              id="settings_toast"
            >
              <span className="material-symbols-outlined text-[18px]">
                {toast.type === 'success' ? 'check_circle' : 'error'}
              </span>
              <span>{toast.message}</span>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PRIVACY POLICY DIALOG */}
      <AnimatePresence>
        {showPrivacy && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <motion.div 
              className="bg-surface w-full max-w-lg rounded-3xl p-lg space-y-md shadow-2xl relative border border-outline-variant/20 max-h-[85vh] overflow-y-auto"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              id="dialog_privacy_policy"
            >
              <div className="flex justify-between items-center border-b border-outline-variant/20 pb-sm">
                <h3 className="font-headline-sm text-primary font-black text-sm uppercase tracking-wide">Privacy Policy</h3>
                <button 
                  onClick={() => setShowPrivacy(false)}
                  className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center hover:bg-surface-container-high transition-colors cursor-pointer"
                  id="btn_close_privacy"
                >
                  <span className="material-symbols-outlined text-on-surface-variant">close</span>
                </button>
              </div>

              <div className="space-y-sm text-xs text-on-surface-variant leading-relaxed">
                <p className="font-bold text-on-surface">1. Local-First &amp; Client-Side Data Storage</p>
                <p>
                  Business &amp; Wages runs on a modern local-first, offline-secure architecture. All raw datasets—including employee listings, attendance time sheets, leave logs, wage rates, and manual adjustment records—are stored strictly inside your browser’s secure Client Cache (localStorage) on your personal device. No data is harvested or transmitted to any centralized third-party servers.
                </p>
                
                <p className="font-bold text-on-surface">2. Absolute Data Ownership</p>
                <p>
                  You own your data completely. You have the absolute right to export, restore, or wipe your data at any time. We do not inspect, analyze, monetize, or restrict access to your local database records.
                </p>
                
                <p className="font-bold text-on-surface">3. Optional Cloud Synchronization</p>
                <p>
                  Future application upgrades may introduce an optional cloud backup feature. Your data will only be synced to safe cloud servers (like Supabase) if you explicitly configure cloud database credentials. Until then, your records remain purely offline on this device.
                </p>
              </div>

              <div className="pt-sm flex justify-end">
                <button 
                  onClick={() => setShowPrivacy(false)}
                  className="px-6 py-2.5 bg-primary text-on-primary font-bold text-xs rounded-full cursor-pointer hover:bg-primary-container transition-all"
                  id="btn_dismiss_privacy"
                >
                  Dismiss
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* TERMS OF SERVICE DIALOG */}
      <AnimatePresence>
        {showTerms && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <motion.div 
              className="bg-surface w-full max-w-lg rounded-3xl p-lg space-y-md shadow-2xl relative border border-outline-variant/20 max-h-[85vh] overflow-y-auto"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              id="dialog_terms_service"
            >
              <div className="flex justify-between items-center border-b border-outline-variant/20 pb-sm">
                <h3 className="font-headline-sm text-primary font-black text-sm uppercase tracking-wide">Terms of Service</h3>
                <button 
                  onClick={() => setShowTerms(false)}
                  className="w-8 h-8 rounded-full bg-surface-container flex items-center justify-center hover:bg-surface-container-high transition-colors cursor-pointer"
                  id="btn_close_terms"
                >
                  <span className="material-symbols-outlined text-on-surface-variant">close</span>
                </button>
              </div>

              <div className="space-y-sm text-xs text-on-surface-variant leading-relaxed">
                <p className="font-bold text-on-surface text-xs text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-xl flex items-center gap-1">
                  <span className="material-symbols-outlined text-[18px]">warning</span>
                  <span>IMPORTANT WAGE MANAGEMENT DISCLAIMER</span>
                </p>
                
                <p>
                  Business &amp; Wages is designed solely as an informational, local-first utility to assist business owners with internal attendance tracking and basic wage estimation. It is <strong>NOT</strong> a statutory payroll calculation system.
                </p>
                
                <p className="font-bold text-on-surface">1. User Compliance Responsibilities</p>
                <p>
                  You are solely responsible for verifying all wage and payroll estimates against your country or region’s local labour laws, minimum wage acts, statutory employee tax withholdings, social security deductions, and other official legal rules.
                </p>
                
                <p className="font-bold text-on-surface">2. Disclaimer of Liability</p>
                <p>
                  Tejastra Tech Distributors and any parent affiliates shall not be liable for any payroll computation errors, incorrect tax estimates, labor compliance violations, or loss of local data resulting from device caching policies or hardware failures.
                </p>
              </div>

              <div className="pt-sm flex justify-end">
                <button 
                  onClick={() => setShowTerms(false)}
                  className="px-6 py-2.5 bg-primary text-on-primary font-bold text-xs rounded-full cursor-pointer hover:bg-primary-container transition-all"
                  id="btn_dismiss_terms"
                >
                  Accept Terms
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </motion.div>
  );
}
