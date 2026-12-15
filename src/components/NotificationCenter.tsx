import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { notificationService, supabase } from '../services/supabase';
import { AppNotification } from '../types';

interface NotificationCenterProps {
  userId: string;
  role?: 'owner' | 'worker';
  userRole?: string;
  businessCode: string;
  onNotificationClick?: (notification: AppNotification) => void;
  onBellClick?: () => void;
  onClose?: () => void;
}

function parseNotificationDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) return parsed;
  try {
    const cleaned = dateStr.replace(/,/g, '');
    const d = new Date(cleaned);
    if (!isNaN(d.getTime())) return d;
  } catch (e) {
    // ignore
  }
  return new Date();
}

function formatTimeAgo(dateStr: string): string {
  if (!dateStr) return '';
  const date = parseNotificationDate(dateStr);
  const now = new Date();
  const diffInMs = now.getTime() - date.getTime();
  const diffInSec = Math.floor(diffInMs / 1000);

  if (diffInSec < 60) return 'Just now';
  if (diffInSec < 3600) {
    const mins = Math.max(1, Math.floor(diffInSec / 60));
    return `${mins}m ago`;
  }
  if (diffInSec < 86400) {
    const hours = Math.floor(diffInSec / 3600);
    return `${hours}h ago`;
  }
  const days = Math.floor(diffInSec / 86400);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;

  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getNotificationGroup(dateStr: string): 'Today' | 'Yesterday' | 'Earlier' {
  if (!dateStr) return 'Earlier';
  const date = parseNotificationDate(dateStr);
  const now = new Date();

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;

  const dateTime = date.getTime();

  if (dateTime >= startOfToday) {
    return 'Today';
  } else if (dateTime >= startOfYesterday) {
    return 'Yesterday';
  } else {
    return 'Earlier';
  }
}

export default function NotificationCenter({
  userId,
  role = 'owner',
  userRole,
  businessCode,
  onNotificationClick,
  onBellClick,
  onClose
}: NotificationCenterProps) {
  const navigate = useNavigate();
  const actualRole = (userRole === 'worker' ? 'worker' : role) as 'owner' | 'worker';
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const handleBellClick = () => {
    if (onBellClick) {
      onBellClick();
      return;
    }
    if (actualRole === 'worker') {
      navigate('/worker/messages');
      return;
    }
    setIsOpen(!isOpen);
  };

  const fetchNotifications = async () => {
    try {
      const data = await notificationService.getNotifications(userId, actualRole, businessCode);
      setNotifications(data);
    } catch (err) {
      console.error('Error fetching notifications:', err);
    }
  };

  useEffect(() => {
    fetchNotifications();

    const unsubscribe = notificationService.subscribe(fetchNotifications);

    // Set up polling to check for new notifications every 5 seconds
    const interval = setInterval(fetchNotifications, 5000);

    // Set up Realtime subscription for instant notification updates
    let channel: any = null;
    if (supabase) {
      channel = supabase
        .channel(`public:notifications:${businessCode}:${userId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications' },
          (payload) => {
            console.log('[DEBUG Notification Flow] Realtime event received:', payload);
            fetchNotifications();
          }
        )
        .subscribe((status) => {
          console.log('[DEBUG Notification Flow] Realtime subscription status:', status);
        });
    }

    return () => {
      unsubscribe();
      clearInterval(interval);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [userId, actualRole, businessCode]);

  // Close dropdown on click outside or Escape key
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  const handleMarkAsRead = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await notificationService.markAsRead(id);
      setNotifications(prev =>
        prev.map(n => (n.id === id ? { ...n, isRead: true } : n))
      );
    } catch (err) {
      console.error('Error marking notification as read:', err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllAsRead(userId, actualRole, businessCode);
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    } catch (err) {
      console.error('Error marking all notifications as read:', err);
    }
  };

  const handleDeleteNotification = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await notificationService.deleteNotification(id);
      setNotifications(prev => prev.filter(n => n.id !== id));
    } catch (err) {
      console.error('Error deleting notification:', err);
    }
  };

  const todayNotifs = notifications.filter(n => getNotificationGroup(n.createdAt) === 'Today');
  const yesterdayNotifs = notifications.filter(n => getNotificationGroup(n.createdAt) === 'Yesterday');
  const earlierNotifs = notifications.filter(n => getNotificationGroup(n.createdAt) === 'Earlier');

  const groups = [
    { title: 'Today', items: todayNotifs },
    { title: 'Yesterday', items: yesterdayNotifs },
    { title: 'Earlier', items: earlierNotifs },
  ].filter(g => g.items.length > 0);

  return (
    <div id="notification-center-container" ref={containerRef} className="relative z-50">
      {/* Bell Button with Badge */}
      <button
        id="notification-bell-btn"
        onClick={handleBellClick}
        className="relative w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high active:scale-95 transition-all cursor-pointer text-primary"
        title="Notifications"
      >
        <span className="material-symbols-outlined text-[24px]">notifications</span>
        {unreadCount > 0 && (
          <span
            id="notification-badge"
            className="absolute top-1 right-1 bg-error text-on-error text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center border border-surface shadow-xs animate-pulse"
          >
            {unreadCount}
          </span>
        )}
      </button>

      {/* Notification Dropdown List */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            id="notification-dropdown"
            initial={{ opacity: 0, y: 10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="absolute right-0 mt-2 w-[calc(100vw-2rem)] sm:w-80 md:w-96 max-w-sm sm:max-w-md bg-surface border border-outline-variant/30 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh] sm:max-h-[480px] z-50"
          >
            {/* Header */}
            <div className="p-4 border-b border-outline-variant/20 flex justify-between items-center bg-surface-container-low">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary text-[20px]">notifications_active</span>
                <h3 className="font-title-sm text-on-surface font-extrabold text-sm">Notifications</h3>
                {unreadCount > 0 && (
                  <span className="bg-primary/10 text-primary font-bold text-[10px] px-2 py-0.5 rounded-full">
                    {unreadCount} new
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  id="mark-all-read-btn"
                  onClick={handleMarkAllRead}
                  className="text-primary text-[11px] font-extrabold hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              )}
            </div>

            {/* List */}
            <div className="overflow-y-auto no-scrollbar flex-1">
              {notifications.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <span className="material-symbols-outlined text-on-surface-variant/30 text-[40px] block">
                    notifications_off
                  </span>
                  <p className="text-xs font-semibold text-on-surface-variant">No notifications yet</p>
                  <p className="text-[10px] text-on-surface-variant/60">
                    We'll let you know when important updates happen.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-outline-variant/10">
                  {groups.map(group => (
                    <div key={group.title}>
                      {/* Group Header */}
                      <div className="px-4 py-1.5 bg-surface-container-highest/60 sticky top-0 z-10 backdrop-blur-xs border-y border-outline-variant/10 flex items-center justify-between">
                        <span className="text-[10px] font-black text-on-surface-variant uppercase tracking-wider">
                          {group.title}
                        </span>
                        <span className="text-[9px] text-on-surface-variant/70 font-bold">
                          {group.items.length}
                        </span>
                      </div>

                      {/* Group Items */}
                      <div className="divide-y divide-outline-variant/10">
                        {group.items.map(n => {
                          let typeIcon = 'info';
                          let iconBg = 'bg-primary-container text-on-primary-container';

                          switch (n.type) {
                            case 'PunchIn':
                              typeIcon = 'login';
                              iconBg = 'bg-emerald-100 text-emerald-800';
                              break;
                            case 'PunchOut':
                              typeIcon = 'logout';
                              iconBg = 'bg-blue-100 text-blue-800';
                              break;
                            case 'CorrectionRequest':
                            case 'CorrectionApproved':
                            case 'CorrectionRejected':
                              typeIcon = 'published_with_changes';
                              iconBg = 'bg-orange-100 text-orange-800';
                              break;
                            case 'LeaveRequest':
                            case 'LeaveApproved':
                            case 'LeaveRejected':
                              typeIcon = 'mail';
                              iconBg = 'bg-amber-100 text-amber-800';
                              break;
                            case 'WorkerAdded':
                              typeIcon = 'person_add';
                              iconBg = 'bg-teal-100 text-teal-800';
                              break;
                            case 'WorkerDeactivated':
                              typeIcon = 'person_remove';
                              iconBg = 'bg-rose-100 text-rose-800';
                              break;
                            case 'WageGenerated':
                            case 'WagePaid':
                            case 'SalaryPaid':
                              typeIcon = 'payments';
                              iconBg = 'bg-emerald-100 text-emerald-800';
                              break;
                            case 'Communication':
                              typeIcon = 'campaign';
                              iconBg = 'bg-purple-100 text-purple-800';
                              break;
                            case 'AppUpdate':
                              typeIcon = 'system_update';
                              iconBg = 'bg-indigo-100 text-indigo-800';
                              break;
                          }

                          return (
                            <div
                              key={n.id}
                              onClick={() => {
                                if (onNotificationClick) onNotificationClick(n);
                                if (!n.isRead) {
                                  notificationService.markAsRead(n.id);
                                  setNotifications(prev =>
                                    prev.map(item => (item.id === n.id ? { ...item, isRead: true } : item))
                                  );
                                }
                              }}
                              className={`p-3.5 transition-all hover:bg-surface-container-low cursor-pointer flex gap-3 relative items-start ${
                                !n.isRead ? 'bg-primary/5' : ''
                              }`}
                            >
                              {/* Icon */}
                              <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${iconBg} mt-0.5`}>
                                <span className="material-symbols-outlined text-[16px]">{typeIcon}</span>
                              </div>

                              {/* Content */}
                              <div className="space-y-0.5 flex-1 min-w-0 pr-2">
                                <div className="flex justify-between items-start gap-1">
                                  <h4 className={`text-xs font-extrabold truncate ${!n.isRead ? 'text-on-surface' : 'text-on-surface/80'}`}>
                                    {n.title}
                                  </h4>
                                  <span className="text-[9px] text-on-surface-variant/70 font-semibold flex-shrink-0 whitespace-nowrap">
                                    {formatTimeAgo(n.createdAt)}
                                  </span>
                                </div>
                                <p className="text-[11px] text-on-surface-variant leading-normal font-medium whitespace-pre-line line-clamp-3">
                                  {n.message}
                                </p>
                              </div>

                              {/* Unread & Actions */}
                              <div className="flex-shrink-0 flex items-center gap-1 mt-1">
                                {!n.isRead && (
                                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shadow-xs" title="Unread notification"></span>
                                )}
                                <button
                                  onClick={(e) => handleDeleteNotification(n.id, e)}
                                  className="p-1 rounded-full text-on-surface-variant/30 hover:text-error hover:bg-error/10 transition-colors"
                                  title="Delete notification"
                                >
                                  <span className="material-symbols-outlined text-sm">delete</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            {actualRole === 'worker' ? (
              <div className="p-2.5 bg-surface-container-low border-t border-outline-variant/10 text-center">
                <button
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/worker/messages');
                  }}
                  className="text-xs font-bold text-primary hover:underline cursor-pointer flex items-center justify-center gap-1 mx-auto"
                >
                  <span className="material-symbols-outlined text-sm">mail</span>
                  <span>View All Messages &amp; Inbox</span>
                </button>
              </div>
            ) : notifications.length > 0 ? (
              <div className="p-2.5 bg-surface-container-low border-t border-outline-variant/10 text-center">
                <span className="text-[9px] text-on-surface-variant/60 font-semibold uppercase tracking-wider">
                  Recent Notifications
                </span>
              </div>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

