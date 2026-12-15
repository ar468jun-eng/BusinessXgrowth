import React, { useState, useEffect } from 'react';
import { superAdminService, AuditLogItem } from '../../services/superAdminService';
import adminApiClient from '../../services/adminApiClient';

export default function SuperAdminAuditLogs() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUCCESS' | 'WARNING' | 'FAILED'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const loadLogs = async () => {
    const localLogs = superAdminService.getAuditLogs();
    try {
      const res = await adminApiClient.get('/api/admin/system/audit-logs');
      if (res.success && Array.isArray(res.logs)) {
        const serverMapped: AuditLogItem[] = res.logs.map((s: any) => ({
          id: s.id,
          timestamp: s.timestamp,
          actorEmail: s.actorEmail,
          actorRole: s.actorRole || 'SUPER_ADMIN',
          action: s.action,
          businessCode: s.targetCategory || 'SYSTEM',
          businessName: s.targetCategory || 'System',
          details: s.details,
          status: s.status,
          ip: s.ip,
          device: 'Server API',
        }));
        const map = new Map<string, AuditLogItem>();
        for (const l of [...serverMapped, ...localLogs]) {
          map.set(l.id, l);
        }
        const merged = Array.from(map.values()).sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
        setLogs(merged);
        return;
      }
    } catch {
      // Fallback
    }
    setLogs(localLogs);
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const handleClearLogs = () => {
    if (window.confirm('Are you sure you want to clear all platform audit logs?')) {
      superAdminService.clearAuditLogs();
      loadLogs();
    }
  };

  const exportCSV = () => {
    const headers = ['Timestamp', 'Actor', 'Role', 'Workspace Code', 'Action', 'Details', 'Status', 'Device'];
    const rows = filteredLogs.map((l) => [
      l.timestamp,
      l.actorEmail,
      l.actorRole,
      l.businessCode || 'GLOBAL',
      l.action,
      `"${(l.details || '').replace(/"/g, '""')}"`,
      l.status,
      l.device || 'Browser',
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `platform_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const filteredLogs = logs.filter((l) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      l.action.toLowerCase().includes(q) ||
      l.actorEmail.toLowerCase().includes(q) ||
      (l.details && l.details.toLowerCase().includes(q)) ||
      (l.businessCode && l.businessCode.toLowerCase().includes(q));

    const matchesStatus = statusFilter === 'ALL' || l.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-serif text-on-surface">Platform Audit Logs</h2>
          <p className="text-xs text-on-surface-variant">
            Immutable action registry tracking security events, role escalations, support mode sessions, and system updates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={exportCSV}
            className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">download</span>
            <span>Export CSV</span>
          </button>

          <button
            onClick={handleClearLogs}
            className="px-3.5 py-1.5 bg-surface border border-outline-variant hover:bg-rose-50 text-rose-700 font-semibold text-xs rounded-xl transition-colors cursor-pointer"
          >
            Clear History
          </button>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="relative flex-1">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by action, actor email, workspace code or detail..."
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
          />
        </div>

        <div className="flex items-center gap-2 bg-surface-container-low p-1 rounded-xl border border-outline-variant text-xs">
          <button
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
              statusFilter === 'ALL' ? 'bg-purple-600 text-white' : 'text-on-surface-variant'
            }`}
          >
            All ({logs.length})
          </button>
          <button
            onClick={() => setStatusFilter('SUCCESS')}
            className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
              statusFilter === 'SUCCESS' ? 'bg-purple-600 text-white' : 'text-on-surface-variant'
            }`}
          >
            Success
          </button>
          <button
            onClick={() => setStatusFilter('WARNING')}
            className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
              statusFilter === 'WARNING' ? 'bg-purple-600 text-white' : 'text-on-surface-variant'
            }`}
          >
            Warning
          </button>
        </div>
      </div>

      {/* Audit Logs Table */}
      <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
              <tr>
                <th className="py-3.5 px-4">Timestamp</th>
                <th className="py-3.5 px-4">Actor Email</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Workspace</th>
                <th className="py-3.5 px-4">Action</th>
                <th className="py-3.5 px-4">Details</th>
                <th className="py-3.5 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-4xl block mb-2 text-outline">history</span>
                    No audit log records match your filter.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-surface-container-low/50 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-xs text-on-surface-variant">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs font-semibold text-on-surface">{log.actorEmail}</td>
                    <td className="py-3.5 px-4 font-bold text-purple-700">{log.actorRole}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-indigo-700">{log.businessCode || 'GLOBAL'}</td>
                    <td className="py-3.5 px-4 font-mono font-bold text-xs text-on-surface">{log.action}</td>
                    <td className="py-3.5 px-4 text-on-surface-variant text-xs">{log.details}</td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          log.status === 'SUCCESS'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : log.status === 'WARNING'
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-rose-100 text-rose-800 border-rose-200'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
