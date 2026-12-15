import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { setActiveAuthSession } from '../services/supabase';

interface ActivateAccountProps {
  onBack: () => void;
  onNavigate: (route: string) => void;
  onLoginSuccess?: () => void;
}

export default function ActivateAccount({ onBack, onNavigate, onLoginSuccess }: ActivateAccountProps) {
  // Step 1 states: Activation Verification
  const [emailAddress, setEmailAddress] = useState(() => {
    try {
      const hash = window.location.hash || '';
      const queryIndex = hash.indexOf('?');
      if (queryIndex !== -1) {
        const params = new URLSearchParams(hash.substring(queryIndex));
        return params.get('email') || '';
      }
    } catch (e) {
      // ignore
    }
    return '';
  });
  const [activationPin, setActivationPin] = useState('');
  const [showActivationPin, setShowActivationPin] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState('');

  // Step 2 states: PIN Creation
  const [pendingEmployee, setPendingEmployee] = useState<any | null>(null);
  const [pendingBusinessName, setPendingBusinessName] = useState<string>('');
  const [activationToken, setActivationToken] = useState<string>('');
  const [newPin, setNewPin] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [confirmPin, setConfirmPin] = useState('');
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [isActivating, setIsActivating] = useState(false);

  // Step 3 states: Activation Success Confirmation Screen
  const [isSuccess, setIsSuccess] = useState(false);
  const [successBusinessName, setSuccessBusinessName] = useState('');
  const [successEmployeeName, setSuccessEmployeeName] = useState('');

  // Handle Step 1 Submit: Verification via authoritative backend
  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const targetEmail = emailAddress.trim().toLowerCase();
    if (!targetEmail) return setError('Registered Email Address is required.');
    
    if (activationPin.length !== 6 || !/^\d+$/.test(activationPin)) {
      return setError('Activation Password must be exactly 6 numeric digits.');
    }

    setIsVerifying(true);

    try {
      const res = await fetch('/api/auth/employee-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: targetEmail,
          pin: activationPin.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success || !data.worker || !data.token) {
        setError(data.error || 'Verification failed. Invalid Email Address or Activation Password.');
        setIsVerifying(false);
        return;
      }

      setPendingEmployee(data.worker);
      setPendingBusinessName(data.business?.name || data.worker.businessCode || 'Your Workspace');
      setActivationToken(data.token);
      setIsVerifying(false);
    } catch (err: any) {
      setIsVerifying(false);
      setError(err?.message || 'Verification error. Please try again.');
    }
  };

  // Handle Step 2 Submit: Permanent PIN Update via authoritative backend
  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPin.length !== 6 || !/^\d+$/.test(newPin)) {
      return setError('Password must be exactly 6 numeric digits.');
    }

    if (newPin !== confirmPin) {
      return setError('Passwords do not match. Please verify.');
    }

    setIsActivating(true);

    try {
      localStorage.setItem('last_activated_business_code', pendingEmployee.businessCode);

      const res = await fetch('/api/auth/employee-change-pin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activationToken}`,
        },
        body: JSON.stringify({ newPin }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.worker || !data.token) {
        throw new Error(data.error || 'Error completing account activation. Please try again.');
      }

      const activatedWorker = data.worker;
      const bName = pendingBusinessName || activatedWorker.businessCode || 'Your Workspace';

      setSuccessBusinessName(bName);
      setSuccessEmployeeName(activatedWorker.fullName);

      const sessionUser = {
        id: activatedWorker.id,
        workerId: activatedWorker.id,
        employeeCode: activatedWorker.employeeCode,
        name: activatedWorker.fullName,
        email: activatedWorker.emailAddress,
        mobile: activatedWorker.mobileNumber,
        paymentType: activatedWorker.paymentType,
        salaryAmount: activatedWorker.salaryAmount,
        joiningDate: activatedWorker.joiningDate,
        avatarUrl: activatedWorker.avatarUrl,
        businessName: bName,
        businessCode: activatedWorker.businessCode,
        address: activatedWorker.address || '',
        emergencyContact: activatedWorker.emergencyContact || '',
        personalNotes: activatedWorker.personalNotes || '',
        pinStatus: 'Permanent',
        mustChangePassword: false,
        requiresPinReset: false,
        invitationStatus: 'Accepted',
        status: 'Active',
        profileCompleted: true,
        lastLoginAt: new Date().toISOString()
      };

      setActiveAuthSession(
        {
          user: sessionUser,
          role: 'worker',
          businessCode: activatedWorker.businessCode
        },
        data.token
      );

      setIsActivating(false);
      setIsSuccess(true);

    } catch (err: any) {
      setIsActivating(false);
      setError(err?.message || 'Error completing account activation. Please try again.');
    }
  };

  // Trigger actual redirection to dashboard
  const handleContinueToDashboard = () => {
    if (onLoginSuccess) {
      onLoginSuccess();
    } else {
      onNavigate('dashboard');
    }
  };

  return (
    <motion.div 
      className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center select-none p-4"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.3 }}
      id="activate_account_page"
    >
      <main className="w-full max-w-md bg-surface-container-lowest p-6 md:p-8 rounded-3xl border border-outline-variant/30 shadow-xl flex flex-col items-center">
        
        <AnimatePresence mode="wait">
          {isSuccess ? (
            // --- STEP 3: ACTIVATION SUCCESS CONFIRMATION SCREEN ---
            <motion.div
              key="step-success"
              className="w-full space-y-6 text-center"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              id="activation_success_step"
            >
              <header className="flex flex-col items-center">
                <div className="w-20 h-20 mb-4 rounded-full bg-emerald-100 flex items-center justify-center shadow-md text-emerald-600 animate-bounce">
                  <span className="material-symbols-outlined text-[48px]">
                    check_circle
                  </span>
                </div>
                <h1 className="font-headline-md text-headline-md text-primary font-extrabold tracking-tight" id="success_title">
                  Account Activated Successfully
                </h1>
                <p className="font-body-md text-body-md text-on-surface-variant mt-2 text-sm">
                  Your account has been activated successfully. Welcome to Business & Wages.
                </p>
              </header>

              <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant/20 space-y-3 text-left">
                <div className="flex justify-between items-center text-sm border-b border-outline-variant/10 pb-2">
                  <span className="text-on-surface-variant font-bold text-xs uppercase tracking-wider">Business Name</span>
                  <span className="text-on-surface font-black text-right">{successBusinessName}</span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-on-surface-variant font-bold text-xs uppercase tracking-wider">Employee Name</span>
                  <span className="text-on-surface font-black text-right">{successEmployeeName}</span>
                </div>
              </div>

              <div className="pt-4">
                <button 
                  onClick={handleContinueToDashboard}
                  className="w-full bg-primary text-on-primary font-title-lg h-[56px] rounded-full shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer hover:bg-primary-container font-extrabold"
                  id="continue_dashboard_btn"
                >
                  <span>Continue to Dashboard</span>
                  <span className="material-symbols-outlined">arrow_forward</span>
                </button>
              </div>
            </motion.div>
          ) : !pendingEmployee ? (
            // --- STEP 1: VERIFY TEMPORARY DETAILS ---
            <motion.div
              key="step-verify"
              className="w-full space-y-6"
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 10 }}
              transition={{ duration: 0.2 }}
              id="verification_step"
            >
              <header className="flex flex-col items-center text-center">
                <div className="w-16 h-16 mb-4 rounded-2xl bg-primary-container flex items-center justify-center shadow-sm">
                  <span className="material-symbols-outlined text-on-primary-container text-[40px]">
                    how_to_reg
                  </span>
                </div>
                <h1 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">Activate Account</h1>
                <p className="font-body-md text-body-md text-on-surface-variant mt-2 text-sm">
                  Enter your registered email address and the Activation Password sent by your employer.
                </p>
              </header>

              {error && (
                <div className="p-4 bg-error/10 border border-error/20 rounded-xl text-error text-body-md text-center font-bold" id="error_alert">
                  {error}
                </div>
              )}

              <form className="space-y-4" onSubmit={handleVerify}>
                {/* Registered Email Field */}
                <div className="input-group">
                  <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">Registered Email Address</label>
                  <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                    <span className="material-symbols-outlined text-outline mr-3">mail</span>
                    <input 
                      className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
                      placeholder="name@domain.com" 
                      type="email"
                      required
                      autoFocus
                      value={emailAddress}
                      onChange={(e) => setEmailAddress(e.target.value)}
                      id="email_address_input"
                    />
                  </div>
                </div>

                 {/* Activation Password Field */}
                <div className="input-group">
                  <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">Activation Password</label>
                  <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                    <span className="material-symbols-outlined text-outline mr-3">lock</span>
                    <input 
                      className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none tracking-widest font-mono"
                      placeholder="6-digit Activation Password" 
                      type={showActivationPin ? 'text' : 'password'}
                      maxLength={6}
                      inputMode="numeric"
                      required
                      value={activationPin}
                      onChange={(e) => setActivationPin(e.target.value.replace(/\D/g, ''))}
                      id="temporary_pin_input"
                    />
                    <button 
                      type="button"
                      className="material-symbols-outlined text-outline-variant ml-2 hover:text-primary transition-colors cursor-pointer focus:outline-none"
                      onClick={() => setShowActivationPin(!showActivationPin)}
                    >
                      {showActivationPin ? 'visibility_off' : 'visibility'}
                    </button>
                  </div>
                </div>

                <div className="pt-4 flex gap-3 w-full">
                  <button 
                    type="button"
                    onClick={onBack}
                    className="flex-grow bg-surface-container text-on-surface font-title-medium h-12 rounded-full hover:bg-surface-container-high transition-colors cursor-pointer font-bold"
                    id="back_btn"
                  >
                    Cancel
                  </button>
                  <button 
                    className="flex-grow bg-primary text-on-primary font-title-lg h-12 rounded-full shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer hover:bg-primary-container font-bold"
                    type="submit"
                    disabled={isVerifying}
                    id="verify_btn"
                  >
                    {isVerifying ? 'Verifying...' : 'Activate Account'}
                  </button>
                </div>
              </form>
            </motion.div>
          ) : (
            // --- STEP 2: CREATE SECURE PERMANENT 6-DIGIT PIN ---
            <motion.div
              key="step-pin"
              className="w-full space-y-6"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.2 }}
              id="set_pin_step"
            >
              <header className="flex flex-col items-center text-center">
                <div className="w-16 h-16 mb-4 rounded-2xl bg-secondary-container flex items-center justify-center shadow-sm">
                  <span className="material-symbols-outlined text-on-secondary-container text-[40px]">
                    lock_reset
                  </span>
                </div>
                <h1 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">Create New Password</h1>
                <p className="font-body-md text-body-md text-on-surface-variant mt-2 text-sm">
                  Welcome, <strong>{pendingEmployee.fullName}</strong>. Please choose a secure 6-digit numeric Password for future sign-ins.
                </p>
              </header>

              {error && (
                <div className="p-4 bg-error/10 border border-error/20 rounded-xl text-error text-body-md text-center font-bold" id="pin_error_alert">
                  {error}
                </div>
              )}

              <form className="space-y-4" onSubmit={handleActivate}>
                {/* Create 6-Digit Password Field */}
                <div className="input-group">
                  <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">Create New 6-Digit Password</label>
                  <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                    <span className="material-symbols-outlined text-outline mr-3">lock</span>
                    <input 
                      className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none tracking-widest font-mono"
                      placeholder="6-digit Password" 
                      type={showNewPin ? 'text' : 'password'}
                      maxLength={6}
                      inputMode="numeric"
                      required
                      autoFocus
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                      id="new_pin_input"
                    />
                    <button 
                      type="button"
                      className="material-symbols-outlined text-outline-variant ml-2 hover:text-primary transition-colors cursor-pointer focus:outline-none"
                      onClick={() => setShowNewPin(!showNewPin)}
                    >
                      {showNewPin ? 'visibility_off' : 'visibility'}
                    </button>
                  </div>
                </div>

                {/* Confirm 6-Digit Password Field */}
                <div className="input-group">
                  <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">Confirm New 6-Digit Password</label>
                  <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                    <span className="material-symbols-outlined text-outline mr-3">lock</span>
                    <input 
                      className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none tracking-widest font-mono"
                      placeholder="Confirm 6-digit Password" 
                      type={showConfirmPin ? 'text' : 'password'}
                      maxLength={6}
                      inputMode="numeric"
                      required
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                      id="confirm_pin_input"
                    />
                    <button 
                      type="button"
                      className="material-symbols-outlined text-outline-variant ml-2 hover:text-primary transition-colors cursor-pointer focus:outline-none"
                      onClick={() => setShowConfirmPin(!showConfirmPin)}
                    >
                      {showConfirmPin ? 'visibility_off' : 'visibility'}
                    </button>
                  </div>
                </div>

                <div className="pt-4 flex gap-3 w-full">
                  <button 
                    type="button"
                    onClick={() => {
                      setPendingEmployee(null);
                      setNewPin('');
                      setConfirmPin('');
                      setError('');
                    }}
                    className="flex-grow bg-surface-container text-on-surface font-title-medium h-12 rounded-full hover:bg-surface-container-high transition-colors cursor-pointer font-bold"
                    id="cancel_pin_btn"
                  >
                    Cancel
                  </button>
                  <button 
                    className="flex-grow bg-primary text-on-primary font-title-lg h-12 rounded-full shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer hover:bg-primary-container font-bold"
                    type="submit"
                    disabled={isActivating}
                    id="save_password_btn"
                  >
                    {isActivating ? 'Updating Password...' : 'Save & Login'}
                  </button>
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        <footer className="mt-8 text-center w-full">
          <p className="font-body-md text-body-md text-on-surface-variant text-xs">
            Need help?{' '}
            <button
              type="button"
              onClick={() => onNavigate('contact_support')}
              className="text-primary font-bold hover:underline cursor-pointer"
              id="activate_contact_support_btn"
            >
              Contact Support
            </button>
          </p>
        </footer>
      </main>
    </motion.div>
  );
}
