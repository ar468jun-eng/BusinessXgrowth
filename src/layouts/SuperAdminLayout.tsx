import React, { useState, useEffect } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import { superAdminService, SupportModeState } from '../services/superAdminService';
import NotificationCenter from '../components/NotificationCenter';

export default function SuperAdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [supportMode, setSupportMode] = useState<SupportModeState>(superAdminService.getSupportModeState());

  useEffect(() => {
    // Check support mode periodically or on location change
    setSupportMode(superAdminService.getSupportModeState());
  }, [location.pathname]);

  const handleExitSupportMode = () => {
    const updated = superAdminService.exitSupportMode(user?.email || 'Super Admin');
    setSupportMode(updated);
  };

  const navItems = [
    { label: 'System Overview', path: '/super-admin/dashboard', icon: 'dashboard' },
    { label: 'Subscriptions (USD)', path: '/super-admin/subscriptions', icon: 'loyalty' },
    { label: 'Wise Payments', path: '/super-admin/wise-payments', icon: 'account_balance_wallet' },
    { label: 'On-Demand Services', path: '/super-admin/services', icon: 'work' },
    { label: 'Payments & Wise Ledger', path: '/super-admin/razorpay-payments', icon: 'payments' },
    { label: 'Leads & Quotes', path: '/super-admin/leads', icon: 'request_quote' },
    { label: 'SMTP & Email Settings', path: '/super-admin/smtp-settings', icon: 'mail' },
    { label: 'Email Logs & Templates', path: '/super-admin/email-center', icon: 'mark_email_read' },
    { label: 'Google Maps Platform', path: '/super-admin/google-maps', icon: 'map' },
    { label: 'Workspaces & Users', path: '/super-admin/businesses', icon: 'storefront' },
    { label: 'Employees & Attendance', path: '/super-admin/employees', icon: 'groups' },
    { label: 'Wages & Payment Records', path: '/super-admin/wages', icon: 'receipt_long' },
    { label: 'System Configuration', path: '/super-admin/platform-settings', icon: 'settings' },
    { label: 'Audit Logs & Security', path: '/super-admin/audit-logs', icon: 'security' },
    { label: 'System Health', path: '/super-admin/system-health', icon: 'health_and_safety' },
    { label: 'Communications & Chat', path: '/super-admin/communications', icon: 'campaign' },
    { label: 'Feature Flags', path: '/super-admin/feature-flags', icon: 'toggle_on' },
  ];

  return (
    <div className="min-h-screen bg-surface-container-lowest text-on-surface flex flex-col font-sans">
      {/* Permanent Support Mode Banner if active */}
      {supportMode.active && (
        <div className="bg-amber-500 text-amber-950 font-semibold px-4 py-2 flex flex-wrap items-center justify-between text-xs sm:text-sm shadow-sm z-50 sticky top-0">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-amber-950 text-lg animate-pulse">visibility</span>
            <span>
              <strong>SUPPORT MODE (READ ONLY):</strong> Currently inspecting workspace{' '}
              <span className="underline font-mono font-bold">{supportMode.businessName} ({supportMode.businessCode})</span> as Owner <span className="font-mono">{supportMode.ownerEmail}</span>.
            </span>
          </div>
          <button
            onClick={handleExitSupportMode}
            className="px-3 py-1 bg-amber-950 hover:bg-black text-white text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1 shadow-xs"
          >
            <span className="material-symbols-outlined text-sm">logout</span>
            <span>Exit Support Mode</span>
          </button>
        </div>
      )}

      {/* Top Header */}
      <header className="bg-surface border-b border-outline-variant shadow-xs sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {/* Mobile Drawer Button */}
            <button
              onClick={() => setMobileDrawerOpen(!mobileDrawerOpen)}
              className="lg:hidden p-2 rounded-xl text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
              aria-label="Toggle Menu"
            >
              <span className="material-symbols-outlined text-2xl">{mobileDrawerOpen ? 'close' : 'menu'}</span>
            </button>

            <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-xs">
              <span className="material-symbols-outlined text-2xl">admin_panel_settings</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold font-serif text-on-surface tracking-tight">Super Admin Portal</h1>
                <span className="bg-purple-100 text-purple-800 text-[11px] font-semibold px-2 py-0.5 rounded-full border border-purple-200">
                  MASTER ADMIN
                </span>
              </div>
              <p className="text-xs text-on-surface-variant hidden sm:block">
                Logistics & System Control • Logged in as <strong className="text-purple-700">{user?.email}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Notification Center Bell */}
            <NotificationCenter
              userId={user?.id || 'super_admin'}
              role="owner"
              userRole="owner"
              businessCode="SYSTEM"
            />

            {/* Logout Button */}
            <button
              onClick={async () => {
                await logout();
                window.location.href = '#/landing';
              }}
              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl border border-rose-200 transition-colors flex items-center gap-1.5 cursor-pointer"
              title="Sign Out"
            >
              <span className="material-symbols-outlined text-base">logout</span>
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Body Grid */}
      <div className="flex-1 max-w-7xl w-full mx-auto flex gap-6 px-4 sm:px-6 lg:px-8 py-6">
        {/* Left Sidebar (Desktop) */}
        <aside className="hidden lg:block w-64 shrink-0">
          <div className="bg-surface rounded-2xl border border-outline-variant shadow-xs p-3 sticky top-24 space-y-1">
            <div className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-on-surface-variant/70 border-b border-outline-variant/50 mb-1">
              Super Admin Control
            </div>
            {navItems.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-purple-600 text-white font-semibold shadow-xs'
                      : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                  }`
                }
              >
                <span className="material-symbols-outlined text-lg">{item.icon}</span>
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        </aside>

        {/* Mobile Drawer overlay */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-xs"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <div className="relative bg-surface w-72 max-w-full h-full p-4 flex flex-col z-10 shadow-xl border-r border-outline-variant">
              <div className="flex items-center justify-between border-b border-outline-variant pb-3 mb-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-purple-600 text-2xl">admin_panel_settings</span>
                  <span className="font-bold text-sm font-serif">Super Admin Menu</span>
                </div>
                <button
                  onClick={() => setMobileDrawerOpen(false)}
                  className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <nav className="flex-1 overflow-y-auto space-y-1">
                {navItems.map((item) => (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileDrawerOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all ${
                        isActive
                          ? 'bg-purple-600 text-white font-semibold'
                          : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                      }`
                    }
                  >
                    <span className="material-symbols-outlined text-lg">{item.icon}</span>
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>
          </div>
        )}

        {/* Content Outlet */}
        <main className="flex-1 min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
