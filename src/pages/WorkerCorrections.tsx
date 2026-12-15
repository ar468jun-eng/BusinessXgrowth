import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { useLocation } from 'react-router-dom';
import { requestService, attendanceService, notificationService } from '../services/supabase';
import { useAuth } from '../providers/AuthProvider';
import { CorrectionRequest, Attendance } from '../types';

interface WorkerCorrectionsProps {
  onBack: () => void;
}

export default function WorkerCorrections({ onBack }: WorkerCorrectionsProps) {
  const { user, businessCode } = useAuth();
  const location = useLocation();
  const [corrections, setCorrections] = useState<CorrectionRequest[]>([]);
  const [attendances, setAttendances] = useState<Attendance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Prefilled states
  const [attendanceId, setAttendanceId] = useState<string | undefined>(undefined);
  const [isDatePrefilled, setIsDatePrefilled] = useState(false);

  // Form Fields
  const [date, setDate] = useState('');
  const [correctionType, setCorrectionType] = useState<'Missed Punch In' | 'Missed Punch Out' | 'Wrong Punch Time'>('Wrong Punch Time');
  const [requestedCheckIn, setRequestedCheckIn] = useState('');
  const [requestedCheckOut, setRequestedCheckOut] = useState('');
  const [reason, setReason] = useState('');

  // Selected date's existing attendance
  const [existingAttendance, setExistingAttendance] = useState<Attendance | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const loadData = async () => {
    if (!user?.id) return;
    try {
      setIsLoading(true);
      const filtered = await requestService.getCorrectionsByWorker(user.id);
      // Sort by date or created_at descending
      filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setCorrections(filtered);

      const workerAttendance = await attendanceService.getByWorker(user.id);
      setAttendances(workerAttendance);
    } catch (err) {
      console.error('Error loading worker corrections:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id]);

  // Pre-fill state from navigation (when employee clicked "Request Correction" in attendance history)
  useEffect(() => {
    if (location.state && (location.state as any).prefilledDate) {
      const state = location.state as {
        prefilledDate: string;
        prefilledCheckIn?: string;
        prefilledCheckOut?: string;
        attendanceId?: string;
      };
      
      setDate(state.prefilledDate);
      setAttendanceId(state.attendanceId);
      setIsDatePrefilled(true);
      setShowForm(true);
      
      if (state.prefilledCheckIn) {
        setRequestedCheckIn(state.prefilledCheckIn);
      }
      if (state.prefilledCheckOut) {
        setRequestedCheckOut(state.prefilledCheckOut);
      }
    }
  }, [location.state]);

  // When date changes, check if there's an existing attendance record to show what's being corrected
  useEffect(() => {
    if (date && user?.id) {
      const match = attendances.find(a => a.date === date);
      setExistingAttendance(match || null);
      
      // Pre-populate current times if available
      if (match) {
        if (correctionType === 'Missed Punch In') {
          setRequestedCheckIn('');
          setRequestedCheckOut(match.checkOut || '');
        } else if (correctionType === 'Missed Punch Out') {
          setRequestedCheckIn(match.checkIn || '');
          setRequestedCheckOut('');
        } else {
          setRequestedCheckIn(match.checkIn || '');
          setRequestedCheckOut(match.checkOut || '');
        }
      } else {
        setRequestedCheckIn('');
        setRequestedCheckOut('');
      }
    } else {
      setExistingAttendance(null);
    }
  }, [date, correctionType, attendances, user?.id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!user?.id) return;

    // --- VALIDATION ---
    if (!date) {
      return setError('Attendance Date is required.');
    }
    
    // Future date check
    const todayStr = new Date().toISOString().split('T')[0];
    if (date > todayStr) {
      return setError('Attendance Date cannot be in the future.');
    }

    // Duplicate check for the same date
    const duplicate = corrections.find(c => c.date === date);
    if (duplicate) {
      return setError(`You have already submitted a correction request for ${date} (Status: ${duplicate.status}).`);
    }

    // Empty reason check
    if (!reason.trim()) {
      return setError('Please provide a reason explaining the correction request.');
    }

    // Requested time check based on correction type
    let finalCheckIn = '';
    let finalCheckOut = '';

    if (correctionType === 'Missed Punch In') {
      if (!requestedCheckIn) {
        return setError('Requested Punch In Time is required.');
      }
      finalCheckIn = requestedCheckIn;
      finalCheckOut = existingAttendance?.checkOut || '';
    } else if (correctionType === 'Missed Punch Out') {
      if (!requestedCheckOut) {
        return setError('Requested Punch Out Time is required.');
      }
      finalCheckIn = existingAttendance?.checkIn || '';
      finalCheckOut = requestedCheckOut;
    } else if (correctionType === 'Wrong Punch Time') {
      if (!requestedCheckIn && !requestedCheckOut) {
        return setError('At least one of Punch In or Punch Out times is required for Wrong Punch Time.');
      }
      finalCheckIn = requestedCheckIn;
      finalCheckOut = requestedCheckOut;
    }

    setIsSubmitting(true);

    try {
      // Create new correction request object
      // Pre-populate currentCheckIn and currentCheckOut
      const currentIn = existingAttendance?.checkIn || undefined;
      const currentOut = existingAttendance?.checkOut || undefined;

      // Wrap the reason with type marker so Admin screen can easily read/display it, plus keep it separate
      const formattedReason = `[${correctionType}] ${reason.trim()}`;

      await requestService.submitCorrection({
        workerId: user.id,
        workerName: user.name || 'Anonymous Employee',
        date,
        currentCheckIn: currentIn,
        currentCheckOut: currentOut,
        requestedCheckIn: finalCheckIn,
        requestedCheckOut: finalCheckOut,
        reason: formattedReason,
        status: 'Pending',
        attendanceId: attendanceId || existingAttendance?.id
      });

      showToast('Correction request submitted successfully.');
      setShowForm(false);
      
      // Reset Form fields
      setDate('');
      setReason('');
      setRequestedCheckIn('');
      setRequestedCheckOut('');
      
      // Reload lists
      await loadData();
    } catch (err: any) {
      setError(err.message || 'An error occurred while submitting. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBadgeClass = (status: 'Pending' | 'Approved' | 'Rejected') => {
    switch (status) {
      case 'Approved':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Rejected':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      default:
        return 'bg-amber-100 text-amber-800 border-amber-200';
    }
  };

  // Helper to extract clean reason and type
  const parseReasonAndType = (rawReason: string) => {
    if (rawReason.startsWith('[')) {
      const closingBracketIdx = rawReason.indexOf(']');
      if (closingBracketIdx > -1) {
        const type = rawReason.slice(1, closingBracketIdx);
        const cleanReason = rawReason.slice(closingBracketIdx + 1).trim();
        return { type, cleanReason };
      }
    }
    return { type: 'Correction', cleanReason: rawReason };
  };

  return (
    <motion.div 
      className="bg-background text-on-background min-h-screen pb-24 select-none"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.3 }}
    >
      {/* Header App Bar */}
      <header className="flex justify-between items-center w-full px-margin-mobile h-16 bg-surface shadow-sm sticky top-0 z-30 border-b border-outline-variant/10">
        <div className="flex items-center gap-4">
          <button 
            type="button"
            onClick={onBack}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-on-surface">arrow_back</span>
          </button>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Attendance Correction</h1>
        </div>
        <button 
          onClick={() => setShowForm(!showForm)}
          className="bg-primary text-on-primary font-label-md font-bold px-4 py-2 rounded-full hover:bg-primary-container hover:text-on-primary-container transition-all flex items-center gap-1 shadow-sm"
        >
          <span className="material-symbols-outlined text-sm">{showForm ? 'close' : 'add'}</span>
          <span>{showForm ? 'Cancel' : 'Request New'}</span>
        </button>
      </header>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-5 py-3 rounded-full shadow-lg flex items-center gap-2 text-sm font-semibold max-w-[90%] border border-outline-variant/20">
          <span className="material-symbols-outlined text-[18px] text-tertiary">info</span>
          <span>{toastMessage}</span>
        </div>
      )}

      <main className="px-margin-mobile py-lg max-w-screen-md mx-auto space-y-lg">
        {error && (
          <div className="p-md bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-bold text-center">
            {error}
          </div>
        )}

        {/* Create Form view */}
        {showForm && (
          <motion.div 
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            className="bg-surface-container-low p-5 rounded-3xl border border-outline-variant/30 space-y-md shadow-sm"
          >
            <div className="flex items-center gap-2 pb-2 border-b border-outline-variant/20">
              <span className="material-symbols-outlined text-primary">edit_calendar</span>
              <h2 className="font-title-md text-on-surface font-extrabold text-sm md:text-base">Submit Correction Request</h2>
            </div>

            <form onSubmit={handleSubmit} className="space-y-md">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Date Picker */}
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                    Attendance Date <span className="text-rose-500">*</span>
                  </label>
                  {isDatePrefilled ? (
                    <div className="w-full bg-surface-container-highest border border-outline-variant/40 rounded-xl py-2.5 px-3.5 text-xs font-bold text-on-surface flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-[16px] text-primary">lock</span>
                        <span>{date}</span>
                      </div>
                      <span className="text-[10px] uppercase tracking-wider font-bold text-primary">Preselected</span>
                    </div>
                  ) : (
                    <input 
                      type="date" 
                      value={date}
                      max={new Date().toISOString().split('T')[0]}
                      onChange={(e) => setDate(e.target.value)}
                      required
                      className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl py-2.5 px-3.5 text-xs font-semibold focus:outline-none focus:border-primary"
                    />
                  )}
                </div>

                {/* Correction Type Dropdown */}
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                    Correction Type <span className="text-rose-500">*</span>
                  </label>
                  <select 
                    value={correctionType}
                    onChange={(e: any) => setCorrectionType(e.target.value)}
                    className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl py-2.5 px-3.5 text-xs font-semibold focus:outline-none focus:border-primary"
                  >
                    <option value="Missed Punch In">Missed Punch In</option>
                    <option value="Missed Punch Out">Missed Punch Out</option>
                    <option value="Wrong Punch Time">Wrong Punch Time</option>
                  </select>
                </div>
              </div>

              {/* Show selected date status info */}
              {date && (
                <div className="bg-surface-container-highest/30 p-3 rounded-xl border border-outline-variant/20 text-[11px] text-on-surface-variant flex flex-col gap-1">
                  {existingAttendance ? (
                    <>
                      <div className="flex justify-between font-bold">
                        <span>Original Attendance Record found:</span>
                        <span className="text-primary">{existingAttendance.status}</span>
                      </div>
                      <div className="flex gap-4 mt-1 font-semibold">
                        <span>In: <strong className="text-on-surface">{existingAttendance.checkIn || '—'}</strong></span>
                        <span>Out: <strong className="text-on-surface">{existingAttendance.checkOut || '—'}</strong></span>
                        <span>Hrs: <strong className="text-on-surface">{existingAttendance.totalDuration || '—'}</strong></span>
                      </div>
                    </>
                  ) : (
                    <div className="font-bold text-amber-800">
                      ⚠️ No existing attendance record for this date. A new record will be generated if approved.
                    </div>
                  )}
                </div>
              )}

              {/* Time inputs based on Type */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(correctionType === 'Missed Punch In' || correctionType === 'Wrong Punch Time') && (
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                      Requested Punch In <span className="text-rose-500">*</span>
                    </label>
                    <input 
                      type="text" 
                      placeholder="e.g. 09:00 AM"
                      value={requestedCheckIn}
                      onChange={(e) => setRequestedCheckIn(e.target.value)}
                      className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl py-2.5 px-3.5 text-xs font-semibold focus:outline-none focus:border-primary"
                    />
                  </div>
                )}

                {(correctionType === 'Missed Punch Out' || correctionType === 'Wrong Punch Time') && (
                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                      Requested Punch Out <span className="text-rose-500">*</span>
                    </label>
                    <input 
                      type="text" 
                      placeholder="e.g. 06:00 PM"
                      value={requestedCheckOut}
                      onChange={(e) => setRequestedCheckOut(e.target.value)}
                      className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl py-2.5 px-3.5 text-xs font-semibold focus:outline-none focus:border-primary"
                    />
                  </div>
                )}
              </div>

              {/* Reason Input */}
              <div className="flex flex-col gap-1">
                <label className="text-[10px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                  Reason for Correction <span className="text-rose-500">*</span>
                </label>
                <textarea 
                  rows={3}
                  placeholder="Explain why this correction is necessary (e.g. Forgot to punch in due to early morning meeting)"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl py-2.5 px-3.5 text-xs font-semibold focus:outline-none focus:border-primary resize-none"
                />
              </div>

              {/* Submit / Cancel Buttons */}
              <div className="flex justify-end gap-3 pt-2">
                <button 
                  type="button" 
                  onClick={() => setShowForm(false)}
                  className="px-5 py-2.5 border border-outline rounded-full font-label-md text-xs font-bold hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-primary text-on-primary rounded-full font-label-md text-xs font-bold hover:opacity-95 flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <span className="material-symbols-outlined animate-spin text-sm">sync</span>
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-sm">check</span>
                      <span>Submit Request</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        )}

        {/* Requests List */}
        <section className="space-y-md">
          <div className="flex justify-between items-center px-1">
            <h2 className="font-title-lg text-on-surface font-extrabold text-base md:text-lg">My Correction History</h2>
            <span className="text-[10px] font-black text-on-surface-variant bg-surface-container-high px-2 py-0.5 rounded">
              {corrections.length} REQUESTS
            </span>
          </div>

          {isLoading ? (
            <div className="py-12 text-center text-on-surface-variant">
              <div className="flex flex-col items-center gap-2">
                <span className="material-symbols-outlined animate-spin text-primary text-3xl">sync</span>
                <span className="text-xs font-bold">Loading request history...</span>
              </div>
            </div>
          ) : corrections.length === 0 ? (
            <div className="bg-surface-container-lowest border border-outline-variant/20 p-8 rounded-3xl text-center space-y-3">
              <div className="w-16 h-16 bg-surface-container rounded-full flex items-center justify-center mx-auto text-on-surface-variant">
                <span className="material-symbols-outlined text-3xl">check_box_outline_blank</span>
              </div>
              <div className="space-y-1">
                <h3 className="font-title-md text-on-surface font-bold text-sm">No Correction Requests Found</h3>
                <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
                  You haven't submitted any attendance correction requests. You can submit one using the 'Request New' button above.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {corrections.map((req) => {
                const { type, cleanReason } = parseReasonAndType(req.reason);
                return (
                  <div 
                    key={req.id}
                    className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-sm"
                  >
                    <div className="flex justify-between items-start gap-md">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-title-sm text-on-surface font-bold text-sm">
                            {new Date(req.date).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })}
                          </span>
                          <span className="text-[10px] font-black bg-primary/10 text-primary px-1.5 py-0.5 rounded">
                            {type}
                          </span>
                        </div>
                        <p className="text-[10px] text-on-surface-variant font-bold mt-1">
                          Requested: {req.requestedCheckIn || '—'} to {req.requestedCheckOut || '—'}
                        </p>
                      </div>
                      <span className={`px-2.5 py-0.5 border rounded-full font-bold text-[10px] ${getStatusBadgeClass(req.status)}`}>
                        {req.status}
                      </span>
                    </div>

                    <div className="bg-surface-container-low p-2.5 rounded-xl border border-outline-variant/5">
                      <p className="text-[11px] text-on-surface-variant font-medium">
                        {cleanReason}
                      </p>
                    </div>

                    <div className="flex justify-between items-center text-[10px] text-on-surface-variant font-bold px-0.5">
                      {req.currentCheckIn || req.currentCheckOut ? (
                        <span>Original: {req.currentCheckIn || '—'} - {req.currentCheckOut || '—'}</span>
                      ) : (
                        <span>Original: No record</span>
                      )}
                      <span>Submitted: {req.createdAt}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </motion.div>
  );
}
