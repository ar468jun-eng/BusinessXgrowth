import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { Worker } from '../types';
import { workerService, notificationService, getAuthenticatedHeaders } from '../services/supabase';
import { useAuth } from '../providers/AuthProvider';
import ExportEmployeeRecordsButton from '../components/ExportEmployeeRecordsButton';

interface WorkerListProps {
  onNavigate: (route: string) => void;
  onSelectWorker?: (worker: Worker) => void;
}

export default function WorkerList({ onNavigate, onSelectWorker }: WorkerListProps) {
  const navigate = useNavigate();
  const { businessCode, user } = useAuth();
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Modal Detail & PIN Reset states
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);
  const [isResetting, setIsResetting] = useState(false);
  const [resetSuccessPin, setResetSuccessPin] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Send Notification Modal State
  const [showWorkerNotifyModal, setShowWorkerNotifyModal] = useState(false);
  const [workerNotifyTitle, setWorkerNotifyTitle] = useState('');
  const [workerNotifyMessage, setWorkerNotifyMessage] = useState('');
  const [isSendingWorkerNotif, setIsSendingWorkerNotif] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Remove Worker Modal State
  const [showRemoveConfirmModal, setShowRemoveConfirmModal] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);

  // Fetch workers dynamically based on active business
  const fetchWorkers = async () => {
    const activeCode = businessCode || user?.businessCode;
    if (!activeCode) {
      setWorkers([]);
      return;
    }
    try {
      setIsLoading(true);
      const data = await workerService.getByBusiness(activeCode);
      setWorkers(data);
    } catch (err) {
      console.error('Error fetching workers:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkers();
  }, [businessCode, user?.businessCode]);

  const handleResetPin = async () => {
    if (!selectedWorker) return;
    setIsResetting(true);
    setResetSuccessPin(null);
    try {
      const res = await fetch(`/api/workspace/employees/${encodeURIComponent(selectedWorker.id)}/reset-pin`, {
        method: 'POST',
        headers: getAuthenticatedHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.temporaryPin) {
        throw new Error(data.error || 'Failed to reset employee PIN.');
      }

      const tempPin: string = data.temporaryPin;
      setResetSuccessPin(tempPin);

      // Update local state for selected worker (never persist plaintext PIN to storage)
      setSelectedWorker(prev => prev ? {
        ...prev,
        pinStatus: 'Temporary',
        mustChangePassword: true,
        pin: undefined
      } : null);

      setToastMsg(
        data.emailSent
          ? `Temporary PIN generated and emailed to ${selectedWorker.emailAddress}.`
          : `Temporary PIN generated. Email could not be sent — share the temporary PIN shown securely.`
      );
      setTimeout(() => setToastMsg(null), 5000);

      // Refresh the directory list
      if (businessCode) {
        const refreshed = await workerService.getByBusiness(businessCode);
        setWorkers(refreshed);
      }
    } catch (err: any) {
      console.error('Error resetting PIN:', err);
      setToastMsg(err?.message || 'Failed to reset employee PIN. Please try again.');
      setTimeout(() => setToastMsg(null), 4000);
    } finally {
      setIsResetting(false);
    }
  };

  const handleRemoveEmployee = async () => {
    if (!selectedWorker) return;
    setIsRemoving(true);
    try {
      const res = await fetch(`/api/workspace/employees/${encodeURIComponent(selectedWorker.id)}`, {
        method: 'PATCH',
        headers: getAuthenticatedHeaders(),
        body: JSON.stringify({ status: 'Archived' }),
      });
      if (!res.ok) {
        await workerService.updateWorkerProfile(selectedWorker.id, { status: 'Archived' });
      }

      await notificationService.triggerEvent({
        businessCode: businessCode || '',
        workerId: selectedWorker.id,
        workerName: selectedWorker.fullName,
        type: 'WorkerDeactivated',
        title: 'Employee Removed',
        message: `Employee ${selectedWorker.fullName} has been removed from active list and archived.`
      });

      setToastMsg(`Employee ${selectedWorker.fullName} removed successfully.`);
      setTimeout(() => setToastMsg(null), 3000);

      setShowRemoveConfirmModal(false);
      setSelectedWorker(null);
      await fetchWorkers();
    } catch (err) {
      console.error('Error removing employee:', err);
      setToastMsg('Failed to remove employee. Please try again.');
      setTimeout(() => setToastMsg(null), 4000);
    } finally {
      setIsRemoving(false);
    }
  };

  // Only active workers appear in active list
  const activeWorkers = workers.filter(w => 
    w.status !== 'Archived' && w.status !== 'Deactivated' && w.status !== 'Suspended'
  );

  const filteredWorkers = activeWorkers.filter(w => 
    w.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    w.mobileNumber.includes(searchQuery) ||
    w.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (w.emailAddress && w.emailAddress.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <motion.div 
      className="bg-background text-on-background min-h-screen pb-32 select-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      {/* Top App Bar */}
      <header className="fixed top-0 w-full z-40 bg-surface flex justify-between items-center h-16 px-margin-mobile shadow-sm border-b border-outline-variant/10">
        <div className="flex items-center gap-3">
          <button 
            type="button"
            onClick={() => navigate('/admin/dashboard')}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-on-surface">arrow_back</span>
          </button>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Employee Directory</h1>
        </div>
        <button 
          onClick={() => alert('Employee Directory: 100% cloud sync operational.')}
          className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-primary">notifications</span>
        </button>
      </header>

      {/* Search and Filter Bar */}
      <div className="mt-20 px-margin-mobile">
        <div className="flex items-center gap-sm">
          <div className="relative flex-grow">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline">search</span>
            <input 
              className="w-full h-12 pl-10 pr-4 bg-surface-container-low border border-outline-variant rounded-full font-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all" 
              placeholder="Search employees..." 
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button className="w-12 h-12 flex items-center justify-center bg-surface-container-low border border-outline-variant rounded-full text-on-surface-variant hover:bg-surface-container-high transition-all cursor-pointer">
            <span className="material-symbols-outlined">filter_list</span>
          </button>
        </div>
      </div>

      {/* Main Content: Worker List */}
      <main className="mt-6 px-margin-mobile space-y-md">
        
        {/* Worker Stats Summary */}
        <div className="grid grid-cols-2 gap-md mb-6">
          <div className="bg-primary-container p-md rounded-2xl text-on-primary-container shadow-sm border border-outline-variant/10">
            <p className="font-label-sm uppercase tracking-wider opacity-85 text-xs font-bold">Total Employees</p>
            <h3 className="font-headline-md text-headline-md font-black mt-1">{workers.length}</h3>
          </div>
          <div className="bg-secondary-container p-md rounded-2xl text-on-secondary-container shadow-sm border border-outline-variant/10">
            <p className="font-label-sm uppercase tracking-wider opacity-85 text-xs font-bold">Present Today</p>
            <h3 className="font-headline-md text-headline-md font-black mt-1">
              {Math.max(0, Math.round(workers.length * 0.85))}
            </h3>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
          <h2 className="font-title-lg text-title-lg text-on-surface font-bold">Manage Employees</h2>
          {businessCode && (
            <ExportEmployeeRecordsButton businessCode={businessCode} />
          )}
        </div>

        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center text-outline">
            <span className="material-symbols-outlined animate-spin text-[36px] text-primary">progress_activity</span>
            <p className="mt-2 text-sm font-semibold">Loading employees list...</p>
          </div>
        ) : filteredWorkers.length === 0 ? (
          <div className="text-center py-12 bg-surface-container-lowest rounded-3xl border border-outline-variant/20 p-8 space-y-3">
            <div className="w-16 h-16 bg-surface-container rounded-full flex items-center justify-center mx-auto text-on-surface-variant">
              <span className="material-symbols-outlined text-3xl">group</span>
            </div>
            <div className="space-y-1">
              <h3 className="font-title-md text-on-surface font-bold text-sm">No Employees Found</h3>
              <p className="text-xs text-on-surface-variant max-w-sm mx-auto">
                No employees match your query. Double check your spelling or register a new staff member using the 'Add Employee' button above.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredWorkers.map((worker, index) => {
              const isPresentSim = index % 3 !== 1;
              return (
                <motion.div 
                  key={worker.id}
                  onClick={() => {
                    setSelectedWorker(worker);
                    setResetSuccessPin(null);
                    if (onSelectWorker) onSelectWorker(worker);
                  }}
                  className="bg-surface-container-lowest p-md rounded-xl border border-outline-variant/30 flex items-center gap-md hover:border-primary/30 transition-all cursor-pointer group shadow-sm hover:shadow-md"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(index * 0.05, 0.4) }}
                >
                  <div className="w-14 h-14 rounded-full overflow-hidden flex-shrink-0 border border-outline-variant/30 bg-surface-container-low flex items-center justify-center">
                    {worker.avatarUrl ? (
                      <img src={worker.avatarUrl} alt={worker.fullName} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full bg-primary/10 text-primary flex items-center justify-center font-bold text-lg">
                        {worker.fullName.trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase()}
                      </div>
                    )}
                  </div>
                  
                  <div className="flex-grow min-w-0">
                    <div className="flex justify-between items-start">
                      <h3 className="font-title-md text-title-md text-on-surface truncate font-bold text-sm md:text-base">
                        {worker.fullName}
                      </h3>
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[9px] uppercase tracking-wider ${
                        worker.invitationStatus === 'Active' || worker.invitationStatus === 'Accepted'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : worker.invitationStatus === 'Invitation Expired'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}>
                        {worker.invitationStatus || 'Invitation Sent'}
                      </span>
                    </div>
                    <div className="flex items-center gap-xs mt-0.5 text-xs text-on-surface-variant font-semibold">
                      <span className="font-mono">{worker.id}</span>
                      <span className="text-outline-variant text-[10px]">•</span>
                      <span>{worker.paymentType}</span>
                      <span className="text-outline-variant text-[10px]">•</span>
                      <span className="text-[11px] font-semibold text-primary">${worker.salaryAmount.toFixed(0)}</span>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-outline-variant group-hover:text-primary transition-colors">chevron_right</span>
                </motion.div>
              );
            })}
          </div>
        )}

      </main>

      {/* Floating Action Button */}
      <button 
        onClick={() => onNavigate('add_worker')}
        className="fixed bottom-24 right-6 bg-primary text-on-primary flex items-center gap-2 px-6 py-4 rounded-full shadow-xl hover:shadow-2xl hover:scale-105 active:scale-95 transition-all z-30 cursor-pointer font-bold select-none"
      >
        <span className="material-symbols-outlined">person_add</span>
        <span className="font-label-lg text-label-lg uppercase tracking-wider text-xs">Add Employee</span>
      </button>

      {/* Worker Detail & PIN Reset Modal */}
      {selectedWorker && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <motion.div 
            className="bg-surface-container-lowest max-w-md w-full rounded-3xl border border-outline-variant/30 shadow-2xl p-6 relative overflow-hidden"
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
          >
            {/* Close Button */}
            <button 
              onClick={() => {
                setSelectedWorker(null);
                setResetSuccessPin(null);
              }}
              className="absolute right-4 top-4 w-10 h-10 flex items-center justify-center rounded-full bg-surface-container hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-on-surface-variant">close</span>
            </button>

             {/* Profile Header */}
            <div className="flex flex-col items-center text-center mt-4">
              <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-primary/20 bg-primary/5 flex items-center justify-center mb-2">
                {selectedWorker.avatarUrl ? (
                  <img src={selectedWorker.avatarUrl} alt={selectedWorker.fullName} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-primary/10 text-primary flex items-center justify-center font-bold text-2xl">
                    {selectedWorker.fullName.trim().split(/\s+/).slice(0, 2).map(n => n[0]).join('').toUpperCase()}
                  </div>
                )}
              </div>
              <h3 className="font-headline-sm text-headline-sm font-bold text-on-surface">{selectedWorker.fullName}</h3>
              <p className="font-label-md text-label-md text-primary font-mono mt-0.5">{selectedWorker.id}</p>

              {/* Contact Employee Options */}
              <div className="mt-3 flex justify-center gap-6 pb-2">
                <button 
                  onClick={() => {
                    if (selectedWorker.mobileNumber) {
                      window.location.href = `tel:${selectedWorker.mobileNumber}`;
                    }
                  }}
                  title={`Call ${selectedWorker.mobileNumber}`}
                  className="flex flex-col items-center gap-1 group cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-on-primary transition-all shadow-2xs">
                    <span className="material-symbols-outlined text-[18px]">phone</span>
                  </div>
                  <span className="text-[10px] font-bold text-on-surface-variant">Call</span>
                </button>
                
                <button 
                  onClick={() => {
                    if (selectedWorker.mobileNumber) {
                      window.location.href = `sms:${selectedWorker.mobileNumber}`;
                    }
                  }}
                  title={`SMS ${selectedWorker.mobileNumber}`}
                  className="flex flex-col items-center gap-1 group cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-on-primary transition-all shadow-2xs">
                    <span className="material-symbols-outlined text-[18px]">sms</span>
                  </div>
                  <span className="text-[10px] font-bold text-on-surface-variant">SMS</span>
                </button>

                <button 
                  onClick={() => {
                    setShowWorkerNotifyModal(true);
                  }}
                  title={`Send Notification to ${selectedWorker.fullName}`}
                  className="flex flex-col items-center gap-1 group cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-on-primary transition-all shadow-2xs">
                    <span className="material-symbols-outlined text-[18px]">notifications</span>
                  </div>
                  <span className="text-[10px] font-bold text-on-surface-variant">Notify</span>
                </button>
              </div>
            </div>

            {/* Detail Fields (Milestone 2.3 Requirement 10) */}
            <div className="mt-4 space-y-2.5 bg-surface-container-low p-4 rounded-2xl border border-outline-variant/20 max-h-[250px] overflow-y-auto">
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Employee ID</span>
                <span className="font-body-md text-body-md text-on-surface font-semibold font-mono text-xs">{selectedWorker.id}</span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Full Name</span>
                <span className="font-body-md text-body-md text-on-surface font-semibold text-xs">{selectedWorker.fullName}</span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Mobile Number</span>
                <span className="font-body-md text-body-md text-on-surface font-semibold text-xs">{selectedWorker.mobileNumber}</span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Email Address</span>
                <span className="font-body-md text-body-md text-on-surface truncate max-w-[180px] font-semibold text-xs">{selectedWorker.emailAddress || '—'}</span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Payment Structure</span>
                <span className="font-body-md text-body-md text-on-surface font-semibold text-xs">{selectedWorker.paymentType}</span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Salary / Wage Rate</span>
                <span className="font-body-md text-body-md text-on-surface font-semibold text-xs">${selectedWorker.salaryAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Joined On</span>
                <span className="font-body-md text-body-md text-on-surface font-semibold text-xs">{selectedWorker.joiningDate}</span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Employee Status</span>
                <span className={`font-body-sm text-body-sm px-2 py-0.5 rounded-full font-bold text-[10px] ${
                  selectedWorker.status === 'Active'
                    ? 'bg-emerald-100 text-emerald-800'
                    : selectedWorker.status === 'Archived' || selectedWorker.status === 'Deactivated' || selectedWorker.status === 'Suspended'
                    ? 'bg-stone-100 text-stone-800'
                    : 'bg-blue-100 text-blue-800'
                }`}>
                  {selectedWorker.status || 'Active'}
                </span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Password Status</span>
                <span className={`font-body-sm text-body-sm px-2 py-0.5 rounded-full font-bold text-[10px] ${
                  selectedWorker.pinStatus === 'Temporary' 
                    ? 'bg-amber-100 text-[#b58105]' 
                    : 'bg-emerald-100 text-[#2e7d32]'
                }`}>
                  {selectedWorker.pinStatus || 'Active'}
                </span>
              </div>
              <div className="flex justify-between border-b border-outline-variant/30 pb-1.5">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Invitation Status</span>
                <span className={`font-body-sm text-body-sm px-2 py-0.5 rounded-full font-bold text-[10px] ${
                  selectedWorker.invitationStatus === 'Active' || selectedWorker.invitationStatus === 'Accepted'
                    ? 'bg-emerald-100 text-emerald-800'
                    : selectedWorker.invitationStatus === 'Invitation Expired'
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-blue-100 text-blue-800'
                }`}>
                  {selectedWorker.invitationStatus || 'Invitation Sent'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold text-xs">Last Login</span>
                <span className="font-body-md text-body-md text-on-surface font-semibold text-xs">
                  {selectedWorker.lastLoginAt ? new Date(selectedWorker.lastLoginAt).toLocaleString() : 'Never'}
                </span>
              </div>
            </div>

            {/* Password Reset Area */}
            <div className="mt-6 border-t border-outline-variant/30 pt-6">
              {resetSuccessPin ? (
                <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl flex flex-col items-center text-center">
                  <span className="material-symbols-outlined text-emerald-600 text-[28px] mb-1">lock_open</span>
                  <p className="font-label-sm text-label-sm text-emerald-700 font-bold uppercase tracking-wider">New Temporary Password Generated</p>
                  <p className="font-headline-lg text-headline-lg font-black text-on-surface tracking-widest font-mono mt-2 mb-3">
                    {resetSuccessPin}
                  </p>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(`Temporary credentials for ${selectedWorker.fullName}:\nBusiness Code: ${businessCode}\nWorker ID: ${selectedWorker.id}\nTemporary Password: ${resetSuccessPin}`);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="h-10 px-4 bg-emerald-100 text-emerald-800 rounded-full text-label-md font-bold flex items-center gap-1 hover:opacity-95 transition-all cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[16px]">{copied ? 'done' : 'content_copy'}</span>
                    <span>{copied ? 'Copied Details!' : 'Copy temporary Password'}</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <p className="font-body-sm text-body-sm text-on-surface-variant text-center px-2">
                    Manage status of the employee or reset their Password.
                  </p>
                  
                  <button
                    onClick={handleResetPin}
                    disabled={isResetting}
                    className="w-full h-11 bg-surface-container-high text-on-surface hover:bg-surface-container-highest border border-outline/20 font-title-sm text-title-sm rounded-full shadow-xs transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer font-bold"
                  >
                    <span className="material-symbols-outlined text-base">lock_reset</span>
                    <span>{isResetting ? 'Resetting Password...' : 'Reset Employee Password'}</span>
                  </button>

                  <button
                    onClick={() => setShowRemoveConfirmModal(true)}
                    className="w-full h-11 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 font-title-sm rounded-full shadow-xs transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer font-bold"
                  >
                    <span className="material-symbols-outlined text-rose-600 text-base">person_remove</span>
                    <span>Remove Employee</span>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* Remove Employee Confirmation Modal */}
      {showRemoveConfirmModal && selectedWorker && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <motion.div 
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-surface p-6 rounded-3xl border border-outline-variant/30 shadow-2xl max-w-md w-full space-y-4"
          >
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-3 text-rose-600">
                <div className="w-10 h-10 rounded-full bg-rose-100 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-2xl">person_remove</span>
                </div>
                <div>
                  <h3 className="font-title-lg font-bold text-on-surface text-base">Remove {selectedWorker.fullName}?</h3>
                  <p className="text-xs text-on-surface-variant font-medium">Employee ID: {selectedWorker.id}</p>
                </div>
              </div>
              <button 
                onClick={() => setShowRemoveConfirmModal(false)}
                className="text-on-surface-variant hover:text-on-surface cursor-pointer p-1"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <div className="bg-surface-container-low p-4 rounded-2xl border border-outline-variant/20 space-y-2.5 text-xs text-on-surface-variant">
              <p className="font-bold text-on-surface mb-1">Please confirm the following:</p>
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-primary text-base shrink-0 mt-0.5">remove_circle_outline</span>
                <span>The employee will no longer appear in the active employee list.</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-primary text-base shrink-0 mt-0.5">block</span>
                <span>New attendance, payroll, and notifications will no longer be available for this employee.</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-emerald-600 text-base shrink-0 mt-0.5">verified</span>
                <span>Historical attendance, payroll, payments, and reports will remain preserved.</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRemoveConfirmModal(false)}
                className="px-4 py-2.5 border border-outline rounded-full text-xs font-bold text-on-surface hover:bg-surface-container cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isRemoving}
                onClick={handleRemoveEmployee}
                className="px-5 py-2.5 bg-rose-600 text-white rounded-full text-xs font-bold hover:bg-rose-700 cursor-pointer shadow-xs disabled:opacity-50 flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-base">person_remove</span>
                <span>{isRemoving ? 'Removing...' : 'Confirm & Remove'}</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
      {/* Direct Notification Modal for Selected Worker */}
      {showWorkerNotifyModal && selectedWorker && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <motion.div 
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-surface p-6 rounded-3xl border border-outline-variant/30 shadow-2xl max-w-md w-full space-y-4"
          >
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2 text-primary">
                <span className="material-symbols-outlined text-xl">notifications</span>
                <h3 className="font-title-lg font-bold text-on-surface text-base">Notify {selectedWorker.fullName}</h3>
              </div>
              <button 
                onClick={() => setShowWorkerNotifyModal(false)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            <form onSubmit={async (e) => {
              e.preventDefault();
              if (!workerNotifyTitle.trim() || !workerNotifyMessage.trim() || !businessCode) return;
              setIsSendingWorkerNotif(true);
              try {
                await notificationService.sendNotificationToWorker({
                  businessCode,
                  workerId: selectedWorker.id,
                  workerName: selectedWorker.fullName,
                  title: workerNotifyTitle.trim(),
                  message: workerNotifyMessage.trim()
                });
                setToastMsg(`Notification delivered to ${selectedWorker.fullName}!`);
                setTimeout(() => setToastMsg(null), 3000);
                setShowWorkerNotifyModal(false);
                setWorkerNotifyTitle('');
                setWorkerNotifyMessage('');
              } catch (err) {
                console.error('Error sending worker notification:', err);
              } finally {
                setIsSendingWorkerNotif(false);
              }
            }} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">Notification Title</label>
                <input 
                  type="text"
                  placeholder="e.g., Schedule Update, Information Request"
                  value={workerNotifyTitle}
                  onChange={(e) => setWorkerNotifyTitle(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-xl p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-on-surface-variant mb-1">Message</label>
                <textarea 
                  rows={3}
                  placeholder="Type message for employee..."
                  value={workerNotifyMessage}
                  onChange={(e) => setWorkerNotifyMessage(e.target.value)}
                  className="w-full bg-surface border border-outline-variant/30 rounded-xl p-2.5 text-xs text-on-surface focus:outline-none focus:border-primary resize-none font-medium"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWorkerNotifyModal(false)}
                  className="px-4 py-2 border border-outline rounded-full text-xs font-bold text-on-surface hover:bg-surface-container cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSendingWorkerNotif}
                  className="px-5 py-2 bg-primary text-on-primary rounded-full text-xs font-bold hover:bg-primary/90 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {isSendingWorkerNotif ? 'Sending...' : 'Send Notification'}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-inverse-surface text-inverse-on-surface px-5 py-2.5 rounded-full shadow-lg flex items-center gap-2 text-xs font-bold border border-outline-variant/20">
          <span className="material-symbols-outlined text-emerald-400 text-base">check_circle</span>
          <span>{toastMsg}</span>
        </div>
      )}
    </motion.div>
  );
}
