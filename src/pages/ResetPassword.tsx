import React from 'react';
import { motion } from 'motion/react';

interface ResetPasswordProps {
  onNavigate: (route: string) => void;
}

export default function ResetPassword({ onNavigate }: ResetPasswordProps) {
  return (
    <div className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center select-none p-4">
      <main className="w-full max-w-md px-4 py-8 bg-surface-container-lowest p-8 rounded-3xl border border-outline-variant/30 shadow-xl flex flex-col items-center text-center">
        <motion.div
          className="w-full space-y-6 flex flex-col items-center"
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
        >
          <div className="w-16 h-16 rounded-2xl bg-primary-container flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-on-primary-container text-[40px]">
              vibration
            </span>
          </div>

          <div className="space-y-2">
            <h1 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">In-App PIN Reset</h1>
            <p className="text-on-surface-variant text-sm leading-relaxed">
              Password and PIN resets are now handled directly inside the mobile application using temporary PINs.
            </p>
            <p className="text-xs text-on-surface-variant mt-2">
              If you requested a temporary PIN, check your email for the 6-digit code and enter it on the Login screen.
            </p>
          </div>

          <button
            onClick={() => onNavigate('login')}
            className="w-full h-12 bg-primary text-on-primary font-bold rounded-full cursor-pointer hover:bg-primary-container transition-colors"
          >
            Go to Login
          </button>

          <p className="font-body-md text-body-md text-on-surface-variant text-xs mt-2">
            Need help?{' '}
            <button
              type="button"
              onClick={() => onNavigate('contact_support')}
              className="text-primary font-bold hover:underline cursor-pointer"
              id="reset_contact_support_btn"
            >
              Contact Support
            </button>
          </p>
        </motion.div>
      </main>
    </div>
  );
}
