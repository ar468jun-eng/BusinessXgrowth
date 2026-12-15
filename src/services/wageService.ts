import { getLocalData, setLocalData, supabase, CONFIG } from './supabaseClient';
import { WageSettings, WageSnapshot, EmployeeWageSnapshot, WageAdjustment, WagePaymentRecord, Worker, Attendance, LeaveRequest } from '../types';
import employeeService from './employeeService';
import attendanceService from './attendanceService';
import requestService from './requestService';
import { notificationService } from './notificationService';
import { syncService } from './syncService';

// Default Settings
const DEFAULT_SETTINGS: WageSettings = {
  approvedLeavePaid: false,
  weeklyOffDays: ['Sunday'],
  currency: '$',
  maxShiftDurationHours: 14
};

// Helper to check if a date is within a YYYY-MM period
function isDateInMonth(dateStr: string, periodMonth: string): boolean {
  // dateStr is YYYY-MM-DD, periodMonth is YYYY-MM
  return dateStr.startsWith(periodMonth);
}

// Helper to count specific days of week in a YYYY-MM period
function countWeeklyOffsInMonth(year: number, month: number, offDays: string[]): number {
  let count = 0;
  const daysInMonth = new Date(year, month, 0).getDate();
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  
  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month - 1, d);
    const dayName = dayNames[date.getDay()];
    if (offDays.includes(dayName)) {
      count++;
    }
  }
  return count;
}

// Helper to parse duration string (e.g. "08h 30m" or "45h") into decimal hours
function parseDurationToHours(duration?: string): number {
  if (!duration) return 0;
  const match = duration.match(/(\d+)\s*h\s*(\d+)\s*m/i) || duration.match(/(\d+)\s*h/i);
  if (match) {
    const hours = parseInt(match[1], 10) || 0;
    const minutes = match[2] ? parseInt(match[2], 10) : 0;
    return hours + (minutes / 60);
  }
  const rawNum = parseFloat(duration);
  return isNaN(rawNum) ? 0 : rawNum;
}

// Helper to calculate leave days for a worker in a month
function calculateApprovedLeaveDays(leaves: LeaveRequest[], workerId: string, year: number, month: number): number {
  const startOfMonth = new Date(year, month - 1, 1);
  const endOfMonth = new Date(year, month, 0);
  
  let leaveDaysCount = 0;
  const workerLeaves = leaves.filter(l => l.workerId === workerId && l.status === 'Approved');

  // We iterate through each day of the month and see if it falls in any approved leave range
  const daysInMonth = endOfMonth.getDate();
  for (let d = 1; d <= daysInMonth; d++) {
    const currentDay = new Date(year, month - 1, d);
    const currentDayStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    
    const isLeaveDay = workerLeaves.some(l => {
      const start = new Date(l.startDate);
      const end = new Date(l.endDate);
      // set hours to 0 to compare dates only
      start.setHours(0,0,0,0);
      end.setHours(0,0,0,0);
      currentDay.setHours(0,0,0,0);
      return currentDay >= start && currentDay <= end;
    });
    
    if (isLeaveDay) {
      leaveDaysCount++;
    }
  }
  
  return leaveDaysCount;
}

