import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Worker, Attendance, CorrectionRequest, LeaveRequest } from '../types';
import { workerService, attendanceService, requestService } from '../services/supabase';
import { computeEmployeeAttendanceStatus, isAfterAttendanceCutoff } from '../utils/attendanceStatus';
import ExportEmployeeRecordsButton from './ExportEmployeeRecordsButton';

interface DailyAttendanceRegisterProps {
  businessCode: string;
}

export default function DailyAttendanceRegister({ businessCode }: DailyAttendanceRegisterProps) {
  // Helper to get local date string YYYY-MM-DD
  const getLocalDateString = (d = new Date()) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const todayStr = getLocalDateString();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [corrections, setCorrections] = useState<CorrectionRequest[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | 'Present' | 'Leave' | 'Absent' | 'Half Day' | 'Weekly Off'>('All');
  const [selectedEmployee, setSelectedEmployee] = useState<{
    worker: Worker;
    computedStatus: string;
    record?: Attendance;
    correction?: CorrectionRequest;
    leave?: LeaveRequest;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch all necessary data
  const loadRegisterData = async () => {
    if (!businessCode) return;
    try {
      setIsLoading(true);
      // Fetch workers strictly for this business
      const workersList = await workerService.getByBusiness(businessCode);
      setWorkers(workersList);

      if (!workersList || workersList.length === 0) {
        setAttendance([]);
        setCorrections([]);
        setLeaves([]);
        return;
      }

      // Fetch attendance for the specific date
      const attendanceList = await attendanceService.getBusinessAttendanceForDate(businessCode, selectedDate);
      setAttendance(attendanceList);

      // Fetch correction requests strictly for this business
      const allCorrections = await requestService.getCorrections(businessCode);
      setCorrections(allCorrections);

      // Fetch leave requests strictly for this business
      const allLeaves = await requestService.getLeaveRequests(businessCode);
      setLeaves(allLeaves);
    } catch (err) {
      console.error('Error loading Daily Register data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadRegisterData();
  }, [businessCode, selectedDate]);

  // Handle Date Navigation
  const handlePrevDay = () => {
    const current = new Date(selectedDate);
    current.setDate(current.getDate() - 1);
    setSelectedDate(getLocalDateString(current));
  };

  const handleNextDay = () => {
    const current = new Date(selectedDate);
    current.setDate(current.getDate() + 1);
    const nextStr = getLocalDateString(current);
    if (nextStr <= todayStr) {
      setSelectedDate(nextStr);
    }
  };

  // Check if selectedDate is Sunday
  const isSunday = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.getDay() === 0;
  };

  // Helper to format date nicely
  const formatFriendlyDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  // Compute status for an employee on the selected date
  const getEmployeeStatus = (worker: Worker) => {
    const res = computeEmployeeAttendanceStatus(worker.id, selectedDate, attendance, leaves);
    return res.status;
  };

  // Generate full employee rows with data mapping
  const employeeRows = workers
    .map((worker) => {
      const statusInfo = computeEmployeeAttendanceStatus(worker.id, selectedDate, attendance, leaves);
      const computedStatus = statusInfo.status;
      const record = attendance.find((a) => a.workerId === worker.id);
      
      // Match corrections for this date and worker
      const correction = corrections.find(
        (c) => c.workerId === worker.id && c.date === selectedDate
      );

      // Match approved or pending leave for this date
      const leave = leaves.find(
        (l) =>
          l.workerId === worker.id &&
          selectedDate >= l.startDate &&
          selectedDate <= l.endDate
      );

      return {
        worker,
        computedStatus,
        statusInfo,
        record,
        correction,
        leave,
      };
    })
    // Filter out removed / archived / deactivated workers
    .filter((row) => row.worker.status !== 'Archived' && row.worker.status !== 'Deactivated' && row.worker.status !== 'Suspended');

  // Compute counts for summary cards
  const totalEmployees = employeeRows.length;
  const workingCount = employeeRows.filter((r) => r.computedStatus === 'Working').length;
  const completedCount = employeeRows.filter((r) => r.computedStatus === 'Completed').length;
  const notCheckedInCount = employeeRows.filter((r) => r.computedStatus === 'Not Checked In').length;
  const absentCount = employeeRows.filter((r) => r.computedStatus === 'Absent').length;
  const leaveCount = employeeRows.filter((r) => r.computedStatus === 'Leave').length;
  const halfDayCount = employeeRows.filter((r) => r.computedStatus === 'Half Day').length;
  const weeklyOffCount = employeeRows.filter((r) => r.computedStatus === 'Weekly Off').length;

  // Search & Filter rows
  const filteredRows = employeeRows.filter((row) => {
    // Search filter
    const query = searchQuery.trim().toLowerCase();
    const nameMatches = row.worker.fullName.toLowerCase().includes(query);
    const codeMatches = row.worker.id.toLowerCase().includes(query);
    const searchMatch = nameMatches || codeMatches;

    if (!searchMatch) return false;

    // Active status filter chip
    if (activeFilter === 'All') return true;
    if (activeFilter === 'Present') {
      return row.computedStatus === 'Working' || row.computedStatus === 'Completed';
    }
    return row.computedStatus === activeFilter;
  });

  return (
    <div className="space-y-lg pb-12">
      {/* Date Navigation & Calendar Picker */}
      <section className="bg-surface-container-lowest p-4 sm:p-md rounded-2xl border border-outline-variant/10 shadow-sm flex flex-col sm:flex-row gap-3 sm:gap-4 justify-between items-stretch sm:items-center">
        <div className="flex items-center justify-between sm:justify-start gap-2">
          <button
            onClick={handlePrevDay}
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-surface-container hover:bg-surface-container-high active:scale-95 text-primary transition-all cursor-pointer touch-manipulation"
            aria-label="Previous day"
          >
            <span className="material-symbols-outlined text-2xl">chevron_left</span>
          </button>
          <div className="text-center flex-1 sm:flex-initial sm:min-w-[160px]">
            <span className="font-title-md text-on-surface font-bold text-sm sm:text-base block">
              {selectedDate === todayStr ? 'Today' : formatFriendlyDate(selectedDate)}
            </span>
            <span className="text-[10px] uppercase tracking-wider font-bold text-outline-variant">
              Operational Register
            </span>
          </div>
          <button
            onClick={handleNextDay}
            disabled={selectedDate >= todayStr}
            className="w-11 h-11 flex items-center justify-center rounded-xl bg-surface-container hover:bg-surface-container-high active:scale-95 text-primary transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed touch-manipulation"
            aria-label="Next day"
          >
            <span className="material-symbols-outlined text-2xl">chevron_right</span>
          </button>
        </div>

        {/* Actions: Date Picker & Export Records */}
        <div className="flex items-center gap-2 flex-wrap justify-between sm:justify-end">
          <ExportEmployeeRecordsButton businessCode={businessCode} className="flex-1 sm:flex-none min-h-[44px]" />
          <div className="flex items-center gap-xs bg-surface-container-low px-3 py-2 rounded-xl border border-outline-variant/20 min-h-[44px] flex-1 sm:flex-none justify-center">
            <span className="material-symbols-outlined text-primary text-[20px]">calendar_today</span>
            <input
              type="date"
              value={selectedDate}
              max={todayStr}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className="bg-transparent border-none text-xs sm:text-sm font-bold text-on-surface focus:outline-none cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* Summary Bento Grid */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-sm">
        <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm flex flex-col justify-between">
          <span className="font-label-sm text-outline-variant font-bold text-[11px] uppercase tracking-wider">Total Staff</span>
          <div className="flex items-baseline gap-xs mt-1">
            <span className="font-headline-lg text-on-surface font-black text-2xl md:text-3xl">{totalEmployees}</span>
            <span className="text-xs text-outline font-bold">employees</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm flex flex-col justify-between">
          <span className="font-label-sm text-emerald-600 font-bold text-[11px] uppercase tracking-wider flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
            Working
          </span>
          <div className="flex items-baseline gap-xs mt-1">
            <span className="font-headline-lg text-emerald-700 font-black text-2xl md:text-3xl">{workingCount}</span>
          </div>
        </div>

        <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm flex flex-col justify-between">
          <span className="font-label-sm text-blue-600 font-bold text-[11px] uppercase tracking-wider">Completed</span>
          <div className="flex items-baseline gap-xs mt-1">
            <span className="font-headline-lg text-blue-700 font-black text-2xl md:text-3xl">{completedCount}</span>
          </div>
        </div>

        {isAfterAttendanceCutoff(selectedDate) ? (
          <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm flex flex-col justify-between">
            <span className="font-label-sm text-rose-600 font-bold text-[11px] uppercase tracking-wider">Absent</span>
            <div className="flex items-baseline gap-xs mt-1">
              <span className="font-headline-lg text-rose-700 font-black text-2xl md:text-3xl">{absentCount}</span>
            </div>
          </div>
        ) : (
          <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm flex flex-col justify-between">
            <span className="font-label-sm text-amber-600 font-bold text-[11px] uppercase tracking-wider">Not Checked In</span>
            <div className="flex items-baseline gap-xs mt-1">
              <span className="font-headline-lg text-amber-700 font-black text-2xl md:text-3xl">{notCheckedInCount}</span>
            </div>
          </div>
        )}

        <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm flex flex-col justify-between col-span-2 md:col-span-2">
          <div className="flex justify-between w-full">
            <span className="font-label-sm text-outline-variant font-bold text-[11px] uppercase tracking-wider">Other Categories</span>
          </div>
          <div className="flex gap-4 mt-2">
            <div>
              <span className="text-[10px] font-bold text-sky-600 uppercase tracking-wider block">On Leave</span>
              <span className="font-bold text-sky-700 text-lg">{leaveCount}</span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-outline uppercase tracking-wider block">Half Day</span>
              <span className="font-bold text-amber-700 text-lg">{halfDayCount}</span>
            </div>
            <div>
              <span className="text-[10px] font-bold text-outline uppercase tracking-wider block">Weekly Off</span>
              <span className="font-bold text-purple-700 text-lg">{weeklyOffCount}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Filters & Search Row */}
      <section className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md">
        {/* Search Input */}
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-outline-variant text-[20px]">
            search
          </span>
          <input
            type="text"
            placeholder="Search by employee name or ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-surface border border-outline-variant/30 rounded-xl py-2.5 pl-11 pr-4 text-sm font-semibold focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary text-on-surface placeholder:text-outline-variant/60"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 hover:bg-surface-container p-1 rounded-full text-outline-variant"
            >
              <span className="material-symbols-outlined text-sm">close</span>
            </button>
          )}
        </div>

        {/* Filter Chips */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1.5 no-scrollbar touch-manipulation">
          {(['All', 'Working', 'Completed', 'Not Checked In', 'Absent', 'Leave', 'Half Day', 'Weekly Off'] as const).map((filter) => {
            const isActive = activeFilter === filter;
            return (
              <button
                key={filter}
                onClick={() => setActiveFilter(filter as any)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all border cursor-pointer active:scale-95 min-h-[40px] flex items-center touch-manipulation select-none ${
                  isActive
                    ? 'bg-secondary-container text-on-secondary-container border-secondary-container shadow-xs font-black'
                    : 'bg-surface border-outline-variant/30 text-on-surface-variant hover:border-outline-variant/60'
                }`}
              >
                {filter}
              </button>
            );
          })}
        </div>
      </section>

      {/* Employee Operational List */}
      <section className="space-y-sm">
        <div className="flex justify-between items-center px-1">
          <h3 className="font-title-md text-on-surface font-bold text-sm uppercase tracking-wider">
            Operational Registry ({filteredRows.length})
          </h3>
          <span className="text-[11px] font-bold text-outline-variant">Selected Date Records</span>
        </div>

        {isLoading ? (
          <div className="py-12 flex justify-center text-outline">
            <span className="material-symbols-outlined animate-spin text-primary text-3xl">
              progress_activity
            </span>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="text-center py-16 bg-surface-container-lowest rounded-2xl border border-outline-variant/10 text-on-surface-variant/60 space-y-2">
            <span className="material-symbols-outlined text-4xl text-on-surface-variant/30">
              person_off
            </span>
            <p className="text-sm font-semibold">No employees match this filter/search query.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-sm">
            {filteredRows.map((row) => {
              const statusInfo = row.statusInfo;
              const status = statusInfo.status;
              const statusColor = statusInfo.statusClass;
              const statusIcon = statusInfo.iconName;

              return (
                <div
                  key={row.worker.id}
                  onClick={() => setSelectedEmployee(row)}
                  className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/15 flex items-center justify-between shadow-sm hover:shadow-md hover:border-primary/20 transition-all cursor-pointer active:scale-[0.99] group"
                >
                  <div className="flex items-center gap-md">
                    {/* Compact Avatar */}
                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm uppercase">
                      {row.worker.fullName.charAt(0)}
                    </div>
                    <div className="space-y-0.5">
                      <h4 className="font-title-md text-on-surface font-bold text-sm group-hover:text-primary transition-colors">
                        {row.worker.fullName}
                      </h4>
                      <p className="text-[10px] text-outline font-bold uppercase tracking-wider">
                        {row.worker.paymentType} Wage • {row.worker.mobileNumber}
                      </p>
                      {/* Punch Details summary row */}
                      {(status === 'Working' || status === 'Completed' || status === 'Present' || status === 'Half Day') && (
                        <div className="flex items-center gap-sm text-[11px] text-on-surface-variant font-medium pt-1">
                          <span>In: <strong className="text-on-surface">{row.record?.checkIn || '--:--'}</strong></span>
                          <span>•</span>
                          <span>Out: <strong className="text-on-surface">{row.record?.checkOut || '--:--'}</strong></span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    {/* Status Chip */}
                    <span
                      className={`px-2.5 py-1 rounded-full border text-[10px] font-black uppercase tracking-wider flex items-center gap-1 ${statusColor}`}
                    >
                      <span className="material-symbols-outlined text-[12px]">{statusIcon}</span>
                      {(row.record?.autoCheckedOut || row.record?.managerNotes?.includes('Auto Checked Out')) && status === 'Completed'
                        ? 'Completed (Auto Checkout)'
                        : status}
                    </span>

                    {/* Worked Hours (if any) */}
                    {(status === 'Completed' || status === 'Present' || status === 'Half Day') && row.record?.totalDuration && (
                      <span className="text-xs text-outline font-bold">
                        {row.record.totalDuration} worked
                      </span>
                    )}

                    {/* Pending indicators */}
                    {row.correction && row.correction.status === 'Pending' && (
                      <span className="text-[9px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                        Pending Correction
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Detail Dialog View modal */}
      <AnimatePresence>
        {selectedEmployee && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-surface max-w-md w-full rounded-3xl p-lg border border-outline-variant/20 shadow-2xl space-y-md text-on-surface overflow-y-auto max-h-[90vh] scrollbar-none"
            >
              {/* Header */}
              <div className="flex justify-between items-start border-b border-outline-variant/10 pb-md">
                <div className="space-y-0.5">
                  <h3 className="font-headline-sm text-on-surface font-black text-lg">
                    {selectedEmployee.worker.fullName}
                  </h3>
                  <p className="text-xs text-outline-variant font-bold uppercase tracking-wider">
                    {selectedEmployee.worker.paymentType} Wage Worker
                  </p>
                </div>
                <button
                  onClick={() => setSelectedEmployee(null)}
                  className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center text-outline-variant transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-lg">close</span>
                </button>
              </div>

              {/* Date Card */}
              <div className="bg-surface-container-lowest p-sm px-md rounded-xl border border-outline-variant/10 flex justify-between items-center">
                <span className="text-xs text-outline font-bold uppercase tracking-wider">Selected Date</span>
                <span className="font-bold text-sm text-primary">{formatFriendlyDate(selectedDate)}</span>
              </div>

              {/* Status Section */}
              <div className="space-y-sm">
                <h4 className="text-xs font-black text-outline uppercase tracking-wider">Attendance Status</h4>
                <div className="flex items-center gap-md bg-surface-container-low p-md rounded-2xl border border-outline-variant/10">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined">
                      {selectedEmployee.computedStatus === 'Present'
                        ? 'check_circle'
                        : selectedEmployee.computedStatus === 'Still Working'
                        ? 'update'
                        : selectedEmployee.computedStatus === 'Half Day'
                        ? 'brightness_medium'
                        : selectedEmployee.computedStatus === 'Leave'
                        ? 'event_busy'
                        : selectedEmployee.computedStatus === 'Weekly Off'
                        ? 'weekend'
                        : 'cancel'}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-base text-on-surface block">
                      {selectedEmployee.computedStatus}
                    </span>
                    <span className="text-xs text-outline font-medium">
                      Operational calculated state
                    </span>
                  </div>
                </div>
              </div>

              {/* Punch Logs Detail */}
              {(selectedEmployee.computedStatus === 'Present' ||
                selectedEmployee.computedStatus === 'Still Working' ||
                selectedEmployee.computedStatus === 'Half Day') && (
                <div className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 space-y-sm">
                  <h4 className="text-xs font-black text-outline uppercase tracking-wider border-b border-outline-variant/10 pb-sm">
                    Shift Punch Log
                  </h4>
                  <div className="grid grid-cols-2 gap-md text-sm">
                    <div>
                      <span className="text-[10px] font-bold text-outline-variant uppercase tracking-wider block">
                        Punch In Time
                      </span>
                      <strong className="text-on-surface text-base">
                        {selectedEmployee.record?.checkIn || '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-outline-variant uppercase tracking-wider block">
                        Punch Out Time
                      </span>
                      <strong className="text-on-surface text-base">
                        {selectedEmployee.record?.checkOut || '—'}
                      </strong>
                    </div>
                    <div className="col-span-2 pt-sm border-t border-outline-variant/5">
                      <span className="text-[10px] font-bold text-outline-variant uppercase tracking-wider block">
                        Calculated Hours worked
                      </span>
                      <strong className="text-primary text-base">
                        {selectedEmployee.record?.totalDuration || '—'}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {/* Correction Request (if any) */}
              {selectedEmployee.correction && (
                <div className="bg-amber-50/50 p-md rounded-2xl border border-amber-200/60 space-y-sm">
                  <h4 className="text-xs font-black text-amber-800 uppercase tracking-wider flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px]">edit_calendar</span>
                    Attendance Correction
                  </h4>
                  <div className="text-xs space-y-1 text-amber-900">
                    <p>
                      <strong>Status:</strong>{' '}
                      <span className="px-1.5 py-0.5 rounded font-black uppercase text-[9px] bg-amber-100 text-amber-800 border border-amber-300">
                        {selectedEmployee.correction.status}
                      </span>
                    </p>
                    <p>
                      <strong>Requested Punch:</strong>{' '}
                      {selectedEmployee.correction.requestedCheckIn || '—'} to{' '}
                      {selectedEmployee.correction.requestedCheckOut || '—'}
                    </p>
                    <p>
                      <strong>Reason:</strong> {selectedEmployee.correction.reason}
                    </p>
                  </div>
                </div>
              )}

              {/* Leave Request (if any) */}
              {selectedEmployee.leave && (
                <div className="bg-sky-50/50 p-md rounded-2xl border border-sky-200/60 space-y-sm">
                  <h4 className="text-xs font-black text-sky-800 uppercase tracking-wider flex items-center gap-1">
                    <span className="material-symbols-outlined text-[16px]">event_busy</span>
                    Associated Leave Request
                  </h4>
                  <div className="text-xs space-y-1 text-sky-900">
                    <p>
                      <strong>Status:</strong>{' '}
                      <span className="px-1.5 py-0.5 rounded font-black uppercase text-[9px] bg-sky-100 text-sky-800 border border-sky-300">
                        {selectedEmployee.leave.status}
                      </span>
                    </p>
                    <p>
                      <strong>Type:</strong> {selectedEmployee.leave.type}
                    </p>
                    <p>
                      <strong>Duration:</strong> {selectedEmployee.leave.startDate} to{' '}
                      {selectedEmployee.leave.endDate}
                    </p>
                    <p>
                      <strong>Reason:</strong> {selectedEmployee.leave.reason}
                    </p>
                  </div>
                </div>
              )}

              {/* Manager Notes */}
              <div className="space-y-xs pt-xs">
                <span className="text-xs font-black text-outline uppercase tracking-wider block">
                  Manager Notes
                </span>
                <p className="text-sm italic text-on-surface-variant bg-surface-container-low p-md rounded-xl border border-outline-variant/10">
                  {selectedEmployee.record?.managerNotes || 'No notes added for this attendance entry.'}
                </p>
              </div>

              {/* Close Button */}
              <button
                onClick={() => setSelectedEmployee(null)}
                className="w-full bg-primary text-on-primary font-bold py-3 rounded-xl hover:opacity-90 active:scale-95 transition-all text-sm cursor-pointer shadow"
              >
                Done
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
