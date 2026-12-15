import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { useAuth } from '../providers/AuthProvider';
import { notificationService } from '../services/supabase';
import { AppNotification } from '../types';

interface NotificationsPageProps {
  onBack?: () => void;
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

export default function NotificationsPage({ onBack }: NotificationsPageProps) {
  const { user, role, businessCode } = useAuth();
  const actualRole = role === 'admin' ? 'owner' : 'worker';
  const userId = user?.id || user?.workerId || 'user';

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchNotifications = async () => {
    if (!businessCode) return;
    try {
      setIsLoading(true);
      const data = await notificationService.getNotifications(userId, actualRole, businessCode);
      setNotifications(data);
    } catch (err) {
      console.error('Error loading notifications page:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const unsubscribe = notificationService.subscribe(fetchNotifications);
    return () => {
      unsubscribe();
    };
  }, [userId, actualRole, businessCode]);

  const unreadCount = notifications.filter(n => !n.isRead).length;

  const handleMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await notificationService.markAsRead(id);
      setNotifications(prev =>
        prev.map(n => (n.id === id ? { ...n, isRead: true } : n))
      );
    } catch (err) {
      console.error('Error marking notification read:', err);
    }
  };

  const handleMarkAllRead = async () => {
    if (!businessCode) return;
    try {
      await notificationService.markAllAsRead(userId, actualRole, businessCode);
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    } catch (err) {
      console.error('Error marking all notifications read:', err);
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
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      className="min-h-screen bg-background text-on-background pb-28 select-none"
    >
      {/* Header */}
      <header className="sticky top-0 z-40 bg-surface/95 backdrop-blur-md border-b border-outline-variant/10 px-4 h-16 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-surface-container transition-colors cursor-pointer text-on-surface"
              title="Go back"
            >
              <span className="material-symbols-outlined text-xl">arrow_back</span>
            </button>
          )}
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-2xl">notifications</span>
            <h1 className="font-title-lg font-black text-on-surface text-lg">Notifications</h1>
            {unreadCount > 0 && (
              <span className="bg-primary/10 text-primary font-black text-xs px-2.5 py-0.5 rounded-full ml-1">
                {unreadCount} unread
              </span>
            )}
          </div>
        </div>

        {unreadCount > 0 && (
          <button
            onClick={handleMarkAllRead}
            className="text-primary text-xs font-extrabold hover:underline cursor-pointer flex items-center gap-1 bg-primary/10 px-3 py-1.5 rounded-full transition-all hover:bg-primary/20"
          >
            <span className="material-symbols-outlined text-sm">done_all</span>
            <span>Mark all read</span>
          </button>
        )}
      </header>

      {/* Main Content */}
      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-4">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-16 space-y-3">
            <span className="material-symbols-outlined text-primary text-3xl animate-spin">progress_activity</span>
            <p className="text-xs font-bold text-on-surface-variant">Loading notifications...</p>
          </div>
        ) : notifications.length === 0 ? (
          <div className="bg-surface rounded-3xl border border-outline-variant/20 p-10 text-center space-y-3 shadow-xs my-6">
            <div className="w-16 h-16 rounded-full bg-surface-container-high flex items-center justify-center mx-auto text-on-surface-variant/40">
              <span className="material-symbols-outlined text-3xl">notifications_off</span>
            </div>
            <h3 className="font-title-md font-extrabold text-on-surface text-base">No notifications yet</h3>
            <p className="text-xs text-on-surface-variant max-w-xs mx-auto leading-relaxed font-medium">
              You are all caught up! Important updates regarding attendance, leave requests, and payroll will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {groups.map(group => (
              <div key={group.title} className="space-y-2">
                <div className="flex items-center justify-between px-2">
                  <h2 className="text-xs font-black text-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary inline-block"></span>
                    {group.title}
                  </h2>
                  <span className="text-[10px] font-bold text-on-surface-variant/60">
                    {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <div className="bg-surface border border-outline-variant/20 rounded-3xl shadow-xs divide-y divide-outline-variant/10 overflow-hidden">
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
                          if (!n.isRead) {
                            handleMarkAsRead(n.id);
                          }
                        }}
                        className={`p-4 transition-all hover:bg-surface-container-low cursor-pointer flex gap-3 relative items-start ${
                          !n.isRead ? 'bg-primary/5' : ''
                        }`}
                      >
                        {/* Icon */}
                        <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${iconBg} shadow-2xs mt-0.5`}>
                          <span className="material-symbols-outlined text-[20px]">{typeIcon}</span>
                        </div>

                        {/* Text Content */}
                        <div className="flex-1 min-w-0 pr-4 space-y-1">
                          <div className="flex justify-between items-start gap-2">
                            <h4 className={`text-xs font-extrabold ${!n.isRead ? 'text-on-surface' : 'text-on-surface/80'} truncate`}>
                              {n.title}
                            </h4>
                            <span className="text-[10px] text-on-surface-variant/70 font-bold whitespace-nowrap">
                              {formatTimeAgo(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-xs text-on-surface-variant leading-relaxed font-medium whitespace-pre-line">
                            {n.message}
                          </p>
                        </div>

                        {/* Unread & Actions */}
                        <div className="flex-shrink-0 flex items-center gap-1">
                          {!n.isRead && (
                            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 shadow-xs mr-1" title="Unread notification"></span>
                          )}
                          <button
                            onClick={(e) => handleDeleteNotification(n.id, e)}
                            className="p-1 rounded-full text-on-surface-variant/40 hover:text-error hover:bg-error/10 transition-colors"
                            title="Delete notification"
                          >
                            <span className="material-symbols-outlined text-base">delete</span>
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
      </main>
    </motion.div>
  );
}
