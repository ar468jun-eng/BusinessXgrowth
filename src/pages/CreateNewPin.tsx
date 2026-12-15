import React, { useState } from 'react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import {
  businessService,
  workerService,
  getActiveAuthSession,
  setActiveAuthSession,
  establishServerSession,
  getAuthenticatedHeaders,
  getLocalData,
  setLocalData,
} from '../services/supabase';
import { LiveActivity } from '../types';

export default function CreateNewPin() {
  const { user, role, businessCode, login, logout } = useAuth();
  const navigate = useNavigate();

  const [newPin, setNewPin] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [confirmPin, setConfirmPin] = useState('');
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!user) {
      setError('Session expired. Please log in again.');
      return;
    }

    // Validation: PIN must contain exactly 6 digits
    if (!newPin || newPin.length !== 6 || !/^\d{6}$/.test(newPin)) {
      setError('PIN must contain exactly 6 digits.');
      return;
    }

    // Validation: Both PINs must match
    if (newPin !== confirmPin) {
      setError('New PIN and Confirm New PIN do not match. Please verify.');
      return;
    }

    setIsSubmitting(true);

    try {
      const activeBizCode = businessCode || user.businessCode || '';
      let freshToken: string | undefined;

      if (role === 'SUPER_ADMIN') {
        const res = await fetch('/api/auth/master-change-password', {
          method: 'POST',
          headers: getAuthenticatedHeaders(),
          body: JSON.stringify({ email: user.email, newPassword: newPin })
        });
        const result = await res.json();
        if (!res.ok || !result.success) {
          throw new Error(result.error || 'Failed to update master password');
        }
        if (result.token) {
          freshToken = result.token;
        }
      } else if (role === 'admin') {
        if (!activeBizCode) {
          throw new Error('Workspace business code is missing.');
        }
        await businessService.updateOwnerPin(activeBizCode, newPin);
      } else {
        const res = await fetch('/api/auth/employee-change-pin', {
          method: 'POST',
          headers: getAuthenticatedHeaders(),
          body: JSON.stringify({ newPin }),
        });
        const result = await res.json().catch(() => ({}));
        if (!res.ok || !result.success) {
          throw new Error(result.error || 'Failed to update employee PIN.');
        }
        if (result.token) {
          freshToken = result.token;
        }
      }

      // Record Audit Log: "User changed PIN after temporary PIN login."
      const dateObj = new Date();
      const todayStr = dateObj.toISOString().split('T')[0];
      const timeStr = dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

      try {
        const localActivities = getLocalData<LiveActivity[]>('live_activities', []);
        const newActivity: LiveActivity = {
          id: `act-pin-${Date.now()}`,
          businessId: activeBizCode || 'SYSTEM',
          workerId: user.id || 'admin',
          workerName: user.name || user.fullName || 'User',
          type: 'CorrectionApproved',
          activity: 'User changed PIN after temporary PIN login.',
          time: timeStr,
          date: todayStr
        };
        localActivities.unshift(newActivity);
        setLocalData('live_activities', localActivities);
      } catch (logErr) {
        console.warn('[CreateNewPin] Failed to record audit log:', logErr);
      }

      // Update Session: Invalidate temporary PIN immediately & mark reset as completed
      const currentSession = getActiveAuthSession();
      const updatedUser = {
        ...(currentSession?.user || user),
        mustChangePassword: false,
        requiresPinReset: false,
        pinStatus: 'Permanent',
        temporaryPin: undefined,
        temporaryPinCreatedAt: undefined
      };

      if (role === 'SUPER_ADMIN') {
        setActiveAuthSession(
          {
            user: updatedUser,
            role: 'SUPER_ADMIN',
            businessCode: 'SYSTEM',
          },
          freshToken
        );
      } else if (role === 'worker' && freshToken) {
        setActiveAuthSession(
          {
            user: updatedUser,
            role: 'worker',
            businessCode: activeBizCode,
          },
          freshToken
        );
      } else {
        await establishServerSession({
          user: updatedUser,
          role: role || 'admin',
          businessCode: activeBizCode,
        });
      }

      await login();

      setIsSubmitting(false);

      // Redirect to Home Dashboard
      const dest = role === 'SUPER_ADMIN' ? '/super-admin/dashboard' : role === 'admin' ? '/admin/dashboard' : '/worker/dashboard';
      navigate(dest, { replace: true });
    } catch (err: any) {
      console.error('[CreateNewPin] Error updating PIN:', err);
      setIsSubmitting(false);
      setError(err?.message || 'Failed to update PIN. Please try again.');
    }
  };

  const handleCancelAndLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center select-none p-4 pt-safe pb-safe overflow-y-auto">
      <motion.main 
        className="w-full max-w-md sm:max-w-lg px-4 py-6 sm:py-8 bg-surface-container-lowest p-6 sm:p-8 rounded-3xl border border-outline-variant/30 shadow-xl flex flex-col items-center my-auto"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        transition={{ duration: 0.25 }}
        id="create_new_pin_container"
      >
        <header className="mb-6 flex flex-col items-center text-center">
          <div className="w-16 h-16 mb-4 rounded-2xl bg-secondary-container flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-on-secondary-container text-[36px]">
              lock_reset
            </span>
          </div>
          <h1 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">
            Create New Security PIN
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant mt-2 text-sm max-w-sm">
            Your temporary PIN has been verified.
            <br />
            Please create a new 6-digit PIN to continue.
          </p>
        </header>

        {error && (
          <div 
            className="w-full mb-5 p-4 bg-error/10 border border-error/30 rounded-xl text-error text-body-md text-center font-bold text-sm flex items-center justify-center gap-2"
            id="pin_validation_error"
          >
            <span className="material-symbols-outlined text-error text-lg">error</span>
            <span>{error}</span>
          </div>
        )}

        <form className="w-full space-y-5" onSubmit={handleUpdatePin}>
          <div className="input-group">
            <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">
              New PIN
            </label>
            <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
              <span className="material-symbols-outlined text-outline mr-3">lock</span>
              <input 
                className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none tracking-widest font-mono font-bold"
                placeholder="Enter 6-digit PIN" 
                type={showNewPin ? 'text' : 'password'}
                maxLength={6}
                inputMode="numeric"
                pattern="\d*"
                required
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                id="new_pin_input"
              />
              <button 
                type="button"
                className="material-symbols-outlined text-outline-variant ml-2 hover:text-primary transition-colors cursor-pointer focus:outline-none"
                onClick={() => setShowNewPin(!showNewPin)}
                title={showNewPin ? 'Hide PIN' : 'Show PIN'}
              >
                {showNewPin ? 'visibility_off' : 'visibility'}
              </button>
            </div>
          </div>

          <div className="input-group">
            <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">
              Confirm New PIN
            </label>
            <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20">
              <span className="material-symbols-outlined text-outline mr-3">lock_clock</span>
              <input 
                className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none tracking-widest font-mono font-bold"
                placeholder="Re-enter 6-digit PIN" 
                type={showConfirmPin ? 'text' : 'password'}
                maxLength={6}
                inputMode="numeric"
                pattern="\d*"
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                id="confirm_pin_input"
              />
              <button 
                type="button"
                className="material-symbols-outlined text-outline-variant ml-2 hover:text-primary transition-colors cursor-pointer focus:outline-none"
                onClick={() => setShowConfirmPin(!showConfirmPin)}
                title={showConfirmPin ? 'Hide PIN' : 'Show PIN'}
              >
                {showConfirmPin ? 'visibility_off' : 'visibility'}
              </button>
            </div>
          </div>

          <div className="pt-2 space-y-3">
            <button 
              type="submit"
              disabled={isSubmitting}
              className="w-full h-14 bg-primary text-on-primary font-bold rounded-xl shadow-md hover:bg-primary-container hover:text-on-primary-container transition-all flex items-center justify-center cursor-pointer font-title-medium disabled:opacity-50"
              id="update_pin_btn"
            >
              {isSubmitting ? (
                <div className="flex items-center gap-2">
                  <div className="w-5 h-5 border-2 border-on-primary border-t-transparent rounded-full animate-spin"></div>
                  <span>Updating PIN...</span>
                </div>
              ) : (
                <span>Update PIN</span>
              )}
            </button>

            <button
              type="button"
              onClick={handleCancelAndLogout}
              className="w-full text-center text-xs text-on-surface-variant hover:text-error transition-colors font-medium py-2 cursor-pointer"
            >
              Cancel and Return to Login
            </button>
          </div>
        </form>
      </motion.main>
    </div>
  );
}
