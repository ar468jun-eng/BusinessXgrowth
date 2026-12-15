import { supabase, getLocalData, setLocalData } from './supabaseClient';
import { AppNotification, LiveActivity } from '../types';
import { syncService } from './syncService';

// Helper to get local time components
function getLocalTimeAndDate() {
  const now = new Date();
  
  // Format YYYY-MM-DD
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const dateStr = `${year}-${month}-${day}`;

  // Format HH:MM AM/PM
  const timeStr = now.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });

  // ISO Created At string
  const createdAt = now.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric'
  }) + ' ' + timeStr;

  return { dateStr, timeStr, createdAt };
}

// Helper to extract a date from a string as a fallback
function extractDate(msg: string): string | undefined {
  // Matches something like "15 Jul 2026", "2026-07-15", etc.
  const match = msg.match(/(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})|(\d{4}-\d{2}-\d{2})/);
  return match ? match[0] : undefined;
}

// Helper to format date strings from YYYY-MM-DD to DD Month YYYY
function formatDateString(dateStr?: string): string {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      const year = parts[0];
      const monthIndex = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      if (monthIndex >= 0 && monthIndex < 12) {
        return `${day} ${months[monthIndex]} ${year}`;
      }
    }
  } catch (e) {
    // fallback
  }
  return dateStr;
}

// Persistent Set of Read Notification IDs
const READ_IDS_KEY = 'read_notification_ids';

function getReadIdsSet(): Set<string> {
  const list = getLocalData<string[]>(READ_IDS_KEY, []);
  return new Set(list);
}

function addReadIds(ids: string[]): void {
  const set = getReadIdsSet();
  ids.forEach(id => {
    if (id) set.add(id);
  });
  setLocalData(READ_IDS_KEY, Array.from(set));
}

// Global Event Subscription Manager for Instant Badge/Count Recalculations
type NotificationListener = () => void;
const listeners: Set<NotificationListener> = new Set();

