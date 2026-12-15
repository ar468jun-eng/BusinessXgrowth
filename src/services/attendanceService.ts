import { supabase, getLocalData, setLocalData, INITIAL_ATTENDANCE, INITIAL_WORKERS } from './supabaseClient';
import { Attendance, Worker } from '../types';
import { syncService } from './syncService';
import wageService from './wageService';
import employeeService from './employeeService';
import { notificationService } from './notificationService';

export function parseCheckInDateTime(timeStr: string, dateStr: string): Date {
  if (!timeStr) return new Date();
  const trimmed = timeStr.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  const [year, month, day] = dateStr.split('-').map(Number);

  if (match) {
    let hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);
    const seconds = match[3] ? parseInt(match[3], 10) : 0;
    const modifier = match[4]?.toUpperCase();

    if (modifier === 'PM' && hours < 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;

    return new Date(year, (month || 1) - 1, day || 1, hours, minutes, seconds, 0);
  }

  // Fallback split
  const [time, modifier] = trimmed.split(' ');
  let [hours, minutes] = (time || '00:00').split(':').map(Number);
  if (modifier === 'PM' && hours < 12) hours += 12;
  if (modifier === 'AM' && hours === 12) hours = 0;
  return new Date(year, (month || 1) - 1, day || 1, hours || 0, minutes || 0, 0, 0);
}

export function calculateElapsedSeconds(checkInStr: string, dateStr: string): number {
  try {
    const checkInDate = parseCheckInDateTime(checkInStr, dateStr);
    const diffMs = Date.now() - checkInDate.getTime();
    return diffMs > 0 ? Math.floor(diffMs / 1000) : 0;
  } catch (e) {
    return 0;
  }
}

