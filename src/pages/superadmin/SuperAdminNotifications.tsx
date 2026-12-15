import React, { useState } from 'react';

export default function SuperAdminNotifications() {
  const [notifications, setNotifications] = useState([
    {
      id: 'notif-1',
      title: 'SMTP Delivery High Success Rate',
      message: 'SMTP email gateway processed 100% of outbound password resets with zero bounces.',
      severity: 'INFO',
      timestamp: new Date(Date.now() - 1800000).toLocaleTimeString(),
    },
    {
      id: 'notif-2',
      title: 'Database Auto-Backup Completed',
      message: 'Cloud backup snapshot generated successfully for all workspace schemas.',
      severity: 'INFO',
      timestamp: new Date(Date.now() - 7200000).toLocaleTimeString(),
    },
    {
      id: 'notif-3',
      title: 'Development Super Admin Override Active',
      message: 'Session role elevated to SUPER_ADMIN via VITE_SUPER_ADMIN_EMAILS environment override.',
      severity: 'WARNING',
      timestamp: new Date(Date.now() - 14400000).toLocaleTimeString(),
    },
  ]);

  const clearNotifications = () => {
    setNotifications([]);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold font-serif text-on-surface">Platform Notifications</h2>
          <p className="text-xs text-on-surface-variant">
            System logs, automated alerts, security events, and platform activity feed.
          </p>
        </div>

        {notifications.length > 0 && (
          <button
            onClick={clearNotifications}
            className="px-3 py-1.5 bg-surface border border-outline-variant hover:bg-rose-50 text-rose-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
          >
            Clear All Alerts
          </button>
        )}
      </div>

      <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs p-6 space-y-4">
        {notifications.length === 0 ? (
          <div className="py-12 text-center text-on-surface-variant">
            <span className="material-symbols-outlined text-4xl block mb-2 text-outline">notifications_off</span>
            No pending system alerts. All services running smoothly.
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 rounded-xl border flex items-start justify-between gap-4 ${
                n.severity === 'WARNING'
                  ? 'bg-amber-50/60 border-amber-200 text-amber-950'
                  : 'bg-surface-container-low border-outline-variant text-on-surface'
              }`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`material-symbols-outlined text-xl mt-0.5 ${
                    n.severity === 'WARNING' ? 'text-amber-600' : 'text-purple-600'
                  }`}
                >
                  {n.severity === 'WARNING' ? 'warning' : 'notifications'}
                </span>
                <div>
                  <h4 className="font-bold text-xs sm:text-sm">{n.title}</h4>
                  <p className="text-xs text-on-surface-variant mt-0.5">{n.message}</p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-on-surface-variant shrink-0">{n.timestamp}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
