import { Business } from '../types';

export interface AuditLogItem {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  businessCode?: string;
  businessName?: string;
  employeeId?: string;
  oldValue?: string;
  newValue?: string;
  details?: string;
  status: 'SUCCESS' | 'WARNING' | 'FAILED';
  device?: string;
  ip?: string;
}

export interface FeatureFlags {
  attendance: boolean;
  payroll: boolean;
  communications: boolean;
  leave: boolean;
  notifications: boolean;
  experimentalFeatures: boolean;
}

export interface PlatformSettings {
  appName: string;
  logoUrl: string;
  version: string;
  timezone: string;
  maintenanceMode: boolean;
  defaultShiftDurationHours: number;
  emailProvider: string;
  notificationSettings: {
    systemAlerts: boolean;
    emailDigest: boolean;
  };
}

export interface SupportModeState {
  active: boolean;
  businessCode: string | null;
  businessName: string | null;
  ownerEmail: string | null;
  ownerName: string | null;
  startedAt: string | null;
}

const AUDIT_LOGS_KEY = 'bw_super_admin_audit_logs';
const FEATURE_FLAGS_KEY = 'bw_super_admin_feature_flags';
const PLATFORM_SETTINGS_KEY = 'bw_super_admin_platform_settings';
const SUPPORT_MODE_KEY = 'bw_super_admin_support_mode';

const INITIAL_AUDIT_LOGS: AuditLogItem[] = [
  {
    id: 'log-1',
    timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
    actorEmail: 'ar468jun@gmail.com',
    actorRole: 'SUPER_ADMIN',
    action: 'SUPER_ADMIN_SESSION_STARTED',
    businessCode: 'SYSTEM',
    businessName: 'System Platform',
    details: 'Authenticated via Development Super Admin Override',
    status: 'SUCCESS',
    device: 'Chrome 126 / macOS',
    ip: '127.0.0.1',
  },
  {
    id: 'log-2',
    timestamp: new Date(Date.now() - 3600000 * 12).toISOString(),
    actorEmail: 'business.wages@gmail.com',
    actorRole: 'SUPER_ADMIN',
    action: 'SMTP_CONFIG_UPDATED',
    businessCode: 'SYSTEM',
    details: 'SMTP Gateway verified and active',
    status: 'SUCCESS',
    device: 'Firefox 125 / Linux',
    ip: '127.0.0.1',
  }
];

const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  attendance: true,
  payroll: true,
  communications: true,
  leave: true,
  notifications: true,
  experimentalFeatures: false,
};

const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  appName: 'Business & Wages',
  logoUrl: '',
  version: '2.4.0',
  timezone: 'Asia/Kolkata (IST)',
  maintenanceMode: false,
  defaultShiftDurationHours: 8,
  emailProvider: 'Gmail SMTP (smtp.gmail.com:587)',
  notificationSettings: {
    systemAlerts: true,
    emailDigest: true,
  },
};

