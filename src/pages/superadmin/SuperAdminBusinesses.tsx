import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { businessService, workerService } from '../../services/supabase';
import { Business } from '../../types';
import { superAdminService } from '../../services/superAdminService';
import { useAuth } from '../../providers/AuthProvider';

export default function SuperAdminBusinesses() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [businesses, setBusinesses] = useState<(Business & { workerCount?: number; status?: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  // Confirmation modal state
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    biz: (Business & { status?: string }) | null;
    action: 'SUSPEND' | 'ACTIVATE';
  }>({ open: false, biz: null, action: 'SUSPEND' });

  const loadData = async () => {
    setLoading(true);
    try {
      const bizList = await businessService.getAllBusinesses();
      const enriched = await Promise.all(
        bizList.map(async (b) => {
          let count = 0;
          if (b.code) {
            const workers = await workerService.getByBusiness(b.code);
            count = workers.length;
          }
          // Read local suspended status if stored
          const suspendedKey = `bw_biz_suspended_${b.code}`;
          const isSuspended = localStorage.getItem(suspendedKey) === 'true';
          return {
            ...b,
            workerCount: count,
            status: isSuspended ? 'SUSPENDED' : 'ACTIVE',
          };
        })
      );
      setBusinesses(enriched);
    } catch (err) {
      console.error('Failed to load businesses list:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleToggleStatus = (biz: Business & { status?: string }, action: 'SUSPEND' | 'ACTIVATE') => {
    setConfirmModal({ open: true, biz, action });
  };

  const confirmAction = () => {
    if (!confirmModal.biz) return;
    const biz = confirmModal.biz;
    const isSuspend = confirmModal.action === 'SUSPEND';
    const suspendedKey = `bw_biz_suspended_${biz.code}`;
    localStorage.setItem(suspendedKey, isSuspend ? 'true' : 'false');

    superAdminService.logAudit(
      isSuspend ? 'WORKSPACE_SUSPENDED' : 'WORKSPACE_ACTIVATED',
      `Workspace ${biz.name} (${biz.code}) status changed to ${isSuspend ? 'SUSPENDED' : 'ACTIVE'}`,
      biz.code,
      biz.name,
      user?.email || 'Super Admin',
      isSuspend ? 'WARNING' : 'SUCCESS'
    );

    setConfirmModal({ open: false, biz: null, action: 'SUSPEND' });
    loadData();
  };

  const handleEnterSupportMode = (biz: Business) => {
    superAdminService.enterSupportMode(biz, user?.email || 'Super Admin');
    navigate('/super-admin/dashboard');
  };

  const filtered = businesses.filter((b) => {
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      b.name.toLowerCase().includes(q) ||
      b.code.toLowerCase().includes(q) ||
      (b.ownerName && b.ownerName.toLowerCase().includes(q)) ||
      (b.ownerEmail && b.ownerEmail.toLowerCase().includes(q)) ||
      (b.email && b.email.toLowerCase().includes(q)) ||
      (b.mobile && b.mobile.toLowerCase().includes(q));

    const matchesStatus =
      statusFilter === 'ALL' ||
      (statusFilter === 'ACTIVE' && b.status !== 'SUSPENDED') ||
      (statusFilter === 'SUSPENDED' && b.status === 'SUSPENDED');

    return matchesSearch && matchesStatus;
  });

  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  const paginated = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-serif text-on-surface">Workspace Management</h2>
          <p className="text-xs text-on-surface-variant">
            Global directory of all registered business workspaces, owner contacts, and employee counts.
          </p>
        </div>

        <button
          onClick={loadData}
          className="px-3 py-1.5 bg-surface border border-outline-variant hover:bg-surface-container rounded-xl text-xs font-semibold text-on-surface transition-colors cursor-pointer flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-base">refresh</span>
          <span>Refresh List</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="relative flex-1">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search by name, code, owner name, email or phone..."
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
          />
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl border border-outline-variant text-xs">
            <button
              onClick={() => {
                setStatusFilter('ALL');
                setCurrentPage(1);
              }}
              className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                statusFilter === 'ALL' ? 'bg-purple-600 text-white' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              All ({businesses.length})
            </button>
            <button
              onClick={() => {
                setStatusFilter('ACTIVE');
                setCurrentPage(1);
              }}
              className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                statusFilter === 'ACTIVE' ? 'bg-purple-600 text-white' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Active
            </button>
            <button
              onClick={() => {
                setStatusFilter('SUSPENDED');
                setCurrentPage(1);
              }}
              className={`px-3 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                statusFilter === 'SUSPENDED' ? 'bg-purple-600 text-white' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              Suspended
            </button>
          </div>
        </div>
      </div>

      {/* Businesses Table */}
      <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
              <tr>
                <th className="py-3.5 px-4">Code</th>
                <th className="py-3.5 px-4">Workspace Name</th>
                <th className="py-3.5 px-4">Owner Name</th>
                <th className="py-3.5 px-4">Email</th>
                <th className="py-3.5 px-4">Phone</th>
                <th className="py-3.5 px-4 text-center">Employees</th>
                <th className="py-3.5 px-4">Created Date</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-3xl animate-spin mb-2 text-purple-600 block">
                      progress_activity
                    </span>
                    Loading workspaces directory...
                  </td>
                </tr>
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-4xl block mb-2 text-outline">storefront</span>
                    No workspaces found matching your search criteria.
                  </td>
                </tr>
              ) : (
                paginated.map((biz) => {
                  const createdDateStr = biz.createdAt
                    ? new Date(biz.createdAt).toLocaleDateString()
                    : 'N/A';
                  const isSuspended = biz.status === 'SUSPENDED';

                  return (
                    <tr key={biz.id || biz.code} className="hover:bg-surface-container-low/50 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-purple-700">{biz.code}</td>
                      <td className="py-3.5 px-4 font-semibold text-on-surface">{biz.name}</td>
                      <td className="py-3.5 px-4 text-on-surface">{biz.ownerName || 'N/A'}</td>
                      <td className="py-3.5 px-4 text-on-surface-variant font-mono text-xs">{biz.ownerEmail || biz.email}</td>
                      <td className="py-3.5 px-4 text-on-surface-variant font-mono text-xs">{biz.fullPhoneNumber || biz.mobile || 'N/A'}</td>
                      <td className="py-3.5 px-4 text-center font-bold text-on-surface">{biz.workerCount ?? 0}</td>
                      <td className="py-3.5 px-4 text-on-surface-variant">{createdDateStr}</td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                            isSuspended
                              ? 'bg-rose-100 text-rose-800 border-rose-200'
                              : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          {isSuspended ? 'Suspended' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => navigate(`/super-admin/businesses/${biz.id || biz.code}`)}
                            className="px-2.5 py-1 bg-surface-container hover:bg-purple-50 text-purple-700 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                            title="View Business Details"
                          >
                            Details
                          </button>

                          <button
                            onClick={() => handleEnterSupportMode(biz)}
                            className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-xs rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                            title="Enter Support Mode (View As)"
                          >
                            <span className="material-symbols-outlined text-sm">visibility</span>
                            <span className="hidden sm:inline">Support</span>
                          </button>

                          {isSuspended ? (
                            <button
                              onClick={() => handleToggleStatus(biz, 'ACTIVATE')}
                              className="px-2 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                              title="Activate Workspace"
                            >
                              Activate
                            </button>
                          ) : (
                            <button
                              onClick={() => handleToggleStatus(biz, 'SUSPEND')}
                              className="px-2 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                              title="Suspend Workspace"
                            >
                              Suspend
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-outline-variant flex items-center justify-between text-xs text-on-surface-variant bg-surface-container-low">
            <span>
              Page {currentPage} of {totalPages} ({filtered.length} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 bg-surface border border-outline-variant rounded-lg font-semibold disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 bg-surface border border-outline-variant rounded-lg font-semibold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Dialog */}
      {confirmModal.open && confirmModal.biz && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface rounded-2xl max-w-md w-full p-6 shadow-xl border border-outline-variant space-y-4">
            <div className="flex items-center gap-3 text-amber-600 border-b border-outline-variant pb-3">
              <span className="material-symbols-outlined text-3xl">warning</span>
              <h3 className="text-lg font-bold font-serif text-on-surface">
                Confirm {confirmModal.action === 'SUSPEND' ? 'Workspace Suspension' : 'Workspace Activation'}
              </h3>
            </div>

            <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed">
              Are you sure you want to {confirmModal.action === 'SUSPEND' ? 'suspend' : 'activate'} the workspace{' '}
              <strong className="text-on-surface">{confirmModal.biz.name}</strong> ({confirmModal.biz.code})?
            </p>

            <div className="p-3 bg-surface-container-low rounded-xl text-xs space-y-1">
              <p><strong>Owner:</strong> {confirmModal.biz.ownerName || 'N/A'}</p>
              <p><strong>Email:</strong> {confirmModal.biz.ownerEmail || confirmModal.biz.email}</p>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setConfirmModal({ open: false, biz: null, action: 'SUSPEND' })}
                className="px-4 py-2 bg-surface-container text-on-surface font-semibold text-xs rounded-xl hover:bg-surface-container-high transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={confirmAction}
                className={`px-4 py-2 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors cursor-pointer ${
                  confirmModal.action === 'SUSPEND' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                Yes, {confirmModal.action === 'SUSPEND' ? 'Suspend Workspace' : 'Activate Workspace'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
