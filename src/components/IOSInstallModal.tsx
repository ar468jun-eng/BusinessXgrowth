import React from 'react';
import { Share, PlusSquare, X, Smartphone, ArrowDown } from 'lucide-react';

interface IOSInstallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const IOSInstallModal: React.FC<IOSInstallModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-modal-title"
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 id="ios-modal-title" className="text-base font-black text-slate-900 dark:text-white leading-tight">
                Install on iPhone or iPad
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Add Business &amp; Wages to your Home Screen</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="p-2 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3.5 text-sm text-slate-700 dark:text-slate-300">
          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
            <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 shrink-0">
              <Share className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 dark:text-white block text-xs uppercase tracking-wider text-blue-600">Step 1</span>
              <p className="text-xs sm:text-sm mt-0.5">
                Tap the <strong className="text-slate-900 dark:text-white">Share</strong> icon in the Safari navigation bar at the bottom or top of your screen.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
            <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 shrink-0">
              <PlusSquare className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 dark:text-white block text-xs uppercase tracking-wider text-emerald-600">Step 2</span>
              <p className="text-xs sm:text-sm mt-0.5">
                Scroll through the actions menu and tap <strong className="text-slate-900 dark:text-white">Add to Home Screen</strong>.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
            <div className="p-2 rounded-xl bg-purple-100 dark:purple-900/40 text-purple-600 dark:text-purple-400 shrink-0">
              <ArrowDown className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-slate-900 dark:text-white block text-xs uppercase tracking-wider text-purple-600">Step 3</span>
              <p className="text-xs sm:text-sm mt-0.5">
                Tap <strong className="text-slate-900 dark:text-white">Add</strong> in the top-right corner. The app will launch in full standalone mode with no browser address bar!
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white font-bold text-sm shadow-md transition-colors"
        >
          Got it
        </button>
      </div>
    </div>
  );
};
