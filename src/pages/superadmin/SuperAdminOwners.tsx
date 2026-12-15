import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { businessService } from '../../services/supabase';
import { Business } from '../../types';
import { superAdminService } from '../../services/superAdminService';
import { useAuth } from '../../providers/AuthProvider';

export default function SuperAdminOwners() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [resetModal, setResetModal] = useState<{
    open: boolean;
    type: 'PIN' | 'PASSWORD';
    biz: Business | null;
    successMsg?: string;
  }>({ open: false, type: 'PIN', biz: null });

  const loadData = async () => {
    setLoading(true);
    try {
      const list = await businessService.getAllBusinesses();
      setBusinesses(list);
    } catch (err) {
      console.error('Failed to load owners:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleResetPin = async (biz: Business) => {
    const tempPin = Math.floor(1000 + Math.random() * 9000).toString();
    try {
      await businessService.setTemporaryPin(biz.code, tempPin, tempPin);
      superAdminService.logAudit(
        'OWNER_PIN_RESET',
        `Super Admin generated temporary PIN for owner ${biz.ownerEmail || biz.email} (${biz.code}): ${tempPin}`,
        biz.code,
        biz.name,
        user?.email || 'Super Admin'
      );
      setResetModal({
        open: true,
        type: 'PIN',
        biz,
        successMsg: `Temporary PIN generated successfully: ${tempPin}`,
      });
    } catch (err) {
      console.error('Failed to reset PIN:', err);
    }
  };

  const handleResetPassword = async (biz: Business) => {
    const tempPassword = `TempPass#${Math.floor(1000 + Math.random() * 9000)}`;
    superAdminService.logAudit(
      'OWNER_PASSWORD_RESET',
      `Super Admin issued temporary password override for owner ${biz.ownerEmail || biz.email} (${biz.code}): ${tempPassword}`,
      biz.code,
      biz.name,
      user?.email || 'Super Admin'
    );
    setResetModal({
      open: true,
      type: 'PASSWORD',
      biz,
      successMsg: `Temporary Password issued: ${tempPassword}`,
    });
  };

  const filtered = businesses.filter((b) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      (b.ownerName && b.ownerName.toLowerCase().includes(q)) ||
      (b.ownerEmail && b.ownerEmail.toLowerCase().includes(q)) ||
      (b.email && b.email.toLowerCase().includes(q)) ||
      (b.mobile && b.mobile.toLowerCase().includes(q)) ||
      b.name.toLowerCase().includes(q) ||
      b.code.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold font-serif text-on-surface">Business Owners Directory</h2>
          <p className="text-xs text-on-surface-variant">
            Global directory of primary account owners across all registered workspaces.
          </p>
        </div>

        <button
          onClick={loadData}
          className="px-3 py-1.5 bg-surface border border-outline-variant hover:bg-surface-container rounded-xl text-xs font-semibold text-on-surface transition-colors cursor-pointer flex items-center gap-1.5"
        >
          <span className="material-symbols-outlined text-base">refresh</span>
          <span>Refresh</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-surface p-4 rounded-2xl border border-outline-variant shadow-xs">
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search owners by name, email, mobile phone, workspace code or workspace name..."
            className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
          />
        </div>
      </div>

      {/* Owners Directory Table */}
      <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-surface-container-low text-on-surface-variant font-semibold border-b border-outline-variant">
              <tr>
                <th className="py-3.5 px-4">Owner Name</th>
                <th className="py-3.5 px-4">Email Address</th>
                <th className="py-3.5 px-4">Mobile Number</th>
                <th className="py-3.5 px-4">Workspace Code</th>
                <th className="py-3.5 px-4">Workspace Name</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-3xl animate-spin text-purple-600 mb-2 block">
                      progress_activity
                    </span>
                    Loading owners directory...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-on-surface-variant">
                    <span className="material-symbols-outlined text-4xl block mb-2 text-outline">badge</span>
                    No business owners matched your search query.
                  </td>
                </tr>
              ) : (
                filtered.map((biz) => {
                  const suspendedKey = `bw_biz_suspended_${biz.code}`;
                  const isSuspended = localStorage.getItem(suspendedKey) === 'true';

                  return (
                    <tr key={biz.id || biz.code} className="hover:bg-surface-container-low/50 transition-colors">
                      <td className="py-3.5 px-4 font-semibold text-on-surface">{biz.ownerName || 'N/A'}</td>
                      <td className="py-3.5 px-4 font-mono text-xs text-on-surface-variant">{biz.ownerEmail || biz.email}</td>
                      <td className="py-3.5 px-4 font-mono text-xs text-on-surface-variant">{biz.fullPhoneNumber || biz.mobile || 'N/A'}</td>
                      <td className="py-3.5 px-4 font-mono font-bold text-purple-700">{biz.code}</td>
                      <td className="py-3.5 px-4 font-medium text-on-surface">{biz.name}</td>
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
                            title="View Business"
                          >
                            Workspace
                          </button>

                          <button
                            onClick={() => handleResetPin(biz)}
                            className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-800 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                            title="Reset Owner PIN"
                          >
                            Reset PIN
                          </button>

                          <button
                            onClick={() => handleResetPassword(biz)}
                            className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                            title="Reset Password"
                          >
                            Reset Pass
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reset Modal */}
      {resetModal.open && resetModal.biz && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-surface rounded-2xl max-w-md w-full p-6 shadow-xl border border-outline-variant space-y-4">
            <div className="flex items-center gap-2 text-purple-700 border-b border-outline-variant pb-3">
              <span className="material-symbols-outlined text-2xl">key</span>
              <h3 className="text-lg font-bold font-serif text-on-surface">
                Owner {resetModal.type === 'PIN' ? 'PIN Reset Result' : 'Password Reset Override'}
              </h3>
            </div>

            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
              <span className="text-xs font-bold text-emerald-900 block">Credential Override Generated</span>
              <p className="font-mono text-sm font-bold text-emerald-800">{resetModal.successMsg}</p>
            </div>

            <p className="text-xs text-on-surface-variant">
              Please convey this temporary credential securely to the business owner for workspace{' '}
              <strong>{resetModal.biz.name}</strong> ({resetModal.biz.code}).
            </p>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setResetModal({ open: false, type: 'PIN', biz: null })}
                className="px-4 py-2 bg-purple-600 text-white font-semibold text-xs rounded-xl hover:bg-purple-700 transition-colors cursor-pointer"
              >
                Close Window
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
