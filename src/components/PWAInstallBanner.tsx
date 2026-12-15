import React, { useState } from 'react';
import { usePWAInstall } from '../utils/usePWAInstall';
import { Download, Smartphone, X, Sparkles } from 'lucide-react';
import { IOSInstallModal } from './IOSInstallModal';

export const PWAInstallBanner: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isDismissed, install, dismiss } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);

  // Hide if already running installed standalone or dismissed
  if (isInstalled || isDismissed) {
    return null;
  }

  // Show if installable prompt is ready OR if on iOS device
  const canShow = isInstallable || isIOS;
  if (!canShow) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSModal(true);
    }
  };

  return (
    <>
      <div
        role="region"
        aria-label="App Installation Offer"
        className="fixed top-3 left-3 right-3 sm:left-auto sm:right-4 sm:top-4 z-40 max-w-md mx-auto sm:mx-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3.5 sm:p-4 rounded-2xl shadow-xl border border-blue-100 dark:border-slate-800 transition-all animate-slide-down"
      >
        <div className="flex items-start gap-3">
          <img
            src="/pwa-192x192.png"
            alt="Business & Wages Icon"
            className="w-11 h-11 rounded-xl shadow-xs shrink-0 object-cover"
          />

          <div className="flex-1 min-w-0 pr-6">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                Install Business &amp; Wages
              </span>
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300">
                <Sparkles className="w-2.5 h-2.5" /> PWA
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1 sm:line-clamp-none">
              Instant launch, works offline, and keeps attendance records at your fingertips.
            </p>

            <div className="flex items-center gap-2 mt-2.5">
              <button
                type="button"
                onClick={handleAction}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition active:scale-95"
              >
                {isIOS ? (
                  <>
                    <Smartphone className="w-3.5 h-3.5" /> Add to Home Screen
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" /> Install App
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => dismiss(7)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-800 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Not now
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dismiss(7)}
            aria-label="Dismiss install prompt"
            className="absolute top-2.5 right-2.5 p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <IOSInstallModal isOpen={showIOSModal} onClose={() => setShowIOSModal(false)} />
    </>
  );
};
