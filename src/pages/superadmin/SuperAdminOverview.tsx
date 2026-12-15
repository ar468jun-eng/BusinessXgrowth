import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../providers/AuthProvider';
import adminApiClient from '../../services/adminApiClient';

interface SystemOverviewData {
  system: {
    status: string;
    uptimeSeconds: number;
    uptimeFormatted: string;
    nodeVersion: string;
    platform: string;
    memoryRssMb: number;
    memoryHeapUsedMb: number;
    timestamp: string;
  };
  smtp: {
    host: string;
    port: number;
    enabled: boolean;
    user: string;
    connected: boolean;
  };
  razorpay?: {
    environment: string;
    enabled: boolean;
    activeKeyId?: string;
    testKeyIdMasked?: string;
    liveKeyIdMasked?: string;
    hasLiveKeySecret?: boolean;
    lastVerificationStatus?: string;
    totalTransactions: number;
    paidTransactions: number;
  };
  pricing: {
    monthlyPriceUsd?: number;
    trialDays?: number;
    currency: string;
    durationDays: number;
    allowManualRenewal: boolean;
    onlinePaymentsEnabled: boolean;
  };
  subscriptions: {
    totalWorkspaces: number;
    activeSubscriptions: number;
    expiredSubscriptions: number;
    metrics?: {
      trialing: number;
      active: number;
      pendingVerification: number;
      paymentRequired: number;
      mrrUsd: number;
    };
  };
  onDemandServices?: {
    totalRequests: number;
    submitted: number;
    inProgress: number;
    completed: number;
    pendingServicePayments: number;
  };
  recentAudit: Array<{
    id: string;
    timestamp: string;
    actorEmail: string;
    action: string;
    targetCategory: string;
    details: string;
    status: string;
  }>;
}

