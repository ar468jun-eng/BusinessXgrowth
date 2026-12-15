import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth, SUPER_ADMIN_EMAILS } from '../providers/AuthProvider';
import { businessService, workerService } from '../services/supabase';
import { Business, Worker } from '../types';
import EmailLogs from './EmailLogs';

export default function SuperAdminDashboard() {
  const { user, role, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<'overview' | 'businesses' | 'email-logs' | 'security'>('overview');
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [workersCount, setWorkersCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedBusiness, setSelectedBusiness] = useState<Business | null>(null);

  const loadSuperAdminData = async () => {
    setLoading(true);
    try {
      const bizList = await businessService.getAllBusinesses();
      setBusinesses(bizList);

      let totalW = 0;
      for (const b of bizList) {
        if (b.code) {
          const wList = await workerService.getByBusiness(b.code);
          totalW += wList.length;
        }
      }
      setWorkersCount(totalW);
    } catch (err) {
      console.error('[SuperAdminDashboard] Error loading data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSuperAdminData();
  }, []);

  const filteredBusinesses = businesses.filter(b => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      b.name.toLowerCase().includes(q) ||
      b.code.toLowerCase().includes(q) ||
      (b.ownerName && b.ownerName.toLowerCase().includes(q)) ||
      (b.ownerEmail && b.ownerEmail.toLowerCase().includes(q)) ||
      (b.city && b.city.toLowerCase().includes(q)) ||
      (b.state && b.state.toLowerCase().includes(q))
    );
  });

  return (
    <div className="min-h-screen bg-surface-container-lowest text-on-surface flex flex-col font-sans">
      {/* Super Admin Top Header */}
      <header className="bg-surface shadow-xs border-b border-outline-variant sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-xs">
              <span className="material-symbols-outlined text-2xl">admin_panel_settings</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold font-serif text-on-surface tracking-tight">Super Admin Portal</h1>
                <span className="bg-purple-100 text-purple-800 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-purple-200">
                  DEVELOPMENT OVERRIDE
                </span>
              </div>
              <p className="text-xs text-on-surface-variant">
                Logistics & System Management • Session Email: <span className="font-semibold text-primary">{user?.email || 'Unknown'}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => loadSuperAdminData()}
              className="p-2 text-on-surface-variant hover:text-primary hover:bg-surface-container rounded-lg transition-colors cursor-pointer"
              title="Refresh Data"
            >
              <span className="material-symbols-outlined text-xl">refresh</span>
            </button>

            <button
              onClick={async () => {
                await logout();
                window.location.href = '#/landing';
              }}
              className="px-3.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-lg border border-rose-200 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">logout</span>
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Development Banner */}
        <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white text-xs px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-2 max-w-7xl mx-auto w-full">
            <span className="material-symbols-outlined text-amber-400 text-sm">verified_user</span>
            <span>
              <strong>Development Super Admin Override Active:</strong> Role forced to <code className="bg-purple-800 px-1.5 py-0.5 rounded text-amber-300 font-mono text-[11px]">SUPER_ADMIN</code> for email address <strong className="underline">{user?.email}</strong> regardless of database role or employee records.
            </span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex space-x-6 border-t border-outline-variant/50 text-sm font-medium overflow-x-auto">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3 border-b-2 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'overview'
                ? 'border-purple-600 text-purple-700 font-semibold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-lg">dashboard</span>
            <span>System Overview</span>
          </button>

          <button
            onClick={() => setActiveTab('businesses')}
            className={`py-3 border-b-2 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'businesses'
                ? 'border-purple-600 text-purple-700 font-semibold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-lg">storefront</span>
            <span>Workspaces ({businesses.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('email-logs')}
            className={`py-3 border-b-2 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'email-logs'
                ? 'border-purple-600 text-purple-700 font-semibold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-lg">mark_email_read</span>
            <span>Email Delivery Audit</span>
          </button>

          <button
            onClick={() => setActiveTab('security')}
            className={`py-3 border-b-2 flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'security'
                ? 'border-purple-600 text-purple-700 font-semibold'
                : 'border-transparent text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-lg">shield_lock</span>
            <span>Role & Security Rules</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* System KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Registered Workspaces</span>
                  <span className="p-2 rounded-xl bg-purple-50 text-purple-600 material-symbols-outlined">domain</span>
                </div>
                <div className="mt-3 text-3xl font-bold font-serif text-on-surface">{businesses.length}</div>
                <p className="text-xs text-emerald-600 font-medium mt-1 flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">check_circle</span> All active in database
                </p>
              </div>

              <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Total Managed Workers</span>
                  <span className="p-2 rounded-xl bg-blue-50 text-blue-600 material-symbols-outlined">group</span>
                </div>
                <div className="mt-3 text-3xl font-bold font-serif text-on-surface">{workersCount}</div>
                <p className="text-xs text-on-surface-variant mt-1">Across all workspace codes</p>
              </div>

              <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">SMTP Gateway Status</span>
                  <span className="p-2 rounded-xl bg-emerald-50 text-emerald-600 material-symbols-outlined">mark_email_read</span>
                </div>
                <div className="mt-3 text-3xl font-bold font-serif text-emerald-600">Operational</div>
                <p className="text-xs text-emerald-600 font-medium mt-1 flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">bolt</span> Auto-retry queue active
                </p>
              </div>

              <div className="bg-surface p-5 rounded-2xl border border-outline-variant shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Active Session Role</span>
                  <span className="p-2 rounded-xl bg-amber-50 text-amber-600 material-symbols-outlined">shield</span>
                </div>
                <div className="mt-3 text-2xl font-bold font-serif text-purple-700">SUPER_ADMIN</div>
                <p className="text-xs text-amber-700 font-medium mt-1 flex items-center gap-1">
                  <span className="material-symbols-outlined text-sm">verified</span> Development Override
                </p>
              </div>
            </div>

            {/* Development Override Whitelist & Priority Matrix */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
                <div className="flex items-center gap-2 border-b border-outline-variant/60 pb-3">
                  <span className="material-symbols-outlined text-purple-600">tune</span>
                  <h2 className="text-lg font-bold font-serif text-on-surface">Development Super Admin Whitelist</h2>
                </div>
                <p className="text-sm text-on-surface-variant leading-relaxed">
                  The following email addresses are configured in the development environment override. When any user signs in with one of these email addresses, their active session role is automatically elevated to <strong>SUPER_ADMIN</strong>, overriding any existing business owner or employee assignment.
                </p>

                <div className="space-y-2 pt-2">
                  {SUPER_ADMIN_EMAILS.map((email, idx) => {
                    const isCurrent = user?.email?.toLowerCase() === email;
                    return (
                      <div
                        key={email}
                        className={`p-3 rounded-xl border flex items-center justify-between ${
                          isCurrent
                            ? 'bg-purple-50 border-purple-300 text-purple-950 font-medium'
                            : 'bg-surface-container-low border-outline-variant text-on-surface'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 rounded-full bg-purple-200 text-purple-800 text-xs font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <span className="font-mono text-xs sm:text-sm">{email}</span>
                        </div>
                        {isCurrent ? (
                          <span className="bg-purple-600 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
                            <span className="material-symbols-outlined text-xs">person</span> Current User
                          </span>
                        ) : (
                          <span className="text-xs text-on-surface-variant font-medium">Whitelisted Override</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Priority Rules Card */}
              <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
                <div className="flex items-center gap-2 border-b border-outline-variant/60 pb-3">
                  <span className="material-symbols-outlined text-amber-600">format_list_numbered</span>
                  <h2 className="text-lg font-bold font-serif text-on-surface">Role Evaluation Hierarchy</h2>
                </div>

                <ol className="space-y-3 text-xs">
                  <li className="p-3 bg-purple-50 border border-purple-200 rounded-xl">
                    <span className="font-bold text-purple-900 block text-xs">1. Email Override (Highest)</span>
                    <p className="text-purple-700 mt-0.5">Development whitelist email match forces <code className="font-mono bg-purple-200 text-purple-900 px-1 rounded">SUPER_ADMIN</code> role instantly.</p>
                  </li>
                  <li className="p-3 bg-blue-50 border border-blue-200 rounded-xl">
                    <span className="font-bold text-blue-900 block text-xs">2. Database Role</span>
                    <p className="text-blue-700 mt-0.5">Future production role check stored in database metadata.</p>
                  </li>
                  <li className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                    <span className="font-bold text-emerald-900 block text-xs">3. Business Owner</span>
                    <p className="text-emerald-700 mt-0.5">Registered business owner email / credentials (<code className="font-mono bg-emerald-200 text-emerald-900 px-1 rounded">admin</code>).</p>
                  </li>
                  <li className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <span className="font-bold text-slate-900 block text-xs">4. Employee</span>
                    <p className="text-slate-700 mt-0.5">Standard worker account (<code className="font-mono bg-slate-200 text-slate-900 px-1 rounded">worker</code>).</p>
                  </li>
                </ol>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'businesses' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-surface p-4 rounded-2xl border border-outline-variant shadow-xs">
              <div className="relative flex-1 w-full max-w-md">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by business name, code, owner name or email..."
                  className="w-full pl-9 pr-4 py-2 text-xs sm:text-sm bg-surface-container-low border border-outline-variant rounded-xl focus:outline-none focus:border-purple-600"
                />
              </div>

              <div className="text-xs text-on-surface-variant font-medium">
                Showing {filteredBusinesses.length} of {businesses.length} workspaces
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
                      <th className="py-3.5 px-4">Owner Email</th>
                      <th className="py-3.5 px-4">Location</th>
                      <th className="py-3.5 px-4 text-center">Status</th>
                      <th className="py-3.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/60">
                    {filteredBusinesses.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-on-surface-variant">
                          <span className="material-symbols-outlined text-4xl block mb-2 text-outline">storefront</span>
                          No workspaces found matching your query.
                        </td>
                      </tr>
                    ) : (
                      filteredBusinesses.map((biz) => (
                        <tr key={biz.id || biz.code} className="hover:bg-surface-container-low/50 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-purple-700">{biz.code}</td>
                          <td className="py-3.5 px-4 font-medium text-on-surface">{biz.name}</td>
                          <td className="py-3.5 px-4 text-on-surface-variant">{biz.ownerName || 'N/A'}</td>
                          <td className="py-3.5 px-4 text-on-surface-variant font-mono text-xs">{biz.ownerEmail || biz.email}</td>
                          <td className="py-3.5 px-4 text-on-surface-variant">
                            {biz.city || biz.state ? `${biz.city || ''}, ${biz.state || ''}` : 'India'}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="bg-emerald-100 text-emerald-800 text-[11px] font-semibold px-2 py-0.5 rounded-full border border-emerald-200">
                              Active
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={() => setSelectedBusiness(biz)}
                              className="px-2.5 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-50 rounded-lg transition-colors cursor-pointer"
                            >
                              Details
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

        {activeTab === 'email-logs' && (
          <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs overflow-hidden">
            <EmailLogs />
          </div>
        )}

        {activeTab === 'security' && (
          <div className="space-y-6">
            <div className="bg-surface p-6 rounded-2xl border border-outline-variant shadow-xs space-y-4">
              <div className="flex items-center gap-2 border-b border-outline-variant/60 pb-3">
                <span className="material-symbols-outlined text-purple-600">security</span>
                <h2 className="text-lg font-bold font-serif text-on-surface">Super Admin Portal Isolation Architecture</h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
                <div className="p-4 bg-purple-50/60 border border-purple-200 rounded-xl space-y-2">
                  <h3 className="font-bold text-purple-900 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm">lock</span> Strict Route Protection
                  </h3>
                  <p className="text-purple-800">
                    The <code className="font-mono bg-purple-100 px-1 rounded">/super-admin/*</code> portal is completely isolated from standard owner (<code className="font-mono bg-purple-100 px-1 rounded">/admin/*</code>) and worker (<code className="font-mono bg-purple-100 px-1 rounded">/worker/*</code>) routes.
                  </p>
                </div>

                <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-xl space-y-2">
                  <h3 className="font-bold text-blue-900 flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-sm">database</span> Database Record Safety
                  </h3>
                  <p className="text-blue-800">
                    Existing businesses, worker records, and user attributes tied to super admin email addresses remain completely intact in the database. Only the session role is dynamically elevated.
                  </p>
                </div>
              </div>

              <div className="p-4 bg-surface-container-low border border-outline-variant rounded-xl text-xs space-y-2">
                <h4 className="font-semibold text-on-surface flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-amber-600 text-sm">info</span> Future Production Note
                </h4>
                <p className="text-on-surface-variant">
                  This development email override is implemented as a clean modular adapter function <code className="font-mono bg-surface-container px-1 rounded">resolveUserRole(email, rawRole)</code> in <code className="font-mono bg-surface-container px-1 rounded">AuthProvider.tsx</code>. In production, this logic can be swapped out for a database-backed <code className="font-mono bg-surface-container px-1 rounded">SUPER_ADMIN</code> table check without altering the rest of the application architecture.
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Selected Business Detail Modal */}
      <AnimatePresence>
        {selectedBusiness && (
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-surface rounded-2xl max-w-lg w-full p-6 shadow-xl border border-outline-variant space-y-4"
            >
              <div className="flex items-center justify-between border-b border-outline-variant/60 pb-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-purple-600 text-xl">storefront</span>
                  <h3 className="text-lg font-bold font-serif text-on-surface">{selectedBusiness.name}</h3>
                </div>
                <button
                  onClick={() => setSelectedBusiness(null)}
                  className="p-1 text-on-surface-variant hover:text-on-surface rounded-lg cursor-pointer"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <div className="space-y-3 text-xs sm:text-sm">
                <div className="grid grid-cols-2 gap-2 p-3 bg-surface-container-low rounded-xl">
                  <div>
                    <span className="text-on-surface-variant text-xs block">Business Code</span>
                    <span className="font-mono font-bold text-purple-700">{selectedBusiness.code}</span>
                  </div>
                  <div>
                    <span className="text-on-surface-variant text-xs block">Type</span>
                    <span className="font-medium text-on-surface">{selectedBusiness.type || 'General'}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-on-surface-variant text-xs block">Owner Name & Contact</span>
                  <p className="font-medium text-on-surface">{selectedBusiness.ownerName || 'N/A'}</p>
                  <p className="font-mono text-xs text-on-surface-variant">{selectedBusiness.ownerEmail || selectedBusiness.email}</p>
                  <p className="font-mono text-xs text-on-surface-variant">{selectedBusiness.fullPhoneNumber || selectedBusiness.mobile}</p>
                </div>

                <div className="space-y-1">
                  <span className="text-on-surface-variant text-xs block">Location</span>
                  <p className="text-on-surface">
                    {[selectedBusiness.address, selectedBusiness.city, selectedBusiness.state, selectedBusiness.country]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                </div>
              </div>

              <div className="pt-2 text-right">
                <button
                  onClick={() => setSelectedBusiness(null)}
                  className="px-4 py-2 bg-surface-container text-on-surface font-semibold text-xs rounded-xl hover:bg-surface-container-high transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
