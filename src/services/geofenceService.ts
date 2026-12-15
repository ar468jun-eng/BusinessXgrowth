import {
  Workplace,
  GeofenceSettings,
  TemporaryWorkplaceAssignment,
  AttendanceLocationException,
  GeofenceAuditEntry,
} from '../types';
import {
  DEFAULT_GEOFENCE_RADIUS_METRES,
  DEFAULT_GPS_ACCURACY_THRESHOLD_METRES,
  GeofenceValidationResult,
  calculateHaversineDistance,
  validateGeofencePunch,
} from '../utils/geoUtils';
import { getLocalData, setLocalData, getAuthenticatedHeaders } from './supabaseClient';

class GeofenceService {
  private getAuthHeaders(_businessCode: string): Record<string, string> {
    return getAuthenticatedHeaders();
  }

  // ==========================================
  // Device Geolocation Wrapper
  // ==========================================

  public async getCurrentPosition(options?: PositionOptions): Promise<{
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp: number;
  }> {
    if (!navigator.geolocation) {
      throw new Error('Geolocation is not supported by your browser or device.');
    }

    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            timestamp: pos.timestamp,
          });
        },
        (err) => {
          let errorMsg = 'Unable to obtain GPS location.';
          if (err.code === 1) {
            errorMsg = 'Location permission was denied. Please allow location access in your device or browser settings.';
          } else if (err.code === 2) {
            errorMsg = 'Position unavailable. Please ensure GPS/Location is enabled and step near an open area.';
          } else if (err.code === 3) {
            errorMsg = 'Location request timed out. Please try again.';
          }
          reject(new Error(errorMsg));
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0,
          ...options,
        }
      );
    });
  }

  // ==========================================
  // Geofence Settings
  // ==========================================

  public async getSettings(businessCode: string): Promise<GeofenceSettings> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/settings/${cleanCode}`, {
        headers: this.getAuthHeaders(cleanCode),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.settings) {
          setLocalData(`geofence_settings_${cleanCode}`, data.settings);
          return data.settings;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] Server getSettings error, falling back to local cache:', e);
    }

    // Fallback to local cache
    return getLocalData<GeofenceSettings>(`geofence_settings_${cleanCode}`, {
      businessCode: cleanCode,
      enabled: false,
      outsideGeofenceAction: 'REQUIRE_APPROVAL',
      clockOutPolicy: 'OPTIONAL',
      gpsUnavailableAction: 'REQUIRE_APPROVAL',
      gpsAccuracyThreshold: DEFAULT_GPS_ACCURACY_THRESHOLD_METRES,
      fieldEmployeesExempt: true,
      allowClientVisits: true,
      updatedAt: new Date().toISOString(),
      updatedBy: 'LOCAL_DEFAULT',
    });
  }

  public async updateSettings(
    businessCode: string,
    updates: Partial<GeofenceSettings>
  ): Promise<GeofenceSettings> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch('/api/geofence/settings', {
        method: 'POST',
        headers: this.getAuthHeaders(cleanCode),
        body: JSON.stringify({ ...updates, businessCode: cleanCode }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.settings) {
          setLocalData(`geofence_settings_${cleanCode}`, data.settings);
          return data.settings;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] Server updateSettings error, saving to local cache:', e);
    }

    const current = await this.getSettings(cleanCode);
    const merged: GeofenceSettings = {
      ...current,
      ...updates,
      businessCode: cleanCode,
      updatedAt: new Date().toISOString(),
    };
    setLocalData(`geofence_settings_${cleanCode}`, merged);
    return merged;
  }

  // ==========================================
  // Workplaces Management
  // ==========================================

  public async getWorkplaces(businessCode: string): Promise<Workplace[]> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/workplaces/${cleanCode}`, {
        headers: this.getAuthHeaders(cleanCode),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.workplaces)) {
          setLocalData(`workplaces_${cleanCode}`, data.workplaces);
          return data.workplaces;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] Server getWorkplaces error, falling back to local cache:', e);
    }

    return getLocalData<Workplace[]>(`workplaces_${cleanCode}`, []);
  }

  public async saveWorkplace(
    businessCode: string,
    workplace: Partial<Workplace>
  ): Promise<Workplace> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch('/api/geofence/workplaces', {
        method: 'POST',
        headers: this.getAuthHeaders(cleanCode),
        body: JSON.stringify({ ...workplace, businessCode: cleanCode }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.workplace) {
          const list = await this.getWorkplaces(cleanCode);
          const index = list.findIndex((w) => w.id === data.workplace.id);
          if (index !== -1) {
            list[index] = data.workplace;
          } else {
            list.push(data.workplace);
          }
          setLocalData(`workplaces_${cleanCode}`, list);
          return data.workplace;
        }
      } else {
        const errData = await res.json();
        throw new Error(errData?.error || 'Failed to save workplace on server.');
      }
    } catch (e: any) {
      if (e?.message && !e.message.includes('fetch')) {
        throw e;
      }
      console.warn('[GeofenceService] Server offline, saving workplace locally:', e);
    }

    // Local fallback
    const list = getLocalData<Workplace[]>(`workplaces_${cleanCode}`, []);
    const now = new Date().toISOString();
    let saved: Workplace;

    if (workplace.id) {
      const idx = list.findIndex((w) => w.id === workplace.id);
      if (idx !== -1) {
        saved = {
          ...list[idx],
          ...workplace,
          updatedAt: now,
        } as Workplace;
        list[idx] = saved;
      } else {
        throw new Error('Workplace not found.');
      }
    } else {
      saved = {
        id: `site_local_${Date.now()}`,
        businessCode: cleanCode,
        name: workplace.name || 'New Workplace',
        type: workplace.type || 'Office',
        address: workplace.address || '',
        latitude: Number(workplace.latitude) || 0,
        longitude: Number(workplace.longitude) || 0,
        radius: Number(workplace.radius) || DEFAULT_GEOFENCE_RADIUS_METRES,
        assignedWorkerIds: workplace.assignedWorkerIds || [],
        isActive: workplace.isActive !== undefined ? workplace.isActive : true,
        createdAt: now,
        updatedAt: now,
      };
      list.push(saved);
    }

    setLocalData(`workplaces_${cleanCode}`, list);
    return saved;
  }

  public async deleteWorkplace(businessCode: string, id: string): Promise<boolean> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/workplaces/${id}?businessCode=${cleanCode}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders(cleanCode),
      });
      if (res.ok) {
        const list = await this.getWorkplaces(cleanCode);
        const filtered = list.filter((w) => w.id !== id);
        setLocalData(`workplaces_${cleanCode}`, filtered);
        return true;
      }
    } catch (e) {
      console.warn('[GeofenceService] Delete workplace offline fallback:', e);
    }

    const list = getLocalData<Workplace[]>(`workplaces_${cleanCode}`, []);
    const filtered = list.filter((w) => w.id !== id);
    setLocalData(`workplaces_${cleanCode}`, filtered);
    return true;
  }

  public async toggleWorkplaceStatus(businessCode: string, id: string): Promise<Workplace> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/workplaces/${id}/toggle?businessCode=${cleanCode}`, {
        method: 'POST',
        headers: this.getAuthHeaders(cleanCode),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.workplace) {
          const list = await this.getWorkplaces(cleanCode);
          const index = list.findIndex((w) => w.id === id);
          if (index !== -1) {
            list[index] = data.workplace;
            setLocalData(`workplaces_${cleanCode}`, list);
          }
          return data.workplace;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] Toggle status offline fallback:', e);
    }

    const list = getLocalData<Workplace[]>(`workplaces_${cleanCode}`, []);
    const workplace = list.find((w) => w.id === id);
    if (!workplace) throw new Error('Workplace not found.');
    workplace.isActive = !workplace.isActive;
    workplace.updatedAt = new Date().toISOString();
    setLocalData(`workplaces_${cleanCode}`, list);
    return workplace;
  }

  // ==========================================
  // Authoritative Punch Validation
  // ==========================================

  public async validatePunch(params: {
    businessCode: string;
    workerId: string;
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    workplaceId?: string;
    type?: 'CHECK_IN' | 'CHECK_OUT';
    isFieldDuty?: boolean;
    clientVisitPurpose?: string;
  }): Promise<GeofenceValidationResult & { workplace?: Workplace }> {
    const cleanCode = params.businessCode.toUpperCase().trim();

    try {
      const res = await fetch('/api/geofence/validate-punch', {
        method: 'POST',
        headers: this.getAuthHeaders(cleanCode),
        body: JSON.stringify(params),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.validation) {
          return data.validation;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] Server validation offline, executing local validation:', e);
    }

    // Local client-side validation fallback
    const settings = await this.getSettings(cleanCode);
    if (!settings.enabled) {
      return {
        valid: true,
        distanceMetres: 0,
        radiusMetres: DEFAULT_GEOFENCE_RADIUS_METRES,
        isWithinGeofence: true,
        isAccuracyAcceptable: true,
        status: 'WITHIN_RADIUS',
        action: 'ALLOW',
        message: 'Geofencing not enabled for this workspace.',
      };
    }

    const workplaces = (await this.getWorkplaces(cleanCode)).filter((w) => w.isActive);
    const assignedWorkplace =
      workplaces.find((w) => w.id === params.workplaceId) ||
      workplaces.find((w) => w.assignedWorkerIds.includes(params.workerId)) ||
      workplaces.find((w) => w.assignedWorkerIds.length === 0) ||
      workplaces[0];

    if (!assignedWorkplace) {
      return {
        valid: true,
        distanceMetres: 0,
        radiusMetres: DEFAULT_GEOFENCE_RADIUS_METRES,
        isWithinGeofence: true,
        isAccuracyAcceptable: true,
        status: 'WITHIN_RADIUS',
        action: 'ALLOW',
        message: 'No active workplaces defined.',
      };
    }

    if (params.latitude === undefined || params.longitude === undefined) {
      return {
        valid: settings.gpsUnavailableAction !== 'BLOCK',
        distanceMetres: 0,
        radiusMetres: assignedWorkplace.radius,
        isWithinGeofence: false,
        isAccuracyAcceptable: false,
        status: 'LOCATION_UNAVAILABLE',
        action: settings.gpsUnavailableAction === 'BLOCK' ? 'BLOCK' : 'REQUIRE_APPROVAL',
        message: 'Location unavailable: Attendance submitted for manager review.',
        workplace: assignedWorkplace,
      };
    }

    const validation = validateGeofencePunch({
      employeeLat: params.latitude,
      employeeLon: params.longitude,
      gpsAccuracy: params.accuracy,
      workplaceLat: assignedWorkplace.latitude,
      workplaceLon: assignedWorkplace.longitude,
      workplaceRadius: assignedWorkplace.radius,
      workplaceName: assignedWorkplace.name,
      outsideGeofenceAction: settings.outsideGeofenceAction,
      gpsAccuracyThreshold: settings.gpsAccuracyThreshold,
      isFieldEmployee: params.isFieldDuty,
    });

    return {
      ...validation,
      workplace: assignedWorkplace,
    };
  }

  // ==========================================
  // Attendance Exceptions Review Queue
  // ==========================================

  public async getExceptions(businessCode: string): Promise<AttendanceLocationException[]> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/exceptions/${cleanCode}`, {
        headers: this.getAuthHeaders(cleanCode),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.exceptions)) {
          setLocalData(`geofence_exceptions_${cleanCode}`, data.exceptions);
          return data.exceptions;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] Server getExceptions error, falling back to local cache:', e);
    }

    return getLocalData<AttendanceLocationException[]>(`geofence_exceptions_${cleanCode}`, []);
  }

  public async logException(
    businessCode: string,
    exception: Partial<AttendanceLocationException>
  ): Promise<AttendanceLocationException> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch('/api/geofence/exceptions', {
        method: 'POST',
        headers: this.getAuthHeaders(cleanCode),
        body: JSON.stringify({ ...exception, businessCode: cleanCode }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.exception) {
          const list = await this.getExceptions(cleanCode);
          list.unshift(data.exception);
          setLocalData(`geofence_exceptions_${cleanCode}`, list);
          return data.exception;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] Exception log offline fallback:', e);
    }

    const list = getLocalData<AttendanceLocationException[]>(`geofence_exceptions_${cleanCode}`, []);
    const localExc: AttendanceLocationException = {
      id: `exc_local_${Date.now()}`,
      businessCode: cleanCode,
      workerId: exception.workerId || '',
      workerName: exception.workerName || 'Employee',
      workplaceId: exception.workplaceId,
      workplaceName: exception.workplaceName,
      date: exception.date || new Date().toISOString().split('T')[0],
      time: exception.time || new Date().toLocaleTimeString(),
      type: exception.type || 'CHECK_IN',
      latitude: exception.latitude,
      longitude: exception.longitude,
      measuredDistance: exception.measuredDistance || 0,
      configuredRadius: exception.configuredRadius || DEFAULT_GEOFENCE_RADIUS_METRES,
      gpsAccuracy: exception.gpsAccuracy || 0,
      validationResult: exception.validationResult || 'OUTSIDE_RADIUS',
      exceptionReason: exception.exceptionReason || 'Punch outside geofence',
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      isFieldDuty: exception.isFieldDuty,
      clientVisitPurpose: exception.clientVisitPurpose,
    };
    list.unshift(localExc);
    setLocalData(`geofence_exceptions_${cleanCode}`, list);
    return localExc;
  }

  public async reviewException(
    businessCode: string,
    id: string,
    review: { status: 'APPROVED' | 'REJECTED'; reason: string }
  ): Promise<AttendanceLocationException> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/exceptions/${id}/review?businessCode=${cleanCode}`, {
        method: 'POST',
        headers: this.getAuthHeaders(cleanCode),
        body: JSON.stringify(review),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.exception) {
          const list = await this.getExceptions(cleanCode);
          const index = list.findIndex((e) => e.id === id);
          if (index !== -1) {
            list[index] = data.exception;
            setLocalData(`geofence_exceptions_${cleanCode}`, list);
          }
          return data.exception;
        }
      } else {
        const errData = await res.json();
        throw new Error(errData?.error || 'Review failed on server.');
      }
    } catch (e: any) {
      if (e?.message && !e.message.includes('fetch')) throw e;
      console.warn('[GeofenceService] Exception review offline fallback:', e);
    }

    const list = getLocalData<AttendanceLocationException[]>(`geofence_exceptions_${cleanCode}`, []);
    const exception = list.find((e) => e.id === id);
    if (!exception) throw new Error('Exception record not found.');
    exception.status = review.status;
    exception.reviewNotes = review.reason;
    exception.reviewedAt = new Date().toISOString();
    exception.reviewedBy = 'Manager';
    setLocalData(`geofence_exceptions_${cleanCode}`, list);
    return exception;
  }

  // ==========================================
  // Temporary Work Locations & Client Visits
  // ==========================================

  public async getAssignments(businessCode: string): Promise<TemporaryWorkplaceAssignment[]> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/assignments/${cleanCode}`, {
        headers: this.getAuthHeaders(cleanCode),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.assignments)) {
          setLocalData(`geofence_assignments_${cleanCode}`, data.assignments);
          return data.assignments;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] getAssignments error, fallback to cache:', e);
    }
    return getLocalData<TemporaryWorkplaceAssignment[]>(`geofence_assignments_${cleanCode}`, []);
  }

  public async createAssignment(
    businessCode: string,
    assignment: Partial<TemporaryWorkplaceAssignment>
  ): Promise<TemporaryWorkplaceAssignment> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch('/api/geofence/assignments', {
        method: 'POST',
        headers: this.getAuthHeaders(cleanCode),
        body: JSON.stringify({ ...assignment, businessCode: cleanCode }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.assignment) {
          const list = await this.getAssignments(cleanCode);
          list.unshift(data.assignment);
          setLocalData(`geofence_assignments_${cleanCode}`, list);
          return data.assignment;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] createAssignment offline fallback:', e);
    }

    const list = getLocalData<TemporaryWorkplaceAssignment[]>(`geofence_assignments_${cleanCode}`, []);
    const localAss: TemporaryWorkplaceAssignment = {
      id: `assign_local_${Date.now()}`,
      businessCode: cleanCode,
      workerId: assignment.workerId || '',
      workerName: assignment.workerName,
      workplaceId: assignment.workplaceId || '',
      workplaceName: assignment.workplaceName,
      startDate: assignment.startDate || '',
      endDate: assignment.endDate || '',
      purpose: assignment.purpose || 'Client Visit',
      clientName: assignment.clientName,
      approvedBy: 'Manager',
      createdAt: new Date().toISOString(),
    };
    list.unshift(localAss);
    setLocalData(`geofence_assignments_${cleanCode}`, list);
    return localAss;
  }

  public async deleteAssignment(businessCode: string, id: string): Promise<boolean> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/assignments/${id}?businessCode=${cleanCode}`, {
        method: 'DELETE',
        headers: this.getAuthHeaders(cleanCode),
      });
      if (res.ok) {
        const list = await this.getAssignments(cleanCode);
        const filtered = list.filter((a) => a.id !== id);
        setLocalData(`geofence_assignments_${cleanCode}`, filtered);
        return true;
      }
    } catch (e) {
      console.warn('[GeofenceService] deleteAssignment offline fallback:', e);
    }

    const list = getLocalData<TemporaryWorkplaceAssignment[]>(`geofence_assignments_${cleanCode}`, []);
    const filtered = list.filter((a) => a.id !== id);
    setLocalData(`geofence_assignments_${cleanCode}`, filtered);
    return true;
  }

  // ==========================================
  // Audit Trail
  // ==========================================

  public async getAuditLogs(businessCode: string): Promise<GeofenceAuditEntry[]> {
    const cleanCode = businessCode.toUpperCase().trim();
    try {
      const res = await fetch(`/api/geofence/audit/${cleanCode}`, {
        headers: this.getAuthHeaders(cleanCode),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.auditLogs)) {
          return data.auditLogs;
        }
      }
    } catch (e) {
      console.warn('[GeofenceService] getAuditLogs error:', e);
    }
    return [];
  }
}

export const geofenceService = new GeofenceService();
export default geofenceService;
