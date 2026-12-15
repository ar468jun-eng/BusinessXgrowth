import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'motion/react';
import { useAuth } from '../providers/AuthProvider';
import { notificationService } from '../services/supabase';
import { usePWAInstall } from '../utils/usePWAInstall';
import { IOSInstallModal } from '../components/IOSInstallModal';

export default function BottomNavigation() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, role, businessCode, logout } = useAuth();
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);
  const [showIOSModal, setShowIOSModal] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    if (!businessCode || !role) return;
    const fetchUnread = async () => {
      try {
        const userId = user?.id || user?.workerId || 'user';
        const actualRole = role === 'admin' ? 'owner' : 'worker';
        const notifs = await notificationService.getNotifications(userId, actualRole, businessCode);
        setUnreadNotifsCount(notifs.filter(n => !n.isRead).length);
      } catch (err) {
        // ignore
      }
    };
    fetchUnread();

    const unsubscribe = notificationService.subscribe(fetchUnread);
    const interval = setInterval(fetchUnread, 8000);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, [businessCode, role, user]);

  if (!role) return null;

  const getTabs = () => {
    if (role === 'admin') {
      return [
        { id: 'dashboard', label: 'Home', icon: 'dashboard', path: '/admin/dashboard' },
        { id: 'workers', label: 'Employees', icon: 'group', path: '/admin/workers' },
        { id: 'attendance', label: 'Attendance', icon: 'calendar_month', path: '/admin/attendance' },
        { id: 'payments', label: 'Payroll', icon: 'payments', path: '/admin/payments' },
        { id: 'more', label: 'More', icon: 'more_horiz', path: '#' }
      ];
    } else {
      return [
        { id: 'dashboard', label: 'Home', icon: 'dashboard', path: '/worker/dashboard' },
        { id: 'attendance', label: 'Attendance', icon: 'calendar_month', path: '/worker/attendance' },
        { id: 'payments', label: 'Wages', icon: 'payments', path: '/worker/payments' },
        { id: 'messages', label: 'Messages', icon: 'mail', path: '/worker/messages' },
        { id: 'settings', label: 'Profile', icon: 'person', path: '/worker/settings' }
      ];
    }
  };

  const tabs = getTabs();

  const handleTabClick = (tab: { id: string; path: string }) => {
    if (tab.id === 'more') {
      setShowMoreMenu(!showMoreMenu);
    } else {
      setShowMoreMenu(false);
      navigate(tab.path);
    }
  };

  const handleMoreNavigation = (path: string) => {
    setShowMoreMenu(false);
    if (path === 'logout') {
      logout();
      navigate('/login');
    } else {
      navigate(path);
    }
  };

  return (
    <>
      {/* More Menu Bottom Sheet */}
      {showMoreMenu && (
        <div 
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-50 flex items-end justify-center"
          onClick={() => setShowMoreMenu(false)}
        >
          <motion.div 
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-surface p-5 sm:p-6 rounded-t-3xl border-t border-outline-variant/30 w-full max-w-md shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto no-scrollbar pb-safe"
          >
            <div className="flex justify-between items-center pb-2 border-b border-outline-variant/10 sticky top-0 bg-surface/90 backdrop-blur-md z-10 -mx-1 px-1">
              <div>
                <h3 className="font-title-md font-extrabold text-on-surface text-base">Owner Menu</h3>
                <p className="text-[11px] text-on-surface-variant font-medium">Business management &amp; account settings</p>
              </div>
              <button 
                onClick={() => setShowMoreMenu(false)}
                className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-surface-container active:bg-surface-container-high text-on-surface-variant cursor-pointer touch-manipulation"
                aria-label="Close menu"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            {/* Business Section */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-primary text-[11px] font-black uppercase tracking-wider px-1">
                <span className="material-symbols-outlined text-base">domain</span>
                <span>Business</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  onClick={() => handleMoreNavigation('/admin/communications')}
                  className="p-3 bg-surface-container-low hover:bg-primary/10 rounded-2xl border border-outline-variant/15 flex items-center justify-between text-left transition-all group cursor-pointer"
                  id="owner_menu_communications"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                      <span className="material-symbols-outlined text-xl">campaign</span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface group-hover:text-primary">Communications</p>
                      <p className="text-[10px] text-on-surface-variant font-medium">Announcements &amp; Direct Messaging</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg group-hover:translate-x-0.5 transition-transform">chevron_right</span>
                </button>

                <button
                  onClick={() => handleMoreNavigation('/admin/attendance')}
                  className="p-3 bg-surface-container-low hover:bg-primary/10 rounded-2xl border border-outline-variant/15 flex items-center justify-between text-left transition-all group cursor-pointer"
                  id="owner_menu_reports"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                      <span className="material-symbols-outlined text-xl">analytics</span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface group-hover:text-primary">Reports</p>
                      <p className="text-[10px] text-on-surface-variant font-medium">Attendance Summary &amp; Wage Statements</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg group-hover:translate-x-0.5 transition-transform">chevron_right</span>
                </button>

                <button
                  onClick={() => handleMoreNavigation('/admin/settings')}
                  className="p-3 bg-surface-container-low hover:bg-primary/10 rounded-2xl border border-outline-variant/15 flex items-center justify-between text-left transition-all group cursor-pointer"
                  id="owner_menu_business_settings"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                      <span className="material-symbols-outlined text-xl">settings</span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface group-hover:text-primary">Business Settings</p>
                      <p className="text-[10px] text-on-surface-variant font-medium">Workplace Profile, Wage &amp; Shift Rules</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg group-hover:translate-x-0.5 transition-transform">chevron_right</span>
                </button>

                <button
                  onClick={() => handleMoreNavigation('/admin/subscription')}
                  className="p-3 bg-surface-container-low hover:bg-primary/10 rounded-2xl border border-outline-variant/15 flex items-center justify-between text-left transition-all group cursor-pointer"
                  id="owner_menu_subscription"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                      <span className="material-symbols-outlined text-xl">loyalty</span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface group-hover:text-primary">Subscription &amp; Billing</p>
                      <p className="text-[10px] text-on-surface-variant font-medium">Plan Status, Razorpay Renewals &amp; Invoices</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg group-hover:translate-x-0.5 transition-transform">chevron_right</span>
                </button>

                <button
                  onClick={() => handleMoreNavigation('/admin/geofencing')}
                  className="p-3 bg-surface-container-low hover:bg-primary/10 rounded-2xl border border-outline-variant/15 flex items-center justify-between text-left transition-all group cursor-pointer"
                  id="owner_menu_geofencing"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-110 transition-transform">
                      <span className="material-symbols-outlined text-xl">location_on</span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface group-hover:text-primary">Geofencing &amp; Work Locations</p>
                      <p className="text-[10px] text-on-surface-variant font-medium">Workplace Geofences, Radius &amp; Reviews</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg group-hover:translate-x-0.5 transition-transform">chevron_right</span>
                </button>
              </div>
            </div>

            {/* Account Section */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1.5 text-primary text-[11px] font-black uppercase tracking-wider px-1">
                <span className="material-symbols-outlined text-base">manage_accounts</span>
                <span>Account</span>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  onClick={() => handleMoreNavigation('/admin/profile')}
                  className="p-3 bg-surface-container-low hover:bg-primary/10 rounded-2xl border border-outline-variant/15 flex items-center justify-between text-left transition-all group cursor-pointer"
                  id="owner_menu_profile"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                      <span className="material-symbols-outlined text-xl">person</span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface group-hover:text-primary">Profile</p>
                      <p className="text-[10px] text-on-surface-variant font-medium">Owner Identity &amp; PIN Security</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg group-hover:translate-x-0.5 transition-transform">chevron_right</span>
                </button>

                <button
                  onClick={() => handleMoreNavigation('/admin/notifications')}
                  className="p-3 bg-surface-container-low hover:bg-primary/10 rounded-2xl border border-outline-variant/15 flex items-center justify-between text-left transition-all group cursor-pointer"
                  id="owner_menu_notifications"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-105 transition-transform relative">
                      <span className="material-symbols-outlined text-xl">notifications</span>
                      {unreadNotifsCount > 0 && (
                        <span className="absolute -top-1 -right-1 bg-error text-on-error font-black text-[9px] w-4 h-4 rounded-full flex items-center justify-center border border-surface shadow-xs">
                          {unreadNotifsCount}
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface group-hover:text-primary flex items-center gap-1.5">
                        <span>Notifications</span>
                        {unreadNotifsCount > 0 && (
                          <span className="bg-primary/10 text-primary text-[10px] px-1.5 py-0.2 rounded-full font-black">
                            {unreadNotifsCount} new
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-on-surface-variant font-medium">Alerts, Updates &amp; Worker Messages</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg group-hover:translate-x-0.5 transition-transform">chevron_right</span>
                </button>

                <button
                  onClick={() => handleMoreNavigation('/admin/help')}
                  className="p-3 bg-surface-container-low hover:bg-primary/10 rounded-2xl border border-outline-variant/15 flex items-center justify-between text-left transition-all group cursor-pointer"
                  id="owner_menu_help"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                      <span className="material-symbols-outlined text-xl">help</span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-on-surface group-hover:text-primary">Help &amp; Support</p>
                      <p className="text-[10px] text-on-surface-variant font-medium">User Guides, FAQs &amp; Helpdesk</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg group-hover:translate-x-0.5 transition-transform">chevron_right</span>
                </button>

                {!isInstalled && (isInstallable || isIOS) && (
                  <button
                    onClick={() => {
                      setShowMoreMenu(false);
                      if (isInstallable) {
                        install();
                      } else if (isIOS) {
                        setShowIOSModal(true);
                      }
                    }}
                    className="p-3 bg-blue-500/10 hover:bg-blue-500/20 text-blue-800 dark:text-blue-200 rounded-2xl border border-blue-500/20 flex items-center justify-between text-left transition-all group cursor-pointer"
                    id="owner_menu_install_app"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs">
                        <span className="material-symbols-outlined text-xl">install_mobile</span>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-blue-900 dark:text-blue-100 flex items-center gap-1.5">
                          <span>Install Mobile App</span>
                          <span className="bg-blue-600 text-white text-[9px] px-1.5 py-0.2 rounded-full font-black">PWA</span>
                        </p>
                        <p className="text-[10px] text-blue-700 dark:text-blue-300 font-medium">Add to phone home screen for offline access</p>
                      </div>
                    </div>
                    <span className="material-symbols-outlined text-blue-700 text-lg group-hover:translate-x-0.5 transition-transform">download</span>
                  </button>
                )}

                <button
                  onClick={() => handleMoreNavigation('logout')}
                  className="p-3 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 rounded-2xl border border-rose-500/20 flex items-center justify-between text-left transition-all group cursor-pointer mt-1"
                  id="owner_menu_logout"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-rose-500/20 text-rose-800 flex items-center justify-center group-hover:scale-105 transition-transform">
                      <span className="material-symbols-outlined text-xl">logout</span>
                    </div>
                    <div>
                      <p className="text-xs font-black text-rose-900">Logout</p>
                      <p className="text-[10px] text-rose-700 font-medium">Sign out active owner session</p>
                    </div>
                  </div>
                  <span className="material-symbols-outlined text-rose-700 text-lg group-hover:translate-x-0.5 transition-transform">logout</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Main Bottom Bar */}
      <nav className="fixed bottom-0 left-0 right-0 min-h-[64px] bg-surface-container/95 backdrop-blur-md border-t border-outline-variant/10 flex justify-around items-center px-2 sm:px-4 z-40 shadow-lg pb-safe max-w-screen-md mx-auto sm:rounded-t-2xl sm:border-x">
        {tabs.map((tab) => {
          const isSelected = tab.id === 'more' ? showMoreMenu : location.pathname === tab.path;
          return (
            <button
              key={tab.id}
              onClick={() => handleTabClick(tab)}
              className="flex flex-col items-center justify-center flex-1 py-1 cursor-pointer relative group focus:outline-none min-h-[48px] touch-manipulation select-none active:scale-95 transition-transform"
              aria-label={tab.label}
            >
              <div className={`h-8 px-5 rounded-full flex items-center justify-center transition-all relative ${
                isSelected ? 'bg-secondary-container text-on-secondary-container scale-105' : 'text-on-surface-variant group-hover:text-primary'
              }`}>
                <span className="material-symbols-outlined text-[22px]" style={{ fontVariationSettings: isSelected ? "'FILL' 1" : "'FILL' 0" }}>
                  {tab.icon}
                </span>
                {tab.id === 'messages' && unreadNotifsCount > 0 && (
                  <span className="absolute top-0 right-2 bg-error text-on-error text-[9px] font-black w-4 h-4 rounded-full flex items-center justify-center border border-surface shadow-xs">
                    {unreadNotifsCount}
                  </span>
                )}
              </div>
              <span className={`font-label-sm mt-0.5 text-[10px] tracking-wide font-bold transition-colors ${
                isSelected ? 'text-primary' : 'text-on-surface-variant'
              }`}>
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      <IOSInstallModal isOpen={showIOSModal} onClose={() => setShowIOSModal(false)} />
    </>
  );
}
