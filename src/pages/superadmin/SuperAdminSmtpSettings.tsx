import React, { useState, useEffect } from 'react';
import adminApiClient from '../../services/adminApiClient';
import { useAuth } from '../../providers/AuthProvider';

interface SmtpPublicConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  user: string;
  fromEmail: string;
  fromName: string;
  enabled: boolean;
  hasPassword: boolean;
  maskedPassword?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export default function SuperAdminSmtpSettings() {
  const { user } = useAuth();
  const [config, setConfig] = useState<SmtpPublicConfig>({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    requireTLS: true,
    user: 'business.wages@gmail.com',
    fromEmail: 'business.wages@gmail.com',
    fromName: 'Business & Wages Notifications',
    enabled: true,
    hasPassword: true,
    maskedPassword: '****************',
  });

  const [passwordInput, setPasswordInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState('');
  const [saveError, setSaveError] = useState('');

  // Test Email State
  const [testRecipient, setTestRecipient] = useState(user?.email || 'business.wages@gmail.com');
  const [testingConnection, setTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; details?: any } | null>(null);

  const loadConfig = async () => {
    setLoading(true);
    setSaveError('');
    try {
      const res = await adminApiClient.get('/api/admin/system/smtp');
      if (res.success && res.smtp) {
        setConfig(res.smtp);
      }
    } catch (err: any) {
      setSaveError(err.message || 'Failed to fetch SMTP configuration');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const applyPreset = (preset: 'GMAIL' | 'MAILJET' | 'BREVO' | 'CUSTOM') => {
    if (preset === 'GMAIL') {
      setConfig((prev) => ({
        ...prev,
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        requireTLS: true,
        user: prev.user || 'business.wages@gmail.com',
        fromEmail: prev.fromEmail || 'business.wages@gmail.com',
        fromName: prev.fromName || 'Business & Wages Notifications',
      }));
    } else if (preset === 'MAILJET') {
      setConfig((prev) => ({
        ...prev,
        host: 'in-v3.mailjet.com',
        port: 587,
        secure: false,
        requireTLS: true,
        fromName: 'Business & Wages Notifications',
      }));
    } else if (preset === 'BREVO') {
      setConfig((prev) => ({
        ...prev,
        host: 'smtp-relay.brevo.com',
        port: 587,
        secure: false,
        requireTLS: true,
        fromName: 'Business & Wages Notifications',
      }));
    } else {
      setConfig((prev) => ({
        ...prev,
        host: '',
        port: 587,
        secure: false,
        requireTLS: true,
      }));
    }
    setSaveSuccess(`Applied ${preset} preset template. Remember to save changes.`);
    setTimeout(() => setSaveSuccess(''), 4000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveSuccess('');
    setSaveError('');

    try {
      const payload: any = {
        host: config.host,
        port: Number(config.port),
        secure: config.secure,
        requireTLS: config.requireTLS,
        user: config.user,
        fromEmail: config.fromEmail,
        fromName: config.fromName,
        enabled: config.enabled,
      };

      if (passwordInput.trim()) {
        payload.pass = passwordInput.trim();
      }

      const res = await adminApiClient.post('/api/admin/system/smtp', payload);
      if (res.success && res.smtp) {
        setConfig(res.smtp);
        setPasswordInput('');
        setSaveSuccess('SMTP configuration updated successfully and credentials secured!');
      } else {
        throw new Error(res.error || 'Failed to save SMTP configuration');
      }
    } catch (err: any) {
      setSaveError(err.message || 'Error updating SMTP configuration');
    } finally {
      setSaving(false);
      setTimeout(() => setSaveSuccess(''), 5000);
    }
  };

  const handleTestSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testRecipient.trim()) {
      setTestResult({ success: false, message: 'Please provide a valid recipient email address for testing.' });
      return;
    }

    setTestingConnection(true);
    setTestResult(null);

    try {
      const res = await adminApiClient.post('/api/admin/system/smtp/test', {
        recipient: testRecipient.trim(),
      });
      setTestResult(res);
    } catch (err: any) {
      setTestResult({
        success: false,
        message: err.message || 'SMTP connectivity test failed.',
      });
    } finally {
      setTestingConnection(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center">
        <span className="material-symbols-outlined text-3xl animate-spin text-purple-600">progress_activity</span>
        <p className="text-xs text-on-surface-variant mt-2 font-medium">Loading SMTP Gateway Settings...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-purple-600 text-2xl">mail</span>
            <h2 className="text-xl font-bold font-serif text-on-surface">SMTP & Email Configuration</h2>
          </div>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Configure outbound SMTP mail server, authentication credentials, delivery state, and verify gateway connectivity.
          </p>
        </div>

        <button
          onClick={loadConfig}
          className="px-3 py-1.5 bg-surface border border-outline-variant hover:bg-surface-container rounded-xl text-xs font-semibold text-on-surface transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
        >
          <span className="material-symbols-outlined text-base">refresh</span>
          <span>Refresh</span>
        </button>
      </div>

      {/* Gateway Status Summary Card */}
      <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center ${
              config.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'
            }`}
          >
            <span className="material-symbols-outlined text-2xl">
              {config.enabled ? 'check_circle' : 'cancel'}
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-on-surface">Email Delivery Service</span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                  config.enabled
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-100 text-rose-800 border border-rose-200'
                }`}
              >
                {config.enabled ? 'Active / Enabled' : 'Disabled'}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant font-mono mt-0.5">
              Host: {config.host}:{config.port} • Sender: {config.fromEmail || config.user}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setConfig({ ...config, enabled: !config.enabled })}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-xs ${
              config.enabled
                ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            <span className="material-symbols-outlined text-sm">
              {config.enabled ? 'pause' : 'play_arrow'}
            </span>
            <span>{config.enabled ? 'Disable Outbound Delivery' : 'Enable Outbound Delivery'}</span>
          </button>
        </div>
      </div>

      {/* Provider Preset Buttons */}
      <div className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-xs space-y-2">
        <label className="text-xs font-bold uppercase tracking-wider text-on-surface-variant block">
          Quick Provider Presets
        </label>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            type="button"
            onClick={() => applyPreset('GMAIL')}
            className="px-3.5 py-1.5 bg-surface-container hover:bg-surface-container-high rounded-xl text-on-surface font-semibold border border-outline-variant transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-red-500 text-base">mail</span>
            <span>Gmail SMTP (587 / TLS)</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('MAILJET')}
            className="px-3.5 py-1.5 bg-surface-container hover:bg-surface-container-high rounded-xl text-on-surface font-semibold border border-outline-variant transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-amber-500 text-base">flight_takeoff</span>
            <span>Mailjet (587 / TLS)</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('BREVO')}
            className="px-3.5 py-1.5 bg-surface-container hover:bg-surface-container-high rounded-xl text-on-surface font-semibold border border-outline-variant transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-blue-500 text-base">send</span>
            <span>Brevo / Sendinblue (587)</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset('CUSTOM')}
            className="px-3.5 py-1.5 bg-surface-container hover:bg-surface-container-high rounded-xl text-on-surface font-semibold border border-outline-variant transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-purple-600 text-base">tune</span>
            <span>Custom Provider</span>
          </button>
        </div>
      </div>

      {/* Notification Banners */}
      {saveSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-semibold flex items-center gap-2 shadow-xs">
          <span className="material-symbols-outlined text-emerald-600">check_circle</span>
          <span>{saveSuccess}</span>
        </div>
      )}

      {saveError && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-semibold flex items-center gap-2 shadow-xs">
          <span className="material-symbols-outlined text-rose-600">error</span>
          <span>{saveError}</span>
        </div>
      )}

      {/* Main Settings Form */}
      <form onSubmit={handleSave} className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-6">
        <div className="border-b border-outline-variant pb-3 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold font-serif text-on-surface">SMTP Server & Authentication Parameters</h3>
            <p className="text-xs text-on-surface-variant">Update transmission hosts and authenticated credentials securely.</p>
          </div>
          <span className="text-[11px] font-mono text-on-surface-variant/70">
            Last modified: {config.updatedAt ? new Date(config.updatedAt).toLocaleString() : 'System Default'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs sm:text-sm">
          {/* SMTP Host */}
          <div className="sm:col-span-2">
            <label className="font-bold text-on-surface block mb-1">
              SMTP Host Server <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={config.host}
              onChange={(e) => setConfig({ ...config, host: e.target.value })}
              placeholder="e.g. smtp.gmail.com or in-v3.mailjet.com"
              className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-xs"
            />
          </div>

          {/* Port */}
          <div>
            <label className="font-bold text-on-surface block mb-1">
              Port Number <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              required
              value={config.port}
              onChange={(e) => {
                const p = Number(e.target.value);
                setConfig({
                  ...config,
                  port: p,
                  secure: p === 465,
                  requireTLS: p !== 465,
                });
              }}
              placeholder="587 or 465"
              className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-xs"
            />
          </div>

          {/* Encryption Protocol */}
          <div className="sm:col-span-3 flex flex-wrap gap-4 p-3 bg-surface-container-low rounded-xl">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-on-surface">
              <input
                type="checkbox"
                checked={config.secure}
                onChange={(e) => setConfig({ ...config, secure: e.target.checked })}
                className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
              />
              <span>SSL Direct Connection (Port 465)</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-on-surface">
              <input
                type="checkbox"
                checked={config.requireTLS}
                onChange={(e) => setConfig({ ...config, requireTLS: e.target.checked })}
                className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
              />
              <span>Require TLS / STARTTLS (Recommended for Port 587)</span>
            </label>
          </div>

          {/* SMTP Username */}
          <div className="sm:col-span-2">
            <label className="font-bold text-on-surface block mb-1">
              SMTP Username / Account Email <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={config.user}
              onChange={(e) => setConfig({ ...config, user: e.target.value })}
              placeholder="e.g. business.wages@gmail.com"
              className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-xs"
            />
          </div>

          {/* SMTP Password */}
          <div>
            <label className="font-bold text-on-surface block mb-1">
              SMTP App Password
            </label>
            <input
              type="password"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              placeholder={config.hasPassword ? '•••••••••••• (Leave blank to keep)' : 'Enter SMTP password'}
              className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-xs"
            />
            <p className="text-[11px] text-on-surface-variant mt-1">
              Stored password is masked and encrypted on the server.
            </p>
          </div>

          {/* Sender Email */}
          <div>
            <label className="font-bold text-on-surface block mb-1">Sender Email Address (From)</label>
            <input
              type="email"
              value={config.fromEmail}
              onChange={(e) => setConfig({ ...config, fromEmail: e.target.value })}
              placeholder="e.g. notifications@businesswages.com"
              className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-xs"
            />
          </div>

          {/* Sender Name */}
          <div className="sm:col-span-2">
            <label className="font-bold text-on-surface block mb-1">Sender Display Name (From Name)</label>
            <input
              type="text"
              value={config.fromName}
              onChange={(e) => setConfig({ ...config, fromName: e.target.value })}
              placeholder="e.g. Business & Wages Notifications"
              className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-xs"
            />
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between border-t border-outline-variant">
          <span className="text-xs text-on-surface-variant">
            All updates are authenticated and recorded in the append-only audit log.
          </span>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            {saving ? (
              <>
                <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                <span>Saving Settings...</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-sm">save</span>
                <span>Save SMTP Settings</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Live Connection & Test Email Verification Panel */}
      <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
        <div className="border-b border-outline-variant pb-3 flex items-center gap-2">
          <span className="material-symbols-outlined text-purple-600 text-2xl">mark_email_read</span>
          <div>
            <h3 className="text-base font-bold font-serif text-on-surface">Gateway Verification & Test Email Dispatch</h3>
            <p className="text-xs text-on-surface-variant">
              Perform an actual SMTP handshake test and dispatch a live verification email to confirm delivery.
            </p>
          </div>
        </div>

        <form onSubmit={handleTestSmtp} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1">
              <label className="text-xs font-bold text-on-surface block mb-1">Recipient Email for Test</label>
              <input
                type="email"
                required
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="e.g. business.wages@gmail.com"
                className="w-full p-2.5 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 font-mono text-xs"
              />
            </div>
            <div className="sm:self-end">
              <button
                type="submit"
                disabled={testingConnection || !config.enabled}
                className="w-full sm:w-auto px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {testingConnection ? (
                  <>
                    <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                    <span>Testing SMTP Gateway...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-sm">send</span>
                    <span>Send Test Email</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {!config.enabled && (
            <p className="text-xs text-rose-600 font-medium">
              Note: Email delivery is currently toggled OFF. Enable email delivery above to send test messages.
            </p>
          )}

          {testResult && (
            <div
              className={`p-4 rounded-xl border text-xs ${
                testResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-base mt-0.5">
                  {testResult.success ? 'check_circle' : 'error'}
                </span>
                <div>
                  <span className="font-bold block">
                    {testResult.success ? 'SMTP Handshake & Delivery Succeeded' : 'SMTP Test Failed'}
                  </span>
                  <p className="mt-0.5 font-mono text-[11px]">{testResult.message}</p>
                  {testResult.details && (
                    <pre className="mt-2 p-2 bg-black/5 rounded-lg text-[10px] overflow-x-auto">
                      {JSON.stringify(testResult.details, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
