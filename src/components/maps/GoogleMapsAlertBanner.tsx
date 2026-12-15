import React, { useState, useEffect } from 'react';

export function GoogleMapsAlertBanner() {
  const [alert, setAlert] = useState<{ type: 'auth' | 'quota'; message: string } | null>(null);

  useEffect(() => {
    const handleAuth = () => {
      setAlert({
        type: 'auth',
        message: 'Google Maps API authorization error. Check API key referrer restrictions in Google Cloud Console.',
      });
    };

    const handleQuota = () => {
      setAlert({
        type: 'quota',
        message: 'Google Maps Platform quota limit reached. Geofencing calculations are running in fallback mode.',
      });
    };

    window.addEventListener('gmp-auth-failure', handleAuth);
    window.addEventListener('gmp-quota-exceeded', handleQuota);

    return () => {
      window.removeEventListener('gmp-auth-failure', handleAuth);
      window.removeEventListener('gmp-quota-exceeded', handleQuota);
    };
  }, []);

  if (!alert) return null;

  return (
    <aside aria-label="Google Maps alert" className="bg-amber-500 text-amber-950 px-4 py-2 text-xs font-semibold flex items-center justify-between sticky top-0 z-50 shadow-md">
      <div className="flex items-center gap-2">
        <span className="material-symbols-outlined text-base">warning</span>
        <span>{alert.message}</span>
      </div>
      <button
        onClick={() => setAlert(null)}
        className="p-1 hover:bg-amber-600/50 rounded-md cursor-pointer transition-colors"
        aria-label="Close"
      >
        <span className="material-symbols-outlined text-sm">close</span>
      </button>
    </aside>
  );
}
