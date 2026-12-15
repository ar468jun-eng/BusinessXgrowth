import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { businessService, workerService } from '../../services/supabase';
import { Business, Worker } from '../../types';
import { superAdminService, AuditLogItem } from '../../services/superAdminService';
import { useAuth } from '../../providers/AuthProvider';

import BusinessManagementEmployees from '../../components/superadmin/BusinessManagementEmployees';
import BusinessManagementAttendance from '../../components/superadmin/BusinessManagementAttendance';
import BusinessManagementPayroll from '../../components/superadmin/BusinessManagementPayroll';
import BusinessManagementCommunications from '../../components/superadmin/BusinessManagementCommunications';
import BusinessManagementSettings from '../../components/superadmin/BusinessManagementSettings';
import BusinessManagementOwner from '../../components/superadmin/BusinessManagementOwner';
import BusinessManagementEmail from '../../components/superadmin/BusinessManagementEmail';

export default function SuperAdminBusinessDetail() {
  const { businessId } = useParams<{ businessId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [business, setBusiness] = useState<Business | null>(null);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Main Tabs
  const [activeTab, setActiveTab] = useState<'overview' | 'management' | 'audit'>('management');

  // Subtabs under Business Management
  const [mgmtTab, setMgmtTab] = useState<'employees' | 'attendance' | 'payroll' | 'communications' | 'settings' | 'owner' | 'email'>('employees');

  const loadBusinessDetail = async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const allBiz = await businessService.getAllBusinesses();
      const found = allBiz.find(
        (b) => b.id === businessId || b.code === businessId || b.code?.toLowerCase() === businessId?.toLowerCase()
      );

      if (found) {
        setBusiness(found);
        if (found.code) {
          const wList = await workerService.getByBusiness(found.code);
          setWorkers(wList);
        }
        // Filter audit logs for this business
        const logs = superAdminService.getAuditLogs().filter(
          (l) => l.businessCode === found.code || l.details?.includes(found.code)
        );
        setAuditLogs(logs);
      }
    } catch (err) {
      console.error('Error loading business detail:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBusinessDetail();
  }, [businessId]);

  const handleEnterSupportMode = () => {
    if (!business) return;
    superAdminService.enterSupportMode(business, user?.email || 'Super Admin');
    navigate('/super-admin/dashboard');
  };

  if (loading) {
    return (
      <div className="py-16 text-center text-on-surface-variant">
        <span className="material-symbols-outlined text-4xl animate-spin text-purple-600 block mb-2">
          progress_activity
        </span>
        Loading workspace management record...
      </div>
    );
  }

  if (!business) {
    return (
      <div className="bg-surface p-8 rounded-2xl border border-outline-variant text-center space-y-4">
        <span className="material-symbols-outlined text-4xl text-rose-500">storefront</span>
        <h3 className="text-lg font-bold text-on-surface font-serif">Workspace Not Found</h3>
        <p className="text-xs text-on-surface-variant">
          No business workspace record matched identifier <code className="font-mono">{businessId}</code>.
        </p>
        <button
          onClick={() => navigate('/super-admin/businesses')}
          className="px-4 py-2 bg-purple-600 text-white font-semibold text-xs rounded-xl hover:bg-purple-700 transition-colors cursor-pointer"
        >
          Back to Workspaces List
        </button>
      </div>
    );
  }

  const suspendedKey = `bw_biz_suspended_${business.code}`;
  const isSuspended = localStorage.getItem(suspendedKey) === 'true';
  const superAdminEmail = user?.email || 'ar468jun@gmail.com';

  return (
    <div className="space-y-6">
      {/* Top Navigation & Actions Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/super-admin/businesses')}
            className="p-2 bg-surface border border-outline-variant hover:bg-surface-container rounded-xl text-on-surface-variant transition-colors cursor-pointer"
            title="Back to Workspaces"
          >
            <span className="material-symbols-outlined text-lg">arrow_back</span>
          </button>

          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold font-serif text-on-surface">{business.name}</h2>
              <span className="font-mono text-xs font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-md border border-purple-200">
                {business.code}
              </span>
              <span
                className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                  isSuspended
                    ? 'bg-rose-100 text-rose-800 border-rose-200'
                    : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                }`}
              >
                {isSuspended ? 'Suspended' : 'Active'}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant">
              Type: {business.type || 'General Logistics'} • Created:{' '}
              {business.createdAt ? new Date(business.createdAt).toLocaleDateString() : 'N/A'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={handleEnterSupportMode}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-amber-950 font-bold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-base">visibility</span>
            <span>Support Mode (View As Owner)</span>
          </button>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div className="bg-surface rounded-2xl border border-outline-variant p-2 flex flex-wrap gap-2 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('management')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'management'
              ? 'bg-purple-600 text-white font-bold'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-base">admin_panel_settings</span>
          <span>Business Management</span>
        </button>
        <button
          onClick={() => setActiveTab('overview')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'overview'
              ? 'bg-purple-600 text-white font-bold'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-base">info</span>
          <span>Overview</span>
        </button>
        <button
          onClick={() => setActiveTab('audit')}
          className={`px-4 py-2 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
            activeTab === 'audit'
              ? 'bg-purple-600 text-white font-bold'
              : 'text-on-surface-variant hover:bg-surface-container'
          }`}
        >
          <span className="material-symbols-outlined text-base">history</span>
          <span>Audit Timeline ({auditLogs.length})</span>
        </button>
      </div>

      {/* TAB 1: BUSINESS MANAGEMENT MODE */}
      {activeTab === 'management' && (
        <div className="space-y-6">
          {/* Subtabs for Management Mode */}
          <div className="bg-surface-container-low p-1.5 rounded-2xl border border-outline-variant flex flex-wrap gap-1 text-xs font-semibold overflow-x-auto">
            <button
              onClick={() => setMgmtTab('employees')}
              className={`px-3 py-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 ${
                mgmtTab === 'employees' ? 'bg-purple-600 text-white font-bold shadow-2xs' : 'text-on-surface-variant hover:bg-surface'
              }`}
            >
              <span className="material-symbols-outlined text-base">group</span>
              <span>Employees ({workers.length})</span>
            </button>
            <button
              onClick={() => setMgmtTab('attendance')}
              className={`px-3 py-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 ${
                mgmtTab === 'attendance' ? 'bg-purple-600 text-white font-bold shadow-2xs' : 'text-on-surface-variant hover:bg-surface'
              }`}
            >
              <span className="material-symbols-outlined text-base">calendar_today</span>
              <span>Attendance</span>
            </button>
            <button
              onClick={() => setMgmtTab('payroll')}
              className={`px-3 py-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 ${
                mgmtTab === 'payroll' ? 'bg-purple-600 text-white font-bold shadow-2xs' : 'text-on-surface-variant hover:bg-surface'
              }`}
            >
              <span className="material-symbols-outlined text-base">payments</span>
              <span>Payroll</span>
            </button>
            <button
              onClick={() => setMgmtTab('communications')}
              className={`px-3 py-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 ${
                mgmtTab === 'communications' ? 'bg-purple-600 text-white font-bold shadow-2xs' : 'text-on-surface-variant hover:bg-surface'
              }`}
            >
              <span className="material-symbols-outlined text-base">forum</span>
              <span>Communications</span>
            </button>
            <button
              onClick={() => setMgmtTab('settings')}
              className={`px-3 py-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 ${
                mgmtTab === 'settings' ? 'bg-purple-600 text-white font-bold shadow-2xs' : 'text-on-surface-variant hover:bg-surface'
              }`}
            >
              <span className="material-symbols-outlined text-base">settings</span>
              <span>Business Settings</span>
            </button>
            <button
              onClick={() => setMgmtTab('owner')}
              className={`px-3 py-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 ${
                mgmtTab === 'owner' ? 'bg-purple-600 text-white font-bold shadow-2xs' : 'text-on-surface-variant hover:bg-surface'
              }`}
            >
              <span className="material-symbols-outlined text-base">badge</span>
              <span>Owner Management</span>
            </button>
            <button
              onClick={() => setMgmtTab('email')}
              className={`px-3 py-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 ${
                mgmtTab === 'email' ? 'bg-purple-600 text-white font-bold shadow-2xs' : 'text-on-surface-variant hover:bg-surface'
              }`}
            >
              <span className="material-symbols-outlined text-base">mail</span>
              <span>Email Center</span>
            </button>
          </div>

          {/* Render Active Subcomponent */}
          {mgmtTab === 'employees' && (
            <BusinessManagementEmployees
              business={business}
              superAdminEmail={superAdminEmail}
              onRefresh={loadBusinessDetail}
            />
          )}

          {mgmtTab === 'attendance' && (
            <BusinessManagementAttendance
              business={business}
              superAdminEmail={superAdminEmail}
              onRefresh={loadBusinessDetail}
            />
          )}

          {mgmtTab === 'payroll' && (
            <BusinessManagementPayroll
              business={business}
              superAdminEmail={superAdminEmail}
              onRefresh={loadBusinessDetail}
            />
          )}

          {mgmtTab === 'communications' && (
            <BusinessManagementCommunications
              business={business}
              superAdminEmail={superAdminEmail}
              onRefresh={loadBusinessDetail}
            />
          )}

          {mgmtTab === 'settings' && (
            <BusinessManagementSettings
              business={business}
              superAdminEmail={superAdminEmail}
              onRefresh={loadBusinessDetail}
            />
          )}

          {mgmtTab === 'owner' && (
            <BusinessManagementOwner
              business={business}
              superAdminEmail={superAdminEmail}
              onRefresh={loadBusinessDetail}
            />
          )}

          {mgmtTab === 'email' && (
            <BusinessManagementEmail
              business={business}
              superAdminEmail={superAdminEmail}
              onRefresh={loadBusinessDetail}
            />
          )}
        </div>
      )}

      {/* TAB 2: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Business Info Card */}
          <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-outline-variant/60 pb-3">
              <span className="material-symbols-outlined text-purple-600">storefront</span>
              <h3 className="text-base font-bold font-serif text-on-surface">Workspace Information</h3>
            </div>

            <dl className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <dt className="text-on-surface-variant">Business Code</dt>
                <dd className="font-mono font-bold text-purple-700 text-sm mt-0.5">{business.code}</dd>
              </div>
              <div>
                <dt className="text-on-surface-variant">Industry / Type</dt>
                <dd className="font-medium text-on-surface mt-0.5">{business.type || 'General'}</dd>
              </div>
              <div>
                <dt className="text-on-surface-variant">Default Payment Type</dt>
                <dd className="font-medium text-on-surface mt-0.5">{business.defaultPaymentType || 'Daily Wage'}</dd>
              </div>
              <div>
                <dt className="text-on-surface-variant">PIN Status</dt>
                <dd className="font-medium text-on-surface mt-0.5">{business.pinStatus || 'Active'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-on-surface-variant">Registered Address</dt>
                <dd className="font-medium text-on-surface mt-0.5">
                  {[business.address, business.city, business.state, business.country, business.postalCode]
                    .filter(Boolean)
                    .join(', ') || 'India'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Owner Info Card */}
          <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-outline-variant/60 pb-3">
              <span className="material-symbols-outlined text-purple-600">badge</span>
              <h3 className="text-base font-bold font-serif text-on-surface">Business Owner Details</h3>
            </div>

            <dl className="space-y-3 text-xs">
              <div>
                <dt className="text-on-surface-variant">Owner Full Name</dt>
                <dd className="font-bold text-on-surface text-sm mt-0.5">{business.ownerName || 'N/A'}</dd>
              </div>
              <div>
                <dt className="text-on-surface-variant">Owner Primary Email</dt>
                <dd className="font-mono font-medium text-on-surface mt-0.5">{business.ownerEmail || business.email}</dd>
              </div>
              <div>
                <dt className="text-on-surface-variant">Primary Mobile Contact</dt>
                <dd className="font-mono font-medium text-on-surface mt-0.5">{business.fullPhoneNumber || business.mobile || 'N/A'}</dd>
              </div>
            </dl>
          </div>

          {/* Attendance & Payroll Summaries */}
          <div className="md:col-span-2 bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
            <div className="flex items-center gap-2 border-b border-outline-variant/60 pb-3">
              <span className="material-symbols-outlined text-purple-600">analytics</span>
              <h3 className="text-base font-bold font-serif text-on-surface">Workspace Activity Summary</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-4 bg-surface-container-low rounded-xl space-y-1">
                <span className="text-on-surface-variant block">Total Employees</span>
                <span className="text-2xl font-bold font-serif text-on-surface">{workers.length}</span>
              </div>
              <div className="p-4 bg-surface-container-low rounded-xl space-y-1">
                <span className="text-on-surface-variant block">Attendance Sync</span>
                <span className="text-2xl font-bold font-serif text-emerald-600">Active</span>
              </div>
              <div className="p-4 bg-surface-container-low rounded-xl space-y-1">
                <span className="text-on-surface-variant block">Payroll Ledger</span>
                <span className="text-2xl font-bold font-serif text-blue-600">Synchronized</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: AUDIT TIMELINE */}
      {activeTab === 'audit' && (
        <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
          <h3 className="text-base font-bold font-serif text-on-surface">Workspace Audit History</h3>
          <div className="space-y-3">
            {auditLogs.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-4">No audit actions recorded for this workspace yet.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="p-3 bg-surface-container-low rounded-xl border border-outline-variant text-xs space-y-1">
                  <div className="flex items-center justify-between font-mono font-semibold">
                    <span className="text-purple-700">{log.action}</span>
                    <span className="text-on-surface-variant">{new Date(log.timestamp).toLocaleString()}</span>
                  </div>
                  <p className="text-on-surface">{log.details}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-on-surface-variant text-[11px] pt-1">
                    <span>Actor: {log.actorEmail}</span>
                    {log.employeeId && <span className="font-mono text-purple-700">Emp ID: {log.employeeId}</span>}
                    <span className={`px-2 py-0.2 rounded font-bold text-[10px] ${
                      log.status === 'SUCCESS' ? 'bg-emerald-100 text-emerald-800' :
                      log.status === 'WARNING' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                    }`}>
                      {log.status}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
