import fs from 'node:fs';
import path from 'node:path';
import {
  Workplace,
  GeofenceSettings,
  TemporaryWorkplaceAssignment,
  AttendanceLocationException,
  GeofenceAuditEntry,
} from '../types';
import {
  calculateHaversineDistance,
  isWithinGeofence,
  isValidCoordinate,
  isValidRadius,
  validateGeofencePunch,
  DEFAULT_GEOFENCE_RADIUS_METRES,
  MIN_GEOFENCE_RADIUS_METRES,
  MAX_GEOFENCE_RADIUS_METRES,
  DEFAULT_GPS_ACCURACY_THRESHOLD_METRES,
  GeofenceValidationResult,
} from '../utils/geoUtils';

const WORKPLACES_FILE = path.join(process.cwd(), '.system_workplaces.json');
const SETTINGS_FILE = path.join(process.cwd(), '.system_geofence_settings.json');
const EXCEPTIONS_FILE = path.join(process.cwd(), '.system_geofence_exceptions.json');
const ASSIGNMENTS_FILE = path.join(process.cwd(), '.system_geofence_assignments.json');
const AUDIT_FILE = path.join(process.cwd(), '.system_geofence_audit.json');

export class GeofenceServerService {
  private workplaces: Map<string, Workplace[]> = new Map();
  private settings: Map<string, GeofenceSettings> = new Map();
  private exceptions: Map<string, AttendanceLocationException[]> = new Map();
  private assignments: Map<string, TemporaryWorkplaceAssignment[]> = new Map();
  private auditLogs: Map<string, GeofenceAuditEntry[]> = new Map();

  constructor() {
    this.loadFromDisk();
  }

