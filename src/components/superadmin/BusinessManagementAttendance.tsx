import React, { useState, useEffect } from 'react';
import { Business, Worker, Attendance, CorrectionRequest } from '../../types';
import { attendanceService } from '../../services/attendanceService';
import { requestService } from '../../services/requestService';
import { employeeService } from '../../services/employeeService';
import { superAdminService } from '../../services/superAdminService';

interface Props {
  business: Business;
  superAdminEmail: string;
  onRefresh: () => void;
}

export default function BusinessManagementAttendance({ business, superAdminEmail, onRefresh }: Props) {
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [viewMode, setViewMode] = useState<'records' | 'corrections' | 'calendar'>('records');
  const [attendanceRecords, setAttendanceRecords] = useState<Attendance[]>([]);
  const [corrections, setCorrections] = useState<CorrectionRequest[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);

  // Manual Check In / Out Modal
  const [showManualModal, setShowManualModal] = useState(false);
  const [manualWorkerId, setManualWorkerId] = useState('');
  const [manualDate, setManualDate] = useState(selectedDate);
  const [manualCheckIn, setManualCheckIn] = useState('09:00 AM');
  const [manualCheckOut, setManualCheckOut] = useState('05:00 PM');
  const [manualStatus, setManualStatus] = useState<'Present' | 'Half Day' | 'Absent'>('Present');
  const [manualNotes, setManualNotes] = useState('Super Admin Manual Entry');

  // Edit Attendance Modal
  const [editingRecord, setEditingRecord] = useState<Attendance | null>(null);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const wList = await employeeService.getByBusiness(business.code);
      setWorkers(wList);

      const records = await attendanceService.getBusinessAttendanceForDate(business.code, selectedDate);
      setAttendanceRecords(records);

      const allCorrections = await requestService.getCorrections(business.code);
      const bWorkerIds = new Set(wList.map(w => w.id));
      const filteredCorrections = allCorrections.filter(c => bWorkerIds.has(c.workerId));
      setCorrections(filteredCorrections);
    } catch (err) {
      console.error('Error loading attendance data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [business.code, selectedDate]);

  const getWorkerName = (workerId: string) => {
    const matched = workers.find(w => w.id === workerId);
    return matched ? matched.fullName : 'Employee';
  };

  const handleManualEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualWorkerId) {
      setMessage({ type: 'error', text: 'Please select an employee.' });
      return;
    }

    try {
      const targetWorker = workers.find(w => w.id === manualWorkerId);
      const newRecord: Omit<Attendance, 'id'> = {
        workerId: manualWorkerId,
        date: manualDate,
        checkIn: manualCheckIn,
        checkOut: manualCheckOut,
        status: manualStatus,
        managerNotes: manualNotes,
        autoCheckedOut: false
      };

      await attendanceService.logAttendance(newRecord);

      superAdminService.logAudit(
        'ATTENDANCE_MANUAL_ENTRY',
        `Manual attendance recorded for ${targetWorker?.fullName} on ${manualDate}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: manualWorkerId, newValue: JSON.stringify(newRecord) }
      );

      setMessage({ type: 'success', text: `Manual attendance recorded for ${targetWorker?.fullName}.` });
      setShowManualModal(false);
      loadData();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to save attendance.' });
    }
  };

  const handleUpdateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRecord) return;

    try {
      const oldVal = JSON.stringify(editingRecord);
      await attendanceService.logAttendance(editingRecord);

      superAdminService.logAudit(
        'ATTENDANCE_UPDATED',
        `Updated attendance record ID ${editingRecord.id} for ${getWorkerName(editingRecord.workerId)}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: editingRecord.workerId, oldValue: oldVal, newValue: JSON.stringify(editingRecord) }
      );

      setMessage({ type: 'success', text: `Attendance updated for ${getWorkerName(editingRecord.workerId)}.` });
      setEditingRecord(null);
      loadData();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to update attendance.' });
    }
  };

  const handleDeleteRecord = async (record: Attendance) => {
    const workerName = getWorkerName(record.workerId);
    if (!window.confirm(`Delete attendance record for ${workerName} on ${record.date}?`)) return;

    try {
      await attendanceService.deleteAttendance(record.id);

      superAdminService.logAudit(
        'ATTENDANCE_DELETED',
        `Deleted attendance record for ${workerName} on ${record.date}`,
        business.code,
        business.name,
        superAdminEmail,
        'WARNING',
        { employeeId: record.workerId, oldValue: JSON.stringify(record) }
      );

      setMessage({ type: 'success', text: 'Attendance record deleted successfully.' });
      loadData();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to delete record.' });
    }
  };

  const handleApproveCorrection = async (corr: CorrectionRequest) => {
    try {
      await requestService.updateCorrectionStatus(corr.id, 'Approved', superAdminEmail, 'Approved by Super Admin');

      if (corr.attendanceId) {
        const att = attendanceRecords.find(a => a.id === corr.attendanceId);
        if (att) {
          att.checkIn = corr.requestedCheckIn || att.checkIn;
          att.checkOut = corr.requestedCheckOut || att.checkOut;
          att.status = 'Present';
          await attendanceService.logAttendance(att);
        }
      }

      superAdminService.logAudit(
        'ATTENDANCE_CORRECTION_APPROVED',
        `Approved correction for ${corr.workerName} on ${corr.date}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: corr.workerId, newValue: JSON.stringify(corr) }
      );

      setMessage({ type: 'success', text: `Correction approved for ${corr.workerName}.` });
      loadData();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to approve correction.' });
    }
  };

  const handleRejectCorrection = async (corr: CorrectionRequest) => {
    try {
      await requestService.updateCorrectionStatus(corr.id, 'Rejected', superAdminEmail, 'Rejected by Super Admin');

      superAdminService.logAudit(
        'ATTENDANCE_CORRECTION_REJECTED',
        `Rejected correction for ${corr.workerName} on ${corr.date}`,
        business.code,
        business.name,
        superAdminEmail,
        'SUCCESS',
        { employeeId: corr.workerId, oldValue: JSON.stringify(corr) }
      );

      setMessage({ type: 'success', text: `Correction rejected for ${corr.workerName}.` });
      loadData();
      onRefresh();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to reject correction.' });
    }
  };

  const pendingCorrectionsCount = corrections.filter(c => c.status === 'Pending').length;

  return (
    <div className="space-y-6">
      {message && (
        <div className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold ${
          message.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{message.text}</span>
          <button onClick={() => setMessage(null)}><span className="material-symbols-outlined text-sm">close</span></button>
        </div>
      )}

      {/* Top Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface p-4 rounded-2xl border border-outline-variant">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setViewMode('records')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              viewMode === 'records' ? 'bg-purple-600 text-white font-bold' : 'bg-surface-container-low text-on-surface-variant'
            }`}
          >
            Attendance Logs ({attendanceRecords.length})
          </button>
          <button
            onClick={() => setViewMode('corrections')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1 ${
              viewMode === 'corrections' ? 'bg-purple-600 text-white font-bold' : 'bg-surface-container-low text-on-surface-variant'
            }`}
          >
            <span>Corrections</span>
            {pendingCorrectionsCount > 0 && (
              <span className="bg-amber-500 text-white font-bold px-1.5 py-0.2 rounded-full text-[10px]">
                {pendingCorrectionsCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setViewMode('calendar')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              viewMode === 'calendar' ? 'bg-purple-600 text-white font-bold' : 'bg-surface-container-low text-on-surface-variant'
            }`}
          >
            Calendar Overview
          </button>
        </div>

        <div className="flex items-center gap-3">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 bg-surface-container-low border border-outline-variant rounded-xl text-xs font-mono text-on-surface focus:outline-none"
          />
          <button
            onClick={() => setShowManualModal(true)}
            className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">add</span>
            <span>Manual Check In/Out</span>
          </button>
        </div>
      </div>

      {/* VIEW: DAILY RECORDS TABLE */}
      {viewMode === 'records' && (
        <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
                <tr>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Check In</th>
                  <th className="py-3 px-4">Check Out</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {loading ? (
                  <tr><td colSpan={7} className="py-8 text-center text-on-surface-variant">Loading attendance...</td></tr>
                ) : attendanceRecords.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-on-surface-variant">No attendance records for {selectedDate}.</td></tr>
                ) : (
                  attendanceRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-surface-container-low/50">
                      <td className="py-3 px-4 font-bold text-on-surface">{getWorkerName(rec.workerId)}</td>
                      <td className="py-3 px-4 font-mono">{rec.date}</td>
                      <td className="py-3 px-4 font-mono text-emerald-700 font-semibold">{rec.checkIn || '—'}</td>
                      <td className="py-3 px-4 font-mono text-blue-700 font-semibold">{rec.checkOut || '—'}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          rec.status === 'Present' ? 'bg-emerald-100 text-emerald-800' :
                          rec.status === 'Half Day' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {rec.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-on-surface-variant text-[11px]">{rec.managerNotes || '—'}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setEditingRecord({ ...rec })}
                            title="Edit Attendance Record"
                            className="p-1 hover:bg-surface-container rounded-lg text-blue-600 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-base">edit</span>
                          </button>
                          <button
                            onClick={() => handleDeleteRecord(rec)}
                            title="Delete Record"
                            className="p-1 hover:bg-surface-container rounded-lg text-rose-600 cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-base">delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW: CORRECTIONS TABLE */}
      {viewMode === 'corrections' && (
        <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
                <tr>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Requested Date</th>
                  <th className="py-3 px-4">Current In/Out</th>
                  <th className="py-3 px-4">Requested In/Out</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {corrections.length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-on-surface-variant">No attendance correction requests recorded.</td></tr>
                ) : (
                  corrections.map((corr) => (
                    <tr key={corr.id} className="hover:bg-surface-container-low/50">
                      <td className="py-3 px-4 font-bold text-on-surface">{corr.workerName}</td>
                      <td className="py-3 px-4 font-mono">{corr.date}</td>
                      <td className="py-3 px-4 font-mono text-on-surface-variant">{corr.currentCheckIn || '—'} / {corr.currentCheckOut || '—'}</td>
                      <td className="py-3 px-4 font-mono text-purple-700 font-bold">{corr.requestedCheckIn || '—'} / {corr.requestedCheckOut || '—'}</td>
                      <td className="py-3 px-4 text-on-surface">{corr.reason}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          corr.status === 'Approved' ? 'bg-emerald-100 text-emerald-800' :
                          corr.status === 'Rejected' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {corr.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {corr.status === 'Pending' && (
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => handleApproveCorrection(corr)}
                              className="px-2 py-1 bg-emerald-600 text-white font-bold text-[10px] rounded-lg hover:bg-emerald-700 cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleRejectCorrection(corr)}
                              className="px-2 py-1 bg-rose-600 text-white font-bold text-[10px] rounded-lg hover:bg-rose-700 cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VIEW: CALENDAR OVERVIEW */}
      {viewMode === 'calendar' && (
        <div className="bg-surface p-6 rounded-2xl border border-outline-variant space-y-4">
          <h3 className="font-bold font-serif text-base text-on-surface">Monthly Attendance Grid ({selectedDate.slice(0, 7)})</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {workers.map((w) => (
              <div key={w.id} className="p-4 bg-surface-container-low rounded-xl border border-outline-variant space-y-2">
                <div className="flex items-center justify-between font-bold text-xs">
                  <span className="text-on-surface">{w.fullName}</span>
                  <span className="font-mono text-purple-700 text-[10px]">{w.id}</span>
                </div>
                <div className="text-[11px] text-on-surface-variant">
                  Payment: {w.paymentType} (₹{w.salaryAmount})
                </div>
                <div className="pt-2 border-t border-outline-variant/60 flex items-center justify-between text-[11px]">
                  <span className="text-emerald-700 font-bold">Active Employee</span>
                  <button
                    onClick={() => { setManualWorkerId(w.id); setShowManualModal(true); }}
                    className="text-purple-600 font-semibold hover:underline cursor-pointer"
                  >
                    Log Punch
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MANUAL CHECK IN/OUT MODAL */}
      {showManualModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface border border-outline-variant rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-bold font-serif text-base text-on-surface">Manual Attendance Entry</h3>
              <button onClick={() => setShowManualModal(false)} className="p-1 hover:bg-surface-container rounded-lg cursor-pointer">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleManualEntry} className="space-y-3 text-xs">
              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Select Employee *</label>
                <select
                  required
                  value={manualWorkerId}
                  onChange={(e) => setManualWorkerId(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                >
                  <option value="">-- Choose Employee --</option>
                  {workers.map(w => (
                    <option key={w.id} value={w.id}>{w.fullName} ({w.id})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={manualDate}
                  onChange={(e) => setManualDate(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Check In Time</label>
                  <input
                    type="text"
                    placeholder="09:00 AM"
                    value={manualCheckIn}
                    onChange={(e) => setManualCheckIn(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
                  />
                </div>
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Check Out Time</label>
                  <input
                    type="text"
                    placeholder="05:00 PM"
                    value={manualCheckOut}
                    onChange={(e) => setManualCheckOut(e.target.value)}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Attendance Status</label>
                <select
                  value={manualStatus}
                  onChange={(e) => setManualStatus(e.target.value as any)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                >
                  <option value="Present">Present</option>
                  <option value="Half Day">Half Day</option>
                  <option value="Absent">Absent</option>
                </select>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Notes / Reason</label>
                <input
                  type="text"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600 text-on-surface"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => setShowManualModal(false)}
                  className="px-4 py-2 border border-outline-variant rounded-xl text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-600 text-white font-bold rounded-xl hover:bg-purple-700 cursor-pointer"
                >
                  Save Attendance
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT RECORD MODAL */}
      {editingRecord && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface border border-outline-variant rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <h3 className="font-bold font-serif text-base text-on-surface">Edit Attendance Record</h3>
              <button onClick={() => setEditingRecord(null)} className="p-1 hover:bg-surface-container rounded-lg cursor-pointer">
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            <form onSubmit={handleUpdateRecord} className="space-y-3 text-xs">
              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Employee Name</label>
                <input
                  type="text"
                  disabled
                  value={getWorkerName(editingRecord.workerId)}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface opacity-70"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Check In</label>
                  <input
                    type="text"
                    value={editingRecord.checkIn || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, checkIn: e.target.value })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface font-mono"
                  />
                </div>
                <div>
                  <label className="block text-on-surface-variant font-semibold mb-1">Check Out</label>
                  <input
                    type="text"
                    value={editingRecord.checkOut || ''}
                    onChange={(e) => setEditingRecord({ ...editingRecord, checkOut: e.target.value })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Status</label>
                <select
                  value={editingRecord.status}
                  onChange={(e) => setEditingRecord({ ...editingRecord, status: e.target.value as any })}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                >
                  <option value="Present">Present</option>
                  <option value="Half Day">Half Day</option>
                  <option value="Absent">Absent</option>
                  <option value="Leave">Leave</option>
                  <option value="Holiday">Holiday</option>
                </select>
              </div>

              <div>
                <label className="block text-on-surface-variant font-semibold mb-1">Manager Notes</label>
                <input
                  type="text"
                  value={editingRecord.managerNotes || ''}
                  onChange={(e) => setEditingRecord({ ...editingRecord, managerNotes: e.target.value })}
                  className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant rounded-xl text-on-surface"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-outline-variant">
                <button
                  type="button"
                  onClick={() => setEditingRecord(null)}
                  className="px-4 py-2 border border-outline-variant rounded-xl text-on-surface-variant cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-purple-600 text-white font-bold rounded-xl hover:bg-purple-700 cursor-pointer"
                >
                  Update Record
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
