import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { requestService, workerService, attendanceService, notificationService } from '../services/supabase';
import { useAuth } from '../providers/AuthProvider';
import { CorrectionRequest, Worker, Attendance } from '../types';

interface AdminCorrectionsProps {
  onBack: () => void;
}

export default function AdminCorrections({ onBack }: AdminCorrectionsProps) {
  const { businessCode, user } = useAuth();
  const [requests, setRequests] = useState<CorrectionRequest[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [managerNotesInput, setManagerNotesInput] = useState('');

  // Filter / Tab states
  const [activeTab, setActiveTab] = useState<'Pending' | 'Approved' | 'Rejected' | 'All'>('Pending');

  // Confirmation modal states
  const [confirmModal, setConfirmModal] = useState<{
    show: boolean;
    request: CorrectionRequest | null;
    action: 'Approve' | 'Reject' | null;
  }>({
    show: false,
    request: null,
    action: null
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const loadData = async () => {
    const activeBizCode = businessCode || user?.businessCode;
    if (!activeBizCode) return;
    try {
      setIsLoading(true);
      
      // 1. Fetch workers strictly for this business
      const workersList = await workerService.getByBusiness(activeBizCode);
      setWorkers(workersList);
      
      if (!workersList || workersList.length === 0) {
        setRequests([]);
        return;
      }

      const workerMap = new Map<string, Worker>();
      workersList.forEach(w => workerMap.set(w.id, w));

      // 2. Fetch correction requests strictly scoped to this business
      const allCorrections = await requestService.getCorrections(activeBizCode);
      
      // 3. Ensure every correction belongs to an actual worker of this business and workerName matches
      const filtered = allCorrections
        .filter(req => workerMap.has(req.workerId))
        .map(req => {
          const w = workerMap.get(req.workerId);
          return {
            ...req,
            workerName: w ? w.fullName : req.workerName
          };
        });
      
      // Sort by created_at descending
      filtered.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setRequests(filtered);
    } catch (err) {
      console.error('Error loading admin correction requests:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [businessCode, user]);

  // Helper to calculate total duration
  const calculateDuration = (checkInStr?: string, checkOutStr?: string) => {
    if (!checkInStr || !checkOutStr) return { totalDuration: undefined };
    try {
      const parseTime = (timeStr: string) => {
        const [time, modifier] = timeStr.trim().split(' ');
        let [hours, minutes] = time.split(':').map(Number);
        if (modifier === 'PM' && hours < 12) hours += 12;
        if (modifier === 'AM' && hours === 12) hours = 0;
        return { hours, minutes };
      };

      const t1 = parseTime(checkInStr);
      const t2 = parseTime(checkOutStr);

      let diffMins = (t2.hours * 60 + t2.minutes) - (t1.hours * 60 + t1.minutes);
      if (diffMins < 0) diffMins += 24 * 60; // Cross-day shift protection
      
      const h = Math.floor(diffMins / 60);
      const m = diffMins % 60;
      
      const totalDuration = `${h}h ${String(m).padStart(2, '0')}m`;
      
      return { totalDuration };
    } catch (e) {
      return { totalDuration: undefined };
    }
  };

  const handleActionClick = (req: CorrectionRequest, action: 'Approve' | 'Reject') => {
    setConfirmModal({
      show: true,
      request: req,
      action
    });
  };

  const handleConfirmAction = async () => {
    const { request: req, action } = confirmModal;
    if (!req || !action) return;

    setActionLoading(true);
    const notes = managerNotesInput.trim();
    setConfirmModal({ show: false, request: null, action: null });
    setManagerNotesInput('');

    try {
      if (action === 'Approve') {
        // --- APPROVAL RULES ---
        // 1. Calculate times and duration
        const checkIn = req.requestedCheckIn || undefined;
        const checkOut = req.requestedCheckOut || undefined;
        const { totalDuration } = calculateDuration(checkIn, checkOut);

        // 2. Automatically update the associated attendance record
        const note = `[Audit Correction] Approved Request ${req.id}. Orig: ${req.currentCheckIn || '—'}-${req.currentCheckOut || '—'} -> Req: ${req.requestedCheckIn || '—'}-${req.requestedCheckOut || '—'}. Reason: ${req.reason}${notes ? ` | Manager Notes: ${notes}` : ''}`;
        
        await attendanceService.logAttendance({
          workerId: req.workerId,
          date: req.date,
          checkIn,
          checkOut,
          status: 'Present', // Approved correction marks them as Present
          totalDuration,
          managerNotes: note
        });

        // 3. Update the Correction Request status with audit details
        await requestService.updateCorrectionStatus(req.id, 'Approved', user?.name || 'Business Owner', notes || 'Approved via Admin Portal');
        
        const activeBizCode = businessCode || user?.businessCode || '';
        // Trigger CorrectionApproved Event
        await notificationService.triggerEvent({
          businessCode: activeBizCode,
          workerId: req.workerId,
          workerName: req.workerName,
          type: 'CorrectionApproved',
          title: 'Correction Approved',
          message: `Correction request for ${req.date} has been approved by ${user?.name || 'the administrator'}.${notes ? ` Comment: "${notes}"` : ''}`,
          referenceId: req.id,
          date: req.date,
          managerName: user?.name || 'Alex Thompson',
          managerNotes: notes || undefined
        });

        showToast(`Correction request for ${req.workerName} approved successfully.`);
      } else {
        // --- REJECTED RULES ---
        // Attendance remains unchanged. Just update Correction request status.
        await requestService.updateCorrectionStatus(req.id, 'Rejected', user?.name || 'Business Owner', notes || 'Rejected via Admin Portal');
        
        const activeBizCode = businessCode || user?.businessCode || '';
        // Trigger CorrectionRejected Event
        await notificationService.triggerEvent({
          businessCode: activeBizCode,
          workerId: req.workerId,
          workerName: req.workerName,
          type: 'CorrectionRejected',
          title: 'Correction Rejected',
          message: `Correction request for ${req.date} has been rejected by ${user?.name || 'the administrator'}.${notes ? ` Reason: "${notes}"` : ''}`,
          referenceId: req.id,
          date: req.date,
          managerName: user?.name || 'Alex Thompson',
          managerNotes: notes || undefined
        });

        showToast(`Correction request for ${req.workerName} rejected.`);
      }

      // Reload dataset
      await loadData();
    } catch (err: any) {
      console.error('Error processing correction action:', err);
      showToast(err.message || 'An error occurred while processing.');
    } finally {
      setActionLoading(false);
    }
  };

  // Helper to parse type and clean reason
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

  const filteredRequests = requests.filter(req => {
    if (activeTab === 'All') return true;
    return req.status === activeTab;
  });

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

  return (
    <motion.div 
      className="bg-background text-on-background min-h-screen pb-24 select-none"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.3 }}
    >
      {/* Top Header App Bar */}
      <header className="flex justify-between items-center w-full px-margin-mobile h-16 bg-surface shadow-sm sticky top-0 z-30 border-b border-outline-variant/10">
        <div className="flex items-center gap-4">
          <button 
            type="button"
            onClick={onBack}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-on-surface">arrow_back</span>
          </button>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Correction Requests</h1>
        </div>
        <div className="flex items-center">
          <div className="w-8 h-8 rounded-full bg-primary-container flex items-center justify-center overflow-hidden">
            <span className="material-symbols-outlined text-on-primary-container text-sm">assignment_late</span>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-5 py-3 rounded-full shadow-lg flex items-center gap-2 text-sm font-semibold max-w-[90%] border border-outline-variant/20">
          <span className="material-symbols-outlined text-[18px] text-tertiary">info</span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Action Loading Overlay */}
      {actionLoading && (
        <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center backdrop-blur-xs">
          <div className="bg-surface-container p-5 rounded-3xl border border-outline-variant/20 flex flex-col items-center gap-2 shadow-lg">
            <span className="material-symbols-outlined animate-spin text-primary text-3xl">sync</span>
            <span className="text-xs font-bold text-on-surface">Processing transaction...</span>
          </div>
        </div>
      )}

      {/* Confirmation Dialog Modal */}
      {confirmModal.show && confirmModal.request && (
        <div className="fixed inset-0 bg-black/45 z-50 flex items-center justify-center px-4 backdrop-blur-xs">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-surface p-6 rounded-3xl border border-outline-variant/30 shadow-2xl max-w-sm w-full space-y-md"
          >
            <div className="flex items-center gap-2.5 text-primary">
              <span className="material-symbols-outlined">
                {confirmModal.action === 'Approve' ? 'check_circle' : 'cancel'}
              </span>
              <h3 className="font-title-lg font-extrabold text-on-surface">
                {confirmModal.action === 'Approve' ? 'Approve Request?' : 'Reject Request?'}
              </h3>
            </div>

            <p className="text-xs text-on-surface-variant font-medium leading-relaxed">
              Are you sure you want to <strong>{confirmModal.action?.toLowerCase()}</strong> the attendance correction request for <strong>{confirmModal.request.workerName}</strong> on <strong>{confirmModal.request.date}</strong>?
            </p>

            <div className="bg-surface-container-low p-3 rounded-xl border border-outline-variant/20 text-[10px] text-on-surface-variant font-bold space-y-1">
              <div className="flex justify-between">
                <span>Employee ID:</span>
                <span className="text-on-surface">{confirmModal.request.workerId}</span>
              </div>
              <div className="flex justify-between">
                <span>Requested Times:</span>
                <span className="text-on-surface">
                  {confirmModal.request.requestedCheckIn || '—'} to {confirmModal.request.requestedCheckOut || '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Reason:</span>
                <span className="text-on-surface truncate max-w-[180px]">
                  {parseReasonAndType(confirmModal.request.reason).cleanReason}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1 pt-1">
              <label className="text-[10px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                Manager Notes / Comments (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. Approved per sign-in sheet"
                value={managerNotesInput}
                onChange={(e) => setManagerNotesInput(e.target.value)}
                className="w-full bg-surface-container-lowest border border-outline-variant/40 rounded-xl py-2 px-3 text-xs font-semibold focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  setConfirmModal({ show: false, request: null, action: null });
                  setManagerNotesInput('');
                }}
                className="px-4 py-2 border border-outline rounded-full font-label-md text-xs font-bold hover:bg-surface-container cursor-pointer"
              >
                No, Back
              </button>
              <button
                onClick={handleConfirmAction}
                className={`px-5 py-2 rounded-full font-label-md text-xs font-bold text-white shadow-sm hover:opacity-90 cursor-pointer ${
                  confirmModal.action === 'Approve' ? 'bg-emerald-600' : 'bg-rose-600'
                }`}
              >
                Yes, Confirm
              </button>
            </div>
          </motion.div>
        </div>
      )}

      <main className="px-margin-mobile py-lg max-w-screen-md mx-auto space-y-lg">
        
        {/* Statistics Banner */}
        <div className="grid grid-cols-3 gap-3 bg-surface-container-low p-4 rounded-3xl border border-outline-variant/20 shadow-sm text-center">
          <div className="space-y-1">
            <span className="text-xs font-bold text-amber-800">Pending</span>
            <p className="font-headline-sm text-lg font-black text-on-surface">
              {requests.filter(r => r.status === 'Pending').length}
            </p>
          </div>
          <div className="space-y-1 border-x border-outline-variant/30">
            <span className="text-xs font-bold text-emerald-800">Approved</span>
            <p className="font-headline-sm text-lg font-black text-on-surface">
              {requests.filter(r => r.status === 'Approved').length}
            </p>
          </div>
          <div className="space-y-1">
            <span className="text-xs font-bold text-rose-800">Rejected</span>
            <p className="font-headline-sm text-lg font-black text-on-surface">
              {requests.filter(r => r.status === 'Rejected').length}
            </p>
          </div>
        </div>

        {/* Tab Controls (MD3 Segmented Buttons styled) */}
        <div className="flex border border-outline rounded-full overflow-hidden p-0.5 bg-surface-container-low shadow-sm">
          {(['Pending', 'Approved', 'Rejected', 'All'] as const).map((tab) => {
            const isSelected = activeTab === tab;
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 py-2 text-center text-xs font-bold rounded-full transition-all cursor-pointer ${
                  isSelected 
                    ? 'bg-secondary-container text-on-secondary-container shadow-sm' 
                    : 'text-on-surface-variant hover:bg-surface-container-high'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        {/* List of Requests */}
        <section className="space-y-md">
          {isLoading ? (
            <div className="py-12 text-center text-on-surface-variant">
              <div className="flex flex-col items-center gap-2">
                <span className="material-symbols-outlined animate-spin text-primary text-3xl">sync</span>
                <span className="text-xs font-bold">Loading requests...</span>
              </div>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="bg-surface-container-lowest border border-outline-variant/20 p-8 rounded-3xl text-center space-y-3">
              <div className="w-16 h-16 bg-surface-container rounded-full flex items-center justify-center mx-auto text-on-surface-variant">
                <span className="material-symbols-outlined text-3xl">inbox</span>
              </div>
              <div className="space-y-1">
                <h3 className="font-title-md text-on-surface font-bold text-sm">No Requests Found</h3>
                <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
                  There are no correction requests in this tab's scope.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredRequests.map((req) => {
                const { type, cleanReason } = parseReasonAndType(req.reason);
                return (
                  <div 
                    key={req.id}
                    className="bg-surface-container-lowest p-md rounded-2xl border border-outline-variant/10 shadow-sm space-y-md"
                  >
                    {/* Worker Profile Header */}
                    <div className="flex justify-between items-start gap-md">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-secondary-container flex items-center justify-center text-on-secondary-container font-extrabold text-sm flex-shrink-0">
                          {req.workerName.slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <h3 className="font-title-sm text-on-surface font-bold text-xs md:text-sm">{req.workerName}</h3>
                          <span className="text-[10px] text-on-surface-variant font-semibold">ID: {req.workerId}</span>
                        </div>
                      </div>

                      <span className={`px-2.5 py-0.5 border rounded-full font-black text-[10px] ${getStatusBadgeClass(req.status)}`}>
                        {req.status}
                      </span>
                    </div>

                    {/* Correction details bento cards */}
                    <div className="grid grid-cols-2 gap-3 bg-surface-container-low p-3 rounded-xl border border-outline-variant/5">
                      <div className="space-y-1">
                        <span className="text-[9px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                          Attendance Date
                        </span>
                        <p className="text-xs font-bold text-on-surface">
                          {new Date(req.date).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[9px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                          Correction Type
                        </span>
                        <p className="text-xs font-bold text-primary">
                          {type}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[9px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                          Original Times
                        </span>
                        <p className="text-xs font-bold text-on-surface-variant">
                          {req.currentCheckIn || req.currentCheckOut ? (
                            `${req.currentCheckIn || '—'} - ${req.currentCheckOut || '—'}`
                          ) : (
                            'No record registered'
                          )}
                        </p>
                      </div>

                      <div className="space-y-1">
                        <span className="text-[9px] uppercase tracking-wider font-extrabold text-on-surface-variant">
                          Requested Times
                        </span>
                        <p className="text-xs font-bold text-emerald-700">
                          {req.requestedCheckIn || '—'} to {req.requestedCheckOut || '—'}
                        </p>
                      </div>
                    </div>

                    {/* Reason block */}
                    <div className="bg-surface-container-low/75 p-3 rounded-xl border border-outline-variant/5">
                      <span className="text-[9px] uppercase tracking-wider font-extrabold text-on-surface-variant block pb-1">
                        Employee Justification
                      </span>
                      <p className="text-[11px] text-on-surface-variant font-medium leading-relaxed">
                        {cleanReason}
                      </p>
                    </div>

                    {/* Action buttons (only if Pending status) */}
                    {req.status === 'Pending' ? (
                      <div className="flex justify-end gap-3 pt-1 border-t border-outline-variant/10">
                        <button
                          onClick={() => handleActionClick(req, 'Reject')}
                          className="px-4 py-2 border border-rose-200 text-rose-700 rounded-full font-label-md text-xs font-bold hover:bg-rose-50/50 transition-all active:scale-95 cursor-pointer"
                        >
                          Reject
                        </button>
                        <button
                          onClick={() => handleActionClick(req, 'Approve')}
                          className="px-5 py-2 bg-emerald-600 text-white rounded-full font-label-md text-xs font-bold shadow-sm hover:bg-emerald-700 transition-all active:scale-95 cursor-pointer"
                        >
                          Approve Correction
                        </button>
                      </div>
                    ) : (
                      <div className="bg-surface-container-low/50 p-3 rounded-xl border border-outline-variant/10 text-[10px] text-on-surface-variant/80 font-bold space-y-1">
                        <div className="flex justify-between">
                          <span>Status:</span>
                          <span className={req.status === 'Approved' ? 'text-emerald-700' : 'text-rose-700'}>{req.status}</span>
                        </div>
                        {req.processedBy && (
                          <div className="flex justify-between">
                            <span>Audited By:</span>
                            <span className="text-on-surface">{req.processedBy}</span>
                          </div>
                        )}
                        {req.processedAt && (
                          <div className="flex justify-between">
                            <span>Audited On:</span>
                            <span className="text-on-surface">
                              {new Date(req.processedAt).toLocaleString('en-US', { month: 'short', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        )}
                        {req.managerNotes && (
                          <div className="pt-1.5 border-t border-outline-variant/10">
                            <span className="text-[9px] uppercase tracking-wider text-on-surface-variant font-extrabold block">Manager Audit Notes</span>
                            <p className="text-[10px] text-on-surface font-semibold italic mt-0.5">"{req.managerNotes}"</p>
                          </div>
                        )}
                      </div>
                    )}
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
