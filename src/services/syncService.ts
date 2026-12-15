import { supabase, isSupabaseConfigured, getLocalData, setLocalData, CONFIG } from './supabaseClient';
import { Business, Worker, Attendance, CorrectionRequest, LeaveRequest, Payment, AppNotification, LiveActivity, WageSettings, WageSnapshot } from '../types';

export interface SyncStatus {
  connected: boolean;
  pendingUploads: number;
  lastSync: string;
  errors: string[];
}

export interface PendingSyncItem {
  id: string;
  table: 'businesses' | 'workers' | 'attendance' | 'corrections' | 'leave_requests' | 'notifications' | 'live_activities' | 'payments' | 'wage_settings' | 'wage_snapshots' | 'feedback';
  action: 'insert' | 'update' | 'upsert' | 'delete';
  data: any;
  timestamp: number;
}

class SyncService {
  private isOnline: boolean = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private syncInProgress: boolean = false;
  private listeners: ((status: SyncStatus) => void)[] = [];
  private errors: string[] = [];
  private isInitialized: boolean = false;

  constructor() {
    // Left empty for Node-safe imports. Call initialize() in client-side entry point.
  }

  initialize() {
    if (this.isInitialized) return;
    if (typeof window === 'undefined') return;

    if (CONFIG.CLOUD_ONLY_MODE && isSupabaseConfigured) {
      console.log('[SyncService] CLOUD_ONLY_MODE is enabled. Background sync and offline queues are disabled.');
      this.isInitialized = true;
      return;
    }

    this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;

    window.addEventListener('online', () => {
      this.isOnline = true;
      this.notifyListeners();
      this.syncAllPending();
    });

    window.addEventListener('offline', () => {
      this.isOnline = false;
      this.notifyListeners();
    });

    // Start background sync interval (every 60 seconds)
    setInterval(() => {
      if (this.isOnline && isSupabaseConfigured) {
        this.syncAllPending();
      }
    }, 60000);

    this.isInitialized = true;
    console.log('[SyncService] Background sync service initialized successfully.');
  }

