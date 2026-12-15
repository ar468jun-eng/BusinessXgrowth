import React, { useState, useEffect } from 'react';
import { businessService, workerService, attendanceService } from '../../services/supabase';
import { adminApiClient } from '../../services/adminApiClient';

export default function SuperAdminAnalytics() {
  const [timeframe, setTimeframe] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('MONTHLY');
  const [bizCount, setBizCount] = useState(0);
  const [workerCount, setWorkerCount] = useState(0);
  const [emailSuccessRate, setEmailSuccessRate] = useState<string>('0%');
  const [activeSubsCount, setActiveSubsCount] = useState(0);
  const [workspaceBars, setWorkspaceBars] = useState<{ label: string; count: number }[]>([]);
  const [attendanceBars, setAttendanceBars] = useState<{ label: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      setLoading(true);
      try {
        const list = await businessService.getAllBusinesses();
        setBizCount(list.length);

        let totalW = 0;
        const attByDate: Record<string, number> = {};
        const today = new Date();
        const last7Dates: string[] = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date(today);
          d.setDate(today.getDate() - i);
          const ds = d.toISOString().split('T')[0];
          last7Dates.push(ds);
          attByDate[ds] = 0;
        }

        for (const b of list) {
          if (b.code) {
            const w = await workerService.getByBusiness(b.code);
            totalW += w.length;
            const atts = await attendanceService.getBusinessAttendanceForDateRange(
              b.code,
              last7Dates[0],
              last7Dates[last7Dates.length - 1]
            );
            for (const a of atts) {
              if (attByDate[a.date] !== undefined) {
                attByDate[a.date] += 1;
              }
            }
          }
        }
        setWorkerCount(totalW);

        setWorkspaceBars(
          list.slice(0, 8).map((b, idx) => ({
            label: b.code || `W${idx + 1}`,
            count: 1,
          }))
        );

        setAttendanceBars(
          last7Dates.map((d) => ({
            label: d.slice(5),
            count: attByDate[d] || 0,
          }))
        );

        try {
          const overview = await adminApiClient.get('/api/admin/system/overview');
          if (overview?.emailMetrics) {
            const sent = Number(overview.emailMetrics.totalSent || 0);
            const failed = Number(overview.emailMetrics.totalFailed || 0);
            const total = sent + failed;
            setEmailSuccessRate(total > 0 ? `${((sent / total) * 100).toFixed(1)}%` : 'N/A');
          }
          if (overview?.subscriptions) {
            setActiveSubsCount(Number(overview.subscriptions.active || 0));
          }
        } catch {
          setEmailSuccessRate('N/A');
        }
      } catch (err) {
        console.error('Failed to load analytics:', err);
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, []);

  const maxAttCount = Math.max(1, ...attendanceBars.map((b) => b.count));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-serif text-on-surface">Platform Analytics</h2>
          <p className="text-xs text-on-surface-variant">
            Real-time production workspace metrics, employee counts, email delivery telemetry, and attendance volume.
          </p>
        </div>

        <div className="flex bg-surface-container p-1 rounded-xl border border-outline-variant text-xs font-semibold">
          <button
            onClick={() => setTimeframe('DAILY')}
            className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
              timeframe === 'DAILY' ? 'bg-purple-600 text-white' : 'text-on-surface-variant'
            }`}
          >
            Daily
          </button>
          <button
            onClick={() => setTimeframe('WEEKLY')}
            className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
              timeframe === 'WEEKLY' ? 'bg-purple-600 text-white' : 'text-on-surface-variant'
            }`}
          >
            Weekly
          </button>
          <button
            onClick={() => setTimeframe('MONTHLY')}
            className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
              timeframe === 'MONTHLY' ? 'bg-purple-600 text-white' : 'text-on-surface-variant'
            }`}
          >
            Monthly
          </button>
        </div>
      </div>

      {/* Analytics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
          <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider block">Registered Workspaces</span>
          <div className="mt-2 text-3xl font-bold font-serif text-on-surface">{loading ? '...' : bizCount}</div>
        </div>

        <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
          <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider block">Managed Employees</span>
          <div className="mt-2 text-3xl font-bold font-serif text-on-surface">{loading ? '...' : workerCount}</div>
        </div>

        <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
          <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider block">Email Delivery Rate</span>
          <div className="mt-2 text-3xl font-bold font-serif text-emerald-600">{loading ? '...' : emailSuccessRate}</div>
        </div>

        <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
          <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider block">Active Subscriptions</span>
          <div className="mt-2 text-3xl font-bold font-serif text-indigo-600">{loading ? '...' : activeSubsCount}</div>
        </div>
      </div>

      {/* Production Data Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
          <h3 className="text-base font-bold font-serif text-on-surface">Active Workspaces ({timeframe})</h3>
          {workspaceBars.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-xs text-on-surface-variant border-b border-outline-variant">
              No workspaces registered yet.
            </div>
          ) : (
            <div className="h-48 flex items-end gap-3 pt-6 border-b border-outline-variant">
              {workspaceBars.map((item, idx) => (
                <div key={idx} className="flex-1 flex flex-col items-center gap-2 group">
                  <div
                    style={{ height: '100%' }}
                    className="w-full bg-purple-600 hover:bg-purple-500 rounded-t-lg transition-all"
                  />
                  <span className="text-[10px] text-on-surface-variant truncate max-w-[60px]">{item.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
          <h3 className="text-base font-bold font-serif text-on-surface">Last 7 Days Attendance Records</h3>
          {attendanceBars.every((b) => b.count === 0) ? (
            <div className="h-48 flex items-center justify-center text-xs text-on-surface-variant border-b border-outline-variant">
              No attendance records logged in the last 7 days.
            </div>
          ) : (
            <div className="h-48 flex items-end gap-3 pt-6 border-b border-outline-variant">
              {attendanceBars.map((item, idx) => (
                <div key={idx} className="flex-1 flex flex-col items-center gap-2 group">
                  <div
                    style={{ height: `${Math.max(8, (item.count / maxAttCount) * 100)}%` }}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 rounded-t-lg transition-all"
                    title={`${item.count} records`}
                  />
                  <span className="text-[10px] text-on-surface-variant">{item.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