export default function SuperAdminOverview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<SystemOverviewData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await adminApiClient.get('/api/admin/system/overview');
      if (res.success) {
        setData(res);
      } else {
        throw new Error(res.error || 'Failed to retrieve overview data');
      }
    } catch (err: any) {
      console.error('[SuperAdminOverview] Error loading overview:', err);
      setError(err.message || 'Unable to load real-time overview telemetry');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const adminSections = [
    {
      title: '1. Leads & Quotes CRM',
      path: '/super-admin/leads',
      icon: 'request_quote',
      desc: 'Quotes, consultations, service & contact enquiries, follow-ups, SMTP replies, WhatsApp & CSV export',
      color: 'text-emerald-700 bg-emerald-50',
    },
    {
      title: '2. Overview & System Health',
      path: '/super-admin/system-health',
      icon: 'health_and_safety',
      desc: 'Real-time telemetry, node metrics, uptime, and database status',
      color: 'text-purple-600 bg-purple-50',
    },
    {
      title: '3. SMTP & Email Settings',
      path: '/super-admin/smtp-settings',
      icon: 'mail',
      desc: 'Host, port, encryption, masked credentials, test dispatcher',
      color: 'text-blue-600 bg-blue-50',
    },
    {
      title: '3. Payments & Wise Ledger',
      path: '/super-admin/razorpay-payments',
      icon: 'account_balance_wallet',
      desc: 'Separated Subscription USD payments & On-Demand Service payments ledger with approval queue',
      color: 'text-emerald-600 bg-emerald-50',
    },
    {
      title: '4. Subscriptions (USD & Wise)',
      path: '/super-admin/subscriptions',
      icon: 'loyalty',
      desc: '$19.99 USD/month plans, 7-day trials, Wise USD bank settings & manual payment verification',
      color: 'text-amber-600 bg-amber-50',
    },
    {
      title: '5. On-Demand Services & Quotes',
      path: '/super-admin/services',
      icon: 'work',
      desc: 'Independent service requests, custom multi-currency quotations, service invoices & delivery tracking',
      color: 'text-blue-700 bg-blue-50',
    },
    {
      title: '5. Workspaces & Users',
      path: '/super-admin/businesses',
      icon: 'storefront',
      desc: 'Workspaces, business owners, approval status, support mode',
      color: 'text-indigo-600 bg-indigo-50',
    },
    {
      title: '6. Employees & Attendance',
      path: '/super-admin/employees',
      icon: 'groups',
      desc: 'Cross-workspace worker registry and global punch records',
      color: 'text-teal-600 bg-teal-50',
    },
    {
      title: '7. Wages & Payment Records',
      path: '/super-admin/wages',
      icon: 'receipt_long',
      desc: 'Wage statements, salary rates, disbursements, payroll ledger',
      color: 'text-cyan-600 bg-cyan-50',
    },
    {
      title: '8. System Configuration',
      path: '/super-admin/platform-settings',
      icon: 'settings',
      desc: 'Branding, timezone, shift parameters, maintenance mode',
      color: 'text-slate-600 bg-slate-100',
    },
    {
      title: '9. Audit Logs & Security',
      path: '/super-admin/audit-logs',
      icon: 'security',
      desc: 'Append-only audit trail for credentials, pricing, and access changes',
      color: 'text-rose-600 bg-rose-50',
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white rounded-3xl p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-amber-400 text-2xl">shield_person</span>
            <h2 className="text-xl sm:text-2xl font-bold font-serif">Master System Administrator Control Panel</h2>
          </div>
          <p className="text-xs sm:text-sm text-purple-200 mt-1 max-w-2xl">
            Authenticated as <strong className="text-white">{user?.email || 'business.wages@gmail.com'}</strong>. Full administrative control over all application modules, credentials, payment gateways, subscriptions, and audit trails.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => navigate('/super-admin/leads')}
            className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
          >
            <span className="material-symbols-outlined text-base">request_quote</span>
            <span>Open Leads &amp; Quotes</span>
          </button>
          <button
            onClick={loadOverview}
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-semibold text-xs rounded-xl backdrop-blur-xs transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
          >
            <span className="material-symbols-outlined text-base">refresh</span>
            <span>Refresh Telemetry</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-semibold flex items-center gap-2">
          <span className="material-symbols-outlined text-rose-600">error</span>
          <span>{error}</span>
        </div>
      )}

      {/* Real Telemetry Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* System Health */}
        <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">System Status</span>
            <span className="p-2 rounded-xl bg-purple-50 text-purple-600 material-symbols-outlined">dns</span>
          </div>
          <div className="mt-2 text-2xl font-bold font-serif text-on-surface flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>{loading ? '...' : data?.system.status || 'HEALTHY'}</span>
          </div>
          <p className="text-[11px] text-on-surface-variant mt-1 font-mono">
            Uptime: {data?.system.uptimeFormatted || 'Active'}
          </p>
        </div>

        {/* Workspaces & Subscriptions */}
        <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Workspaces</span>
            <span className="p-2 rounded-xl bg-indigo-50 text-indigo-600 material-symbols-outlined">storefront</span>
          </div>
          <div className="mt-2 text-2xl font-bold font-serif text-on-surface">
            {loading ? '...' : data?.subscriptions.totalWorkspaces || 0}
          </div>
          <p className="text-[11px] text-emerald-600 font-medium mt-1">
            {data?.subscriptions.activeSubscriptions || 0} Active / Trial Subscriptions
          </p>
        </div>

        {/* SMTP Gateway State */}
        <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">SMTP Gateway</span>
            <span className="p-2 rounded-xl bg-blue-50 text-blue-600 material-symbols-outlined">mail</span>
          </div>
          <div className="mt-2 text-2xl font-bold font-serif text-on-surface">
            {loading ? '...' : data?.smtp.enabled ? 'Enabled' : 'Disabled'}
          </div>
          <p className="text-[11px] text-on-surface-variant mt-1 font-mono">
            {data?.smtp.host ? `${data.smtp.host}:${data.smtp.port}` : 'smtp.gmail.com'}
          </p>
        </div>

        {/* Razorpay PG */}
        <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Razorpay Gateway</span>
            <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600 material-symbols-outlined">payments</span>
          </div>
          <div className="mt-2 text-2xl font-bold font-serif text-on-surface">
            {loading ? '...' : data?.razorpay?.environment || 'TEST'}
          </div>
          <p className="text-[11px] text-purple-700 font-medium mt-1">
            {data?.razorpay?.paidTransactions || 0} Confirmed / Paid Orders
          </p>
        </div>
      </div>

      {/* Dual Revenue Stream Snapshot Banner */}
      <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-lg">
            $
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-on-surface">Software Subscriptions (USD Only) &amp; On-Demand Services</span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                $19.99 USD / Month
              </span>
            </div>
            <p className="text-xs text-on-surface-variant mt-0.5 font-medium">
              Software Plan: <strong className="text-purple-700">$19.99 USD/month</strong> with <strong>7-day free trial</strong> (Wise manual verification) • MRR: <strong className="text-emerald-700">${(data?.subscriptions?.metrics?.mrrUsd ?? 0).toFixed(2)} USD</strong> • On-Demand Service Requests: <strong>{data?.onDemandServices?.totalRequests ?? 0}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => navigate('/super-admin/subscriptions')}
            className="px-3.5 py-1.5 bg-surface-container hover:bg-surface-container-high text-on-surface font-bold text-xs rounded-xl border border-outline-variant transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span>Subscriptions &amp; Wise</span>
            <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </button>
          <button
            onClick={() => navigate('/super-admin/services')}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span>On-Demand Services</span>
            <span className="material-symbols-outlined text-sm">work</span>
          </button>
        </div>
      </div>

      {/* 9 Admin Sections Navigation Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold font-serif text-on-surface uppercase tracking-wider">
          Master Administrator Sections
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {adminSections.map((sec) => (
            <div
              key={sec.path}
              onClick={() => navigate(sec.path)}
              className="bg-surface p-5 rounded-2xl border border-outline-variant hover:border-purple-500 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className={`p-2 rounded-xl material-symbols-outlined ${sec.color}`}>
                    {sec.icon}
                  </span>
                  <span className="material-symbols-outlined text-outline group-hover:text-purple-600 transition-colors text-sm">
                    arrow_forward
                  </span>
                </div>
                <h4 className="font-bold text-sm text-on-surface group-hover:text-purple-700 transition-colors">
                  {sec.title}
                </h4>
                <p className="text-xs text-on-surface-variant leading-relaxed">{sec.desc}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-outline-variant/50 text-[11px] font-bold text-purple-700 flex items-center gap-1">
                <span>Access Panel</span>
                <span className="material-symbols-outlined text-xs">chevron_right</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent Audit Log Snapshot */}
      {data?.recentAudit && data.recentAudit.length > 0 && (
        <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-outline-variant pb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-purple-600 text-lg">history</span>
              <h4 className="text-sm font-bold font-serif text-on-surface">Recent Security & Configuration Audits</h4>
            </div>
            <button
              onClick={() => navigate('/super-admin/audit-logs')}
              className="text-xs text-purple-700 font-bold hover:underline cursor-pointer"
            >
              View Full Audit Trail →
            </button>
          </div>

          <div className="space-y-2 font-mono text-xs">
            {data.recentAudit.map((log) => (
              <div
                key={log.id}
                className="p-3 bg-surface-container-low rounded-xl border border-outline-variant/60 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-bold text-purple-800 mr-2">{log.action}</span>
                  <span className="text-[11px] text-on-surface font-sans font-medium">{log.details}</span>
                </div>
                <div className="text-[11px] text-on-surface-variant flex items-center gap-2 font-sans">
                  <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      log.status === 'SUCCESS'
                        ? 'bg-emerald-100 text-emerald-800'
                        : log.status === 'WARNING'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {log.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
