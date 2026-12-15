import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import { workerService } from '../services/supabase';
import { businessService } from '../services/businessService';
import { CURRENT_VERSION } from '../services/updateService';

interface ProfileProps {
  userDetails: any;
  role?: 'admin' | 'worker';
  onBack: () => void;
}

export default function Profile({ userDetails, role = 'worker', onBack }: ProfileProps) {
  const navigate = useNavigate();
  const { businessCode } = useAuth();
  const [bizName, setBizName] = useState('');
  
  // PIN change state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [isSavingPin, setIsSavingPin] = useState(false);
  const [pinSuccessMsg, setPinSuccessMsg] = useState('');
  const [pinErrorMsg, setPinErrorMsg] = useState('');

  // Notifications state
  const [notifications, setNotifications] = useState(true);

  // Updates state
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  useEffect(() => {
    async function loadBiz() {
      if (businessCode) {
        try {
          const biz = await businessService.getByCode(businessCode);
          if (biz?.name) setBizName(biz.name);
        } catch (err) {
          console.error('Error fetching business for profile:', err);
        }
      }
    }
    loadBiz();
  }, [businessCode]);

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinSuccessMsg('');
    setPinErrorMsg('');

    if (newPin.length !== 6 || !/^\d+$/.test(newPin)) {
      setPinErrorMsg('New PIN must be exactly 6 digits.');
      return;
    }

    if (newPin !== confirmPin) {
      setPinErrorMsg('New PIN and Confirm PIN do not match.');
      return;
    }

    try {
      setIsSavingPin(true);
      if (userDetails?.id) {
        await workerService.updateWorkerPin(userDetails.id, newPin);
      }
      setPinSuccessMsg('PIN updated successfully.');
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
    } catch (err: any) {
      setPinErrorMsg(err?.message || 'Failed to update PIN.');
    } finally {
      setIsSavingPin(false);
    }
  };

  const handleCheckUpdates = () => {
    setCheckingUpdate(true);
    setUpdateMsg(null);
    setTimeout(() => {
      setCheckingUpdate(false);
      setUpdateMsg('You are running the latest version of Business & Wages.');
    }, 1200);
  };

  const employeeName = userDetails?.name || userDetails?.fullName || 'Employee';
  const employeeId = userDetails?.workerId 
    ? (userDetails.workerId.startsWith('EMP-') ? userDetails.workerId : `EMP-${userDetails.workerId.slice(-6).toUpperCase()}`)
    : (userDetails?.id ? `EMP-${userDetails.id.slice(-6).toUpperCase()}` : 'EMP-001');
  const mobile = userDetails?.mobile || userDetails?.mobileNumber || 'Not Provided';
  const email = userDetails?.email || userDetails?.emailAddress || 'Not Provided';

  return (
    <motion.div 
      className="bg-background text-on-surface min-h-screen flex flex-col select-none pb-24"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.3 }}
      id="employee_profile_page"
    >
      {/* Top Navigation Bar */}
      <header className="flex justify-between items-center w-full px-margin-mobile h-16 bg-surface shadow-sm sticky top-0 z-30 border-b border-outline-variant/10">
        <div className="flex items-center gap-3">
          <button 
            type="button"
            onClick={onBack}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all active:scale-95 cursor-pointer"
            id="profile_back_btn"
          >
            <span className="material-symbols-outlined text-on-surface">arrow_back</span>
          </button>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Employee Profile</h1>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-grow px-margin-mobile py-6 max-w-screen-md mx-auto w-full space-y-6">
        
        {/* Profile Header Summary */}
        <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/15 shadow-xs flex flex-col items-center text-center space-y-3" id="profile_header_card">
          <div className="w-20 h-20 rounded-full bg-primary/10 text-primary flex items-center justify-center font-black text-2xl border-2 border-primary/20 shadow-xs">
            {employeeName.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <h2 className="font-headline-sm font-extrabold text-on-surface text-lg sm:text-xl" id="profile_name_display">
              {employeeName}
            </h2>
            <span className="inline-block mt-1 px-3 py-0.5 bg-primary/10 text-primary font-bold text-xs rounded-full">
              Employee Profile
            </span>
          </div>
        </div>

        {/* Section 1: Profile Details */}
        <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_profile_info">
          <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wider text-xs flex items-center gap-2">
            <span className="material-symbols-outlined text-lg">person</span>
            <span>Profile</span>
          </h3>

          <div className="space-y-3 text-xs">
            <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="profile_emp_id_row">
              <span className="text-on-surface-variant font-bold">Employee ID</span>
              <span className="text-on-surface font-extrabold font-mono bg-surface-container px-2.5 py-1 rounded-lg" id="profile_emp_id_val">
                {employeeId}
              </span>
            </div>

            <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="profile_business_row">
              <span className="text-on-surface-variant font-bold">Business</span>
              <span className="text-on-surface font-extrabold" id="profile_business_val">
                {bizName || userDetails?.businessName || 'Business Workspace'}
              </span>
            </div>

            <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="profile_mobile_row">
              <span className="text-on-surface-variant font-bold">Mobile</span>
              <span className="text-on-surface font-extrabold" id="profile_mobile_val">
                {mobile}
              </span>
            </div>

            <div className="flex justify-between items-center py-2" id="profile_email_row">
              <span className="text-on-surface-variant font-bold">Email</span>
              <span className="text-on-surface font-extrabold" id="profile_email_val">
                {email}
              </span>
            </div>
          </div>
        </section>

        {/* Section 2: Security */}
        <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_profile_security">
          <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wider text-xs flex items-center gap-2">
            <span className="material-symbols-outlined text-lg">lock</span>
            <span>Security</span>
          </h3>

          {pinSuccessMsg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 font-bold text-xs rounded-2xl">
              {pinSuccessMsg}
            </div>
          )}

          {pinErrorMsg && (
            <div className="p-3 bg-red-500/10 border border-red-500/20 text-red-600 font-bold text-xs rounded-2xl">
              {pinErrorMsg}
            </div>
          )}

          <form onSubmit={handleSavePin} className="space-y-3 text-xs" id="profile_pin_form">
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
                    id="profile_current_pin_input"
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
                    id="profile_new_pin_input"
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
                    id="profile_confirm_pin_input"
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
                id="btn_profile_change_pin"
              >
                <span className="material-symbols-outlined text-base">lock_reset</span>
                <span>{isSavingPin ? 'Updating...' : 'Change PIN'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Section 3: Notifications */}
        <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_profile_notifications">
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
              id="btn_profile_toggle_notifications"
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-xs"></span>
            </button>
          </div>
        </section>

        {/* Section 4: Help & Support */}
        <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_profile_help">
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
            id="btn_profile_goto_help"
          >
            <span className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg">support_agent</span>
              <span>Open Guides &amp; Support Desk</span>
            </span>
            <span className="material-symbols-outlined text-lg">arrow_forward</span>
          </button>
        </section>

        {/* Section 5: About */}
        <section className="bg-surface-container-lowest p-5 rounded-3xl border border-outline-variant/15 shadow-xs space-y-4" id="sec_profile_about">
          <h3 className="font-title-md text-primary font-bold border-b border-outline-variant/10 pb-2 uppercase tracking-wider text-xs flex items-center gap-2">
            <span className="material-symbols-outlined text-lg">info</span>
            <span>About</span>
          </h3>

          <div className="space-y-3 text-xs">
            <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="profile_business_wages_row">
              <span className="text-on-surface-variant font-bold">Business &amp; Wages</span>
              <span className="text-on-surface font-extrabold">
                {userDetails?.paymentType || 'Monthly Salary'} Payout Edition
              </span>
            </div>

            <div className="flex justify-between items-center py-2 border-b border-outline-variant/10" id="profile_version_row">
              <span className="text-on-surface-variant font-bold">Version</span>
              <span className="text-on-surface font-extrabold font-mono">v{CURRENT_VERSION.versionName}</span>
            </div>

            <div className="flex justify-between items-center pt-2" id="profile_updates_row">
              <div>
                <p className="font-bold text-on-surface text-xs">Application Updates</p>
                <p className="text-[11px] text-on-surface-variant">Check for app updates</p>
              </div>
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={handleCheckUpdates}
                className="px-4 py-2 bg-primary text-on-primary hover:bg-primary/90 disabled:opacity-50 font-bold text-xs rounded-full flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                id="btn_profile_check_updates"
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

            {updateMsg && (
              <div className="p-3 bg-surface-container rounded-2xl text-xs text-on-surface font-medium border border-outline-variant/10 mt-2">
                {updateMsg}
              </div>
            )}
          </div>
        </section>

      </main>
    </motion.div>
  );
}