export function calculateDuration(
  checkInStr: string,
  checkInDateStr: string,
  checkOutStr: string,
  checkOutDateStr: string
): string {
  try {
    const start = parseCheckInDateTime(checkInStr, checkInDateStr);
    const end = parseCheckInDateTime(checkOutStr, checkOutDateStr);
    let diffMs = end.getTime() - start.getTime();
    if (diffMs < 0) diffMs = 0;
    const totalMinutes = Math.floor(diffMs / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${hours}h ${minutes}m`;
  } catch (e) {
    return '0h 0m';
  }
}

export const attendanceService = {
  /**
   * Authoritative Punch In operation.
   * 1. Verifies existing records in Supabase to strictly prevent duplicates.
   * 2. Persists the record directly to Supabase.
   * 3. Syncs to local cache for offline resilience.
   */
  async punchIn(
    workerId: string,
    businessCode: string,
    date: string,
    timeStr: string,
    locationData?: {
      workplaceId?: string;
      workplaceName?: string;
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      distance?: number;
      withinGeofence?: boolean;
      status?: 'VERIFIED' | 'OUTSIDE_RADIUS' | 'INSUFFICIENT_ACCURACY' | 'PERMISSION_DENIED' | 'LOCATION_UNAVAILABLE' | 'MANUAL_ENTRY';
      approvalStatus?: 'APPROVED' | 'PENDING_APPROVAL' | 'REJECTED';
      approvalReason?: string;
      isFieldDuty?: boolean;
      clientVisitPurpose?: string;
    }
  ): Promise<Attendance> {
    if (!workerId) {
      throw new Error('Worker ID is required to punch in.');
    }

    // 1. Authoritative check in Supabase
    if (supabase) {
      // Check if a record already exists for this worker on this date
      const { data: existing, error: checkError } = await supabase
        .from('attendance')
        .select('*')
        .eq('worker_id', workerId)
        .eq('date', date)
        .maybeSingle();

      if (checkError) {
        console.error('[attendanceService] Error checking existing attendance in Supabase:', checkError);
        throw new Error(`Failed to verify attendance status: ${checkError.message}`);
      }

      if (existing) {
        // If already punched in and punched out
        if (existing.check_in && existing.check_out) {
          throw new Error("Today's attendance is already completed.");
        }

        // If already punched in and currently active
        if (existing.check_in && !existing.check_out) {
          throw new Error('You are already punched in for today.');
        }

        // If a placeholder record exists (e.g., manager created), update it
        const { data: updated, error: updateError } = await supabase
          .from('attendance')
          .update({
            check_in: timeStr,
            status: 'Present'
          })
          .eq('id', existing.id)
          .select()
          .single();

        if (updateError) {
          console.error('[attendanceService] Failed to update placeholder attendance:', updateError);
          throw new Error(`Punch In failed: ${updateError.message}`);
        }

        const result: Attendance = {
          id: updated.id,
          workerId: updated.worker_id,
          date: updated.date,
          checkIn: updated.check_in,
          checkOut: updated.check_out,
          status: updated.status,
          totalDuration: updated.total_duration,
          otHours: updated.ot_hours,
          managerNotes: updated.manager_notes,
          autoCheckedOut: updated.manager_notes?.includes('Auto Checked Out') || false,
          workplaceId: locationData?.workplaceId,
          workplaceName: locationData?.workplaceName,
          checkInLatitude: locationData?.latitude,
          checkInLongitude: locationData?.longitude,
          checkInAccuracy: locationData?.accuracy,
          checkInDistance: locationData?.distance,
          checkInWithinGeofence: locationData?.withinGeofence,
          checkInStatus: locationData?.status,
          approvalStatus: locationData?.approvalStatus,
          approvalReason: locationData?.approvalReason,
          isFieldDuty: locationData?.isFieldDuty,
          clientVisitPurpose: locationData?.clientVisitPurpose,
        };

        this.updateLocalCache(result);
        return result;
      }

      // No record exists: create new punch in record
      const id = `att-${workerId}-${date}`;
      const dbPayload = {
        id,
        worker_id: workerId,
        date,
        check_in: timeStr,
        check_out: null,
        status: 'Present',
        total_duration: null,
        ot_hours: null,
        manager_notes: locationData?.approvalStatus === 'PENDING_APPROVAL' ? 'Pending Manager Review (Outside Geofence)' : null
      };

      const { data: inserted, error: insertError } = await supabase
        .from('attendance')
        .upsert([dbPayload], { onConflict: 'id' })
        .select()
        .single();

      if (insertError) {
        console.error('[attendanceService] Supabase punch in insert failed:', insertError);
        throw new Error(`Punch In failed: ${insertError.message}`);
      }

      const result: Attendance = {
        id: inserted.id,
        workerId: inserted.worker_id,
        date: inserted.date,
        checkIn: inserted.check_in,
        checkOut: inserted.check_out,
        status: inserted.status,
        totalDuration: inserted.total_duration,
        otHours: inserted.ot_hours,
        managerNotes: inserted.manager_notes,
        autoCheckedOut: false,
        workplaceId: locationData?.workplaceId,
        workplaceName: locationData?.workplaceName,
        checkInLatitude: locationData?.latitude,
        checkInLongitude: locationData?.longitude,
        checkInAccuracy: locationData?.accuracy,
        checkInDistance: locationData?.distance,
        checkInWithinGeofence: locationData?.withinGeofence,
        checkInStatus: locationData?.status,
        approvalStatus: locationData?.approvalStatus,
        approvalReason: locationData?.approvalReason,
        isFieldDuty: locationData?.isFieldDuty,
        clientVisitPurpose: locationData?.clientVisitPurpose,
      };

      this.updateLocalCache(result);

      // Trigger event notification asynchronously
      if (businessCode) {
        try {
          notificationService.triggerEvent({
            businessCode,
            workerId,
            workerName: 'Employee',
            type: 'PunchIn',
            title: 'Employee Punched In',
            message: `Employee ${workerId} clocked in at ${timeStr}.`,
            date
          }).catch(e => console.warn('[attendanceService] PunchIn notification warn:', e));
        } catch (e) {
          // ignore notification failure
        }
      }

      return result;
    }

    // Fallback if offline/no Supabase client
    const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
    const existing = list.find(a => a.workerId === workerId && a.date === date);
    if (existing?.checkIn && existing?.checkOut) {
      throw new Error("Today's attendance is already completed.");
    }
    if (existing?.checkIn && !existing?.checkOut) {
      throw new Error('You are already punched in for today.');
    }

    const newRecord: Attendance = {
      id: `att-${workerId}-${date}`,
      workerId,
      date,
      checkIn: timeStr,
      status: 'Present',
      autoCheckedOut: false
    };
    list.push(newRecord);
    setLocalData('attendance', list);
    syncService.queueChange('attendance', 'upsert', newRecord);
    return newRecord;
  },

  /**
   * Authoritative Punch Out operation.
   * 1. Finds the currently open attendance record in Supabase.
   * 2. Calculates total worked duration.
   * 3. Updates the record in Supabase.
   * 4. Syncs to local cache.
   */
  async punchOut(
    workerId: string,
    businessCode: string,
    date: string,
    timeStr: string,
    locationData?: {
      latitude?: number;
      longitude?: number;
      accuracy?: number;
      distance?: number;
      withinGeofence?: boolean;
    }
  ): Promise<Attendance> {
    if (!workerId) {
      throw new Error('Worker ID is required to punch out.');
    }

    if (supabase) {
      // 1. Locate the open attendance record
      // Try today's date first
      let { data: openRec, error: findError } = await supabase
        .from('attendance')
        .select('*')
        .eq('worker_id', workerId)
        .eq('date', date)
        .maybeSingle();

      if (findError) {
        console.error('[attendanceService] Error finding attendance record:', findError);
        throw new Error(`Failed to find attendance record: ${findError.message}`);
      }

      // If not found or if today's record has no check_in, check for any unclosed record
      if (!openRec || !openRec.check_in) {
        const { data: unclosed, error: unclosedError } = await supabase
          .from('attendance')
          .select('*')
          .eq('worker_id', workerId)
          .is('check_out', null)
          .not('check_in', 'is', null)
          .order('date', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (unclosedError) {
          console.error('[attendanceService] Error finding unclosed record:', unclosedError);
        } else if (unclosed) {
          openRec = unclosed;
        }
      }

      if (!openRec || !openRec.check_in) {
        throw new Error('No active punch-in found. Please punch in first.');
      }

      if (openRec.check_out) {
        throw new Error("Today's attendance is already completed.");
      }

      // 2. Calculate duration
      const duration = calculateDuration(openRec.check_in, openRec.date, timeStr, date);

      // 3. Update in Supabase
      const updateData = {
        check_out: timeStr,
        total_duration: duration,
        status: 'Present',
        manager_notes: openRec.manager_notes || 'Daily shift completed'
      };

      const { data: updated, error: updateError } = await supabase
        .from('attendance')
        .update(updateData)
        .eq('id', openRec.id)
        .select()
        .single();

      if (updateError) {
        console.error('[attendanceService] Supabase punch out update failed:', updateError);
        throw new Error(`Punch Out failed: ${updateError.message}`);
      }

      const result: Attendance = {
        id: updated.id,
        workerId: updated.worker_id,
        date: updated.date,
        checkIn: updated.check_in,
        checkOut: updated.check_out,
        status: updated.status,
        totalDuration: updated.total_duration,
        otHours: updated.ot_hours,
        managerNotes: updated.manager_notes,
        autoCheckedOut: updated.manager_notes?.includes('Auto Checked Out') || false,
        workplaceId: openRec.workplace_id,
        workplaceName: openRec.workplace_name,
        checkInLatitude: openRec.check_in_latitude,
        checkInLongitude: openRec.check_in_longitude,
        checkInAccuracy: openRec.check_in_accuracy,
        checkInDistance: openRec.check_in_distance,
        checkInWithinGeofence: openRec.check_in_within_geofence,
        checkOutLatitude: locationData?.latitude,
        checkOutLongitude: locationData?.longitude,
        checkOutAccuracy: locationData?.accuracy,
        checkOutDistance: locationData?.distance,
        checkOutWithinGeofence: locationData?.withinGeofence,
      };

      this.updateLocalCache(result);

      // Trigger notification asynchronously
      if (businessCode) {
        try {
          notificationService.triggerEvent({
            businessCode,
            workerId,
            workerName: 'Employee',
            type: 'PunchOut',
            title: 'Employee Punched Out',
            message: `Employee ${workerId} clocked out at ${timeStr}. Total: ${duration}.`,
            date,
            duration
          }).catch(e => console.warn('[attendanceService] PunchOut notification warn:', e));
        } catch (e) {
          // ignore
        }
      }

      return result;
    }

    // Local fallback
    const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
    const idx = list.findIndex(a => a.workerId === workerId && a.checkIn && !a.checkOut);
    if (idx === -1) {
      throw new Error('No active punch-in found. Please punch in first.');
    }
    const current = list[idx];
    const duration = calculateDuration(current.checkIn!, current.date, timeStr, date);
    const updated: Attendance = {
      ...current,
      checkOut: timeStr,
      totalDuration: duration,
      managerNotes: current.managerNotes || 'Daily shift completed',
      checkOutLatitude: locationData?.latitude,
      checkOutLongitude: locationData?.longitude,
      checkOutAccuracy: locationData?.accuracy,
      checkOutDistance: locationData?.distance,
      checkOutWithinGeofence: locationData?.withinGeofence,
    };
    list[idx] = updated;
    setLocalData('attendance', list);
    syncService.queueChange('attendance', 'upsert', updated);
    return updated;
  },

  /**
   * Retrieves today's active or completed attendance record directly from Supabase.
   */
  async getTodayAttendance(workerId: string, todayDate: string): Promise<Attendance | null> {
    if (!workerId) return null;

    if (supabase) {
      try {
        // Query today's record
        const { data, error } = await supabase
          .from('attendance')
          .select('*')
          .eq('worker_id', workerId)
          .eq('date', todayDate)
          .maybeSingle();

        if (error) {
          console.error('[attendanceService] getTodayAttendance error:', error);
        } else if (data) {
          const rec: Attendance = {
            id: data.id,
            workerId: data.worker_id,
            date: data.date,
            checkIn: data.check_in,
            checkOut: data.check_out,
            status: data.status,
            totalDuration: data.total_duration,
            otHours: data.ot_hours,
            managerNotes: data.manager_notes,
            autoCheckedOut: data.manager_notes?.includes('Auto Checked Out') || false
          };
          this.updateLocalCache(rec);
          return rec;
        }

        // If no record today, check for any unclosed session from previous day
        const { data: openSession, error: openError } = await supabase
          .from('attendance')
          .select('*')
          .eq('worker_id', workerId)
          .is('check_out', null)
          .not('check_in', 'is', null)
          .order('date', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!openError && openSession) {
          const rec: Attendance = {
            id: openSession.id,
            workerId: openSession.worker_id,
            date: openSession.date,
            checkIn: openSession.check_in,
            checkOut: openSession.check_out,
            status: openSession.status,
            totalDuration: openSession.total_duration,
            otHours: openSession.ot_hours,
            managerNotes: openSession.manager_notes,
            autoCheckedOut: openSession.manager_notes?.includes('Auto Checked Out') || false
          };
          this.updateLocalCache(rec);
          return rec;
        }
      } catch (err) {
        console.error('[attendanceService] getTodayAttendance exception:', err);
      }
    }

    // Local fallback
    const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
    const todayRec = list.find(a => a.workerId === workerId && a.date === todayDate);
    if (todayRec) return todayRec;
    const openRec = list.find(a => a.workerId === workerId && a.checkIn && !a.checkOut);
    return openRec || null;
  },

  // Helper to keep local cache in sync
  updateLocalCache(record: Attendance): void {
    try {
      const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
      const existingIdx = list.findIndex(a => a.id === record.id || (a.workerId === record.workerId && a.date === record.date));
      if (existingIdx >= 0) {
        list[existingIdx] = { ...list[existingIdx], ...record };
      } else {
        list.push(record);
      }
      setLocalData('attendance', list);
    } catch (e) {
      console.warn('[attendanceService] updateLocalCache error:', e);
    }
  },

  // Punch In / Punch Out general upsert (Clean schema, no invalid columns)
  async logAttendance(attendance: Omit<Attendance, 'id'> & { id?: string }): Promise<Attendance> {
    const id = attendance.id || `att-${attendance.workerId}-${attendance.date}`;

    // Format manager_notes to include auto checkout flag if set
    let managerNotes = attendance.managerNotes;
    if (attendance.autoCheckedOut && (!managerNotes || !managerNotes.includes('Auto Checked Out'))) {
      managerNotes = managerNotes ? `${managerNotes} | Auto Checked Out` : 'Auto Checked Out';
    }

    if (supabase) {
      const dbData = {
        id,
        worker_id: attendance.workerId,
        date: attendance.date,
        check_in: attendance.checkIn || null,
        check_out: attendance.checkOut || null,
        status: attendance.status || 'Present',
        total_duration: attendance.totalDuration || null,
        ot_hours: attendance.otHours || null,
        manager_notes: managerNotes || null
      };

      const { data, error } = await supabase
        .from('attendance')
        .upsert([dbData], { onConflict: 'id' })
        .select()
        .single();

      if (error) {
        console.error('[attendanceService] Supabase logAttendance failed:', error);
        throw error;
      }

      const result: Attendance = {
        id: data.id,
        workerId: data.worker_id,
        date: data.date,
        checkIn: data.check_in,
        checkOut: data.check_out,
        status: data.status,
        totalDuration: data.total_duration,
        otHours: data.ot_hours,
        managerNotes: data.manager_notes,
        autoCheckedOut: data.manager_notes?.includes('Auto Checked Out') || false
      };

      this.updateLocalCache(result);
      return result;
    }

    const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
    const existingIdx = list.findIndex(a => a.workerId === attendance.workerId && a.date === attendance.date);

    let updatedItem: Attendance;

    if (existingIdx >= 0) {
      updatedItem = {
        ...list[existingIdx],
        ...attendance,
        id: list[existingIdx].id || id,
        managerNotes
      };
      list[existingIdx] = updatedItem;
    } else {
      updatedItem = {
        id,
        ...attendance,
        managerNotes
      };
      list.push(updatedItem);
    }

    setLocalData('attendance', list);
    syncService.queueChange('attendance', 'upsert', updatedItem);
    return updatedItem;
  },

  // Process Automatic Checkouts for unclosed shifts exceeding configured max shift duration
  async processAutoCheckouts(businessCode: string): Promise<Attendance[]> {
    if (!businessCode) return [];
    try {
      const settings = await wageService.getSettings(businessCode);
      const maxShiftHours = settings?.maxShiftDurationHours ?? 14;

      const workers = await employeeService.getByBusiness(businessCode);
      const workerMap = new Map<string, Worker>();
      workers.forEach(w => workerMap.set(w.id, w));
      const workerIds = Array.from(workerMap.keys());
      if (workerIds.length === 0) return [];

      let unclosedRecords: Attendance[] = [];

      if (supabase) {
        const { data, error } = await supabase
          .from('attendance')
          .select('*')
          .in('worker_id', workerIds)
          .not('check_in', 'is', null)
          .is('check_out', null);

        if (!error && data) {
          unclosedRecords = data.map(d => ({
            id: d.id,
            workerId: d.worker_id,
            date: d.date,
            checkIn: d.check_in,
            checkOut: d.check_out,
            status: d.status,
            totalDuration: d.total_duration,
            otHours: d.ot_hours,
            managerNotes: d.manager_notes,
            autoCheckedOut: d.manager_notes?.includes('Auto Checked Out') || false
          }));
        }
      } else {
        const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
        const workerSet = new Set(workerIds);
        unclosedRecords = list.filter(a => workerSet.has(a.workerId) && a.checkIn && !a.checkOut);
      }

      const autoCheckedRecords: Attendance[] = [];

      for (const record of unclosedRecords) {
        if (!record.checkIn || record.checkOut) continue;

        const elapsedSeconds = calculateElapsedSeconds(record.checkIn, record.date);
        const maxShiftSeconds = maxShiftHours * 3600;

        if (elapsedSeconds >= maxShiftSeconds) {
          const checkInDate = parseCheckInDateTime(record.checkIn, record.date);
          const autoCheckoutDate = new Date(checkInDate.getTime() + maxShiftHours * 3600 * 1000);

          const checkOutTimeStr = autoCheckoutDate.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
          });

          const worker = workerMap.get(record.workerId);
          const workerName = worker?.fullName || 'Employee';

          const updatedRecord: Attendance = {
            ...record,
            checkOut: checkOutTimeStr,
            status: 'Present',
            totalDuration: `${maxShiftHours}h 00m`,
            managerNotes: record.managerNotes 
              ? `${record.managerNotes} | Auto Checked Out (Max Shift Exceeded)`
              : 'Auto Checked Out (Max Shift Exceeded)',
            autoCheckedOut: true
          };

          await this.logAttendance(updatedRecord);
          autoCheckedRecords.push(updatedRecord);

          await notificationService.triggerEvent({
            businessCode,
            workerId: record.workerId,
            workerName,
            type: 'AutoCheckOut',
            title: '⚠️ Auto Checked Out',
            message: `${workerName} was automatically checked out after exceeding the maximum shift duration of ${maxShiftHours} hours.`,
            duration: `${maxShiftHours} hours`,
            date: record.date,
            managerNotes: 'Auto Checked Out'
          });
        }
      }

      return autoCheckedRecords;
    } catch (err) {
      console.error('[attendanceService] processAutoCheckouts error:', err);
      return [];
    }
  },

  // Get Attendance history for Worker directly from Supabase
  async getByWorker(workerId: string): Promise<Attendance[]> {
    if (supabase) {
      const { data, error } = await supabase
        .from('attendance')
        .select('*')
        .eq('worker_id', workerId)
        .order('date', { ascending: false });
      if (error) throw error;
      const list = data.map(d => ({
        id: d.id,
        workerId: d.worker_id,
        date: d.date,
        checkIn: d.check_in,
        checkOut: d.check_out,
        status: d.status,
        totalDuration: d.total_duration,
        otHours: d.ot_hours,
        managerNotes: d.manager_notes,
        autoCheckedOut: d.manager_notes?.includes('Auto Checked Out') || false
      }));

      // Cache locally
      list.forEach(item => this.updateLocalCache(item));
      return list;
    } else {
      const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
      return list.filter(a => a.workerId === workerId).map(a => ({
        ...a,
        autoCheckedOut: a.autoCheckedOut ?? (a.managerNotes?.includes('Auto Checked Out') || false)
      }));
    }
  },

  // Get all attendance for a business on a specific date directly from Supabase
  async getBusinessAttendanceForDate(businessCode: string, dateStr: string): Promise<Attendance[]> {
    // Process any pending auto-checkouts first
    await this.processAutoCheckouts(businessCode);

    if (supabase) {
      const { data: workers, error: workersError } = await supabase
        .from('workers')
        .select('id')
        .eq('business_code', businessCode);
      if (workersError) throw workersError;
      if (!workers || workers.length === 0) return [];

      const workerIds = workers.map(w => w.id);

      const { data, error } = await supabase
        .from('attendance')
        .select('*')
        .in('worker_id', workerIds)
        .eq('date', dateStr);
      if (error) throw error;

      return data.map(d => ({
        id: d.id,
        workerId: d.worker_id,
        date: d.date,
        checkIn: d.check_in,
        checkOut: d.check_out,
        status: d.status,
        totalDuration: d.total_duration,
        otHours: d.ot_hours,
        managerNotes: d.manager_notes,
        autoCheckedOut: d.manager_notes?.includes('Auto Checked Out') || false
      }));
    } else {
      const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
      const workersList = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      const businessWorkerIds = workersList
        .filter(w => w.businessCode.toUpperCase() === businessCode.toUpperCase())
        .map(w => w.id);
      return list.filter(a => businessWorkerIds.includes(a.workerId) && a.date === dateStr).map(a => ({
        ...a,
        autoCheckedOut: a.autoCheckedOut ?? (a.managerNotes?.includes('Auto Checked Out') || false)
      }));
    }
  },

  // Get all attendance for a business within a date range (e.g. for weekly working hours summary)
  async getBusinessAttendanceForDateRange(businessCode: string, startDate: string, endDate: string): Promise<Attendance[]> {
    if (supabase) {
      const { data: workers, error: workersError } = await supabase
        .from('workers')
        .select('id')
        .eq('business_code', businessCode);
      if (workersError) throw workersError;
      if (!workers || workers.length === 0) return [];

      const workerIds = workers.map(w => w.id);

      const { data, error } = await supabase
        .from('attendance')
        .select('*')
        .in('worker_id', workerIds)
        .gte('date', startDate)
        .lte('date', endDate);
      if (error) throw error;

      return (data || []).map(d => ({
        id: d.id,
        workerId: d.worker_id,
        date: d.date,
        checkIn: d.check_in,
        checkOut: d.check_out,
        status: d.status,
        totalDuration: d.total_duration,
        otHours: d.ot_hours,
        managerNotes: d.manager_notes,
        autoCheckedOut: d.manager_notes?.includes('Auto Checked Out') || false
      }));
    } else {
      const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
      const workersList = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      const businessWorkerIds = workersList
        .filter(w => w.businessCode.toUpperCase() === businessCode.toUpperCase())
        .map(w => w.id);
      return list
        .filter(a => businessWorkerIds.includes(a.workerId) && a.date >= startDate && a.date <= endDate)
        .map(a => ({
          ...a,
          autoCheckedOut: a.autoCheckedOut ?? (a.managerNotes?.includes('Auto Checked Out') || false)
        }));
    }
  },

  // Delete Attendance Record
  async deleteAttendance(id: string): Promise<void> {
    if (supabase) {
      try {
        await supabase.from('attendance').delete().eq('id', id);
      } catch (err) {
        console.error('[attendanceService] Error deleting attendance record in Supabase:', err);
      }
    }
    const list = getLocalData<Attendance[]>('attendance', INITIAL_ATTENDANCE);
    const updated = list.filter(a => a.id !== id);
    setLocalData('attendance', updated);
    syncService.queueChange('attendance', 'delete', { id } as any);
  }
};

export default attendanceService;