export const notificationService = {
  subscribe(listener: NotificationListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  notifyListeners(): void {
    listeners.forEach(fn => {
      try {
        fn();
      } catch (e) {
        console.error('[notificationService] Listener error:', e);
      }
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bw_notifications_updated'));
    }
  },

  // Fetch notifications for a user/business
  async getNotifications(userId: string, role: 'owner' | 'worker', businessCode: string): Promise<AppNotification[]> {
    const readIdsSet = getReadIdsSet();
    const cleanBiz = (businessCode || '').trim().toUpperCase();
    const cleanUserId = (userId || '').replace(/["'()]/g, '');

    let result: AppNotification[] = [];

    if (supabase) {
      try {
        let query = supabase
          .from('notifications')
          .select('*')
          .eq('business_id', businessCode);

        if (role === 'worker') {
          query = query.or(`user_id.eq.${cleanUserId},user_id.eq.all`);
        } else {
          query = query.or(`user_id.eq.${cleanUserId},user_id.eq.all,user_role.eq.owner`);
        }

        const { data, error } = await query.order('created_at', { ascending: false });

        if (error) {
          console.error('[notificationService] Supabase notifications query error:', error);
          throw error;
        }

        if (data) {
          const filtered = data.filter((d: any) => {
            if (role === 'worker') {
              const matchesWorker = d.user_id === userId || d.worker_id === userId || d.user_id === 'all' || d.worker_id === 'all' || d.user_id === cleanUserId;
              const matchesRole = !d.user_role || d.user_role === 'worker';
              return matchesWorker && matchesRole;
            } else {
              return d.user_role === 'owner' || d.user_id === userId || d.user_id === 'all' || !d.user_id || d.user_id === cleanUserId;
            }
          });

          result = filtered.map((d: any) => {
            const isReadInDb = d.is_read === true || d.is_read === 'true';
            const isReadInLocalSet = d.id ? readIdsSet.has(d.id) : false;
            const isRead = isReadInDb || isReadInLocalSet;

            let meta: any = null;
            if (d.reference_id && typeof d.reference_id === 'string' && d.reference_id.startsWith('{')) {
              try {
                meta = JSON.parse(d.reference_id);
              } catch (e) {
                // ignore
              }
            }

            return {
              id: d.id,
              businessId: d.business_id,
              userId: meta?.workerId || d.user_id || d.worker_id,
              userRole: d.user_role || 'worker',
              type: d.notification_type || d.type || 'Communication',
              title: d.title,
              message: d.message,
              referenceId: d.reference_id,
              isRead: isRead,
              createdAt: d.created_at,
              recipientType: meta?.recipientType || d.recipient_type || (d.user_id === 'all' ? 'broadcast' : 'individual'),
              recipientName: meta?.recipientName || d.recipient_name,
              createdBy: meta?.createdBy || d.created_by || 'Business Owner',
              readAt: isRead ? (d.read_at || new Date().toISOString()) : undefined
            };
          });
        }
      } catch (err) {
        console.warn('[DEBUG Notification Flow] Supabase notifications query failed, falling back to local mode:', err);
      }
    }

    // Fallback or merge with local data if Supabase result is empty
    if (result.length === 0) {
      const list = getLocalData<AppNotification[]>('notifications', []);
      const filteredLocal = list
        .filter(n => {
          const bizMatch = !n.businessId || n.businessId.toUpperCase() === cleanBiz;
          const roleMatch = role === 'owner' ? (n.userRole === 'owner' || !n.userRole) : (n.userRole === 'worker' || !n.userRole);
          const userMatch = n.userId === userId || n.userId === 'all' || n.userId === cleanUserId;
          return bizMatch && roleMatch && userMatch;
        })
        .map(n => ({
          ...n,
          isRead: n.isRead || (n.id ? readIdsSet.has(n.id) : false)
        }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      result = filteredLocal;
    } else {
      // Keep local notifications array synced with current read states
      const list = getLocalData<AppNotification[]>('notifications', []);
      const updatedList = list.map(l => {
        if (l.id && readIdsSet.has(l.id)) {
          return { ...l, isRead: true };
        }
        return l;
      });
      setLocalData('notifications', updatedList);
    }

    return result;
  },

  // Mark single notification as read
  async markAsRead(id: string): Promise<void> {
    if (!id) return;
    const nowIso = new Date().toISOString();

    // 1. Record in local persistent read set
    addReadIds([id]);

    // 2. Update local storage notifications list
    const list = getLocalData<AppNotification[]>('notifications', []);
    const idx = list.findIndex(n => n.id === id);
    if (idx >= 0) {
      list[idx].isRead = true;
      list[idx].readAt = nowIso;
      setLocalData('notifications', list);
      syncService.queueChange('notifications', 'upsert', list[idx]);
    } else {
      const stub: AppNotification = {
        id,
        businessId: '',
        userId: '',
        userRole: 'worker',
        type: 'Communication',
        title: '',
        message: '',
        isRead: true,
        readAt: nowIso,
        createdAt: nowIso
      };
      setLocalData('notifications', [stub, ...list]);
    }

    // 3. Update Supabase if connected
    if (supabase) {
      try {
        const { error } = await supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('id', id);
        if (error) {
          console.warn('[notificationService] Supabase markAsRead update error:', error);
        }
      } catch (err) {
        console.warn('[notificationService] Supabase markAsRead failed:', err);
      }
    }

    // 4. Trigger listeners immediately for badge & unread count recalculations
    this.notifyListeners();
  },

  // Mark all as read for user
  async markAllAsRead(userId: string, role: 'owner' | 'worker', businessCode: string): Promise<void> {
    if (!businessCode) return;
    const nowIso = new Date().toISOString();
    const cleanUserId = (userId || '').replace(/["'()]/g, '');
    const cleanBiz = businessCode.trim();

    // 1. Filter matching notifications and update local state
    const list = getLocalData<AppNotification[]>('notifications', []);
    const readIdsToMark: string[] = [];

    const updated = list.map(n => {
      const bizMatch = !n.businessId || n.businessId.toUpperCase() === cleanBiz.toUpperCase();
      const roleMatch = role === 'owner' ? (n.userRole === 'owner' || !n.userRole) : (n.userRole === 'worker' || !n.userRole);
      const userMatch = n.userId === userId || n.userId === 'all' || n.userId === cleanUserId;

      if (bizMatch && roleMatch && userMatch) {
        if (n.id) readIdsToMark.push(n.id);
        const item = { ...n, isRead: true, readAt: nowIso };
        syncService.queueChange('notifications', 'upsert', item);
        return item;
      }
      return n;
    });

    setLocalData('notifications', updated);

    if (readIdsToMark.length > 0) {
      addReadIds(readIdsToMark);
    }

    // 2. Update Supabase database
    if (supabase) {
      try {
        let query = supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('business_id', cleanBiz);

        if (role === 'worker') {
          query = query.or(`user_id.eq.${cleanUserId},user_id.eq.all`);
        } else {
          query = query.or(`user_id.eq.${cleanUserId},user_id.eq.all,user_role.eq.owner`);
        }

        const { error } = await query;
        if (error) {
          console.warn('[notificationService] Supabase markAllAsRead error:', error);
        }
      } catch (err) {
        console.warn('[notificationService] Supabase markAllAsRead failed:', err);
      }
    }

    // 3. Trigger listeners immediately for badge & unread count recalculations
    this.notifyListeners();
  },

  // Get today's live activities (for dashboard display)
  async getLiveActivities(businessCode: string, dateStr?: string): Promise<LiveActivity[]> {
    const today = dateStr || getLocalTimeAndDate().dateStr;
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('live_activities')
          .select('*')
          .eq('business_id', businessCode)
          .eq('date', today)
          .order('created_at', { ascending: false });
        
        if (error) throw error;
        if (data) {
          return data.map((d: any) => ({
            id: d.id,
            businessId: d.business_id,
            workerId: d.worker_id,
            workerName: d.worker_name,
            type: d.type,
            activity: d.activity,
            time: d.time,
            date: d.date,
            duration: d.duration
          }));
        }
      } catch (err) {
        console.warn('Supabase live activities query failed, falling back to offline mode:', err);
      }
    }

    // LocalStorage fallback
    const list = getLocalData<LiveActivity[]>('live_activities', []);
    const filtered = list.filter(a => a.businessId === businessCode && a.date === today);
    
    // De-duplicate items by id to prevent duplicate entries
    const seenIds = new Set<string>();
    const unique: LiveActivity[] = [];
    for (const item of filtered) {
      if (item.id) {
        if (!seenIds.has(item.id)) {
          seenIds.add(item.id);
          unique.push(item);
        }
      } else {
        unique.push(item);
      }
    }
    return unique;
  },

  // Centralized event trigger! Creates notification and live activity
  async triggerEvent(event: {
    businessCode: string;
    workerId: string;
    workerName: string;
    type: 'PunchIn' | 'PunchOut' | 'AutoCheckOut' | 'CorrectionRequest' | 'CorrectionApproved' | 'CorrectionRejected' | 'LeaveRequest' | 'LeaveApproved' | 'LeaveRejected' | 'WorkerAdded' | 'WorkerDeactivated' | 'SalaryPaid' | 'WageGenerated' | 'WagePaid';
    title: string;
    message: string;
    referenceId?: string;
    duration?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
    reason?: string;
    managerName?: string;
    managerNotes?: string;
  }): Promise<void> {
    const { dateStr, timeStr, createdAt } = getLocalTimeAndDate();
    const idSuffix = Math.random().toString(36).substr(2, 9);
    
    // Determine target roles/users to notify
    const notificationsToCreate: Omit<AppNotification, 'id' | 'createdAt' | 'isRead'>[] = [];

    // 1. Determine who gets notified:
    // OWNER gets notified for almost everything
    const notifyOwnerTypes = [
      'PunchIn', 'PunchOut', 'AutoCheckOut', 'CorrectionRequest', 'CorrectionApproved', 'CorrectionRejected',
      'LeaveRequest', 'LeaveApproved', 'LeaveRejected', 'WorkerAdded', 'WorkerDeactivated',
      'WageGenerated', 'WagePaid'
    ];
    if (notifyOwnerTypes.includes(event.type)) {
      let ownerTitle = event.title;
      let ownerMessage = event.message;

      switch (event.type) {
        case 'PunchIn':
          ownerTitle = `🟢 ${event.workerName}`;
          ownerMessage = `Punched In`;
          break;
        case 'PunchOut':
          ownerTitle = `🔵 ${event.workerName}`;
          ownerMessage = `Punched Out\nWorked ${event.duration || '—'}`;
          break;
        case 'AutoCheckOut':
          ownerTitle = `⚠️ Auto Checkout - ${event.workerName}`;
          ownerMessage = `Auto checked out after exceeding max shift duration (${event.duration || '14 hours'})`;
          break;
        case 'LeaveRequest':
          ownerTitle = `🟡 ${event.workerName}`;
          ownerMessage = `Requested Leave\n${formatDateString(event.startDate) || extractDate(event.message) || 'Today'}`;
          break;
        case 'CorrectionRequest':
          ownerTitle = `🟠 ${event.workerName}`;
          ownerMessage = `Requested Attendance Correction\n${formatDateString(event.date) || extractDate(event.message) || 'Today'}`;
          break;
        case 'LeaveApproved':
          ownerTitle = `✅ Leave Approved - ${event.workerName}`;
          ownerMessage = `Leave request for ${event.workerName} approved by ${event.managerName || 'the manager'}.`;
          break;
        case 'LeaveRejected':
          ownerTitle = `❌ Leave Rejected - ${event.workerName}`;
          ownerMessage = `Leave request for ${event.workerName} rejected by ${event.managerName || 'the manager'}.${event.managerNotes ? `\nReason: ${event.managerNotes}` : ''}`;
          break;
        case 'CorrectionApproved':
          ownerTitle = `✅ Correction Approved - ${event.workerName}`;
          ownerMessage = `Attendance correction request for ${event.workerName} approved by ${event.managerName || 'the manager'}.`;
          break;
        case 'CorrectionRejected':
          ownerTitle = `❌ Correction Rejected - ${event.workerName}`;
          ownerMessage = `Attendance correction request for ${event.workerName} rejected. Reason: ${event.managerNotes || 'Punch-out already exists.'}`;
          break;
        case 'WorkerAdded':
          ownerTitle = `🟢 ${event.workerName}`;
          ownerMessage = `Employee Added • Active`;
          break;
        case 'WorkerDeactivated':
          ownerTitle = `🔴 ${event.workerName}`;
          ownerMessage = `Employee Removed (Archived)`;
          break;
        case 'WageGenerated':
          ownerTitle = `💰 Wages Generated`;
          ownerMessage = event.message;
          break;
        case 'WagePaid':
          ownerTitle = `💸 Wage Payment Recorded`;
          ownerMessage = event.message;
          break;
      }

      notificationsToCreate.push({
        businessId: event.businessCode,
        userId: 'all', // Target all owners/admins
        userRole: 'owner',
        type: event.type,
        title: ownerTitle,
        message: ownerMessage,
        referenceId: event.referenceId
      });
    }

    // WORKER gets notified for corrections, leaves, salary, welcome message, wages, auto checkout
    const notifyWorkerTypes = [
      'AutoCheckOut', 'CorrectionApproved', 'CorrectionRejected', 'LeaveApproved', 'LeaveRejected', 'SalaryPaid', 'WorkerAdded',
      'WageGenerated', 'WagePaid'
    ];
    if (notifyWorkerTypes.includes(event.type) && event.workerId) {
      let workerTitle = event.title;
      let workerMessage = event.message;

      switch (event.type) {
        case 'AutoCheckOut':
          workerTitle = `⚠️ Auto Checked Out`;
          workerMessage = `Hi ${event.workerName}, you were automatically checked out after exceeding the maximum shift duration of ${event.duration || '14 hours'}.`;
          break;
        case 'LeaveApproved':
          workerTitle = `✅ Your Leave Request has been Approved`;
          workerMessage = `Hi ${event.workerName}, your requested leave (${formatDateString(event.startDate) || 'Approved'}) has been approved by ${event.managerName || 'the manager'}.`;
          break;
        case 'LeaveRejected':
          workerTitle = `❌ Your Leave Request has been Rejected`;
          workerMessage = `Hi ${event.workerName}, your requested leave (${formatDateString(event.startDate) || 'Rejected'}) has been rejected by ${event.managerName || 'the manager'}.${event.managerNotes ? `\nReason: ${event.managerNotes}` : ''}`;
          break;
        case 'CorrectionApproved':
          workerTitle = `✅ Your Attendance Correction has been Approved`;
          workerMessage = `Hi ${event.workerName}, your attendance correction for date ${formatDateString(event.date) || 'Approved'} has been approved.${event.managerNotes ? `\nNotes: ${event.managerNotes}` : ''}`;
          break;
        case 'CorrectionRejected':
          workerTitle = `❌ Your Attendance Correction has been Rejected`;
          workerMessage = `Hi ${event.workerName}, your attendance correction for date ${formatDateString(event.date) || 'Rejected'} has been rejected. Reason: ${event.managerNotes || 'Punch-out already exists.'}`;
          break;
        case 'WorkerAdded':
          workerTitle = `Welcome to Business & Wages!`;
          workerMessage = `Hi ${event.workerName}, you have been added to the company dashboard. Welcome aboard!`;
          break;
        case 'SalaryPaid':
          workerTitle = `💸 Payment Processed`;
          workerMessage = `Hi ${event.workerName}, your payment/wage of ${event.duration || '—'} has been processed.`;
          break;
        case 'WageGenerated':
          workerTitle = `💰 Wages Generated`;
          workerMessage = `Hi ${event.workerName}, your wages for this period have been generated. Net payable: ${event.message}`;
          break;
        case 'WagePaid':
          workerTitle = `💸 Wage Payment Recorded`;
          workerMessage = `Hi ${event.workerName}, your payment has been successfully recorded.`;
          break;
      }

      notificationsToCreate.push({
        businessId: event.businessCode,
        userId: event.workerId,
        userRole: 'worker',
        type: event.type,
        title: workerTitle,
        message: workerMessage,
        referenceId: event.referenceId
      });
    }

    // Prepare Live Activity formatted texts
    const actActivity = event.type === 'PunchIn' ? 'Punched In' :
                       event.type === 'PunchOut' ? 'Punched Out' :
                       event.type === 'AutoCheckOut' ? 'Auto Checked Out' :
                       event.type === 'CorrectionRequest' ? 'Requested Attendance Correction' :
                       event.type === 'CorrectionApproved' ? 'Correction Approved' :
                       event.type === 'CorrectionRejected' ? 'Correction Rejected' :
                       event.type === 'LeaveRequest' ? 'Requested Leave' :
                       event.type === 'LeaveApproved' ? 'Leave Approved' :
                       event.type === 'LeaveRejected' ? 'Leave Rejected' :
                       event.type === 'WorkerAdded' ? 'Employee Added' :
                       event.type === 'WorkerDeactivated' ? 'Employee Removed' :
                       event.type === 'WageGenerated' ? 'Generated Wages' :
                       event.type === 'WagePaid' ? 'Recorded Wage Payment' : 'Payment Recorded';

    let actDuration = event.duration;
    if (event.type === 'PunchOut') {
      actDuration = event.duration ? `Worked ${event.duration}` : undefined;
    } else if (event.type === 'AutoCheckOut') {
      actDuration = event.duration ? `Auto Checked Out (${event.duration})` : 'Max Shift Exceeded';
    } else if (event.type === 'LeaveRequest' || event.type === 'LeaveApproved' || event.type === 'LeaveRejected') {
      actDuration = formatDateString(event.startDate) || extractDate(event.message);
    } else if (event.type === 'CorrectionRequest' || event.type === 'CorrectionApproved' || event.type === 'CorrectionRejected') {
      actDuration = formatDateString(event.date) || extractDate(event.message);
    } else if (event.type === 'WorkerAdded') {
      actDuration = 'Active';
    } else if (event.type === 'WorkerDeactivated') {
      actDuration = 'Removed';
    } else if (event.type === 'WageGenerated') {
      actDuration = 'Period snapshot created';
    } else if (event.type === 'WagePaid') {
      actDuration = 'Cleared';
    }

    // Update local notifications
    let localNotifs = getLocalData<AppNotification[]>('notifications', []);
    
    // Add new notifications
    notificationsToCreate.forEach((notif, idx) => {
      const newNotif: AppNotification = {
        id: `notif-${Date.now()}-${idx}-${idSuffix}`,
        createdAt,
        isRead: false,
        businessId: notif.businessId,
        userId: notif.userId,
        userRole: notif.userRole as any,
        type: notif.type as any,
        title: notif.title,
        message: notif.message,
        referenceId: notif.referenceId
      };
      localNotifs.unshift(newNotif);
      syncService.queueChange('notifications', 'upsert', newNotif);
    });

    if (supabase && notificationsToCreate.length > 0) {
      try {
        const dbRows = notificationsToCreate.map((notif, idx) => ({
          id: `notif-${Date.now()}-${idx}-${idSuffix}`,
          business_id: notif.businessId,
          user_id: notif.userId,
          user_role: notif.userRole,
          type: notif.type,
          title: notif.title,
          message: notif.message,
          reference_id: notif.referenceId,
          is_read: false,
          created_at: new Date().toISOString()
        }));
        const { error } = await supabase.from('notifications').insert(dbRows);
        if (error) {
          console.error('[notificationService] TriggerEvent insert error:', error);
        }
      } catch (err) {
        console.warn('Supabase triggerEvent notifications insert failed:', err);
      }
    }

    // Retain up to 100 recent notifications in local storage
    if (localNotifs.length > 100) {
      localNotifs = localNotifs.slice(0, 100);
    }
    setLocalData('notifications', localNotifs);

    // Update local activities
    const localActivities = getLocalData<LiveActivity[]>('live_activities', []);
    const newActivity: LiveActivity = {
      id: `act-${Date.now()}-${idSuffix}`,
      businessId: event.businessCode,
      workerId: event.workerId,
      workerName: event.workerName,
      type: event.type,
      activity: actActivity,
      time: timeStr,
      date: dateStr,
      duration: actDuration
    };
    localActivities.unshift(newActivity);
    syncService.queueChange('live_activities', 'upsert', newActivity);
    
    // Limit to latest 50 for today's activity
    if (localActivities.length > 50) {
      localActivities.pop();
    }
    setLocalData('live_activities', localActivities);

    this.notifyListeners();
  },

  // Direct Communication: Send Notification to an Individual Worker
  async sendNotificationToWorker(params: {
    businessCode: string;
    workerId: string;
    workerName: string;
    title: string;
    message: string;
    createdBy?: string;
  }): Promise<void> {
    const { dateStr, timeStr, createdAt } = getLocalTimeAndDate();
    const idSuffix = Math.random().toString(36).substr(2, 9);
    const notifId = `notif-${Date.now()}-${idSuffix}`;

    const metadata = {
      recipientType: 'individual',
      recipientName: params.workerName,
      workerId: params.workerId,
      createdBy: params.createdBy || 'Business Owner'
    };
    const referenceId = JSON.stringify(metadata);

    const newNotif: AppNotification = {
      id: notifId,
      businessId: params.businessCode,
      userId: params.workerId,
      userRole: 'worker',
      type: 'Communication',
      title: params.title,
      message: params.message,
      referenceId,
      isRead: false,
      createdAt,
      recipientType: 'individual',
      recipientName: params.workerName,
      createdBy: params.createdBy || 'Business Owner'
    };

    if (supabase) {
      const { error } = await supabase.from('notifications').insert([{
        id: notifId,
        business_id: params.businessCode,
        user_id: params.workerId,
        user_role: 'worker',
        type: 'Communication',
        title: params.title,
        message: params.message,
        reference_id: referenceId,
        is_read: false,
        created_at: new Date().toISOString()
      }]);

      if (error) {
        console.error('[notificationService] Notification insert error:', error);
        throw error;
      }
    }

    // Update local notifications
    let localNotifs = getLocalData<AppNotification[]>('notifications', []);
    localNotifs.unshift(newNotif);
    setLocalData('notifications', localNotifs);
    syncService.queueChange('notifications', 'upsert', newNotif);

    // Log live activity
    const localActivities = getLocalData<LiveActivity[]>('live_activities', []);
    const newActivity: LiveActivity = {
      id: `act-${Date.now()}-${idSuffix}`,
      businessId: params.businessCode,
      workerId: params.workerId,
      workerName: params.workerName,
      type: 'NotificationSent',
      activity: `Notification Sent: "${params.title}"`,
      time: timeStr,
      date: dateStr,
      duration: 'Delivered'
    };
    localActivities.unshift(newActivity);
    setLocalData('live_activities', localActivities);
    syncService.queueChange('live_activities', 'upsert', newActivity);

    this.notifyListeners();
  },

  // Direct Communication: Send Broadcast Notification to All Active Employees
  async sendBroadcastNotification(params: {
    businessCode: string;
    activeWorkers: { id: string; fullName: string }[];
    title: string;
    message: string;
    createdBy?: string;
  }): Promise<void> {
    const { dateStr, timeStr, createdAt } = getLocalTimeAndDate();
    let targetWorkers = params.activeWorkers;

    // Authoritatively ensure workers belong to current business
    if (!targetWorkers || targetWorkers.length === 0) {
      if (supabase) {
        const { data: dbWorkers } = await supabase
          .from('workers')
          .select('id, full_name, status')
          .eq('business_code', params.businessCode);
        if (dbWorkers && dbWorkers.length > 0) {
          targetWorkers = dbWorkers
            .filter((w: any) => w.status !== 'Archived' && w.status !== 'Deactivated' && w.status !== 'Suspended')
            .map((w: any) => ({ id: w.id, fullName: w.full_name }));
        }
      }
    }

    if (!targetWorkers || targetWorkers.length === 0) {
      throw new Error('No employees found for this business.');
    }

    const broadcastId = `bcast-${Date.now()}`;
    const dbInserts: any[] = [];
    let localNotifs = getLocalData<AppNotification[]>('notifications', []);

    for (const worker of targetWorkers) {
      const idSuffix = Math.random().toString(36).substr(2, 9);
      const notifId = `notif-bcast-${Date.now()}-${worker.id}-${idSuffix}`;

      const metadata = {
        recipientType: 'broadcast',
        recipientName: worker.fullName,
        workerId: worker.id,
        broadcastId,
        createdBy: params.createdBy || 'Business Owner'
      };
      const referenceId = JSON.stringify(metadata);

      const newNotif: AppNotification = {
        id: notifId,
        businessId: params.businessCode,
        userId: worker.id,
        userRole: 'worker',
        type: 'Communication',
        title: params.title,
        message: params.message,
        referenceId,
        isRead: false,
        createdAt,
        recipientType: 'broadcast',
        recipientName: worker.fullName,
        createdBy: params.createdBy || 'Business Owner'
      };

      localNotifs.unshift(newNotif);
      syncService.queueChange('notifications', 'upsert', newNotif);

      dbInserts.push({
        id: notifId,
        business_id: params.businessCode,
        user_id: worker.id,
        user_role: 'worker',
        type: 'Communication',
        title: params.title,
        message: params.message,
        reference_id: referenceId,
        is_read: false,
        created_at: new Date().toISOString()
      });
    }

    setLocalData('notifications', localNotifs);

    if (supabase && dbInserts.length > 0) {
      const { error } = await supabase.from('notifications').insert(dbInserts);
      if (error) {
        console.error('[notificationService] Broadcast insert error:', error);
        throw error;
      }
    }

    // Log live activity for broadcast
    const localActivities = getLocalData<LiveActivity[]>('live_activities', []);
    const newActivity: LiveActivity = {
      id: `act-${Date.now()}-bcast`,
      businessId: params.businessCode,
      workerId: 'all',
      workerName: 'All Active Employees',
      type: 'NotificationSent',
      activity: `Broadcast Announcement Sent: "${params.title}"`,
      time: timeStr,
      date: dateStr,
      duration: `${targetWorkers.length} Recipients`
    };
    localActivities.unshift(newActivity);
    setLocalData('live_activities', localActivities);
    syncService.queueChange('live_activities', 'upsert', newActivity);

    this.notifyListeners();
  },

  // Get Notification History for Owner
  async getNotificationHistory(businessCode: string): Promise<AppNotification[]> {
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('notifications')
          .select('*')
          .eq('business_id', businessCode)
          .order('created_at', { ascending: false });

        if (error) throw error;
        if (data && data.length > 0) {
          // Format raw rows with metadata parsing
          const parsedRows: AppNotification[] = data.map((d: any) => {
            let meta: any = null;
            if (d.reference_id && typeof d.reference_id === 'string' && d.reference_id.startsWith('{')) {
              try {
                meta = JSON.parse(d.reference_id);
              } catch (e) {
                // ignore
              }
            }

            const isBroadcast = meta?.recipientType === 'broadcast' || d.recipient_type === 'broadcast' || d.user_id === 'all';
            return {
              id: d.id,
              businessId: d.business_id,
              userId: meta?.workerId || d.worker_id || d.user_id,
              userRole: d.user_role || 'worker',
              type: d.notification_type || d.type || 'Communication',
              title: d.title,
              message: d.message,
              referenceId: d.reference_id,
              isRead: d.is_read || false,
              createdAt: d.created_at,
              recipientType: isBroadcast ? 'broadcast' : 'individual',
              recipientName: meta?.recipientName || d.recipient_name,
              createdBy: meta?.createdBy || d.created_by || 'Business Owner',
              readAt: d.read_at
            };
          });

          // Consolidate broadcast notifications sent at the same time into single entries for history display
          const historyItems: AppNotification[] = [];
          const seenBroadcasts = new Map<string, { item: AppNotification; count: number; readCount: number }>();

          for (const item of parsedRows) {
            let meta: any = null;
            if (item.referenceId && item.referenceId.startsWith('{')) {
              try { meta = JSON.parse(item.referenceId); } catch (e) {}
            }

            if (item.recipientType === 'broadcast') {
              const bKey = meta?.broadcastId || `${item.title}__${item.message}__${item.createdAt.slice(0, 16)}`;
              const existing = seenBroadcasts.get(bKey);
              if (!existing) {
                const bcastItem: AppNotification = {
                  ...item,
                  userId: 'all',
                  recipientName: 'All Employees',
                  recipientType: 'broadcast'
                };
                seenBroadcasts.set(bKey, { item: bcastItem, count: 1, readCount: item.isRead ? 1 : 0 });
                historyItems.push(bcastItem);
              } else {
                existing.count += 1;
                if (item.isRead) existing.readCount += 1;
                existing.item.recipientName = `All Employees (${existing.count} recipients)`;
              }
            } else {
              historyItems.push(item);
            }
          }

          return historyItems;
        }
      } catch (err) {
        console.warn('Supabase notification history failed, falling back to local:', err);
      }
    }

    const list = getLocalData<AppNotification[]>('notifications', []);
    return list.filter(n => n.businessId === businessCode);
  },

  // Fetch unread notifications count
  async getUnreadCount(userId: string, role: 'owner' | 'worker', businessCode: string): Promise<number> {
    const notifications = await this.getNotifications(userId, role, businessCode);
    return notifications.filter(n => !n.isRead).length;
  },

  // Delete single notification
  async deleteNotification(id: string): Promise<void> {
    if (supabase) {
      try {
        await supabase
          .from('notifications')
          .delete()
          .eq('id', id);
      } catch (err) {
        console.warn('Supabase deleteNotification failed:', err);
      }
    }
    const list = getLocalData<AppNotification[]>('notifications', []);
    const filtered = list.filter(n => n.id !== id);
    setLocalData('notifications', filtered);
    syncService.queueChange('notifications', 'delete', { id } as any);

    this.notifyListeners();
  }
};