export const wageService = {
  // 1. Manage Wage Settings
  async getSettings(businessCode: string): Promise<WageSettings> {
    const key = `wage_settings_${businessCode.toUpperCase()}`;
    // Fallback to currency detection based on country
    let defaultCurrency = '$';
    try {
      const bizList = getLocalData<any[]>('businesses', []);
      const biz = bizList.find(b => b.code.toUpperCase() === businessCode.toUpperCase());
      if (biz && biz.country?.toLowerCase() === 'india') {
        defaultCurrency = '₹';
      }
    } catch (e) {
      // ignore
    }
    const fallbackSettings = { ...DEFAULT_SETTINGS, currency: defaultCurrency };

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      try {
        const { data, error } = await supabase
          .from('wage_settings')
          .select('*')
          .eq('business_code', businessCode.toUpperCase());
        
        if (error) throw error;
        if (data && data.length > 0) {
          const d = data[0];
          return {
            approvedLeavePaid: d.approved_leave_paid,
            weeklyOffDays: d.weekly_off_days || [],
            currency: d.currency || '$',
            defaultPaymentType: d.default_payment_type,
            dateFormat: d.date_format,
            timezone: d.timezone,
            notificationPreferences: d.notification_preferences,
            futurePayrollRules: d.future_payroll_rules,
            futureTaxRules: d.future_tax_rules,
            futureRegionalPreferences: d.future_regional_preferences
          };
        }
      } catch (err) {
        console.error('[wageService] Failed to load settings from Supabase:', err);
      }
    }

    return getLocalData<WageSettings>(key, fallbackSettings);
  },

  async saveSettings(businessCode: string, settings: WageSettings): Promise<WageSettings> {
    const key = `wage_settings_${businessCode.toUpperCase()}`;
    setLocalData(key, settings);

    if (supabase) {
      const dbData = {
        id: businessCode.toUpperCase(),
        business_code: businessCode.toUpperCase(),
        approved_leave_paid: settings.approvedLeavePaid,
        weekly_off_days: settings.weeklyOffDays,
        currency: settings.currency || 'INR',
        default_payment_type: settings.defaultPaymentType || 'Daily Wage',
        date_format: settings.dateFormat || 'YYYY-MM-DD',
        timezone: settings.timezone || 'Asia/Kolkata',
        notification_preferences: settings.notificationPreferences || { email: true, push: true },
        future_payroll_rules: settings.futurePayrollRules || {},
        future_tax_rules: settings.futureTaxRules || {},
        future_regional_preferences: settings.futureRegionalPreferences || {}
      };

      console.log('================ WAGE SETTINGS INSERT TRANSACTION ================');
      console.log('wage_settings payload:', dbData);

      const { data: insertResult, error } = await supabase.from('wage_settings').upsert([dbData]).select('*');

      console.log('wage_settings insert result:', { insertResult, error });
      console.log('==================================================================');

      if (error) {
        console.error('[wageService] Failed to save wage_settings to Supabase:', error);
        syncService.queueChange('wage_settings', 'upsert', { businessCode, settings });
        throw error;
      }
      return settings;
    } else {
      syncService.queueChange('wage_settings', 'upsert', { businessCode, settings });
    }
    return settings;
  },

  // 2. Perform Dynamic Live Wage Calculations for an Employee based on current attendance/leaves
  calculateLiveEmployeeWage(
    worker: Worker,
    attendanceRecords: Attendance[],
    approvedLeaveDaysCount: number,
    settings: WageSettings,
    year: number,
    month: number
  ): EmployeeWageSnapshot {
    const daysInMonth = new Date(year, month, 0).getDate();
    const weeklyOffs = countWeeklyOffsInMonth(year, month, settings.weeklyOffDays);
    const workingDays = Math.max(1, daysInMonth - weeklyOffs);

    const periodStr = `${year}-${String(month).padStart(2, '0')}`;
    const monthlyAttendance = attendanceRecords.filter(a => isDateInMonth(a.date, periodStr));

    // Present Days count
    let presentDays = 0;
    let hoursWorked = 0;

    monthlyAttendance.forEach(att => {
      if (att.status === 'Present') {
        presentDays += 1;
      } else if (att.status === 'Half Day') {
        if (worker.paymentType === 'Monthly') {
          presentDays += 0.5;
        } // Daily Wage does not automatically calculate half-day wages, so it adds nothing to presentDays.
      }
      
      if (att.totalDuration) {
        hoursWorked += parseDurationToHours(att.totalDuration);
      }
    });

    const payableDays = presentDays + (settings.approvedLeavePaid ? approvedLeaveDaysCount : 0);
    
    let calculatedWage = 0;
    if (worker.paymentType === 'Monthly') {
      calculatedWage = (worker.salaryAmount / workingDays) * payableDays;
    } else if (worker.paymentType === 'Daily') {
      calculatedWage = worker.salaryAmount * payableDays;
    } else if (worker.paymentType === 'Hourly') {
      calculatedWage = worker.salaryAmount * hoursWorked;
    }

    // Round calculations to 2 decimal places
    calculatedWage = Math.round(calculatedWage * 100) / 100;
    const finalWage = calculatedWage; // adjustments are manual and not in dynamic live math

    return {
      workerId: worker.id,
      workerName: worker.fullName,
      paymentType: worker.paymentType,
      rate: worker.salaryAmount,
      daysInMonth,
      weeklyOffs,
      workingDays,
      presentDays,
      approvedLeaves: approvedLeaveDaysCount,
      payableDays,
      hoursWorked: Math.round(hoursWorked * 100) / 100,
      calculatedWage,
      adjustments: [],
      finalWage,
      paidAmount: 0,
      paymentStatus: 'Unpaid',
      payments: []
    };
  },

  // 3. Fetch/Initialize the Wage Snapshot for a given YYYY-MM
  async getWagePeriod(businessCode: string, month: string): Promise<WageSnapshot> {
    const key = `wages_snapshot_${businessCode.toUpperCase()}_${month}`;
    const [yearStr, monthStr] = month.split('-');
    const year = parseInt(yearStr, 10);
    const monthNum = parseInt(monthStr, 10);

    const settings = await this.getSettings(businessCode);
    const workers = await employeeService.getByBusiness(businessCode);
    
    let allAttendance: Attendance[] = [];
    let allLeaves: LeaveRequest[] = [];

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      try {
        const workerIds = workers.map(w => w.id);
        if (workerIds.length > 0) {
          const { data: attData } = await supabase
            .from('attendance')
            .select('*')
            .in('worker_id', workerIds);
          
          allAttendance = (attData || []).map(d => ({
            id: d.id,
            workerId: d.worker_id,
            date: d.date,
            checkIn: d.check_in,
            checkOut: d.check_out,
            status: d.status,
            totalDuration: d.total_duration,
            otHours: d.ot_hours,
            managerNotes: d.manager_notes
          }));

          const { data: leaveData } = await supabase
            .from('leave_requests')
            .select('*')
            .in('worker_id', workerIds);

          allLeaves = (leaveData || []).map(d => ({
            id: d.id,
            workerId: d.worker_id,
            workerName: d.worker_name,
            startDate: d.start_date,
            endDate: d.end_date,
            type: d.type,
            reason: d.reason,
            status: d.status,
            createdAt: d.created_at
          }));
        }
      } catch (err) {
        console.error('[wageService] Failed to load live attendance/leaves from Supabase:', err);
      }
    } else {
      allAttendance = getLocalData<Attendance[]>('attendance', []);
      allLeaves = getLocalData<LeaveRequest[]>('leaves', []);
    }

    // Create dynamic live wages for all workers for comparison/Draft view
    const liveWages: EmployeeWageSnapshot[] = workers.map(worker => {
      const leaveDaysCount = calculateApprovedLeaveDays(allLeaves, worker.id, year, monthNum);
      return this.calculateLiveEmployeeWage(worker, allAttendance, leaveDaysCount, settings, year, monthNum);
    });

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      try {
        const { data, error } = await supabase
          .from('wage_snapshots')
          .select('*')
          .eq('business_code', businessCode.toUpperCase())
          .eq('month', month);

        if (error) throw error;
        
        if (data && data.length > 0) {
          const d = data[0];
          const snapshot: WageSnapshot = {
            id: d.id,
            businessCode: d.business_code,
            month: d.month,
            status: d.status,
            approvedLeavePaid: d.approved_leave_paid,
            weeklyOffDays: d.weekly_off_days || [],
            createdAt: d.created_at,
            updatedAt: d.updated_at,
            employeeWages: typeof d.employee_wages === 'string' ? JSON.parse(d.employee_wages) : (d.employee_wages || [])
          };

          if (snapshot.status === 'Draft') {
            const updatedWages = liveWages.map(liveWage => {
              const existingWorkerWage = snapshot.employeeWages.find(w => w.workerId === liveWage.workerId);
              const adjustments = existingWorkerWage ? existingWorkerWage.adjustments : [];
              const paidAmount = existingWorkerWage ? existingWorkerWage.paidAmount : 0;
              const payments = existingWorkerWage ? existingWorkerWage.payments : [];
              const paymentStatus = existingWorkerWage ? existingWorkerWage.paymentStatus : 'Unpaid';
              
              const posSum = adjustments.filter(a => a.type === 'positive').reduce((acc, curr) => acc + curr.amount, 0);
              const negSum = adjustments.filter(a => a.type === 'negative').reduce((acc, curr) => acc + curr.amount, 0);
              const finalWage = Math.max(0, Math.round((liveWage.calculatedWage + posSum - negSum) * 100) / 100);

              return {
                ...liveWage,
                adjustments,
                paidAmount,
                payments,
                paymentStatus,
                finalWage
              };
            });

            const newSnapshot: WageSnapshot = {
              ...snapshot,
              weeklyOffDays: settings.weeklyOffDays,
              approvedLeavePaid: settings.approvedLeavePaid,
              employeeWages: updatedWages,
              updatedAt: new Date().toISOString()
            };

            const dbData = {
              id: newSnapshot.id,
              business_code: newSnapshot.businessCode.toUpperCase(),
              month: newSnapshot.month,
              status: newSnapshot.status,
              approved_leave_paid: newSnapshot.approvedLeavePaid,
              weekly_off_days: newSnapshot.weeklyOffDays,
              created_at: newSnapshot.createdAt,
              updated_at: newSnapshot.updatedAt,
              employee_wages: newSnapshot.employeeWages
            };
            await supabase.from('wage_snapshots').upsert([dbData]);
            
            setLocalData(key, newSnapshot);
            return newSnapshot;
          }
          return snapshot;
        } else {
          const newSnapshot: WageSnapshot = {
            id: `wg-${businessCode}-${month}`,
            businessCode,
            month,
            status: 'Draft',
            approvedLeavePaid: settings.approvedLeavePaid,
            weeklyOffDays: settings.weeklyOffDays,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            employeeWages: liveWages
          };

          const dbData = {
            id: newSnapshot.id,
            business_code: newSnapshot.businessCode.toUpperCase(),
            month: newSnapshot.month,
            status: newSnapshot.status,
            approved_leave_paid: newSnapshot.approvedLeavePaid,
            weekly_off_days: newSnapshot.weeklyOffDays,
            created_at: newSnapshot.createdAt,
            updated_at: newSnapshot.updatedAt,
            employee_wages: newSnapshot.employeeWages
          };
          const { error: insertErr } = await supabase.from('wage_snapshots').upsert([dbData]);
          if (insertErr) throw insertErr;

          setLocalData(key, newSnapshot);
          return newSnapshot;
        }
      } catch (err) {
        console.error('[wageService] Error loading/initializing wage snapshot from Supabase:', err);
        throw err;
      }
    }

    const savedSnapshot = localStorage.getItem(`bw_wages_${key}`);

    if (savedSnapshot) {
      const snapshot = JSON.parse(savedSnapshot) as WageSnapshot;
      
      // If snapshot status is 'Draft', we always dynamically update calculating wages and details, except manual adjustments which should be preserved
      if (snapshot.status === 'Draft') {
        const updatedWages = liveWages.map(liveWage => {
          const existingWorkerWage = snapshot.employeeWages.find(w => w.workerId === liveWage.workerId);
          const adjustments = existingWorkerWage ? existingWorkerWage.adjustments : [];
          const paidAmount = existingWorkerWage ? existingWorkerWage.paidAmount : 0;
          const payments = existingWorkerWage ? existingWorkerWage.payments : [];
          const paymentStatus = existingWorkerWage ? existingWorkerWage.paymentStatus : 'Unpaid';
          
          // Compute final wage incorporating manual adjustments
          const posSum = adjustments.filter(a => a.type === 'positive').reduce((acc, curr) => acc + curr.amount, 0);
          const negSum = adjustments.filter(a => a.type === 'negative').reduce((acc, curr) => acc + curr.amount, 0);
          const finalWage = Math.max(0, Math.round((liveWage.calculatedWage + posSum - negSum) * 100) / 100);

          return {
            ...liveWage,
            adjustments,
            paidAmount,
            payments,
            paymentStatus,
            finalWage
          };
        });

        const newSnapshot: WageSnapshot = {
          ...snapshot,
          weeklyOffDays: settings.weeklyOffDays,
          approvedLeavePaid: settings.approvedLeavePaid,
          employeeWages: updatedWages,
          updatedAt: new Date().toISOString()
        };

        setLocalData(key, newSnapshot);
        syncService.queueChange('wage_snapshots', 'upsert', newSnapshot);
        return newSnapshot;
      }

      return snapshot;
    } else {
      // Create a brand new Draft snapshot
      const newSnapshot: WageSnapshot = {
        id: `wg-${businessCode}-${month}`,
        businessCode,
        month,
        status: 'Draft',
        approvedLeavePaid: settings.approvedLeavePaid,
        weeklyOffDays: settings.weeklyOffDays,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        employeeWages: liveWages
      };

      setLocalData(key, newSnapshot);
      syncService.queueChange('wage_snapshots', 'upsert', newSnapshot);
      return newSnapshot;
    }
  },

  // 4. Save updates to a Draft period snapshot (e.g. adjustments changes)
  async saveWagePeriodDraft(snapshot: WageSnapshot): Promise<WageSnapshot> {
    if (snapshot.status !== 'Draft') {
      throw new Error("Cannot save updates on a frozen generated month");
    }
    const key = `wages_snapshot_${snapshot.businessCode.toUpperCase()}_${snapshot.month}`;
    
    // Recalculate finalWage for each employee based on current adjustments
    const updatedWages = snapshot.employeeWages.map(emp => {
      const posSum = emp.adjustments.filter(a => a.type === 'positive').reduce((acc, curr) => acc + curr.amount, 0);
      const negSum = emp.adjustments.filter(a => a.type === 'negative').reduce((acc, curr) => acc + curr.amount, 0);
      const finalWage = Math.max(0, Math.round((emp.calculatedWage + posSum - negSum) * 100) / 100);
      return {
        ...emp,
        finalWage
      };
    });

    const updatedSnapshot: WageSnapshot = {
      ...snapshot,
      employeeWages: updatedWages,
      updatedAt: new Date().toISOString()
    };

    setLocalData(key, updatedSnapshot);

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const dbData = {
        id: updatedSnapshot.id,
        business_code: updatedSnapshot.businessCode.toUpperCase(),
        month: updatedSnapshot.month,
        status: updatedSnapshot.status,
        approved_leave_paid: updatedSnapshot.approvedLeavePaid,
        weekly_off_days: updatedSnapshot.weeklyOffDays,
        created_at: updatedSnapshot.createdAt,
        updated_at: updatedSnapshot.updatedAt,
        employee_wages: updatedSnapshot.employeeWages
      };
      const { error } = await supabase.from('wage_snapshots').upsert([dbData]);
      if (error) {
        console.error('[wageService] Failed to save wage snapshot draft:', error);
        throw error;
      }
      return updatedSnapshot;
    }

    syncService.queueChange('wage_snapshots', 'upsert', updatedSnapshot);
    return updatedSnapshot;
  },

  // 5. Generate Wages (Freeze math, transitions from Draft -> Generated)
  async generateWages(businessCode: string, month: string): Promise<WageSnapshot> {
    const snapshot = await this.getWagePeriod(businessCode, month);
    
    // Ensure all wages incorporate final math with adjustments
    const updatedWages = snapshot.employeeWages.map(emp => {
      const posSum = emp.adjustments.filter(a => a.type === 'positive').reduce((acc, curr) => acc + curr.amount, 0);
      const negSum = emp.adjustments.filter(a => a.type === 'negative').reduce((acc, curr) => acc + curr.amount, 0);
      const finalWage = Math.max(0, Math.round((emp.calculatedWage + posSum - negSum) * 100) / 100);
      return {
        ...emp,
        finalWage
      };
    });

    const generatedSnapshot: WageSnapshot = {
      ...snapshot,
      status: 'Generated',
      employeeWages: updatedWages,
      generatedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const key = `wages_snapshot_${businessCode.toUpperCase()}_${month}`;
    setLocalData(key, generatedSnapshot);

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const dbData = {
        id: generatedSnapshot.id,
        business_code: generatedSnapshot.businessCode.toUpperCase(),
        month: generatedSnapshot.month,
        status: generatedSnapshot.status,
        approved_leave_paid: generatedSnapshot.approvedLeavePaid,
        weekly_off_days: generatedSnapshot.weeklyOffDays,
        created_at: generatedSnapshot.createdAt,
        updated_at: generatedSnapshot.updatedAt,
        employee_wages: generatedSnapshot.employeeWages
      };
      const { error: snapErr } = await supabase.from('wage_snapshots').upsert([dbData]);
      if (snapErr) {
        console.error('[wageService] Failed to freeze wage snapshot:', snapErr);
        throw snapErr;
      }

      // We must insert/upsert payments synchronously to Supabase
      for (const emp of generatedSnapshot.employeeWages) {
        const monthNames = [
          'January', 'February', 'March', 'April', 'May', 'June',
          'July', 'August', 'September', 'October', 'November', 'December'
        ];
        const [y, m] = month.split('-');
        const monthLabel = `${monthNames[parseInt(m, 10) - 1]} ${y}`;
        const periodRange = `${monthNames[parseInt(m, 10) - 1]} 01 - ${monthNames[parseInt(m, 10) - 1]} ${emp.daysInMonth}, ${y}`;

        const posSum = emp.adjustments.filter(a => a.type === 'positive').reduce((acc, curr) => acc + curr.amount, 0);
        const negSum = emp.adjustments.filter(a => a.type === 'negative').reduce((acc, curr) => acc + curr.amount, 0);
        const advanceSum = emp.adjustments.filter(a => a.type === 'negative' && a.title.toLowerCase().includes('advance')).reduce((acc, curr) => acc + curr.amount, 0);
        const otherNeg = negSum - advanceSum;

        // Check in Supabase if there is already an entry for this worker and period
        const { data: existingPay } = await supabase
          .from('payments')
          .select('id')
          .eq('worker_id', emp.workerId)
          .eq('period_name', monthLabel);

        const paymentId = (existingPay && existingPay.length > 0) ? existingPay[0].id : `pay-${Date.now()}-${emp.workerId}`;

        const paymentItem = {
          id: paymentId,
          worker_id: emp.workerId,
          period_name: monthLabel,
          period_range: periodRange,
          pay_date: 'Pending Verification',
          net_pay: emp.finalWage,
          base_salary: emp.calculatedWage,
          bonus: posSum,
          advances: advanceSum,
          deductions: otherNeg,
          status: 'Pending'
        };

        const { error: payErr } = await supabase.from('payments').upsert([paymentItem]);
        if (payErr) {
          console.error('[wageService] Failed to save payment record:', payErr);
          throw payErr;
        }
      }
    } else {
      syncService.queueChange('wage_snapshots', 'upsert', generatedSnapshot);

      const paymentRecords = getLocalData<any[]>('payments', []);
      generatedSnapshot.employeeWages.forEach(emp => {
        const monthNames = [
          'January', 'February', 'March', 'April', 'May', 'June',
          'July', 'August', 'September', 'October', 'November', 'December'
        ];
        const [y, m] = month.split('-');
        const monthLabel = `${monthNames[parseInt(m, 10) - 1]} ${y}`;
        const periodRange = `${monthNames[parseInt(m, 10) - 1]} 01 - ${monthNames[parseInt(m, 10) - 1]} ${emp.daysInMonth}, ${y}`;

        const posSum = emp.adjustments.filter(a => a.type === 'positive').reduce((acc, curr) => acc + curr.amount, 0);
        const negSum = emp.adjustments.filter(a => a.type === 'negative').reduce((acc, curr) => acc + curr.amount, 0);
        const advanceSum = emp.adjustments.filter(a => a.type === 'negative' && a.title.toLowerCase().includes('advance')).reduce((acc, curr) => acc + curr.amount, 0);
        const otherNeg = negSum - advanceSum;

        const existingIdx = paymentRecords.findIndex(p => p.workerId === emp.workerId && p.periodName === monthLabel);
        
        const paymentItem = {
          id: existingIdx >= 0 ? paymentRecords[existingIdx].id : `pay-${Date.now()}-${emp.workerId}`,
          workerId: emp.workerId,
          periodName: monthLabel,
          periodRange: periodRange,
          payDate: 'Pending Verification',
          netPay: emp.finalWage,
          baseSalary: emp.calculatedWage,
          bonus: posSum,
          advances: advanceSum,
          deductions: otherNeg,
          status: 'Pending'
        };

        if (existingIdx >= 0) {
          paymentRecords[existingIdx] = paymentItem;
        } else {
          paymentRecords.push(paymentItem);
        }
        
        syncService.queueChange('payments', 'upsert', paymentItem);
      });
      setLocalData('payments', paymentRecords);
    }

    // --- TRIGGER NOTIFICATIONS & LIVE ACTIVITIES ---
    // Notification for Owner
    await notificationService.triggerEvent({
      businessCode,
      workerId: 'owner',
      workerName: 'Alex Thompson',
      type: 'WageGenerated',
      title: 'Monthly Wages Generated',
      message: `Wages calculated and snapshots frozen for period ${month}. Ready for payment.`
    });

    // Notifications for each Worker
    for (const emp of generatedSnapshot.employeeWages) {
      await notificationService.triggerEvent({
        businessCode,
        workerId: emp.workerId,
        workerName: emp.workerName,
        type: 'WageGenerated',
        title: 'Wages Generated',
        message: `Your wages for ${month} have been generated. Net payable: ${generatedSnapshot.approvedLeavePaid ? '' : ''}${emp.finalWage}. Status is Pending Payment.`
      });
    }

    return generatedSnapshot;
  },

  // 6. Regenerate Wages (Destroys frozen snapshot and recalculates live, status resets to Draft)
  async regenerateWages(businessCode: string, month: string): Promise<WageSnapshot> {
    const key = `wages_snapshot_${businessCode.toUpperCase()}_${month}`;
    
    let savedSnapshot: WageSnapshot | null = null;
    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const { data } = await supabase
        .from('wage_snapshots')
        .select('*')
        .eq('business_code', businessCode.toUpperCase())
        .eq('month', month);
      
      if (data && data.length > 0) {
        const d = data[0];
        savedSnapshot = {
          id: d.id,
          businessCode: d.business_code,
          month: d.month,
          status: d.status,
          approvedLeavePaid: d.approved_leave_paid,
          weeklyOffDays: d.weekly_off_days || [],
          createdAt: d.created_at,
          updatedAt: d.updated_at,
          employeeWages: typeof d.employee_wages === 'string' ? JSON.parse(d.employee_wages) : (d.employee_wages || [])
        };
      }
    } else {
      const local = localStorage.getItem(`bw_wages_${key}`);
      if (local) {
        savedSnapshot = JSON.parse(local) as WageSnapshot;
      }
    }

    if (!savedSnapshot) {
      return this.getWagePeriod(businessCode, month);
    }

    // We preserve manual adjustments while resetting status to 'Draft'
    const resetSnapshot: WageSnapshot = {
      ...savedSnapshot,
      status: 'Draft',
      updatedAt: new Date().toISOString()
    };

    setLocalData(key, resetSnapshot);

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const dbData = {
        id: resetSnapshot.id,
        business_code: resetSnapshot.businessCode.toUpperCase(),
        month: resetSnapshot.month,
        status: resetSnapshot.status,
        approved_leave_paid: resetSnapshot.approvedLeavePaid,
        weekly_off_days: resetSnapshot.weeklyOffDays,
        created_at: resetSnapshot.createdAt,
        updated_at: resetSnapshot.updatedAt,
        employee_wages: resetSnapshot.employeeWages
      };
      const { error } = await supabase.from('wage_snapshots').upsert([dbData]);
      if (error) {
        console.error('[wageService] Failed to regenerate wages (reset snapshot):', error);
        throw error;
      }
    } else {
      syncService.queueChange('wage_snapshots', 'upsert', resetSnapshot);
    }
    
    // Let's reload to trigger live recalculation logic
    return this.getWagePeriod(businessCode, month);
  },

  // 7. Check if live attendance has changed compared to generated frozen snapshot
  async checkAttendanceChanged(snapshot: WageSnapshot): Promise<boolean> {
    if (snapshot.status === 'Draft') return false;

    const [yearStr, monthStr] = snapshot.month.split('-');
    const year = parseInt(yearStr, 10);
    const monthNum = parseInt(monthStr, 10);

    const settings = {
      approvedLeavePaid: snapshot.approvedLeavePaid,
      weeklyOffDays: snapshot.weeklyOffDays,
      currency: '$'
    };

    const workers = await employeeService.getByBusiness(snapshot.businessCode);
    
    let allAttendance: Attendance[] = [];
    let allLeaves: LeaveRequest[] = [];

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      try {
        const workerIds = workers.map(w => w.id);
        if (workerIds.length > 0) {
          const { data: attData } = await supabase
            .from('attendance')
            .select('*')
            .in('worker_id', workerIds);
          
          allAttendance = (attData || []).map(d => ({
            id: d.id,
            workerId: d.worker_id,
            date: d.date,
            checkIn: d.check_in,
            checkOut: d.check_out,
            status: d.status,
            totalDuration: d.total_duration,
            otHours: d.ot_hours,
            managerNotes: d.manager_notes
          }));

          const { data: leaveData } = await supabase
            .from('leave_requests')
            .select('*')
            .in('worker_id', workerIds);

          allLeaves = (leaveData || []).map(d => ({
            id: d.id,
            workerId: d.worker_id,
            workerName: d.worker_name,
            startDate: d.start_date,
            endDate: d.end_date,
            type: d.type,
            reason: d.reason,
            status: d.status,
            createdAt: d.created_at
          }));
        }
      } catch (err) {
        console.error('[wageService] Failed to load live attendance/leaves from Supabase:', err);
      }
    } else {
      allAttendance = getLocalData<Attendance[]>('attendance', []);
      allLeaves = getLocalData<LeaveRequest[]>('leaves', []);
    }

    // Compare each worker's live math with the frozen snap
    for (const emp of snapshot.employeeWages) {
      const worker = workers.find(w => w.id === emp.workerId);
      if (!worker) continue;

      const leaveDaysCount = calculateApprovedLeaveDays(allLeaves, worker.id, year, monthNum);
      const liveMath = this.calculateLiveEmployeeWage(worker, allAttendance, leaveDaysCount, settings, year, monthNum);

      // Check if core elements (presentDays, hoursWorked) differ
      if (liveMath.presentDays !== emp.presentDays || liveMath.hoursWorked !== emp.hoursWorked || liveMath.approvedLeaves !== emp.approvedLeaves) {
        return true;
      }
    }

    return false;
  },

  // 8. Record a payment on a generated/partially paid wage Snapshot
  async recordWagePayment(
    businessCode: string,
    month: string,
    workerId: string,
    payment: Omit<WagePaymentRecord, 'id'>
  ): Promise<WageSnapshot> {
    const snapshot = await this.getWagePeriod(businessCode, month);
    if (snapshot.status === 'Draft') {
      throw new Error("Cannot record payment on a Draft month. Please generate wages first.");
    }

    const workerWage = snapshot.employeeWages.find(w => w.workerId === workerId);
    if (!workerWage) {
      throw new Error("Employee not found in this wage period.");
    }

    // Append payment
    const newPaymentRecord: WagePaymentRecord = {
      ...payment,
      id: `wpay-${Date.now()}`
    };

    workerWage.payments = [...(workerWage.payments || []), newPaymentRecord];
    workerWage.paidAmount = Math.round(workerWage.payments.reduce((acc, curr) => acc + curr.amount, 0) * 100) / 100;
    
    // Update status
    if (workerWage.paidAmount >= workerWage.finalWage) {
      workerWage.paymentStatus = 'Paid';
    } else if (workerWage.paidAmount > 0) {
      workerWage.paymentStatus = 'Partially Paid';
    } else {
      workerWage.paymentStatus = 'Unpaid';
    }

    // Check if entire business is now fully paid
    const allPaid = snapshot.employeeWages.every(w => w.paymentStatus === 'Paid');
    const updatedStatus = allPaid ? 'Paid' : snapshot.status;

    const updatedSnapshot: WageSnapshot = {
      ...snapshot,
      status: updatedStatus as any,
      updatedAt: new Date().toISOString()
    };

    const key = `wages_snapshot_${businessCode.toUpperCase()}_${month}`;
    setLocalData(key, updatedSnapshot);

    const [y, m] = month.split('-');
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const monthLabel = `${monthNames[parseInt(m, 10) - 1]} ${y}`;

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      // Direct update to wage_snapshots in Supabase
      const dbData = {
        id: updatedSnapshot.id,
        business_code: updatedSnapshot.businessCode.toUpperCase(),
        month: updatedSnapshot.month,
        status: updatedSnapshot.status,
        approved_leave_paid: updatedSnapshot.approvedLeavePaid,
        weekly_off_days: updatedSnapshot.weeklyOffDays,
        created_at: updatedSnapshot.createdAt,
        updated_at: updatedSnapshot.updatedAt,
        employee_wages: updatedSnapshot.employeeWages
      };
      const { error: snapErr } = await supabase.from('wage_snapshots').upsert([dbData]);
      if (snapErr) {
        console.error('[wageService] Failed to record wage snapshot payment in Supabase:', snapErr);
        throw snapErr;
      }

      // Sync status back to general payments list on Supabase
      const { data: existingPay } = await supabase
        .from('payments')
        .select('*')
        .eq('worker_id', workerId)
        .eq('period_name', monthLabel);

      if (existingPay && existingPay.length > 0) {
        const payRecord = existingPay[0];
        const updatedPayItem = {
          ...payRecord,
          status: workerWage.paymentStatus === 'Paid' ? 'Paid' : 'Pending',
          pay_date: payment.paymentDate
        };
        const { error: payErr } = await supabase.from('payments').upsert([updatedPayItem]);
        if (payErr) {
          console.error('[wageService] Failed to update general payment item:', payErr);
          throw payErr;
        }
      }
    } else {
      syncService.queueChange('wage_snapshots', 'upsert', updatedSnapshot);

      // Sync status back to general payments list
      const paymentRecords = getLocalData<any[]>('payments', []);
      const generalPaymentIdx = paymentRecords.findIndex(p => p.workerId === workerId && p.periodName === monthLabel);
      if (generalPaymentIdx >= 0) {
        paymentRecords[generalPaymentIdx].status = workerWage.paymentStatus === 'Paid' ? 'Paid' : 'Pending';
        paymentRecords[generalPaymentIdx].payDate = payment.paymentDate;
        setLocalData('payments', paymentRecords);
        syncService.queueChange('payments', 'upsert', paymentRecords[generalPaymentIdx]);
      }
    }

    // --- TRIGGER NOTIFICATIONS & LIVE ACTIVITIES ---
    // Notification for Owner
    await notificationService.triggerEvent({
      businessCode,
      workerId: 'owner',
      workerName: 'Alex Thompson',
      type: 'WagePaid',
      title: 'Wage Payment Recorded',
      message: `Recorded payment of ${workerWage.paidAmount} for ${workerWage.workerName} via ${payment.paymentMethod}.`
    });

    // Notification for Employee
    await notificationService.triggerEvent({
      businessCode,
      workerId: workerId,
      workerName: workerWage.workerName,
      type: 'WagePaid',
      title: 'Wage Payment Recorded',
      message: `Your payment of ${payment.amount} has been recorded by the manager via ${payment.paymentMethod}. Status: ${workerWage.paymentStatus}`
    });

    return updatedSnapshot;
  },

  // 9. Prepare Reusable Structures for Monthly Wage Summary (Total, Paid, Pending, Partially Paid)
  getWageSummaryReport(snapshot: WageSnapshot) {
    let totalWages = 0;
    let totalPaid = 0;
    let unpaidCount = 0;
    let partialCount = 0;
    let paidCount = 0;

    snapshot.employeeWages.forEach(emp => {
      totalWages += emp.finalWage;
      totalPaid += emp.paidAmount;

      if (emp.paymentStatus === 'Paid') {
        paidCount++;
      } else if (emp.paymentStatus === 'Partially Paid') {
        partialCount++;
      } else {
        unpaidCount++;
      }
    });

    const totalPending = Math.round((totalWages - totalPaid) * 100) / 100;

    return {
      totalWages: Math.round(totalWages * 100) / 100,
      totalPaid: Math.round(totalPaid * 100) / 100,
      totalPending,
      unpaidCount,
      partialCount,
      paidCount,
      totalEmployees: snapshot.employeeWages.length
    };
  }
};

export default wageService;