export const superAdminService = {
  // --- Audit Logs ---
  getAuditLogs(): AuditLogItem[] {
    try {
      const stored = localStorage.getItem(AUDIT_LOGS_KEY);
      return stored ? JSON.parse(stored) : INITIAL_AUDIT_LOGS;
    } catch {
      return INITIAL_AUDIT_LOGS;
    }
  },

  logAudit(
    action: string,
    details?: string,
    businessCode?: string,
    businessName?: string,
    actorEmail: string = 'ar468jun@gmail.com',
    status: 'SUCCESS' | 'WARNING' | 'FAILED' = 'SUCCESS',
    extra?: { employeeId?: string; oldValue?: string; newValue?: string }
  ): AuditLogItem {
    const logs = this.getAuditLogs();
    const newLog: AuditLogItem = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      actorEmail,
      actorRole: 'SUPER_ADMIN',
      action,
      businessCode: businessCode || 'GLOBAL',
      businessName: businessName || 'System',
      employeeId: extra?.employeeId,
      oldValue: extra?.oldValue,
      newValue: extra?.newValue,
      details: details || '',
      status,
      device: navigator?.userAgent ? (navigator.userAgent.includes('Mac') ? 'macOS Desktop' : 'Linux/Windows Desktop') : 'Desktop Browser',
      ip: '127.0.0.1',
    };
    const updated = [newLog, ...logs].slice(0, 500);
    try {
      localStorage.setItem(AUDIT_LOGS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Failed to save audit log:', e);
    }
    return newLog;
  },

  clearAuditLogs(): void {
    localStorage.removeItem(AUDIT_LOGS_KEY);
  },

  // --- Feature Flags ---
  getFeatureFlags(): FeatureFlags {
    try {
      const stored = localStorage.getItem(FEATURE_FLAGS_KEY);
      return stored ? { ...DEFAULT_FEATURE_FLAGS, ...JSON.parse(stored) } : DEFAULT_FEATURE_FLAGS;
    } catch {
      return DEFAULT_FEATURE_FLAGS;
    }
  },

  toggleFeatureFlag(flag: keyof FeatureFlags, enabled: boolean, actorEmail: string = 'Super Admin'): FeatureFlags {
    const current = this.getFeatureFlags();
    const updated = { ...current, [flag]: enabled };
    try {
      localStorage.setItem(FEATURE_FLAGS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Failed to save feature flags:', e);
    }
    this.logAudit(
      `FEATURE_FLAG_TOGGLED`,
      `Feature '${flag}' set to ${enabled ? 'ENABLED' : 'DISABLED'}`,
      'SYSTEM',
      'Platform Feature Flags',
      actorEmail
    );
    return updated;
  },

  // --- Platform Settings ---
  getPlatformSettings(): PlatformSettings {
    try {
      const stored = localStorage.getItem(PLATFORM_SETTINGS_KEY);
      return stored ? { ...DEFAULT_PLATFORM_SETTINGS, ...JSON.parse(stored) } : DEFAULT_PLATFORM_SETTINGS;
    } catch {
      return DEFAULT_PLATFORM_SETTINGS;
    }
  },

  updatePlatformSettings(updates: Partial<PlatformSettings>, actorEmail: string = 'Super Admin'): PlatformSettings {
    const current = this.getPlatformSettings();
    const updated = { ...current, ...updates };
    try {
      localStorage.setItem(PLATFORM_SETTINGS_KEY, JSON.stringify(updated));
    } catch (e) {
      console.error('Failed to save platform settings:', e);
    }
    this.logAudit(
      `PLATFORM_SETTINGS_UPDATED`,
      `Updated platform settings: ${Object.keys(updates).join(', ')}`,
      'SYSTEM',
      'System Configuration',
      actorEmail
    );
    return updated;
  },

  // --- Support Mode (Impersonation / Read Only View) ---
  getSupportModeState(): SupportModeState {
    try {
      const stored = localStorage.getItem(SUPPORT_MODE_KEY);
      return stored ? JSON.parse(stored) : { active: false, businessCode: null, businessName: null, ownerEmail: null, ownerName: null, startedAt: null };
    } catch {
      return { active: false, businessCode: null, businessName: null, ownerEmail: null, ownerName: null, startedAt: null };
    }
  },

  enterSupportMode(biz: Business, actorEmail: string = 'Super Admin'): SupportModeState {
    const state: SupportModeState = {
      active: true,
      businessCode: biz.code,
      businessName: biz.name,
      ownerEmail: biz.ownerEmail || biz.email || 'Unknown',
      ownerName: biz.ownerName || 'Workspace Owner',
      startedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(SUPPORT_MODE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Failed to save support mode state:', e);
    }
    this.logAudit(
      `SUPPORT_MODE_ENTERED`,
      `Started Support Mode for business ${biz.name} (${biz.code}). Owner: ${state.ownerEmail}`,
      biz.code,
      biz.name,
      actorEmail
    );
    return state;
  },

  exitSupportMode(actorEmail: string = 'Super Admin'): SupportModeState {
    const current = this.getSupportModeState();
    const cleared: SupportModeState = {
      active: false,
      businessCode: null,
      businessName: null,
      ownerEmail: null,
      ownerName: null,
      startedAt: null,
    };
    try {
      localStorage.setItem(SUPPORT_MODE_KEY, JSON.stringify(cleared));
    } catch (e) {
      console.error('Failed to clear support mode state:', e);
    }
    if (current.active) {
      this.logAudit(
        `SUPPORT_MODE_EXITED`,
        `Exited Support Mode for business ${current.businessName || 'N/A'} (${current.businessCode || 'N/A'})`,
        current.businessCode || 'GLOBAL',
        current.businessName || 'System',
        actorEmail
      );
    }
    return cleared;
  },
};
