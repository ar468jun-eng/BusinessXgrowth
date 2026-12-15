import React, { useState } from 'react';
import { superAdminService, FeatureFlags } from '../../services/superAdminService';
import { useAuth } from '../../providers/AuthProvider';

export default function SuperAdminFeatureFlags() {
  const { user } = useAuth();
  const [flags, setFlags] = useState<FeatureFlags>(superAdminService.getFeatureFlags());

  const handleToggle = (key: keyof FeatureFlags) => {
    const nextVal = !flags[key];
    const updated = superAdminService.toggleFeatureFlag(key, nextVal, user?.email || 'Super Admin');
    setFlags(updated);
  };

  const featureList: { key: keyof FeatureFlags; label: string; desc: string; icon: string }[] = [
    {
      key: 'attendance',
      label: 'Attendance Tracking Module',
      desc: 'Controls daily attendance logging, shift clock-ins, calendar views, and late calculations.',
      icon: 'calendar_clock',
    },
    {
      key: 'payroll',
      label: 'Payroll Ledger & Wages Calculation',
      desc: 'Controls wage calculations, daily wage records, overtime calculations, and slip exports.',
      icon: 'payments',
    },
    {
      key: 'communications',
      label: 'Communications & Announcements',
      desc: 'Controls owner-to-worker notices, chat threads, broadcast alerts, and system notifications.',
      icon: 'campaign',
    },
    {
      key: 'leave',
      label: 'Leave Management Module',
      desc: 'Controls leave request submissions, owner approval workflows, and balance tracking.',
      icon: 'event_busy',
    },
    {
      key: 'notifications',
      label: 'System Notification Center',
      desc: 'Controls in-app alerts, bell notifications, and unread indicator badges.',
      icon: 'notifications',
    },
    {
      key: 'experimentalFeatures',
      label: 'Experimental Features & Beta Adapters',
      desc: 'Controls access to pre-release features and experimental UI enhancements.',
      icon: 'science',
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-serif text-on-surface">Platform Feature Flags</h2>
        <p className="text-xs text-on-surface-variant">
          Dynamically toggle module availability across all workspaces. Every change is logged to the audit registry.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {featureList.map((item) => {
          const enabled = flags[item.key];

          return (
            <div
              key={item.key}
              className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-purple-600 text-xl">{item.icon}</span>
                  <h3 className="font-bold text-sm text-on-surface">{item.label}</h3>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">{item.desc}</p>
              </div>

              <div className="flex items-center justify-between border-t border-outline-variant/60 pt-3">
                <span
                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                    enabled ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-rose-100 text-rose-800 border-rose-200'
                  }`}
                >
                  {enabled ? 'ENABLED' : 'DISABLED'}
                </span>

                <button
                  onClick={() => handleToggle(item.key)}
                  className={`px-4 py-1.5 rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer ${
                    enabled ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100' : 'bg-purple-600 text-white hover:bg-purple-700'
                  }`}
                >
                  {enabled ? 'Disable Module' : 'Enable Module'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
