import React, { useState } from 'react';
import { superAdminService, PlatformSettings } from '../../services/superAdminService';
import { useAuth } from '../../providers/AuthProvider';

export default function SuperAdminSettings() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<PlatformSettings>(superAdminService.getPlatformSettings());
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = superAdminService.updatePlatformSettings(settings, user?.email || 'Super Admin');
    setSettings(updated);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold font-serif text-on-surface">Platform Settings</h2>
        <p className="text-xs text-on-surface-variant">
          Global application branding, timezone, shift parameters, maintenance window mode, and notification defaults.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-6 max-w-3xl">
        <div className="space-y-4 text-xs sm:text-sm">
          <h3 className="text-sm font-bold font-serif text-purple-700 border-b border-outline-variant pb-2">
            General Branding & Versioning
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="font-bold text-on-surface block mb-1">Application Name</label>
              <input
                type="text"
                value={settings.appName}
                onChange={(e) => setSettings({ ...settings, appName: e.target.value })}
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              />
            </div>

            <div>
              <label className="font-bold text-on-surface block mb-1">Platform Version</label>
              <input
                type="text"
                value={settings.version}
                onChange={(e) => setSettings({ ...settings, version: e.target.value })}
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono"
              />
            </div>

            <div>
              <label className="font-bold text-on-surface block mb-1">Primary Timezone</label>
              <select
                value={settings.timezone}
                onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              >
                <option value="Asia/Kolkata (IST)">Asia/Kolkata (IST - UTC+5:30)</option>
                <option value="UTC">Coordinated Universal Time (UTC)</option>
                <option value="America/New_York (EST)">America/New_York (EST)</option>
              </select>
            </div>

            <div>
              <label className="font-bold text-on-surface block mb-1">Default Shift Duration (Hours)</label>
              <input
                type="number"
                value={settings.defaultShiftDurationHours}
                onChange={(e) => setSettings({ ...settings, defaultShiftDurationHours: Number(e.target.value) })}
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              />
            </div>
          </div>

          <h3 className="text-sm font-bold font-serif text-purple-700 border-b border-outline-variant pb-2 pt-2">
            Maintenance Mode & Infrastructure
          </h3>

          <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between">
            <div>
              <span className="font-bold text-amber-950 text-xs sm:text-sm block">Global Maintenance Mode</span>
              <p className="text-xs text-amber-800">
                When enabled, non-super-admin users will see a maintenance message upon login.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSettings({ ...settings, maintenanceMode: !settings.maintenanceMode })}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                settings.maintenanceMode ? 'bg-amber-600 text-white' : 'bg-surface text-on-surface border border-outline-variant'
              }`}
            >
              {settings.maintenanceMode ? 'ENABLED' : 'DISABLED'}
            </button>
          </div>
        </div>

        {saved && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl">
            Platform settings saved successfully!
          </div>
        )}

        <div className="pt-2 text-right">
          <button
            type="submit"
            className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            Save Platform Settings
          </button>
        </div>
      </form>
    </div>
  );
}