  // Add listener for sync status changes
  subscribe(listener: (status: SyncStatus) => void) {
    this.listeners.push(listener);
    listener(this.getSyncStatus());
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notifyListeners() {
    const status = this.getSyncStatus();
    this.listeners.forEach(listener => listener(status));
  }

  // Get current sync status
  getSyncStatus(): SyncStatus {
    const queue = getLocalData<PendingSyncItem[]>('pending_sync_queue', []);
    const lastSync = localStorage.getItem('bw_wages_last_sync') || 'Never';
    return {
      connected: this.isOnline && isSupabaseConfigured,
      pendingUploads: queue.length,
      lastSync,
      errors: this.errors
    };
  }

  // Clear errors log
  clearErrors() {
    this.errors = [];
    this.notifyListeners();
  }

  // Queue a change to be synchronized
  queueChange(
    table: PendingSyncItem['table'],
    action: PendingSyncItem['action'],
    data: any
  ) {
    if (CONFIG.CLOUD_ONLY_MODE && isSupabaseConfigured) {
      console.log(`[SyncService] CLOUD_ONLY_MODE is active. Skipping offline queueing of change for table ${table}.`);
      return;
    }
    const queue = getLocalData<PendingSyncItem[]>('pending_sync_queue', []);
    
    // De-duplicate: if we already have an insert or update for this specific record in the queue, we can merge/replace it
    const recordId = data.id || data.code;
    const existingIdx = queue.findIndex(
      item => item.table === table && (item.data.id === recordId || item.data.code === recordId)
    );

    const newItem: PendingSyncItem = {
      id: `sync-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      table,
      action,
      data,
      timestamp: Date.now()
    };

    if (existingIdx >= 0) {
      if (action === 'delete') {
        queue[existingIdx] = newItem;
      } else {
        // Merge updates
        queue[existingIdx] = {
          ...queue[existingIdx],
          action: queue[existingIdx].action === 'insert' ? 'insert' : 'update',
          data: { ...queue[existingIdx].data, ...data }
        };
      }
    } else {
      queue.push(newItem);
    }

    setLocalData('pending_sync_queue', queue);
    this.notifyListeners();

    // Try synchronizing immediately in the background
    if (this.isOnline && isSupabaseConfigured) {
      this.syncAllPending();
    }
  }

  // Synchronize all pending uploads in sequence
  async syncAllPending(): Promise<boolean> {
    if (CONFIG.CLOUD_ONLY_MODE && isSupabaseConfigured) {
      return false;
    }
    if (this.syncInProgress) return false;
    if (!this.isOnline || !isSupabaseConfigured || !supabase) return false;

    this.syncInProgress = true;
    let queue = getLocalData<PendingSyncItem[]>('pending_sync_queue', []);
    const successfulIds: string[] = [];

    for (const item of queue) {
      try {
        let success = false;
        switch (item.table) {
          case 'businesses':
            success = await this.syncBusiness(item);
            break;
          case 'workers':
            success = await this.syncWorker(item);
            break;
          case 'attendance':
            success = await this.syncAttendance(item);
            break;
          case 'corrections':
            success = await this.syncCorrection(item);
            break;
          case 'leave_requests':
            success = await this.syncLeaveRequest(item);
            break;
          case 'notifications':
            success = await this.syncNotification(item);
            break;
          case 'live_activities':
            success = await this.syncLiveActivity(item);
            break;
          case 'payments':
            success = await this.syncPayment(item);
            break;
          case 'wage_settings':
            success = await this.syncWageSettings(item);
            break;
          case 'wage_snapshots':
            success = await this.syncWageSnapshot(item);
            break;
          case 'feedback':
            success = await this.syncFeedback(item);
            break;
        }

        if (success) {
          successfulIds.push(item.id);
        }
      } catch (err: any) {
        console.error(`Sync failed for table ${item.table}, id ${item.id}:`, err);
        const errMsg = err.message || 'Unknown network/sync error';
        if (!this.errors.includes(errMsg)) {
          this.errors.push(errMsg);
        }
      }
    }

    // Filter out successful items
    if (successfulIds.length > 0) {
      queue = getLocalData<PendingSyncItem[]>('pending_sync_queue', []);
      const remaining = queue.filter(item => !successfulIds.includes(item.id));
      setLocalData('pending_sync_queue', remaining);
      localStorage.setItem('bw_wages_last_sync', new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }) + ' ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    }

    this.syncInProgress = false;
    this.notifyListeners();
    return true;
  }

  // --- Specific sync executors ---

  private async syncBusiness(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const b = item.data;
    const { data: sessionData } = await supabase.auth.getSession();
    const sessionUserId = sessionData?.session?.user?.id;
    const sessionEmail = sessionData?.session?.user?.email?.toLowerCase().trim();
    const authUserId = b.authUserId || sessionUserId;
    if (!authUserId) {
      throw new Error('Cannot sync business without an authenticated user session.');
    }

    const dbData: Record<string, any> = {
      id: b.id || authUserId,
      auth_user_id: authUserId,
      code: b.code,
      name: b.name,
      type: b.type,
      email: (b.email || sessionEmail || '').toLowerCase().trim(),
      mobile: b.mobile,
      address: b.address,
      city: b.city,
      state: b.state,
      country: b.country,
      postal_code: b.postalCode,
      default_payment_type: b.defaultPaymentType,
      owner_name: b.ownerName,
      owner_email: (sessionEmail || b.ownerEmail || b.email || '').toLowerCase().trim(),
      logo_url: b.logoUrl,
      status: b.status,
      pin: b.pin,
      timezone: b.timezone,
      created_at: b.createdAt
    };

    const { error } = await supabase.from('businesses').upsert([dbData], { onConflict: 'code' });
    if (error) throw error;
    return true;
  }

  private async syncWorker(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const w = item.data;
    const dbData = {
      id: w.id,
      business_code: w.businessCode,
      full_name: w.fullName,
      mobile_number: w.mobileNumber,
      email_address: w.emailAddress,
      payment_type: w.paymentType,
      salary_amount: w.salaryAmount,
      joining_date: w.joiningDate,
      status: w.status,
      avatar_url: w.avatarUrl,
      temporary_pin: w.temporaryPin,
      pin_status: w.pinStatus,
      pin: w.pin,
      invitation_token: w.invitationToken,
      invitation_status: w.invitationStatus,
      last_login_at: w.lastLoginAt,
      created_at: w.createdAt,
      must_change_password: w.mustChangePassword,
      profile_completed: w.profileCompleted,
      dob: w.dob,
      city: w.city,
      state: w.state,
      postal_code: w.postalCode,
      profile_photo: w.profilePhoto,
      designation: w.designation,
      department: w.department
    };

    const { error } = await supabase.from('workers').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncAttendance(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const a = item.data;
    const dbData = {
      id: a.id,
      worker_id: a.workerId,
      date: a.date,
      check_in: a.checkIn,
      check_out: a.checkOut,
      status: a.status,
      total_duration: a.totalDuration,
      ot_hours: a.otHours,
      manager_notes: a.managerNotes
    };

    const { error } = await supabase.from('attendance').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncCorrection(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const c = item.data;
    const dbData = {
      id: c.id,
      worker_id: c.workerId,
      worker_name: c.workerName,
      date: c.date,
      current_check_in: c.currentCheckIn,
      current_check_out: c.currentCheckOut,
      requested_check_in: c.requestedCheckIn,
      requested_check_out: c.requestedCheckOut,
      reason: c.reason,
      status: c.status,
      created_at: c.createdAt,
      attendance_id: c.attendanceId,
      processed_by: c.processedBy,
      processed_at: c.processedAt,
      manager_notes: c.managerNotes
    };

    const { error } = await supabase.from('corrections').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncLeaveRequest(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const l = item.data;
    const dbData = {
      id: l.id,
      worker_id: l.workerId,
      worker_name: l.workerName,
      start_date: l.startDate,
      end_date: l.endDate,
      type: l.type,
      reason: l.reason,
      status: l.status,
      created_at: l.createdAt
    };

    const { error } = await supabase.from('leave_requests').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncNotification(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const n = item.data;
    const dbData = {
      id: n.id,
      business_id: n.businessId,
      user_id: n.userId,
      user_role: n.userRole,
      type: n.type,
      title: n.title,
      message: n.message,
      reference_id: n.referenceId,
      is_read: n.isRead,
      created_at: n.createdAt
    };

    const { error } = await supabase.from('notifications').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncLiveActivity(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const la = item.data;
    const dbData = {
      id: la.id,
      business_id: la.businessId,
      worker_id: la.workerId,
      worker_name: la.workerName,
      type: la.type,
      activity: la.activity,
      time: la.time,
      date: la.date,
      duration: la.duration
    };

    const { error } = await supabase.from('live_activities').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncPayment(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const p = item.data;
    const dbData = {
      id: p.id,
      worker_id: p.workerId,
      period_name: p.periodName,
      period_range: p.periodRange,
      pay_date: p.payDate,
      net_pay: p.netPay,
      base_salary: p.baseSalary,
      bonus: p.bonus,
      advances: p.advances,
      deductions: p.deductions,
      status: p.status
    };

    const { error } = await supabase.from('payments').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncWageSettings(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const { businessCode, settings } = item.data;
    const dbData = {
      id: businessCode.toUpperCase(),
      business_code: businessCode.toUpperCase(),
      approved_leave_paid: settings.approvedLeavePaid,
      weekly_off_days: settings.weeklyOffDays,
      currency: settings.currency,
      default_payment_type: settings.defaultPaymentType,
      date_format: settings.dateFormat,
      timezone: settings.timezone,
      notification_preferences: settings.notificationPreferences,
      future_payroll_rules: settings.futurePayrollRules,
      future_tax_rules: settings.futureTaxRules,
      future_regional_preferences: settings.futureRegionalPreferences
    };

    const { error } = await supabase.from('wage_settings').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncWageSnapshot(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const s = item.data;
    const dbData = {
      id: s.id,
      business_code: s.businessCode.toUpperCase(),
      month: s.month,
      status: s.status,
      approved_leave_paid: s.approvedLeavePaid,
      weekly_off_days: s.weeklyOffDays,
      created_at: s.createdAt,
      updated_at: s.updatedAt,
      employee_wages: s.employeeWages
    };

    const { error } = await supabase.from('wage_snapshots').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  private async syncFeedback(item: PendingSyncItem): Promise<boolean> {
    if (!supabase) return false;
    const f = item.data;
    const dbData = {
      id: f.id,
      type: f.type,
      subject: f.subject,
      message: f.message,
      business_code: f.businessCode,
      user_id: f.userId,
      user_name: f.userName,
      created_at: f.createdAt || new Date().toISOString()
    };

    const { error } = await supabase.from('feedback').upsert([dbData]);
    if (error) throw error;
    return true;
  }

  // --- Download & Cloud Merge Engine ---

  async downloadAndMerge(businessCode: string, workerId?: string, role?: 'admin' | 'worker'): Promise<void> {
    if (CONFIG.CLOUD_ONLY_MODE && isSupabaseConfigured) {
      return;
    }
    if (!this.isOnline || !isSupabaseConfigured || !supabase) return;

    try {
      // 1. Download businesses
      const { data: dbBiz, error: errBiz } = await supabase
        .from('businesses')
        .select('*')
        .eq('code', businessCode.toUpperCase().trim());
      
      if (!errBiz && dbBiz) {
        const localBiz = getLocalData<Business[]>('businesses', []);
        dbBiz.forEach(b => {
          const bizObj: Business = {
            id: b.id,
            code: b.code,
            name: b.name,
            type: b.type,
            email: b.email,
            mobile: b.mobile,
            address: b.address,
            city: b.city,
            state: b.state,
            country: b.country,
            postalCode: b.postal_code,
            defaultPaymentType: b.default_payment_type,
            ownerName: b.owner_name,
            ownerEmail: b.owner_email,
            logoUrl: b.logo_url,
            status: b.status,
            createdAt: b.created_at,
            pin: b.pin,
            timezone: b.timezone
          };
          const idx = localBiz.findIndex(l => l.code.toUpperCase() === b.code.toUpperCase());
          if (idx >= 0) {
            localBiz[idx] = { ...localBiz[idx], ...bizObj };
          } else {
            localBiz.push(bizObj);
          }
        });
        setLocalData('businesses', localBiz);
      }

      // 2. Download workers/employees
      const { data: dbWorkers, error: errWorkers } = await supabase
        .from('workers')
        .select('*')
        .eq('business_code', businessCode.toUpperCase().trim());

      let workerIds: string[] = [];
      if (!errWorkers && dbWorkers) {
        const localWorkers = getLocalData<Worker[]>('workers', []);
        dbWorkers.forEach(w => {
          workerIds.push(w.id);
          const workerObj: Worker = {
            id: w.id,
            businessCode: w.business_code,
            fullName: w.full_name,
            mobileNumber: w.mobile_number,
            emailAddress: w.email_address,
            paymentType: w.payment_type,
            salaryAmount: Number(w.salary_amount),
            joiningDate: w.joining_date,
            status: w.status,
            avatarUrl: w.avatar_url,
            temporaryPin: w.temporary_pin,
            pinStatus: w.pin_status,
            pin: w.pin,
            invitationToken: w.invitation_token,
            invitationStatus: w.invitation_status,
            lastLoginAt: w.last_login_at,
            createdAt: w.created_at,
            mustChangePassword: w.must_change_password,
            profileCompleted: w.profile_completed,
            dob: w.dob,
            city: w.city,
            state: w.state,
            postalCode: w.postal_code,
            profilePhoto: w.profile_photo,
            designation: w.designation,
            department: w.department
          };
          const idx = localWorkers.findIndex(l => l.id === w.id);
          if (idx >= 0) {
            localWorkers[idx] = { ...localWorkers[idx], ...workerObj };
          } else {
            localWorkers.push(workerObj);
          }
        });
        setLocalData('workers', localWorkers);
      }

      // If we don't have worker IDs, grab them from local workers
      if (workerIds.length === 0) {
        const localWorkers = getLocalData<Worker[]>('workers', []);
        workerIds = localWorkers.filter(w => w.businessCode.toUpperCase() === businessCode.toUpperCase()).map(w => w.id);
      }

      if (workerIds.length > 0) {
        // 3. Download attendance
        const { data: dbAtt, error: errAtt } = await supabase
          .from('attendance')
          .select('*')
          .in('worker_id', workerIds);

        if (!errAtt && dbAtt) {
          const localAtt = getLocalData<Attendance[]>('attendance', []);
          dbAtt.forEach(a => {
            const attObj: Attendance = {
              id: a.id,
              workerId: a.worker_id,
              date: a.date,
              checkIn: a.check_in,
              checkOut: a.check_out,
              status: a.status,
              totalDuration: a.total_duration,
              otHours: a.ot_hours,
              managerNotes: a.manager_notes
            };
            const idx = localAtt.findIndex(l => l.id === a.id || (l.workerId === a.worker_id && l.date === a.date));
            if (idx >= 0) {
              localAtt[idx] = { ...localAtt[idx], ...attObj };
            } else {
              localAtt.push(attObj);
            }
          });
          setLocalData('attendance', localAtt);
        }

        // 4. Download corrections
        const { data: dbCorr, error: errCorr } = await supabase
          .from('corrections')
          .select('*')
          .in('worker_id', workerIds);

        if (!errCorr && dbCorr) {
          const localCorr = getLocalData<CorrectionRequest[]>('corrections', []);
          dbCorr.forEach(c => {
            const corrObj: CorrectionRequest = {
              id: c.id,
              workerId: c.worker_id,
              workerName: c.worker_name,
              date: c.date,
              currentCheckIn: c.current_check_in,
              currentCheckOut: c.current_check_out,
              requestedCheckIn: c.requested_check_in,
              requestedCheckOut: c.requested_check_out,
              reason: c.reason,
              status: c.status,
              createdAt: c.created_at,
              attendanceId: c.attendance_id,
              processedBy: c.processed_by,
              processedAt: c.processed_at,
              managerNotes: c.manager_notes
            };
            const idx = localCorr.findIndex(l => l.id === c.id);
            if (idx >= 0) {
              localCorr[idx] = { ...localCorr[idx], ...corrObj };
            } else {
              localCorr.push(corrObj);
            }
          });
          setLocalData('corrections', localCorr);
        }

        // 5. Download leave requests
        const { data: dbLeaves, error: errLeaves } = await supabase
          .from('leave_requests')
          .select('*')
          .in('worker_id', workerIds);

        if (!errLeaves && dbLeaves) {
          const localLeaves = getLocalData<LeaveRequest[]>('leaves', []);
          dbLeaves.forEach(l => {
            const leaveObj: LeaveRequest = {
              id: l.id,
              workerId: l.worker_id,
              workerName: l.worker_name,
              startDate: l.start_date,
              endDate: l.end_date,
              type: l.type,
              reason: l.reason,
              status: l.status,
              createdAt: l.created_at
            };
            const idx = localLeaves.findIndex(loc => loc.id === l.id);
            if (idx >= 0) {
              localLeaves[idx] = { ...localLeaves[idx], ...leaveObj };
            } else {
              localLeaves.push(leaveObj);
            }
          });
          setLocalData('leaves', localLeaves);
        }

        // 6. Download payments
        const { data: dbPayments, error: errPayments } = await supabase
          .from('payments')
          .select('*')
          .in('worker_id', workerIds);

        if (!errPayments && dbPayments) {
          const localPayments = getLocalData<Payment[]>('payments', []);
          dbPayments.forEach(p => {
            const payObj: Payment = {
              id: p.id,
              workerId: p.worker_id,
              periodName: p.period_name,
              periodRange: p.period_range,
              payDate: p.pay_date,
              netPay: Number(p.net_pay),
              baseSalary: Number(p.base_salary),
              bonus: Number(p.bonus),
              advances: Number(p.advances),
              deductions: Number(p.deductions),
              status: p.status
            };
            const idx = localPayments.findIndex(l => l.id === p.id);
            if (idx >= 0) {
              localPayments[idx] = { ...localPayments[idx], ...payObj };
            } else {
              localPayments.push(payObj);
            }
          });
          setLocalData('payments', localPayments);
        }
      }

      // 7. Download notifications
      const { data: dbNotifs, error: errNotifs } = await supabase
        .from('notifications')
        .select('*')
        .eq('business_id', businessCode.toUpperCase().trim());

      if (!errNotifs && dbNotifs) {
        const localNotifs = getLocalData<AppNotification[]>('notifications', []);
        dbNotifs.forEach(n => {
          const notifObj: AppNotification = {
            id: n.id,
            businessId: n.business_id,
            userId: n.user_id,
            userRole: n.user_role as 'owner' | 'worker',
            type: n.type,
            title: n.title,
            message: n.message,
            referenceId: n.reference_id,
            isRead: n.is_read,
            createdAt: n.created_at
          };
          const idx = localNotifs.findIndex(l => l.id === n.id);
          if (idx >= 0) {
            const isLocallyRead = localNotifs[idx].isRead || notifObj.isRead;
            localNotifs[idx] = { ...localNotifs[idx], ...notifObj, isRead: isLocallyRead };
          } else {
            localNotifs.push(notifObj);
          }
        });
        setLocalData('notifications', localNotifs.slice(0, 50)); // limit notifications cache size
      }

      // 8. Download live activities
      const { data: dbActs, error: errActs } = await supabase
        .from('live_activities')
        .select('*')
        .eq('business_id', businessCode.toUpperCase().trim())
        .limit(100);

      if (!errActs && dbActs) {
        const localActs = getLocalData<LiveActivity[]>('live_activities', []);
        dbActs.forEach(la => {
          const actObj: LiveActivity = {
            id: la.id,
            businessId: la.business_id,
            workerId: la.worker_id,
            workerName: la.worker_name,
            type: la.type,
            activity: la.activity,
            time: la.time,
            date: la.date,
            duration: la.duration
          };
          const idx = localActs.findIndex(l => l.id === la.id);
          if (idx >= 0) {
            localActs[idx] = { ...localActs[idx], ...actObj };
          } else {
            localActs.push(actObj);
          }
        });
        setLocalData('live_activities', localActs.slice(0, 100));
      }

      // 9. Download wage settings
      const { data: dbWageSetList, error: errWageSet } = await supabase
        .from('wage_settings')
        .select('*')
        .eq('business_code', businessCode.toUpperCase().trim());

      if (!errWageSet && dbWageSetList && dbWageSetList.length > 0) {
        const dbWageSet = dbWageSetList[0];
        const key = `wage_settings_${businessCode.toUpperCase().trim()}`;
        const settingsObj: WageSettings = {
          approvedLeavePaid: dbWageSet.approved_leave_paid,
          weeklyOffDays: dbWageSet.weekly_off_days,
          currency: dbWageSet.currency,
          defaultPaymentType: dbWageSet.default_payment_type,
          dateFormat: dbWageSet.date_format,
          timezone: dbWageSet.timezone,
          notificationPreferences: dbWageSet.notification_preferences,
          futurePayrollRules: dbWageSet.future_payroll_rules,
          futureTaxRules: dbWageSet.future_tax_rules,
          futureRegionalPreferences: dbWageSet.future_regional_preferences
        };
        setLocalData(key, settingsObj);
      }

      // 10. Download wage snapshots
      const { data: dbSnapshots, error: errSnapshots } = await supabase
        .from('wage_snapshots')
        .select('*')
        .eq('business_code', businessCode.toUpperCase().trim());

      if (!errSnapshots && dbSnapshots) {
        dbSnapshots.forEach(s => {
          const key = `wages_snapshot_${businessCode.toUpperCase().trim()}_${s.month}`;
          const snapshotObj: WageSnapshot = {
            id: s.id,
            businessCode: s.business_code,
            month: s.month,
            status: s.status as 'Draft' | 'Generated',
            approvedLeavePaid: s.approved_leave_paid,
            weeklyOffDays: s.weekly_off_days,
            createdAt: s.created_at,
            updatedAt: s.updated_at,
            employeeWages: typeof s.employee_wages === 'string' ? JSON.parse(s.employee_wages) : s.employee_wages
          };
          setLocalData(key, snapshotObj);
        });
      }

    } catch (err) {
      console.error('Error during download and merge:', err);
    }

    localStorage.setItem('bw_wages_last_sync', new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }) + ' ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
    
    this.notifyListeners();
  }

  // --- Initial Data Migration ---
  // Migrate existing local data (pre-populated lists or user creations) to Supabase if they are not already there.
  async migrateLocalData(): Promise<void> {
    if (CONFIG.CLOUD_ONLY_MODE && isSupabaseConfigured) {
      return;
    }
    if (!this.isOnline || !isSupabaseConfigured || !supabase) return;

    try {
      console.log('[SyncService] Starting cloud migration of existing local records...');

      // 1. Migrate Businesses
      const businesses = getLocalData<Business[]>('businesses', []);
      for (const b of businesses) {
        const { data: existing } = await supabase.from('businesses').select('code').eq('code', b.code);
        if (!existing || existing.length === 0) {
          this.queueChange('businesses', 'upsert', b);
        }
      }

      // 2. Migrate Workers
      const workers = getLocalData<Worker[]>('workers', []);
      for (const w of workers) {
        const { data: existing } = await supabase.from('workers').select('id').eq('id', w.id);
        if (!existing || existing.length === 0) {
          this.queueChange('workers', 'upsert', w);
        }
      }

      // 3. Migrate Attendance
      const attendance = getLocalData<Attendance[]>('attendance', []);
      for (const a of attendance) {
        const { data: existing } = await supabase.from('attendance').select('id').eq('id', a.id);
        if (!existing || existing.length === 0) {
          this.queueChange('attendance', 'upsert', a);
        }
      }

      // 4. Migrate Corrections
      const corrections = getLocalData<CorrectionRequest[]>('corrections', []);
      for (const c of corrections) {
        const { data: existing } = await supabase.from('corrections').select('id').eq('id', c.id);
        if (!existing || existing.length === 0) {
          this.queueChange('corrections', 'upsert', c);
        }
      }

      // 5. Migrate Leaves
      const leaves = getLocalData<LeaveRequest[]>('leaves', []);
      for (const l of leaves) {
        const { data: existing } = await supabase.from('leave_requests').select('id').eq('id', l.id);
        if (!existing || existing.length === 0) {
          this.queueChange('leave_requests', 'upsert', l);
        }
      }

      // 6. Migrate Payments
      const payments = getLocalData<Payment[]>('payments', []);
      for (const p of payments) {
        const { data: existing } = await supabase.from('payments').select('id').eq('id', p.id);
        if (!existing || existing.length === 0) {
          this.queueChange('payments', 'upsert', p);
        }
      }

      // Try processing immediately
      await this.syncAllPending();
      console.log('[SyncService] Local data migration complete.');
    } catch (err) {
      console.error('[SyncService] Local migration failed:', err);
    }
  }
}

export const syncService = new SyncService();
export default syncService;