  private loadFromDisk() {
    try {
      if (fs.existsSync(WORKPLACES_FILE)) {
        const raw = fs.readFileSync(WORKPLACES_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        Object.entries(parsed).forEach(([code, list]) => {
          this.workplaces.set(code.toUpperCase(), list as Workplace[]);
        });
      }
    } catch (e) {
      console.warn('[GeofenceServer] Could not load workplaces from disk:', e);
    }

    try {
      if (fs.existsSync(SETTINGS_FILE)) {
        const raw = fs.readFileSync(SETTINGS_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        Object.entries(parsed).forEach(([code, s]) => {
          this.settings.set(code.toUpperCase(), s as GeofenceSettings);
        });
      }
    } catch (e) {
      console.warn('[GeofenceServer] Could not load settings from disk:', e);
    }

    try {
      if (fs.existsSync(EXCEPTIONS_FILE)) {
        const raw = fs.readFileSync(EXCEPTIONS_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        Object.entries(parsed).forEach(([code, list]) => {
          this.exceptions.set(code.toUpperCase(), list as AttendanceLocationException[]);
        });
      }
    } catch (e) {
      console.warn('[GeofenceServer] Could not load exceptions from disk:', e);
    }

    try {
      if (fs.existsSync(ASSIGNMENTS_FILE)) {
        const raw = fs.readFileSync(ASSIGNMENTS_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        Object.entries(parsed).forEach(([code, list]) => {
          this.assignments.set(code.toUpperCase(), list as TemporaryWorkplaceAssignment[]);
        });
      }
    } catch (e) {
      console.warn('[GeofenceServer] Could not load assignments from disk:', e);
    }

    try {
      if (fs.existsSync(AUDIT_FILE)) {
        const raw = fs.readFileSync(AUDIT_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        Object.entries(parsed).forEach(([code, list]) => {
          this.auditLogs.set(code.toUpperCase(), list as GeofenceAuditEntry[]);
        });
      }
    } catch (e) {
      console.warn('[GeofenceServer] Could not load audit logs from disk:', e);
    }
  }

  private saveWorkplacesToDisk() {
    try {
      const obj: Record<string, Workplace[]> = {};
      this.workplaces.forEach((list, code) => {
        obj[code] = list;
      });
      fs.writeFileSync(WORKPLACES_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (e) {
      console.error('[GeofenceServer] Error saving workplaces:', e);
    }
  }

  private saveSettingsToDisk() {
    try {
      const obj: Record<string, GeofenceSettings> = {};
      this.settings.forEach((s, code) => {
        obj[code] = s;
      });
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (e) {
      console.error('[GeofenceServer] Error saving settings:', e);
    }
  }

  private saveExceptionsToDisk() {
    try {
      const obj: Record<string, AttendanceLocationException[]> = {};
      this.exceptions.forEach((list, code) => {
        obj[code] = list;
      });
      fs.writeFileSync(EXCEPTIONS_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (e) {
      console.error('[GeofenceServer] Error saving exceptions:', e);
    }
  }

  private saveAssignmentsToDisk() {
    try {
      const obj: Record<string, TemporaryWorkplaceAssignment[]> = {};
      this.assignments.forEach((list, code) => {
        obj[code] = list;
      });
      fs.writeFileSync(ASSIGNMENTS_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (e) {
      console.error('[GeofenceServer] Error saving assignments:', e);
    }
  }

  private saveAuditToDisk() {
    try {
      const obj: Record<string, GeofenceAuditEntry[]> = {};
      this.auditLogs.forEach((list, code) => {
        obj[code] = list;
      });
      fs.writeFileSync(AUDIT_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch (e) {
      console.error('[GeofenceServer] Error saving audit:', e);
    }
  }

  public logAudit(
    businessCode: string,
    action: string,
    details: string,
    actor: string,
    targetId?: string,
    targetName?: string
  ): void {
    const code = businessCode.toUpperCase().trim();
    const list = this.auditLogs.get(code) || [];
    const entry: GeofenceAuditEntry = {
      id: `geo_audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      businessCode: code,
      action,
      targetId,
      targetName,
      actor,
      details,
      timestamp: new Date().toISOString(),
    };
    list.unshift(entry);
    // Keep last 500 entries per tenant
    if (list.length > 500) list.pop();
    this.auditLogs.set(code, list);
    this.saveAuditToDisk();
  }

  public getAuditLogs(businessCode: string): GeofenceAuditEntry[] {
    const code = businessCode.toUpperCase().trim();
    return this.auditLogs.get(code) || [];
  }

  // ==========================================
  // Geofence Settings
  // ==========================================

  public getSettings(businessCode: string): GeofenceSettings {
    const code = businessCode.toUpperCase().trim();
    let s = this.settings.get(code);
    if (!s) {
      s = {
        businessCode: code,
        enabled: false,
        outsideGeofenceAction: 'REQUIRE_APPROVAL',
        clockOutPolicy: 'OPTIONAL',
        gpsUnavailableAction: 'REQUIRE_APPROVAL',
        gpsAccuracyThreshold: DEFAULT_GPS_ACCURACY_THRESHOLD_METRES,
        fieldEmployeesExempt: true,
        allowClientVisits: true,
        updatedAt: new Date().toISOString(),
        updatedBy: 'SYSTEM_INIT',
      };
      this.settings.set(code, s);
      this.saveSettingsToDisk();
    }
    return s;
  }

  public updateSettings(
    businessCode: string,
    updates: Partial<GeofenceSettings>,
    actor: string = 'SYSTEM'
  ): GeofenceSettings {
    const code = businessCode.toUpperCase().trim();
    const current = this.getSettings(code);

    const updated: GeofenceSettings = {
      ...current,
      ...updates,
      businessCode: code,
      updatedAt: new Date().toISOString(),
      updatedBy: actor,
    };

    // Validate gps accuracy threshold
    if (updated.gpsAccuracyThreshold < 10 || updated.gpsAccuracyThreshold > 200) {
      updated.gpsAccuracyThreshold = DEFAULT_GPS_ACCURACY_THRESHOLD_METRES;
    }

    this.settings.set(code, updated);
    this.saveSettingsToDisk();

    this.logAudit(
      code,
      'GEOFENCE_SETTINGS_UPDATED',
      `Updated geofence settings: enabled=${updated.enabled}, outsideAction=${updated.outsideGeofenceAction}, clockOutPolicy=${updated.clockOutPolicy}, gpsAccuracyThreshold=${updated.gpsAccuracyThreshold}m`,
      actor
    );

    return updated;
  }

  // ==========================================
  // Workplace Management
  // ==========================================

  public getWorkplaces(businessCode: string): Workplace[] {
    const code = businessCode.toUpperCase().trim();
    return this.workplaces.get(code) || [];
  }

  public getWorkplaceById(businessCode: string, id: string): Workplace | undefined {
    const list = this.getWorkplaces(businessCode);
    return list.find((w) => w.id === id);
  }

  public saveWorkplace(
    businessCode: string,
    data: Partial<Workplace>,
    actor: string = 'SYSTEM'
  ): Workplace {
    const code = businessCode.toUpperCase().trim();
    const list = this.getWorkplaces(code);

    // Validate coordinates
    const lat = Number(data.latitude);
    const lon = Number(data.longitude);
    if (!isValidCoordinate(lat, lon)) {
      throw new Error(`Invalid latitude (${data.latitude}) or longitude (${data.longitude}). Latitude must be between -90 and 90, and longitude between -180 and 180.`);
    }

    // Validate radius (Must be between 50 and 500 metres, default 200)
    let radius = Number(data.radius);
    if (isNaN(radius) || !isValidRadius(radius, MIN_GEOFENCE_RADIUS_METRES, MAX_GEOFENCE_RADIUS_METRES)) {
      if (!data.id) {
        radius = DEFAULT_GEOFENCE_RADIUS_METRES; // 200m default for new workplaces
      } else {
        throw new Error(`Radius must be between ${MIN_GEOFENCE_RADIUS_METRES} and ${MAX_GEOFENCE_RADIUS_METRES} metres.`);
      }
    }

    const now = new Date().toISOString();

    if (data.id) {
      // Update existing workplace
      const index = list.findIndex((w) => w.id === data.id);
      if (index === -1) {
        throw new Error(`Workplace with ID ${data.id} not found.`);
      }

      const existing = list[index];
      const updated: Workplace = {
        ...existing,
        name: (data.name || existing.name).trim(),
        type: data.type || existing.type,
        address: (data.address || existing.address).trim(),
        latitude: lat,
        longitude: lon,
        radius,
        assignedWorkerIds: Array.isArray(data.assignedWorkerIds) ? data.assignedWorkerIds : existing.assignedWorkerIds,
        isActive: data.isActive !== undefined ? Boolean(data.isActive) : existing.isActive,
        updatedAt: now,
      };

      list[index] = updated;
      this.workplaces.set(code, list);
      this.saveWorkplacesToDisk();

      this.logAudit(
        code,
        'WORKPLACE_UPDATED',
        `Updated workplace "${updated.name}" (Type: ${updated.type}, Radius: ${updated.radius}m, Active: ${updated.isActive})`,
        actor,
        updated.id,
        updated.name
      );

      return updated;
    } else {
      // Create new workplace
      const newWorkplace: Workplace = {
        id: `site_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        businessCode: code,
        name: (data.name || 'New Workplace').trim(),
        type: data.type || 'Office',
        address: (data.address || '').trim(),
        latitude: lat,
        longitude: lon,
        radius: radius || DEFAULT_GEOFENCE_RADIUS_METRES,
        assignedWorkerIds: Array.isArray(data.assignedWorkerIds) ? data.assignedWorkerIds : [],
        isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
        createdAt: now,
        updatedAt: now,
      };

      list.push(newWorkplace);
      this.workplaces.set(code, list);
      this.saveWorkplacesToDisk();

      this.logAudit(
        code,
        'WORKPLACE_CREATED',
        `Created workplace "${newWorkplace.name}" (Radius: ${newWorkplace.radius}m, Coords: [${lat}, ${lon}])`,
        actor,
        newWorkplace.id,
        newWorkplace.name
      );

      return newWorkplace;
    }
  }

  public deleteWorkplace(
    businessCode: string,
    id: string,
    actor: string = 'SYSTEM'
  ): { success: boolean; message: string } {
    const code = businessCode.toUpperCase().trim();
    const list = this.getWorkplaces(code);
    const index = list.findIndex((w) => w.id === id);

    if (index === -1) {
      return { success: false, message: 'Workplace not found.' };
    }

    const removed = list.splice(index, 1)[0];
    this.workplaces.set(code, list);
    this.saveWorkplacesToDisk();

    this.logAudit(
      code,
      'WORKPLACE_DELETED',
      `Deleted workplace "${removed.name}" (ID: ${removed.id})`,
      actor,
      removed.id,
      removed.name
    );

    return { success: true, message: `Workplace "${removed.name}" deleted successfully.` };
  }

  public toggleWorkplaceStatus(
    businessCode: string,
    id: string,
    actor: string = 'SYSTEM'
  ): Workplace {
    const code = businessCode.toUpperCase().trim();
    const list = this.getWorkplaces(code);
    const workplace = list.find((w) => w.id === id);

    if (!workplace) {
      throw new Error('Workplace not found.');
    }

    workplace.isActive = !workplace.isActive;
    workplace.updatedAt = new Date().toISOString();
    this.saveWorkplacesToDisk();

    this.logAudit(
      code,
      workplace.isActive ? 'WORKPLACE_ACTIVATED' : 'WORKPLACE_DEACTIVATED',
      `Toggled workplace "${workplace.name}" status to ${workplace.isActive ? 'Active' : 'Inactive'}`,
      actor,
      workplace.id,
      workplace.name
    );

    return workplace;
  }

  // ==========================================
  // Attendance Exceptions Review Queue
  // ==========================================

  public getExceptions(businessCode: string): AttendanceLocationException[] {
    const code = businessCode.toUpperCase().trim();
    return this.exceptions.get(code) || [];
  }

  public createException(
    businessCode: string,
    data: Partial<AttendanceLocationException>
  ): AttendanceLocationException {
    const code = businessCode.toUpperCase().trim();
    const list = this.getExceptions(code);

    const now = new Date();
    const exception: AttendanceLocationException = {
      id: `exc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      attendanceId: data.attendanceId,
      businessCode: code,
      workerId: data.workerId || '',
      workerName: data.workerName || 'Employee',
      workplaceId: data.workplaceId,
      workplaceName: data.workplaceName,
      date: data.date || now.toISOString().split('T')[0],
      time: data.time || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      type: data.type || 'CHECK_IN',
      latitude: data.latitude,
      longitude: data.longitude,
      measuredDistance: data.measuredDistance || 0,
      configuredRadius: data.configuredRadius || DEFAULT_GEOFENCE_RADIUS_METRES,
      gpsAccuracy: data.gpsAccuracy || 0,
      validationResult: data.validationResult || 'OUTSIDE_RADIUS',
      exceptionReason: data.exceptionReason || 'Punch outside workplace geofence radius',
      status: 'PENDING',
      createdAt: now.toISOString(),
      isFieldDuty: data.isFieldDuty,
      clientVisitPurpose: data.clientVisitPurpose,
    };

    list.unshift(exception);
    // Keep last 1000 exceptions per tenant
    if (list.length > 1000) list.pop();
    this.exceptions.set(code, list);
    this.saveExceptionsToDisk();

    return exception;
  }

  public reviewException(
    businessCode: string,
    id: string,
    review: {
      status: 'APPROVED' | 'REJECTED';
      reason: string;
      actor: string;
    }
  ): AttendanceLocationException {
    const code = businessCode.toUpperCase().trim();
    const list = this.getExceptions(code);
    const exception = list.find((e) => e.id === id);

    if (!exception) {
      throw new Error('Attendance exception record not found.');
    }

    if (!review.reason || review.reason.trim().length < 3) {
      throw new Error('A mandatory reason is required to approve or reject an attendance exception.');
    }

    exception.status = review.status;
    exception.reviewNotes = review.reason.trim();
    exception.reviewedBy = review.actor;
    exception.reviewedAt = new Date().toISOString();

    this.saveExceptionsToDisk();

    this.logAudit(
      code,
      review.status === 'APPROVED' ? 'EXCEPTION_APPROVED' : 'EXCEPTION_REJECTED',
      `Manager ${review.status.toLowerCase()} location exception for ${exception.workerName} on ${exception.date}. Reason: "${review.reason}"`,
      review.actor,
      exception.id,
      exception.workerName
    );

    return exception;
  }

  // ==========================================
  // Temporary Work Locations & Client Visits
  // ==========================================

  public getAssignments(businessCode: string): TemporaryWorkplaceAssignment[] {
    const code = businessCode.toUpperCase().trim();
    return this.assignments.get(code) || [];
  }

  public createAssignment(
    businessCode: string,
    data: Partial<TemporaryWorkplaceAssignment>,
    actor: string = 'SYSTEM'
  ): TemporaryWorkplaceAssignment {
    const code = businessCode.toUpperCase().trim();
    const list = this.getAssignments(code);

    if (!data.workerId || !data.workplaceId || !data.startDate || !data.endDate) {
      throw new Error('Worker ID, Workplace ID, Start Date, and End Date are required.');
    }

    const assignment: TemporaryWorkplaceAssignment = {
      id: `assign_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      businessCode: code,
      workerId: data.workerId,
      workerName: data.workerName,
      workplaceId: data.workplaceId,
      workplaceName: data.workplaceName,
      startDate: data.startDate,
      endDate: data.endDate,
      purpose: (data.purpose || 'Client Visit / Site Duty').trim(),
      clientName: data.clientName?.trim(),
      approvedBy: actor,
      createdAt: new Date().toISOString(),
    };

    list.unshift(assignment);
    this.assignments.set(code, list);
    this.saveAssignmentsToDisk();

    this.logAudit(
      code,
      'TEMPORARY_ASSIGNMENT_CREATED',
      `Assigned ${assignment.workerName || assignment.workerId} to "${assignment.workplaceName || assignment.workplaceId}" from ${assignment.startDate} to ${assignment.endDate} for: "${assignment.purpose}"`,
      actor,
      assignment.id,
      assignment.workerName
    );

    return assignment;
  }

  public deleteAssignment(
    businessCode: string,
    id: string,
    actor: string = 'SYSTEM'
  ): boolean {
    const code = businessCode.toUpperCase().trim();
    const list = this.getAssignments(code);
    const index = list.findIndex((a) => a.id === id);

    if (index === -1) return false;

    const removed = list.splice(index, 1)[0];
    this.assignments.set(code, list);
    this.saveAssignmentsToDisk();

    this.logAudit(
      code,
      'TEMPORARY_ASSIGNMENT_DELETED',
      `Removed temporary assignment for ${removed.workerName || removed.workerId} to ${removed.workplaceName || removed.workplaceId}`,
      actor,
      removed.id
    );

    return true;
  }

  // ==========================================
  // Authoritative Punch Geofence Validation
  // ==========================================

  public validatePunchOnServer(params: {
    businessCode: string;
    workerId: string;
    latitude?: number;
    longitude?: number;
    accuracy?: number;
    workplaceId?: string;
    type?: 'CHECK_IN' | 'CHECK_OUT';
    isFieldDuty?: boolean;
    clientVisitPurpose?: string;
    actor?: string;
  }): GeofenceValidationResult & { workplace?: Workplace } {
    const code = params.businessCode.toUpperCase().trim();
    const settings = this.getSettings(code);

    // If geofencing is disabled for this business, allow unconditionally
    if (!settings.enabled) {
      return {
        valid: true,
        distanceMetres: 0,
        radiusMetres: DEFAULT_GEOFENCE_RADIUS_METRES,
        isWithinGeofence: true,
        isAccuracyAcceptable: true,
        status: 'WITHIN_RADIUS',
        action: 'ALLOW',
        message: 'Geofencing is not active for this workspace.',
      };
    }

    // Check if clock-out is optional per policy
    if (params.type === 'CHECK_OUT' && settings.clockOutPolicy === 'OPTIONAL') {
      return {
        valid: true,
        distanceMetres: 0,
        radiusMetres: DEFAULT_GEOFENCE_RADIUS_METRES,
        isWithinGeofence: true,
        isAccuracyAcceptable: true,
        status: 'WITHIN_RADIUS',
        action: 'ALLOW',
        message: 'Clock-out geofence check is optional per business policy.',
      };
    }

    // Field employee exemption
    if (params.isFieldDuty || (settings.fieldEmployeesExempt && params.isFieldDuty)) {
      return {
        valid: true,
        distanceMetres: 0,
        radiusMetres: DEFAULT_GEOFENCE_RADIUS_METRES,
        accuracyMetres: params.accuracy,
        isWithinGeofence: true,
        isAccuracyAcceptable: true,
        status: 'WITHIN_RADIUS',
        action: 'ALLOW',
        message: `Field duty check-in accepted for client visit (${params.clientVisitPurpose || 'Approved'}).`,
      };
    }

    // Identify authorized workplace for this worker
    const allWorkplaces = this.getWorkplaces(code).filter((w) => w.isActive);
    if (allWorkplaces.length === 0) {
      return {
        valid: true,
        distanceMetres: 0,
        radiusMetres: DEFAULT_GEOFENCE_RADIUS_METRES,
        isWithinGeofence: true,
        isAccuracyAcceptable: true,
        status: 'WITHIN_RADIUS',
        action: 'ALLOW',
        message: 'No active workplaces defined yet; check-in allowed.',
      };
    }

    // Check temporary assignments active today
    const today = new Date().toISOString().split('T')[0];
    const assignments = this.getAssignments(code);
    const activeAssignment = assignments.find(
      (a) => a.workerId === params.workerId && a.startDate <= today && a.endDate >= today
    );

    let assignedWorkplace: Workplace | undefined;
    if (activeAssignment) {
      assignedWorkplace = allWorkplaces.find((w) => w.id === activeAssignment.workplaceId);
    }

    if (!assignedWorkplace && params.workplaceId) {
      assignedWorkplace = allWorkplaces.find((w) => w.id === params.workplaceId);
    }

    if (!assignedWorkplace) {
      // Find workplace where employee is assigned explicitly
      assignedWorkplace = allWorkplaces.find(
        (w) => w.assignedWorkerIds.includes(params.workerId)
      );
    }

    // Or find workplace assigned to "All Employees" (empty array)
    if (!assignedWorkplace) {
      assignedWorkplace = allWorkplaces.find(
        (w) => w.assignedWorkerIds.length === 0
      ) || allWorkplaces[0];
    }

    if (!assignedWorkplace) {
      return {
        valid: false,
        distanceMetres: 0,
        radiusMetres: DEFAULT_GEOFENCE_RADIUS_METRES,
        isWithinGeofence: false,
        isAccuracyAcceptable: false,
        status: 'INVALID_WORKPLACE',
        action: 'BLOCK',
        message: 'No authorized workplace found for this employee.',
      };
    }

    // If client supplied no coords (permission denied or unavailable)
    if (params.latitude === undefined || params.longitude === undefined) {
      if (settings.gpsUnavailableAction === 'BLOCK') {
        return {
          valid: false,
          distanceMetres: 0,
          radiusMetres: assignedWorkplace.radius,
          isWithinGeofence: false,
          isAccuracyAcceptable: false,
          status: 'LOCATION_UNAVAILABLE',
          action: 'BLOCK',
          message: 'Location permission or GPS is required to punch in at this workspace.',
          workplace: assignedWorkplace,
        };
      } else if (settings.gpsUnavailableAction === 'ALLOW_OFFLINE') {
        return {
          valid: true,
          distanceMetres: 0,
          radiusMetres: assignedWorkplace.radius,
          isWithinGeofence: false,
          isAccuracyAcceptable: false,
          status: 'LOCATION_UNAVAILABLE',
          action: 'ALLOW_WITH_WARNING',
          message: 'Location unavailable: Punch recorded offline with location flag.',
          workplace: assignedWorkplace,
        };
      } else {
        return {
          valid: true,
          distanceMetres: 0,
          radiusMetres: assignedWorkplace.radius,
          isWithinGeofence: false,
          isAccuracyAcceptable: false,
          status: 'LOCATION_UNAVAILABLE',
          action: 'REQUIRE_APPROVAL',
          message: 'Location unavailable: Attendance submitted for manager review.',
          workplace: assignedWorkplace,
        };
      }
    }

    // Execute authoritative server-side Haversine distance calculation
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
    });

    return {
      ...validation,
      workplace: assignedWorkplace,
    };
  }

  public validatePunch(params: Parameters<GeofenceServerService['validatePunchOnServer']>[0]) {
    return this.validatePunchOnServer(params);
  }

  public logException(businessCode: string, data: Partial<AttendanceLocationException>) {
    return this.createException(businessCode, data);
  }

  public resolveException(
    businessCode: string,
    id: string,
    status: 'APPROVED' | 'REJECTED',
    reason: string,
    actor: string
  ) {
    return this.reviewException(businessCode, id, { status, reason, actor });
  }
}

export const geofenceServerService = new GeofenceServerService();
export default geofenceServerService;
