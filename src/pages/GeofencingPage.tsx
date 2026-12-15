import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../providers/AuthProvider';
import {
  Workplace,
  GeofenceSettings,
  TemporaryWorkplaceAssignment,
  AttendanceLocationException,
  GeofenceAuditEntry,
  WorkplaceType,
  Worker,
} from '../types';
import geofenceService from '../services/geofenceService';
import { workerService } from '../services/supabase';
import GeofenceMapPicker from '../components/geofencing/GeofenceMapPicker';
import {
  DEFAULT_GEOFENCE_RADIUS_METRES,
  MIN_GEOFENCE_RADIUS_METRES,
  MAX_GEOFENCE_RADIUS_METRES,
  formatDistance,
  formatCoordinate,
  isValidCoordinate,
  isValidRadius,
} from '../utils/geoUtils';

interface GeofencingPageProps {
  embedded?: boolean;
}

export default function GeofencingPage({ embedded = false }: GeofencingPageProps) {
  const { businessCode, user } = useAuth();
  const activeBizCode = (businessCode || user?.businessCode || '').toUpperCase().trim();

  // Active Tab
  const [activeTab, setActiveTab] = useState<'workplaces' | 'policies' | 'assignments' | 'exceptions' | 'audit'>('workplaces');

  // Core Data States
  const [settings, setSettings] = useState<GeofenceSettings | null>(null);
  const [workplaces, setWorkplaces] = useState<Workplace[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [exceptions, setExceptions] = useState<AttendanceLocationException[]>([]);
  const [assignments, setAssignments] = useState<TemporaryWorkplaceAssignment[]>([]);
  const [auditLogs, setAuditLogs] = useState<GeofenceAuditEntry[]>([]);

  // Loading States
  const [loading, setLoading] = useState<boolean>(true);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Workplace Modal State
  const [showWorkplaceModal, setShowWorkplaceModal] = useState<boolean>(false);
  const [editingWorkplace, setEditingWorkplace] = useState<Partial<Workplace> | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSavingWorkplace, setIsSavingWorkplace] = useState<boolean>(false);

  // Temporary Assignment Modal State
  const [showAssignmentModal, setShowAssignmentModal] = useState<boolean>(false);
  const [newAssignment, setNewAssignment] = useState<Partial<TemporaryWorkplaceAssignment>>({
    workerId: '',
    workplaceId: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
    purpose: 'Client Site Visit',
  });

  // Exception Review Modal State
  const [reviewModal, setReviewModal] = useState<{
    show: boolean;
    exception: AttendanceLocationException | null;
    action: 'APPROVED' | 'REJECTED' | null;
    reason: string;
    submitting: boolean;
  }>({
    show: false,
    exception: null,
    action: null,
    reason: '',
    submitting: false,
  });

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAllData = async () => {
    if (!activeBizCode) return;
    try {
      setLoading(true);
      const [fetchedSettings, fetchedWorkplaces, fetchedWorkers, fetchedExceptions, fetchedAssignments, fetchedAudit] =
        await Promise.all([
          geofenceService.getSettings(activeBizCode),
          geofenceService.getWorkplaces(activeBizCode),
          workerService.getByBusiness(activeBizCode).catch(() => []),
          geofenceService.getExceptions(activeBizCode),
          geofenceService.getAssignments(activeBizCode),
          geofenceService.getAuditLogs(activeBizCode),
        ]);

      setSettings(fetchedSettings);
      setWorkplaces(fetchedWorkplaces);
      setWorkers(fetchedWorkers || []);
      setExceptions(fetchedExceptions);
      setAssignments(fetchedAssignments);
      setAuditLogs(fetchedAudit);
    } catch (err: any) {
      console.error('[GeofencingPage] Error loading data:', err);
      showToast('Error loading geofence configuration.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [activeBizCode]);

  // Toggle master Geofencing on/off
  const handleToggleGeofencing = async () => {
    if (!settings) return;
    try {
      setSavingSettings(true);
      const newEnabled = !settings.enabled;
      const updated = await geofenceService.updateSettings(activeBizCode, {
        enabled: newEnabled,
      });
      setSettings(updated);
      showToast(`Geofencing is now ${newEnabled ? 'Enabled' : 'Disabled'} for this workspace.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to update geofence status.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // Save policy configuration
  const handleSavePolicy = async (updates: Partial<GeofenceSettings>) => {
    try {
      setSavingSettings(true);
      const updated = await geofenceService.updateSettings(activeBizCode, updates);
      setSettings(updated);
      showToast('Attendance geofencing policy saved successfully.');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update policy.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  // Open modal for new workplace
  const handleOpenNewWorkplace = () => {
    setEditingWorkplace({
      name: '',
      type: 'Office',
      address: '',
      latitude: 12.9716, // Default fallback coordinate
      longitude: 77.5946,
      radius: DEFAULT_GEOFENCE_RADIUS_METRES, // 200m default required
      assignedWorkerIds: [],
      isActive: true,
    });
    setModalError(null);
    setShowWorkplaceModal(true);
  };

  // Open modal for editing workplace
  const handleOpenEditWorkplace = (w: Workplace) => {
    setEditingWorkplace({ ...w });
    setModalError(null);
    setShowWorkplaceModal(true);
  };

  // Save workplace from modal
  const handleSaveWorkplaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWorkplace) return;

    if (!editingWorkplace.name?.trim()) {
      setModalError('Workplace name is required.');
      return;
    }

    const lat = Number(editingWorkplace.latitude);
    const lon = Number(editingWorkplace.longitude);
    if (!isValidCoordinate(lat, lon)) {
      setModalError('Latitude must be between -90 and 90, and longitude between -180 and 180.');
      return;
    }

    const rad = Number(editingWorkplace.radius);
    if (!isValidRadius(rad, MIN_GEOFENCE_RADIUS_METRES, MAX_GEOFENCE_RADIUS_METRES)) {
      setModalError(`Radius must be between ${MIN_GEOFENCE_RADIUS_METRES} and ${MAX_GEOFENCE_RADIUS_METRES} metres.`);
      return;
    }

    try {
      setIsSavingWorkplace(true);
      setModalError(null);

      const saved = await geofenceService.saveWorkplace(activeBizCode, {
        ...editingWorkplace,
        latitude: lat,
        longitude: lon,
        radius: rad,
      });

      const updatedList = await geofenceService.getWorkplaces(activeBizCode);
      setWorkplaces(updatedList);
      setShowWorkplaceModal(false);
      setEditingWorkplace(null);
      showToast(`Workplace "${saved.name}" saved with ${saved.radius} m radius.`);
    } catch (err: any) {
      setModalError(err?.message || 'Failed to save workplace.');
    } finally {
      setIsSavingWorkplace(false);
    }
  };

  // Delete workplace
  const handleDeleteWorkplace = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete workplace "${name}"?`)) return;
    try {
      await geofenceService.deleteWorkplace(activeBizCode, id);
      setWorkplaces(workplaces.filter((w) => w.id !== id));
      showToast(`Workplace "${name}" deleted.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to delete workplace.', 'error');
    }
  };

  // Toggle active status
  const handleToggleWorkplaceStatus = async (id: string) => {
    try {
      const updated = await geofenceService.toggleWorkplaceStatus(activeBizCode, id);
      setWorkplaces(workplaces.map((w) => (w.id === id ? updated : w)));
      showToast(`Workplace "${updated.name}" is now ${updated.isActive ? 'Active' : 'Inactive'}.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to update workplace status.', 'error');
    }
  };

  // Review Exception
  const handleConfirmReview = async () => {
    if (!reviewModal.exception || !reviewModal.action) return;
    if (!reviewModal.reason.trim() || reviewModal.reason.trim().length < 3) {
      showToast('A mandatory reason is required to review this exception.', 'error');
      return;
    }

    try {
      setReviewModal((prev) => ({ ...prev, submitting: true }));
      const updated = await geofenceService.reviewException(activeBizCode, reviewModal.exception.id, {
        status: reviewModal.action,
        reason: reviewModal.reason.trim(),
      });

      setExceptions(exceptions.map((e) => (e.id === updated.id ? updated : e)));
      setReviewModal({ show: false, exception: null, action: null, reason: '', submitting: false });
      showToast(`Exception ${reviewModal.action.toLowerCase()} successfully.`);
    } catch (err: any) {
      showToast(err?.message || 'Review failed.', 'error');
      setReviewModal((prev) => ({ ...prev, submitting: false }));
    }
  };

  // Save temporary assignment
  const handleSaveAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAssignment.workerId || !newAssignment.workplaceId) {
      showToast('Please select both an employee and a workplace.', 'error');
      return;
    }

    const worker = workers.find((w) => w.id === newAssignment.workerId);
    const workplace = workplaces.find((w) => w.id === newAssignment.workplaceId);

    try {
      const saved = await geofenceService.createAssignment(activeBizCode, {
        ...newAssignment,
        workerName: worker?.fullName || 'Employee',
        workplaceName: workplace?.name || 'Workplace',
      });
      setAssignments([saved, ...assignments]);
      setShowAssignmentModal(false);
      showToast(`Assigned ${saved.workerName} to ${saved.workplaceName}.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed to create assignment.', 'error');
    }
  };

  // Pending exceptions count
  const pendingExceptionsCount = exceptions.filter((e) => e.status === 'PENDING').length;

  return (
    <div className={`space-y-6 ${embedded ? '' : 'max-w-6xl mx-auto px-4 py-6'}`}>
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-bold transition-all ${
            toast.type === 'success'
              ? 'bg-emerald-600 text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          <span className="material-symbols-outlined text-base">
            {toast.type === 'success' ? 'check_circle' : 'error'}
          </span>
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/15 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shadow-xs">
            <span className="material-symbols-outlined text-2xl">location_on</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-title-lg font-black text-on-surface text-lg sm:text-xl">
                Geofencing &amp; Work Locations
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  settings?.enabled
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {settings?.enabled ? 'Active' : 'Disabled'}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant font-medium mt-0.5">
              Verify employee attendance location against authorized workplaces, offices, client sites, and projects.
            </p>
          </div>
        </div>

        {/* Master Geofencing Toggle */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleToggleGeofencing}
            disabled={savingSettings || loading}
            className={`px-4 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-50 ${
              settings?.enabled
                ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                : 'bg-emerald-600 text-white hover:bg-emerald-700'
            }`}
          >
            <span className="material-symbols-outlined text-base">
              {settings?.enabled ? 'power_settings_new' : 'check_circle'}
            </span>
            <span>{settings?.enabled ? 'Disable Geofencing' : 'Enable Geofencing'}</span>
          </button>

          <button
            type="button"
            onClick={handleOpenNewWorkplace}
            className="px-4 py-2.5 bg-primary hover:bg-primary/90 text-on-primary rounded-xl font-bold text-xs shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">add_location_alt</span>
            <span>Add Workplace</span>
          </button>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center gap-1.5 border-b border-outline-variant/15 overflow-x-auto pb-1 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab('workplaces')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'workplaces'
              ? 'bg-primary/10 text-primary border border-primary/20 shadow-2xs'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-sm">business</span>
          <span>Workplaces ({workplaces.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('policies')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'policies'
              ? 'bg-primary/10 text-primary border border-primary/20 shadow-2xs'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-sm">policy</span>
          <span>Attendance Policy</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('exceptions')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'exceptions'
              ? 'bg-primary/10 text-primary border border-primary/20 shadow-2xs'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-sm">rule</span>
          <span>Exceptions Review</span>
          {pendingExceptionsCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black">
              {pendingExceptionsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('assignments')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'assignments'
              ? 'bg-primary/10 text-primary border border-primary/20 shadow-2xs'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-sm">person_pin_circle</span>
          <span>Temporary Sites &amp; Visits ({assignments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
            activeTab === 'audit'
              ? 'bg-primary/10 text-primary border border-primary/20 shadow-2xs'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-sm">history</span>
          <span>Audit Trail</span>
        </button>
      </div>

      {/* TAB 1: WORKPLACES LIST */}
      {activeTab === 'workplaces' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>
              Configured workplaces: <strong>{workplaces.length}</strong> (Default attendance radius: <strong>200 m</strong>)
            </span>
          </div>

          {workplaces.length === 0 ? (
            <div className="p-8 text-center bg-surface-container-lowest rounded-3xl border border-outline-variant/15 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                <span className="material-symbols-outlined text-2xl">add_location_alt</span>
              </div>
              <h4 className="font-bold text-on-surface text-sm">No Workplaces Configured Yet</h4>
              <p className="text-xs text-on-surface-variant max-w-md mx-auto">
                Create your primary office, warehouse, retail store, factory, or project site to begin validating employee check-ins.
              </p>
              <button
                type="button"
                onClick={handleOpenNewWorkplace}
                className="px-4 py-2 bg-primary text-on-primary rounded-xl font-bold text-xs cursor-pointer shadow-xs"
              >
                Add First Workplace
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {workplaces.map((w) => (
                <div
                  key={w.id}
                  className={`p-5 bg-surface-container-lowest rounded-3xl border transition-all space-y-3.5 shadow-2xs ${
                    w.isActive ? 'border-outline-variant/20 hover:border-primary/40' : 'border-slate-200 opacity-60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                        <span className="material-symbols-outlined text-xl">
                          {w.type === 'Factory'
                            ? 'factory'
                            : w.type === 'Shop'
                            ? 'store'
                            : w.type === 'Construction Site'
                            ? 'construction'
                            : w.type === 'Warehouse'
                            ? 'warehouse'
                            : w.type === 'Client Location'
                            ? 'pin_drop'
                            : 'domain'}
                        </span>
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="font-extrabold text-on-surface text-sm">{w.name}</h4>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-surface-container text-on-surface-variant">
                            {w.type}
                          </span>
                        </div>
                        <p className="text-[11px] text-on-surface-variant line-clamp-1 mt-0.5">
                          {w.address || 'Address not specified'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleWorkplaceStatus(w.id)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                          w.isActive
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                        title={w.isActive ? 'Deactivate workplace' : 'Activate workplace'}
                      >
                        {w.isActive ? 'Active' : 'Inactive'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenEditWorkplace(w)}
                        className="w-7 h-7 rounded-lg hover:bg-surface-container text-on-surface-variant flex items-center justify-center cursor-pointer"
                        title="Edit workplace"
                      >
                        <span className="material-symbols-outlined text-base">edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteWorkplace(w.id, w.name)}
                        className="w-7 h-7 rounded-lg hover:bg-rose-50 text-rose-600 flex items-center justify-center cursor-pointer"
                        title="Delete workplace"
                      >
                        <span className="material-symbols-outlined text-base">delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Geofence specs badges */}
                  <div className="grid grid-cols-2 gap-2 text-[11px] bg-surface-container-low/60 p-3 rounded-2xl border border-outline-variant/10">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-on-surface-variant block">Attendance Radius</span>
                      <strong className="text-primary font-black">{w.radius} m</strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-on-surface-variant block">Assigned Staff</span>
                      <span className="text-on-surface font-semibold">
                        {w.assignedWorkerIds.length === 0
                          ? 'All Employees'
                          : `${w.assignedWorkerIds.length} Assigned`}
                      </span>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-outline-variant/10 font-mono text-[10px] text-on-surface-variant flex items-center justify-between">
                      <span>Coordinates:</span>
                      <strong>{formatCoordinate(w.latitude, w.longitude)}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: POLICIES */}
      {activeTab === 'policies' && settings && (
        <div className="bg-surface-container-lowest p-6 rounded-3xl border border-outline-variant/15 space-y-6">
          <div className="border-b border-outline-variant/10 pb-3">
            <h3 className="font-extrabold text-on-surface text-base">Attendance Geofencing Rules</h3>
            <p className="text-xs text-on-surface-variant">
              Configure how the system responds when an employee attempts to check in outside the geofence radius.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            {/* Check-in Outside Geofence Action */}
            <div className="space-y-2">
              <label className="font-bold text-on-surface block">Check-in Outside Radius</label>
              <select
                value={settings.outsideGeofenceAction}
                onChange={(e) =>
                  handleSavePolicy({
                    outsideGeofenceAction: e.target.value as any,
                  })
                }
                className="w-full p-3 bg-surface-container-low border border-outline-variant/20 rounded-xl font-bold focus:outline-none focus:border-primary"
              >
                <option value="REQUIRE_APPROVAL">Require Manager Approval (Recommended)</option>
                <option value="BLOCK">Block Check-in Strictly</option>
                <option value="ALLOW_WITH_WARNING">Allow Check-in with Warning Tag</option>
              </select>
              <p className="text-[11px] text-on-surface-variant">
                {settings.outsideGeofenceAction === 'REQUIRE_APPROVAL'
                  ? 'Punches outside the radius are recorded and placed into the Manager Review Queue.'
                  : settings.outsideGeofenceAction === 'BLOCK'
                  ? 'Employees cannot punch in unless their location is verified inside the workplace geofence.'
                  : 'Attendance is approved automatically but flagged as outside geofence.'}
              </p>
            </div>

            {/* Clock-out Policy */}
            <div className="space-y-2">
              <label className="font-bold text-on-surface block">Clock-out Geofence Verification</label>
              <select
                value={settings.clockOutPolicy}
                onChange={(e) =>
                  handleSavePolicy({
                    clockOutPolicy: e.target.value as any,
                  })
                }
                className="w-full p-3 bg-surface-container-low border border-outline-variant/20 rounded-xl font-bold focus:outline-none focus:border-primary"
              >
                <option value="OPTIONAL">Optional (Allow clock-out from anywhere)</option>
                <option value="ENFORCE">Enforce Geofence on Clock-out</option>
              </select>
              <p className="text-[11px] text-on-surface-variant">
                Recommended to keep Optional so employees leaving shifts in transit or transport can clock out without issue.
              </p>
            </div>

            {/* GPS Unavailable / Permission Denied */}
            <div className="space-y-2">
              <label className="font-bold text-on-surface block">GPS Denied or Location Unavailable</label>
              <select
                value={settings.gpsUnavailableAction}
                onChange={(e) =>
                  handleSavePolicy({
                    gpsUnavailableAction: e.target.value as any,
                  })
                }
                className="w-full p-3 bg-surface-container-low border border-outline-variant/20 rounded-xl font-bold focus:outline-none focus:border-primary"
              >
                <option value="REQUIRE_APPROVAL">Require Manager Approval</option>
                <option value="BLOCK">Block Check-in</option>
                <option value="ALLOW_OFFLINE">Allow Offline Entry</option>
              </select>
              <p className="text-[11px] text-on-surface-variant">
                GPS failure alone never automatically deducts wages. If required, a manager reviews the record.
              </p>
            </div>

            {/* GPS Accuracy Threshold */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-bold text-on-surface">GPS Accuracy Threshold</label>
                <span className="font-mono font-bold text-primary">{settings.gpsAccuracyThreshold} m</span>
              </div>
              <input
                type="range"
                min="10"
                max="100"
                step="5"
                value={settings.gpsAccuracyThreshold}
                onChange={(e) =>
                  handleSavePolicy({
                    gpsAccuracyThreshold: Number(e.target.value),
                  })
                }
                className="w-full accent-primary cursor-pointer"
              />
              <p className="text-[11px] text-on-surface-variant">
                If the device GPS signal reports accuracy worse than {settings.gpsAccuracyThreshold} m, it prompts the employee to get clearer reception rather than falsely reporting an out-of-bounds violation.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-outline-variant/10 flex flex-col sm:flex-row gap-4">
            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
              <input
                type="checkbox"
                checked={settings.fieldEmployeesExempt}
                onChange={(e) => handleSavePolicy({ fieldEmployeesExempt: e.target.checked })}
                className="w-4 h-4 rounded text-primary"
              />
              <span>Exempt designated Field Staff from fixed geofences</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
              <input
                type="checkbox"
                checked={settings.allowClientVisits}
                onChange={(e) => handleSavePolicy({ allowClientVisits: e.target.checked })}
                className="w-4 h-4 rounded text-primary"
              />
              <span>Allow employees to log Client Visits &amp; Remote Site Duties</span>
            </label>
          </div>
        </div>
      )}

      {/* TAB 3: EXCEPTIONS REVIEW QUEUE */}
      {activeTab === 'exceptions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-on-surface-variant">
            <span>
              Attendance Location Exceptions: <strong>{exceptions.length}</strong> (Pending review: <strong>{pendingExceptionsCount}</strong>)
            </span>
          </div>

          {exceptions.length === 0 ? (
            <div className="p-8 text-center bg-surface-container-lowest rounded-3xl border border-outline-variant/15 text-xs text-on-surface-variant">
              No attendance location exceptions logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto bg-surface-container-lowest rounded-3xl border border-outline-variant/15 shadow-2xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/20 text-on-surface-variant text-[10px] uppercase font-bold tracking-wider">
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Workplace</th>
                    <th className="py-3 px-4">Distance / Radius</th>
                    <th className="py-3 px-4">GPS Accuracy</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/10">
                  {exceptions.map((exc) => (
                    <tr key={exc.id} className="hover:bg-surface-container-low/40 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-on-surface">
                        <div>{exc.date}</div>
                        <div className="text-[10px] text-on-surface-variant">{exc.time} ({exc.type})</div>
                      </td>
                      <td className="py-3 px-4 font-bold text-on-surface whitespace-nowrap">
                        {exc.workerName}
                      </td>
                      <td className="py-3 px-4 text-on-surface whitespace-nowrap">
                        {exc.workplaceName || 'Assigned Workplace'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <strong className="text-rose-600 font-bold">{formatDistance(exc.measuredDistance)}</strong>
                        <span className="text-[10px] text-on-surface-variant ml-1">(Radius: {exc.configuredRadius} m)</span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px]">
                        {exc.gpsAccuracy ? `±${Math.round(exc.gpsAccuracy)} m` : '—'}
                      </td>
                      <td className="py-3 px-4 text-on-surface-variant max-w-[200px] truncate" title={exc.exceptionReason}>
                        {exc.clientVisitPurpose ? `Client Visit: ${exc.clientVisitPurpose}` : exc.exceptionReason}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            exc.status === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : exc.status === 'REJECTED'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {exc.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {exc.status === 'PENDING' ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setReviewModal({
                                  show: true,
                                  exception: exc,
                                  action: 'APPROVED',
                                  reason: 'Authorized client duty / valid exception',
                                  submitting: false,
                                })
                              }
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setReviewModal({
                                  show: true,
                                  exception: exc,
                                  action: 'REJECTED',
                                  reason: '',
                                  submitting: false,
                                })
                              }
                              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-on-surface-variant font-mono">
                            {exc.reviewedBy ? `By ${exc.reviewedBy}` : 'Processed'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: TEMPORARY ASSIGNMENTS & CLIENT VISITS */}
      {activeTab === 'assignments' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-on-surface-variant">
              Manage temporary client assignments, construction site duties, and roving tasks.
            </span>
            <button
              type="button"
              onClick={() => setShowAssignmentModal(true)}
              className="px-3.5 py-1.5 bg-primary text-on-primary rounded-xl font-bold text-xs flex items-center gap-1 cursor-pointer"
            >
              <span className="material-symbols-outlined text-sm">add</span>
              <span>New Temporary Assignment</span>
            </button>
          </div>

          {assignments.length === 0 ? (
            <div className="p-8 text-center bg-surface-container-lowest rounded-3xl border border-outline-variant/15 text-xs text-on-surface-variant">
              No temporary work location assignments currently active.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {assignments.map((a) => (
                <div
                  key={a.id}
                  className="p-5 bg-surface-container-lowest rounded-3xl border border-outline-variant/15 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h4 className="font-extrabold text-on-surface text-sm">{a.workerName || a.workerId}</h4>
                      <p className="text-xs text-primary font-bold mt-0.5">Assigned to: {a.workplaceName}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-900">
                      Active
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-surface-container-low/60 p-3 rounded-2xl border border-outline-variant/10">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-on-surface-variant block">Start Date</span>
                      <strong className="text-on-surface">{a.startDate}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-bold text-on-surface-variant block">End Date</span>
                      <strong className="text-on-surface">{a.endDate}</strong>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-outline-variant/10 text-[11px]">
                      <span className="text-on-surface-variant">Purpose: </span>
                      <span className="font-medium text-on-surface">{a.purpose}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="text-xs text-on-surface-variant">
            Full compliance audit trail for geofence adjustments, site creations, and approval actions.
          </div>

          {auditLogs.length === 0 ? (
            <div className="p-8 text-center bg-surface-container-lowest rounded-3xl border border-outline-variant/15 text-xs text-on-surface-variant">
              No audit entries recorded yet.
            </div>
          ) : (
            <div className="bg-surface-container-lowest rounded-3xl border border-outline-variant/15 overflow-hidden shadow-2xs">
              <div className="divide-y divide-outline-variant/10 text-xs">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-on-surface font-mono text-[11px]">{log.action}</span>
                        <span className="text-[10px] text-on-surface-variant font-medium">by {log.actor}</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant">{log.details}</p>
                    </div>
                    <span className="text-[10px] text-on-surface-variant whitespace-nowrap font-mono">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT WORKPLACE MODAL */}
      <AnimatePresence>
        {showWorkplaceModal && editingWorkplace && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-surface p-6 rounded-3xl border border-outline-variant max-w-xl w-full shadow-2xl space-y-4 my-8"
            >
              <div className="flex items-center justify-between border-b border-outline-variant/15 pb-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">add_location_alt</span>
                  <h3 className="font-bold text-on-surface text-base">
                    {editingWorkplace.id ? 'Edit Workplace Location' : 'Add New Workplace Location'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowWorkplaceModal(false)}
                  className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">close</span>
                </button>
              </div>

              {modalError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                  <span className="material-symbols-outlined text-sm text-rose-600">error</span>
                  <span>{modalError}</span>
                </div>
              )}

              <form onSubmit={handleSaveWorkplaceSubmit} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-on-surface block mb-1">Workplace Name *</label>
                    <input
                      type="text"
                      required
                      value={editingWorkplace.name || ''}
                      onChange={(e) => setEditingWorkplace({ ...editingWorkplace, name: e.target.value })}
                      placeholder="e.g. Headquarters Office, Plant 2"
                      className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl focus:outline-none focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-on-surface block mb-1">Workplace Type</label>
                    <select
                      value={editingWorkplace.type || 'Office'}
                      onChange={(e) => setEditingWorkplace({ ...editingWorkplace, type: e.target.value as WorkplaceType })}
                      className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl focus:outline-none focus:border-primary font-bold"
                    >
                      <option value="Office">Office</option>
                      <option value="Shop">Shop / Retail Store</option>
                      <option value="Factory">Factory / Plant</option>
                      <option value="Construction Site">Construction Site</option>
                      <option value="Client Location">Client Location</option>
                      <option value="Warehouse">Warehouse / Logistics</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-on-surface block mb-1">Physical Address</label>
                  <input
                    type="text"
                    value={editingWorkplace.address || ''}
                    onChange={(e) => setEditingWorkplace({ ...editingWorkplace, address: e.target.value })}
                    placeholder="e.g. 100 Main Street, Business Park, Floor 3"
                    className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl focus:outline-none focus:border-primary"
                  />
                </div>

                {/* Radius Slider with Metres Display */}
                <div className="p-4 bg-surface-container-low rounded-2xl border border-outline-variant/15 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="font-bold text-on-surface block">Geofence Attendance Radius</label>
                      <span className="text-[11px] text-on-surface-variant">Default: 200 m (Allowed: 50 m to 500 m)</span>
                    </div>
                    <span className="px-3 py-1 bg-primary text-on-primary rounded-xl font-black text-xs font-mono shadow-xs">
                      {editingWorkplace.radius || DEFAULT_GEOFENCE_RADIUS_METRES} m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={MIN_GEOFENCE_RADIUS_METRES}
                    max={MAX_GEOFENCE_RADIUS_METRES}
                    step="10"
                    value={editingWorkplace.radius || DEFAULT_GEOFENCE_RADIUS_METRES}
                    onChange={(e) => setEditingWorkplace({ ...editingWorkplace, radius: Number(e.target.value) })}
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>

                {/* Interactive Map & Geofence Circle Picker */}
                <div>
                  <label className="font-bold text-on-surface block mb-1.5">Interactive Geofence Boundary</label>
                  <GeofenceMapPicker
                    latitude={Number(editingWorkplace.latitude) || 0}
                    longitude={Number(editingWorkplace.longitude) || 0}
                    radius={Number(editingWorkplace.radius) || DEFAULT_GEOFENCE_RADIUS_METRES}
                    workplaceName={editingWorkplace.name || 'Workplace'}
                    onLocationChange={(lat, lon) => setEditingWorkplace({ ...editingWorkplace, latitude: lat, longitude: lon })}
                    onRadiusChange={(rad) => setEditingWorkplace({ ...editingWorkplace, radius: rad })}
                  />
                </div>

                {/* Coordinate Inputs */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-on-surface block mb-1">Latitude (° N/S)</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={editingWorkplace.latitude ?? ''}
                      onChange={(e) => setEditingWorkplace({ ...editingWorkplace, latitude: parseFloat(e.target.value) })}
                      className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl font-mono text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-on-surface block mb-1">Longitude (° E/W)</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={editingWorkplace.longitude ?? ''}
                      onChange={(e) => setEditingWorkplace({ ...editingWorkplace, longitude: parseFloat(e.target.value) })}
                      className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl font-mono text-xs focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                {/* Assigned Employees */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-on-surface">Assigned Employees</label>
                    <button
                      type="button"
                      onClick={() => setEditingWorkplace({ ...editingWorkplace, assignedWorkerIds: [] })}
                      className="text-[10px] text-primary hover:underline font-bold"
                    >
                      Reset to All Employees
                    </button>
                  </div>
                  <div className="max-h-28 overflow-y-auto p-2 bg-surface-container-low rounded-xl border border-outline-variant/20 space-y-1 text-xs">
                    {workers.length === 0 ? (
                      <p className="text-[11px] text-on-surface-variant p-1">No employees registered yet.</p>
                    ) : (
                      workers.map((w) => {
                        const isChecked = (editingWorkplace.assignedWorkerIds || []).includes(w.id);
                        return (
                          <label key={w.id} className="flex items-center gap-2 p-1 hover:bg-surface rounded-lg cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                const current = editingWorkplace.assignedWorkerIds || [];
                                const next = e.target.checked
                                  ? [...current, w.id]
                                  : current.filter((id) => id !== w.id);
                                setEditingWorkplace({ ...editingWorkplace, assignedWorkerIds: next });
                              }}
                              className="rounded text-primary"
                            />
                            <span className="font-medium text-on-surface">{w.fullName}</span>
                            <span className="text-[10px] text-on-surface-variant font-mono">({w.id})</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                  <p className="text-[10px] text-on-surface-variant">
                    {(editingWorkplace.assignedWorkerIds || []).length === 0
                      ? '✓ All workspace employees are authorized to check in at this location.'
                      : `Restricted to ${(editingWorkplace.assignedWorkerIds || []).length} assigned employee(s).`}
                  </p>
                </div>

                <div className="pt-3 border-t border-outline-variant/15 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowWorkplaceModal(false)}
                    className="px-4 py-2 text-on-surface-variant hover:bg-surface-container rounded-xl font-bold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingWorkplace}
                    className="px-5 py-2 bg-primary hover:bg-primary/90 text-on-primary rounded-xl font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isSavingWorkplace && <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>}
                    <span>Save Workplace</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* EXCEPTION REVIEW CONFIRMATION MODAL */}
      <AnimatePresence>
        {reviewModal.show && reviewModal.exception && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-surface p-6 rounded-3xl border border-outline-variant max-w-md w-full shadow-2xl space-y-4"
            >
              <div className="flex items-center gap-2 border-b border-outline-variant/15 pb-3">
                <span className={`material-symbols-outlined ${reviewModal.action === 'APPROVED' ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {reviewModal.action === 'APPROVED' ? 'check_circle' : 'cancel'}
                </span>
                <h3 className="font-bold text-on-surface text-sm">
                  {reviewModal.action === 'APPROVED' ? 'Approve Attendance Exception' : 'Reject Attendance Exception'}
                </h3>
              </div>

              <div className="bg-surface-container-low p-3 rounded-2xl border border-outline-variant/15 text-xs space-y-1">
                <div>
                  <span className="text-on-surface-variant">Employee: </span>
                  <strong className="text-on-surface">{reviewModal.exception.workerName}</strong>
                </div>
                <div>
                  <span className="text-on-surface-variant">Date: </span>
                  <span>{reviewModal.exception.date} at {reviewModal.exception.time}</span>
                </div>
                <div>
                  <span className="text-on-surface-variant">Distance: </span>
                  <strong className="text-rose-600">{formatDistance(reviewModal.exception.measuredDistance)}</strong>
                  <span className="text-on-surface-variant"> (Radius: {reviewModal.exception.configuredRadius} m)</span>
                </div>
              </div>

              <div>
                <label className="font-bold text-on-surface block text-xs mb-1">
                  Mandatory Review Reason *
                </label>
                <textarea
                  required
                  rows={3}
                  value={reviewModal.reason}
                  onChange={(e) => setReviewModal({ ...reviewModal, reason: e.target.value })}
                  placeholder={
                    reviewModal.action === 'APPROVED'
                      ? 'e.g. Employee was on authorized offsite client visit'
                      : 'e.g. Unverified remote location, check-in invalid'
                  }
                  className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl text-xs focus:outline-none focus:border-primary"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant/15 text-xs">
                <button
                  type="button"
                  onClick={() => setReviewModal({ show: false, exception: null, action: null, reason: '', submitting: false })}
                  className="px-4 py-2 text-on-surface-variant hover:bg-surface-container rounded-xl font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReview}
                  disabled={reviewModal.submitting}
                  className={`px-5 py-2 text-white rounded-xl font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5 ${
                    reviewModal.action === 'APPROVED' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {reviewModal.submitting && <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>}
                  <span>Confirm {reviewModal.action === 'APPROVED' ? 'Approval' : 'Rejection'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* TEMPORARY ASSIGNMENT MODAL */}
      <AnimatePresence>
        {showAssignmentModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-surface p-6 rounded-3xl border border-outline-variant max-w-md w-full shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-outline-variant/15 pb-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary">person_pin_circle</span>
                  <h3 className="font-bold text-on-surface text-base">New Temporary Workplace Assignment</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAssignmentModal(false)}
                  className="w-8 h-8 rounded-full hover:bg-surface-container flex items-center justify-center cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">close</span>
                </button>
              </div>

              <form onSubmit={handleSaveAssignment} className="space-y-3.5 text-xs">
                <div>
                  <label className="font-bold text-on-surface block mb-1">Select Employee *</label>
                  <select
                    required
                    value={newAssignment.workerId}
                    onChange={(e) => setNewAssignment({ ...newAssignment, workerId: e.target.value })}
                    className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl font-bold focus:outline-none focus:border-primary"
                  >
                    <option value="">-- Choose Employee --</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.fullName} ({w.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-on-surface block mb-1">Select Workplace / Site *</label>
                  <select
                    required
                    value={newAssignment.workplaceId}
                    onChange={(e) => setNewAssignment({ ...newAssignment, workplaceId: e.target.value })}
                    className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl font-bold focus:outline-none focus:border-primary"
                  >
                    <option value="">-- Choose Workplace --</option>
                    {workplaces.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.type} - {w.radius}m)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-on-surface block mb-1">Start Date *</label>
                    <input
                      type="date"
                      required
                      value={newAssignment.startDate}
                      onChange={(e) => setNewAssignment({ ...newAssignment, startDate: e.target.value })}
                      className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-on-surface block mb-1">End Date *</label>
                    <input
                      type="date"
                      required
                      value={newAssignment.endDate}
                      onChange={(e) => setNewAssignment({ ...newAssignment, endDate: e.target.value })}
                      className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-on-surface block mb-1">Purpose / Notes</label>
                  <input
                    type="text"
                    value={newAssignment.purpose || ''}
                    onChange={(e) => setNewAssignment({ ...newAssignment, purpose: e.target.value })}
                    placeholder="e.g. Client onsite inspection, temporary project duty"
                    className="w-full p-2.5 bg-surface-container-low border border-outline-variant/30 rounded-xl focus:outline-none focus:border-primary"
                  />
                </div>

                <div className="pt-3 border-t border-outline-variant/15 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAssignmentModal(false)}
                    className="px-4 py-2 text-on-surface-variant hover:bg-surface-container rounded-xl font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-primary hover:bg-primary/90 text-on-primary rounded-xl font-bold cursor-pointer shadow-xs"
                  >
                    Assign Workplace
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
