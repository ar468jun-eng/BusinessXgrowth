import React from 'react';
import { useOnlineStatus } from '../utils/useOnlineStatus';
import { WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-6 left-4 right-4 md:left-auto md:right-6 z-50 flex items-center justify-between gap-3 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700/60 max-w-sm mx-auto transition-all animate-bounce-short"
    >
      <div className="flex items-center gap-3">
        <span className="p-2 rounded-xl bg-amber-500/20 text-amber-400">
          <WifiOff className="w-5 h-5" />
        </span>
        <div>
          <p className="text-xs font-bold leading-tight">Offline Mode</p>
          <p className="text-[11px] text-slate-300">Using cached local records. Will sync when reconnected.</p>
        </div>
      </div>
      <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-ping shrink-0" />
    </div>
  );
};
