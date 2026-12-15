import React, { useState, useEffect } from 'react';
import { businessService, workerService } from '../../services/supabase';
import attendanceService from '../../services/attendanceService';
import { Worker, Business, Attendance } from '../../types';

interface GlobalAttendanceRecord extends Attendance {
  workerName: string;
  businessName: string;
}

export default function SuperAdminEmployees() {
  const [activeTab, setActiveTab] = useState<'employees' | 'attendance'>('employees');

  // Employee State
  const [workers, setWorkers] = useState<(Worker & { businessName?: string })[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWorker, setSelectedWorker] = useState<(Worker & { businessName?: string }) | null>(null);

  // Attendance State
  const [attendanceRecords, setAttendanceRecords] = useState<GlobalAttendanceRecord[]>([]);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [attendanceDate, setAttendanceDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [attendanceBizFilter, setAttendanceBizFilter] = useState<string>('ALL');

  const loadAllEmployees = async () => {
    setLoading(true);
    try {
      const bizList = await businessService.getAllBusinesses();
      setBusinesses(bizList);
      const all: (Worker & { businessName?: string })[] = [];

      for (const b of bizList) {
        if (b.code) {
          const wList = await workerService.getByBusiness(b.code);
          for (const w of wList) {
            all.push({
              ...w,
              businessName: b.name,
            });
          }
        }
      }
      setWorkers(all);
    } catch (err) {
      console.error('Error loading global employee explorer:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadAttendance = async () => {
    setLoadingAttendance(true);
    try {
      const bizList = businesses.length > 0 ? businesses : await businessService.getAllBusinesses();
      const records: GlobalAttendanceRecord[] = [];

      for (const b of bizList) {
        if (!b.code) continue;
        if (attendanceBizFilter !== 'ALL' && b.code !== attendanceBizFilter) continue;

        const bizAtt = await attendanceService.getBusinessAttendanceForDate(b.code, attendanceDate);
        const bizWorkers = await workerService.getByBusiness(b.code);
        const workerMap = new Map(bizWorkers.map((w) => [w.id, w.fullName || (w as any).name || 'Worker']));

        for (const att of bizAtt) {
          records.push({
            ...att,
            workerName: workerMap.get(att.workerId) || (att as any).workerName || 'Worker',
            businessName: b.name,
          });
        }
      }
      setAttendanceRecords(records);
    } catch (err) {
      console.error('Error loading global attendance:', err);
    } finally {
      setLoadingAttendance(false);
    }
  };

  useEffect(() => {
    loadAllEmployees();
  }, []);

  useEffect(() => {
    if (activeTab === 'attendance') {
      loadAttendance();
    }
  }, [activeTab, attendanceDate, attendanceBizFilter]);

  const filteredEmployees = workers.filter((w) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (w.fullName || (w as any).name || '').toLowerCase().includes(q) ||
      (w.id && w.id.toLowerCase().includes(q)) ||
      (w.businessCode && w.businessCode.toLowerCase().includes(q)) ||
      (w.businessName && w.businessName.toLowerCase().includes(q)) ||
      (w.mobileNumber && w.mobileNumber.toLowerCase().includes(q)) ||
      ((w as any).mobile && (w as any).mobile.toLowerCase().includes(q)) ||
      (w.emailAddress && w.emailAddress.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-purple-600 text-2xl">badge</span>
            <h2 className="text-xl font-bold font-serif text-on-surface">Employees & Attendance Administration</h2>
          </div>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Cross-workspace employee directory, account records, invitations, and global punch-in/punch-out attendance ledger.
          </p>
        </div>

        <button
          onClick={() => {
            loadAllEmployees();
            if (activeTab === 'attendance') loadAttendance();
          }}
          className="px-3 py-1.5 bg-surface border border-outline-variant hover:bg-surface-container rounded-xl text-xs font-semibold text-on-surface transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
        >
          <span className="material-symbols-outlined text-base">refresh</span>
          <span>Refresh</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="bg-surface rounded-2xl border border-outline-variant p-1.5 flex gap-2 text-xs font-semibold max-w-md shadow-xs">
        <button
          onClick={() => setActiveTab('employees')}
          className={`flex-1 py-2 px-3 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'employees'
              ? 'bg-purple-600 text-white font-bold shadow-xs'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-sm">groups</span>
          <span>Employee Explorer ({workers.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('attendance')}
          className={`flex-1 py-2 px-3 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === 'attendance'
              ? 'bg-purple-600 text-white font-bold shadow-xs'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-sm">schedule</span>
          <span>Global Attendance</span>
        </button>
      </div>

      {activeTab === 'employees' && (
        <div className="space-y-4">
          {/* Search Input */}
          <div className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-xs">
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Employee ID, Name, Workspace Code, Business Name, Phone, or Email..."
                className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
              />
            </div>
          </div>

          {/* Table */}
          <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
                  <tr>
                    <th className="py-3.5 px-4">Employee ID</th>
                    <th className="py-3.5 px-4">Full Name</th>
                    <th className="py-3.5 px-4">Workspace Code</th>
                    <th className="py-3.5 px-4">Workspace Name</th>
                    <th className="py-3.5 px-4">Designation</th>
                    <th className="py-3.5 px-4">Phone</th>
                    <th className="py-3.5 px-4">Wage Model</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-on-surface-variant">
                        <span className="material-symbols-outlined text-3xl animate-spin text-purple-600 mb-2 block">
                          progress_activity
                        </span>
                        Scanning cross-workspace employee records...
                      </td>
                    </tr>
                  ) : filteredEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-on-surface-variant">
                        <span className="material-symbols-outlined text-4xl block mb-2 text-outline">group</span>
                        No employee records match your query.
                      </td>
                    </tr>
                  ) : (
                    filteredEmployees.map((w) => (
                      <tr key={w.id} className="hover:bg-surface-container-low/50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-purple-700">{w.workerId || w.id}</td>
                        <td className="py-3.5 px-4 font-semibold text-on-surface">{w.name}</td>
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-indigo-700">{w.businessCode}</td>
                        <td className="py-3.5 px-4 text-on-surface font-medium">{w.businessName || 'N/A'}</td>
                        <td className="py-3.5 px-4 text-on-surface-variant">{w.designation || 'Worker'}</td>
                        <td className="py-3.5 px-4 font-mono text-xs text-on-surface-variant">
                          {w.mobileNumber || w.mobile || 'N/A'}
                        </td>
                        <td className="py-3.5 px-4 text-on-surface-variant">{w.paymentType || 'Daily Wage'}</td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            onClick={() => setSelectedWorker(w)}
                            className="px-2.5 py-1 bg-surface-container hover:bg-purple-50 text-purple-700 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                          >
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'attendance' && (
        <div className="space-y-4">
          {/* Controls: Date Picker & Business Filter */}
          <div className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">Attendance Date</label>
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={(e) => setAttendanceDate(e.target.value)}
                  className="p-2 bg-surface-container-low border border-outline-variant rounded-xl text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-on-surface block mb-1">Filter Workspace</label>
                <select
                  value={attendanceBizFilter}
                  onChange={(e) => setAttendanceBizFilter(e.target.value)}
                  className="p-2 bg-surface-container-low border border-outline-variant rounded-xl text-xs font-bold"
                >
                  <option value="ALL">All Workspaces</option>
                  {businesses.map((b) => (
                    <option key={b.code} value={b.code}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              onClick={loadAttendance}
              className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
            >
              <span className="material-symbols-outlined text-sm">refresh</span>
              <span>Query Records</span>
            </button>
          </div>

          {/* Attendance Table */}
          <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
                  <tr>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Workspace</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Punch In</th>
                    <th className="py-3 px-4">Punch Out</th>
                    <th className="py-3 px-4">Hours Worked</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60 font-mono text-xs">
                  {loadingAttendance ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-on-surface-variant font-sans">
                        <span className="material-symbols-outlined text-2xl animate-spin text-purple-600 block mb-1">
                          progress_activity
                        </span>
                        Loading attendance punch records...
                      </td>
                    </tr>
                  ) : attendanceRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-on-surface-variant font-sans">
                        No attendance records found for {attendanceDate}.
                      </td>
                    </tr>
                  ) : (
                    attendanceRecords.map((att) => (
                      <tr key={att.id} className="hover:bg-surface-container-low/50 transition-colors">
                        <td className="py-3.5 px-4 font-sans font-bold text-on-surface">
                          <div>{att.workerName}</div>
                          <span className="text-[11px] font-mono text-on-surface-variant font-normal">
                            {att.workerId}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-sans">
                          <span className="font-bold text-purple-700">{att.businessCode}</span>
                          <span className="block text-[11px] text-on-surface-variant">{att.businessName}</span>
                        </td>
                        <td className="py-3.5 px-4 text-on-surface">{att.date}</td>
                        <td className="py-3.5 px-4 text-emerald-700 font-bold">{att.checkIn || '—'}</td>
                        <td className="py-3.5 px-4 text-rose-700 font-bold">{att.checkOut || 'Active'}</td>
                        <td className="py-3.5 px-4 text-on-surface">{att.hoursWorked || '—'}</td>
                        <td className="py-3.5 px-4 font-sans">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                              att.status === 'Present'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : att.status === 'Half Day'
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : 'bg-rose-100 text-rose-800 border border-rose-200'
                            }`}
                          >
                            {att.status || 'Present'}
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
      )}

      {/* Employee Detail Modal */}
      {selectedWorker && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-outline-variant space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-purple-600 text-2xl">person</span>
                <h3 className="text-lg font-bold font-serif text-on-surface">{selectedWorker.name}</h3>
              </div>
              <button
                onClick={() => setSelectedWorker(null)}
                className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-3 p-3 bg-surface-container-low rounded-xl">
                <div>
                  <span className="text-on-surface-variant text-xs block">Employee ID</span>
                  <span className="font-mono font-bold text-purple-700">
                    {selectedWorker.workerId || selectedWorker.id}
                  </span>
                </div>
                <div>
                  <span className="text-on-surface-variant text-xs block">Workspace</span>
                  <span className="font-bold text-on-surface">
                    {selectedWorker.businessName} ({selectedWorker.businessCode})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-2.5 bg-surface-container-low rounded-lg">
                  <span className="text-on-surface-variant text-xs block">Designation</span>
                  <span className="font-semibold text-on-surface">{selectedWorker.designation || 'Worker'}</span>
                </div>
                <div className="p-2.5 bg-surface-container-low rounded-lg">
                  <span className="text-on-surface-variant text-xs block">Phone Number</span>
                  <span className="font-mono font-semibold text-on-surface">
                    {selectedWorker.mobileNumber || selectedWorker.mobile || 'N/A'}
                  </span>
                </div>
                <div className="p-2.5 bg-surface-container-low rounded-lg">
                  <span className="text-on-surface-variant text-xs block">Wage Type</span>
                  <span className="font-semibold text-on-surface">{selectedWorker.paymentType || 'Daily Wage'}</span>
                </div>
                <div className="p-2.5 bg-surface-container-low rounded-lg">
                  <span className="text-on-surface-variant text-xs block">Salary Rate</span>
                  <span className="font-mono font-bold text-purple-700">
                    ₹{selectedWorker.salaryAmount || '0'}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-2 text-right">
              <button
                onClick={() => setSelectedWorker(null)}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
