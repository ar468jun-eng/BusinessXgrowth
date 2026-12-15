import { supabase, getLocalData, setLocalData, INITIAL_CORRECTIONS, INITIAL_LEAVES, INITIAL_WORKERS, CONFIG } from './supabaseClient';
import { CorrectionRequest, LeaveRequest } from '../types';
import { syncService } from './syncService';
import { notificationService } from './notificationService';

export const requestService = {
  // Submit correction request
  async submitCorrection(request: Omit<CorrectionRequest, 'id' | 'createdAt'>): Promise<CorrectionRequest> {
    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const formattedCreatedAt = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric'
      }) + ' ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

      const newReq: CorrectionRequest = {
        ...request,
        id: `cor-${Date.now()}`,
        createdAt: formattedCreatedAt
      };

      const dbData = {
        id: newReq.id,
        worker_id: newReq.workerId,
        worker_name: newReq.workerName,
        date: newReq.date,
        current_check_in: newReq.currentCheckIn,
        current_check_out: newReq.currentCheckOut,
        requested_check_in: newReq.requestedCheckIn,
        requested_check_out: newReq.requestedCheckOut,
        reason: newReq.reason,
        status: newReq.status,
        created_at: newReq.createdAt,
        attendance_id: newReq.attendanceId,
        processed_by: newReq.processedBy,
        processed_at: newReq.processedAt,
        manager_notes: newReq.managerNotes
      };

      const { error } = await supabase.from('corrections').upsert([dbData]);
      if (error) {
        console.error('[requestService] Direct Supabase submitCorrection failed:', error);
        throw error;
      }
      
      // Trigger event for business notification & activity log
      try {
        let businessCode = '';
        let workerName = request.workerName || 'Employee';

        if (supabase) {
          const { data: wData } = await supabase
            .from('workers')
            .select('business_code, full_name')
            .eq('id', request.workerId)
            .limit(1);
          if (wData && wData[0]) {
            businessCode = wData[0].business_code;
            workerName = wData[0].full_name;
            newReq.workerName = workerName;
            dbData.worker_name = workerName;
          }
        }

        if (!businessCode) {
          const workers = getLocalData<any[]>('workers', []);
          const worker = workers.find((w: any) => w.id === request.workerId);
          businessCode = worker?.businessCode || getLocalData<string>('business_code', '');
        }

        if (businessCode) {
          await notificationService.triggerEvent({
            businessCode,
            workerId: request.workerId,
            workerName,
            type: 'CorrectionRequest',
            title: 'Attendance Correction Requested',
            message: `${workerName} requested correction for date ${request.date}. Reason: ${request.reason}`,
            referenceId: newReq.id,
            date: request.date,
            reason: request.reason
          });
        }
      } catch (err) {
        console.warn('[requestService] Failed to trigger event for correction request:', err);
      }

      return newReq;
    }

    const formattedCreatedAt = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric'
    }) + ' ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    const list = getLocalData<CorrectionRequest[]>('corrections', INITIAL_CORRECTIONS);
    const newReq: CorrectionRequest = {
      ...request,
      id: `cor-${Date.now()}`,
      createdAt: formattedCreatedAt
    };
    list.push(newReq);
    setLocalData('corrections', list);

    syncService.queueChange('corrections', 'upsert', newReq);

    // Trigger event for business notification & activity log
    try {
      const workers = getLocalData<any[]>('workers', []);
      const worker = workers.find((w: any) => w.id === request.workerId);
      const businessCode = worker?.businessCode || getLocalData<string>('business_code', '');

      if (businessCode) {
        await notificationService.triggerEvent({
          businessCode,
          workerId: request.workerId,
          workerName: request.workerName || 'Employee',
          type: 'CorrectionRequest',
          title: 'Attendance Correction Requested',
          message: `${request.workerName || 'An employee'} requested correction for date ${request.date}. Reason: ${request.reason}`,
          referenceId: newReq.id,
          date: request.date,
          reason: request.reason
        });
      }
    } catch (err) {
      console.warn('[requestService] Failed to trigger event for correction request:', err);
    }

    return newReq;
  },

  // Submit leave request
  async submitLeave(request: Omit<LeaveRequest, 'id' | 'createdAt'>): Promise<LeaveRequest> {
    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const formattedCreatedAt = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric'
      }) + ' ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

      const newReq: LeaveRequest = {
        ...request,
        id: `lv-${Date.now()}`,
        createdAt: formattedCreatedAt
      };

      const dbData = {
        id: newReq.id,
        worker_id: newReq.workerId,
        worker_name: newReq.workerName,
        start_date: newReq.startDate,
        end_date: newReq.endDate,
        type: newReq.type,
        reason: newReq.reason,
        status: newReq.status,
        created_at: newReq.createdAt
      };

      const { error } = await supabase.from('leave_requests').upsert([dbData]);
      if (error) {
        console.error('[requestService] Direct Supabase submitLeave failed:', error);
        throw error;
      }

      // Trigger event for business notification & activity log
      try {
        let businessCode = '';
        let workerName = request.workerName || 'Employee';

        if (supabase) {
          const { data: wData } = await supabase
            .from('workers')
            .select('business_code, full_name')
            .eq('id', request.workerId)
            .limit(1);
          if (wData && wData[0]) {
            businessCode = wData[0].business_code;
            workerName = wData[0].full_name;
            newReq.workerName = workerName;
            dbData.worker_name = workerName;
          }
        }

        if (!businessCode) {
          const workers = getLocalData<any[]>('workers', []);
          const worker = workers.find((w: any) => w.id === request.workerId);
          businessCode = worker?.businessCode || getLocalData<string>('business_code', '');
        }

        if (businessCode) {
          await notificationService.triggerEvent({
            businessCode,
            workerId: request.workerId,
            workerName,
            type: 'LeaveRequest',
            title: 'Leave Requested',
            message: `${workerName} requested leave from ${request.startDate} to ${request.endDate}. Reason: ${request.reason}`,
            referenceId: newReq.id,
            startDate: request.startDate,
            endDate: request.endDate,
            reason: request.reason
          });
        }
      } catch (err) {
        console.warn('[requestService] Failed to trigger event for leave request:', err);
      }

      return newReq;
    }

    const formattedCreatedAt = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric'
    }) + ' ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    const list = getLocalData<LeaveRequest[]>('leaves', INITIAL_LEAVES);
    const newReq: LeaveRequest = {
      ...request,
      id: `lv-${Date.now()}`,
      createdAt: formattedCreatedAt
    };
    list.push(newReq);
    setLocalData('leaves', list);

    syncService.queueChange('leave_requests', 'upsert', newReq);

    // Trigger event for business notification & activity log
    try {
      const workers = getLocalData<any[]>('workers', []);
      const worker = workers.find((w: any) => w.id === request.workerId);
      const businessCode = worker?.businessCode || getLocalData<string>('business_code', '');

      if (businessCode) {
        await notificationService.triggerEvent({
          businessCode,
          workerId: request.workerId,
          workerName: request.workerName || 'Employee',
          type: 'LeaveRequest',
          title: 'Leave Requested',
          message: `${request.workerName || 'An employee'} requested leave from ${request.startDate} to ${request.endDate}. Reason: ${request.reason}`,
          referenceId: newReq.id,
          startDate: request.startDate,
          endDate: request.endDate,
          reason: request.reason
        });
      }
    } catch (err) {
      console.warn('[requestService] Failed to trigger event for leave request:', err);
    }

    return newReq;
  },

  // Get Corrections (filtered strictly by businessCode if provided)
  async getCorrections(businessCode?: string): Promise<CorrectionRequest[]> {
    if (supabase) {
      if (businessCode) {
        // 1. Fetch only workers belonging to this business
        const { data: workers, error: workersErr } = await supabase
          .from('workers')
          .select('id, full_name')
          .eq('business_code', businessCode);
        if (workersErr) throw workersErr;
        if (!workers || workers.length === 0) return [];

        const workerMap = new Map<string, string>();
        workers.forEach(w => workerMap.set(w.id, w.full_name));
        const workerIds = workers.map(w => w.id);

        // 2. Query corrections strictly belonging to these workers
        const { data, error } = await supabase
          .from('corrections')
          .select('*')
          .in('worker_id', workerIds)
          .order('created_at', { ascending: false });
        if (error) throw error;

        return (data || []).map(d => ({
          id: d.id,
          workerId: d.worker_id,
          workerName: workerMap.get(d.worker_id) || d.worker_name,
          date: d.date,
          currentCheckIn: d.current_check_in,
          currentCheckOut: d.current_check_out,
          requestedCheckIn: d.requested_check_in,
          requestedCheckOut: d.requested_check_out,
          reason: d.reason,
          status: d.status,
          createdAt: d.created_at,
          attendanceId: d.attendance_id,
          processedBy: d.processed_by,
          processedAt: d.processed_at,
          managerNotes: d.manager_notes
        }));
      }

      const { data, error } = await supabase
        .from('corrections')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []).map(d => ({
        id: d.id,
        workerId: d.worker_id,
        workerName: d.worker_name,
        date: d.date,
        currentCheckIn: d.current_check_in,
        currentCheckOut: d.current_check_out,
        requestedCheckIn: d.requested_check_in,
        requestedCheckOut: d.requested_check_out,
        reason: d.reason,
        status: d.status,
        createdAt: d.created_at,
        attendanceId: d.attendance_id,
        processedBy: d.processed_by,
        processedAt: d.processed_at,
        managerNotes: d.manager_notes
      }));
    } else {
      const list = getLocalData<CorrectionRequest[]>('corrections', INITIAL_CORRECTIONS);
      if (businessCode) {
        const workers = getLocalData<any[]>('workers', INITIAL_WORKERS);
        const bWorkerIds = workers
          .filter(w => w.businessCode && w.businessCode.toUpperCase() === businessCode.toUpperCase())
          .map(w => w.id);
        return list.filter(c => bWorkerIds.includes(c.workerId));
      }
      return list;
    }
  },

  // Get Corrections by specific Worker ID
  async getCorrectionsByWorker(workerId: string): Promise<CorrectionRequest[]> {
    if (supabase) {
      const { data, error } = await supabase
        .from('corrections')
        .select('*')
        .eq('worker_id', workerId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      // Validate accurate worker name from worker record
      const { data: worker } = await supabase
        .from('workers')
        .select('full_name')
        .eq('id', workerId)
        .limit(1);
      const realName = worker?.[0]?.full_name;

      return (data || []).map(d => ({
        id: d.id,
        workerId: d.worker_id,
        workerName: realName || d.worker_name,
        date: d.date,
        currentCheckIn: d.current_check_in,
        currentCheckOut: d.current_check_out,
        requestedCheckIn: d.requested_check_in,
        requestedCheckOut: d.requested_check_out,
        reason: d.reason,
        status: d.status,
        createdAt: d.created_at,
        attendanceId: d.attendance_id,
        processedBy: d.processed_by,
        processedAt: d.processed_at,
        managerNotes: d.manager_notes
      }));
    } else {
      const list = getLocalData<CorrectionRequest[]>('corrections', INITIAL_CORRECTIONS);
      return list.filter(c => c.workerId === workerId);
    }
  },

  // Approve/Reject Correction
  async updateCorrectionStatus(
    id: string, 
    status: 'Approved' | 'Rejected', 
    processedBy?: string, 
    managerNotes?: string
  ): Promise<void> {
    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const processedAt = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: '2-digit',
        year: 'numeric'
      }) + ' ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

      // Fetch existing correction request to get complete details
      const { data, error: fetchErr } = await supabase.from('corrections').select('*').eq('id', id);
      if (fetchErr) throw fetchErr;
      if (!data || data.length === 0) throw new Error('Correction request not found');

      const existing = data[0];
      const dbData = {
        ...existing,
        status,
        processed_by: processedBy,
        processed_at: processedAt,
        manager_notes: managerNotes
      };

      const { error } = await supabase.from('corrections').upsert([dbData]);
      if (error) {
        console.error('[requestService] Direct Supabase updateCorrectionStatus failed:', error);
        throw error;
      }
      return;
    }

    const processedAt = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric'
    }) + ' ' + new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    const list = getLocalData<CorrectionRequest[]>('corrections', INITIAL_CORRECTIONS);
    const idx = list.findIndex(c => c.id === id);
    if (idx >= 0) {
      list[idx].status = status;
      list[idx].processedBy = processedBy;
      list[idx].processedAt = processedAt;
      list[idx].managerNotes = managerNotes;
      setLocalData('corrections', list);
      
      syncService.queueChange('corrections', 'upsert', list[idx]);
    }
  },

  // Get leaves by worker ID
  async getLeavesByWorker(workerId: string): Promise<LeaveRequest[]> {
    if (supabase) {
      const { data, error } = await supabase
        .from('leave_requests')
        .select('*')
        .eq('worker_id', workerId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []).map(d => ({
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
    const all = getLocalData<LeaveRequest[]>('leaves', INITIAL_LEAVES);
    return all.filter(l => l.workerId === workerId);
  },

  // Get leaves (optionally scoped to a specific business)
  async getLeaveRequests(businessCode?: string): Promise<LeaveRequest[]> {
    if (supabase) {
      try {
        if (businessCode) {
          // 1. Fetch only workers belonging to this business
          const { data: workers, error: workersErr } = await supabase
            .from('workers')
            .select('id, full_name')
            .eq('business_code', businessCode);
          if (workersErr) throw workersErr;
          if (!workers || workers.length === 0) return [];

          const workerMap = new Map<string, string>();
          workers.forEach(w => workerMap.set(w.id, w.full_name));
          const workerIds = workers.map(w => w.id);

          // 2. Query leaves strictly for these workers
          const { data, error } = await supabase
            .from('leave_requests')
            .select('*')
            .in('worker_id', workerIds)
            .order('created_at', { ascending: false });
          if (error) throw error;

          return (data || []).map(d => ({
            id: d.id,
            workerId: d.worker_id,
            workerName: workerMap.get(d.worker_id) || d.worker_name,
            startDate: d.start_date,
            endDate: d.end_date,
            type: d.type,
            reason: d.reason,
            status: d.status,
            createdAt: d.created_at
          }));
        }

        const { data, error } = await supabase
          .from('leave_requests')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) throw error;
        return (data || []).map(d => ({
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
      } catch (err) {
        console.warn('Supabase leave_requests select failed, using fallback:', err);
      }
    }
    const list = getLocalData<LeaveRequest[]>('leaves', INITIAL_LEAVES);
    if (businessCode) {
      const workers = getLocalData<any[]>('workers', INITIAL_WORKERS);
      const bWorkerIds = workers
        .filter(w => w.businessCode && w.businessCode.toUpperCase() === businessCode.toUpperCase())
        .map(w => w.id);
      return list.filter(l => bWorkerIds.includes(l.workerId));
    }
    return list;
  },

  // Update Leave Status
  async updateLeaveStatus(id: string, status: 'Approved' | 'Rejected'): Promise<void> {
    let targetLeave: any = null;

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      const { data, error: fetchErr } = await supabase.from('leave_requests').select('*').eq('id', id);
      if (fetchErr) throw fetchErr;
      if (!data || data.length === 0) throw new Error('Leave request not found');

      const existing = data[0];
      targetLeave = existing;
      const dbData = {
        ...existing,
        status
      };

      const { error } = await supabase.from('leave_requests').upsert([dbData]);
      if (error) {
        console.error('[requestService] Direct Supabase updateLeaveStatus failed:', error);
        throw error;
      }
    } else {
      const list = getLocalData<LeaveRequest[]>('leaves', INITIAL_LEAVES);
      const idx = list.findIndex(l => l.id === id);
      if (idx >= 0) {
        list[idx].status = status;
        targetLeave = list[idx];
        setLocalData('leaves', list);
        syncService.queueChange('leave_requests', 'upsert', list[idx]);
      }
    }

    if (targetLeave) {
      try {
        await notificationService.triggerEvent({
          businessCode: targetLeave.business_id || targetLeave.businessId || '',
          workerId: targetLeave.worker_id || targetLeave.workerId || '',
          workerName: targetLeave.worker_name || targetLeave.workerName || 'Employee',
          type: status === 'Approved' ? 'LeaveApproved' : 'LeaveRejected',
          title: status === 'Approved' ? '✅ Leave Approved' : '❌ Leave Rejected',
          message: `Leave request for dates ${targetLeave.start_date || targetLeave.startDate || ''} to ${targetLeave.end_date || targetLeave.endDate || ''} has been ${status.toLowerCase()}.`,
          startDate: targetLeave.start_date || targetLeave.startDate,
          endDate: targetLeave.end_date || targetLeave.endDate,
          reason: targetLeave.reason
        });
      } catch (err) {
        console.warn('[requestService] Failed to trigger notification for leave status update:', err);
      }
    }
  }
};

export default requestService;
