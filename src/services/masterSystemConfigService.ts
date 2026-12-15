import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import { maskSecret, sanitizeText } from './securityUtils';
import razorpayServerService, { RazorpayPublicConfig, RazorpayConfigState } from './razorpayServerService';
import googleMapsServerService from './googleMapsServerService';
import { GoogleMapsConfig } from '../types';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
  enabled: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface PricingConfig {
  monthlyPriceUsd: number;
  trialDays: number;
  indiaPrice?: number;
  internationalPrice?: number;
  currency: 'USD';
  durationDays: number;
  planName: string;
  planDescription: string;
  allowManualRenewal: boolean;
  onlinePaymentsEnabled: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface SystemAuditRecord {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetCategory: 'SMTP' | 'PAYMENTS' | 'PRICING' | 'SUBSCRIPTION' | 'SERVICES' | 'BUSINESS' | 'EMPLOYEE' | 'SECURITY' | 'INTEGRATIONS' | 'MAPS';
  details: string;
  status: 'SUCCESS' | 'WARNING' | 'FAILED';
  ip?: string;
}

export interface MasterSystemState {
  smtp: SmtpConfig;
  pricing: PricingConfig;
  auditLogs: SystemAuditRecord[];
  razorpay?: RazorpayConfigState;
  googleMaps?: any;
}

const CONFIG_FILE_PATH = path.join(process.cwd(), '.system_master_config.json');

class MasterSystemConfigService {
  private state: MasterSystemState;

  constructor() {
    this.state = this.loadInitialState();
  }

  private loadInitialState(): MasterSystemState {
    try {
      if (fs.existsSync(CONFIG_FILE_PATH)) {
        const raw = fs.readFileSync(CONFIG_FILE_PATH, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.smtp && parsed.pricing) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[MasterSystemConfig] Could not load stored config, initializing defaults:', err);
    }

    const defaultState: MasterSystemState = {
      smtp: {
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: process.env.SMTP_PORT === '465',
        requireTLS: process.env.SMTP_PORT !== '465',
        user: process.env.SMTP_USER || process.env.GMAIL_SMTP_USER || 'business.wages@gmail.com',
        pass: process.env.SMTP_PASS || process.env.GMAIL_SMTP_PASSWORD || '',
        fromEmail: process.env.SMTP_FROM || 'business.wages@gmail.com',
        fromName: 'Business & Wages Notifications',
        enabled: Boolean((process.env.SMTP_PASS || process.env.GMAIL_SMTP_PASSWORD) && process.env.EMAIL_ENABLED !== 'false'),
        updatedAt: new Date().toISOString(),
        updatedBy: 'SYSTEM_INIT',
      },
      pricing: {
        monthlyPriceUsd: 19.99,
        trialDays: 7,
        currency: 'USD',
        durationDays: 30,
        planName: 'Business & Wages Monthly',
        planDescription: 'Complete workforce management, attendance tracking, automated payroll, and cloud sync — $19.99 USD/month after a 7-day free trial.',
        allowManualRenewal: true,
        onlinePaymentsEnabled: true,
        updatedAt: new Date().toISOString(),
        updatedBy: 'SYSTEM_INIT',
      },
      auditLogs: [
        {
          id: `audit-${Date.now()}-1`,
          timestamp: new Date().toISOString(),
          actorEmail: 'business.wages@gmail.com',
          actorRole: 'SUPER_ADMIN',
          action: 'MASTER_CONFIG_INITIALIZED',
          targetCategory: 'SECURITY',
          details: 'Master System Configuration initialized with Razorpay exclusive payment gateway',
          status: 'SUCCESS',
          ip: '127.0.0.1',
        },
      ],
    };

    this.saveState(defaultState);
    return defaultState;
  }

  private saveState(stateToSave: MasterSystemState = this.state): void {
    try {
      fs.writeFileSync(CONFIG_FILE_PATH, JSON.stringify(stateToSave, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[MasterSystemConfig] Failed to save config to disk:', err);
    }
  }

  // ==========================================
  // Razorpay Gateway Configuration & Controls
  // ==========================================

  public getRazorpayPublicConfig(): RazorpayPublicConfig {
    return razorpayServerService.getPublicConfig();
  }

  public updateRazorpayConfig(
    updates: Partial<RazorpayConfigState>,
    actorEmail: string = 'Super Admin'
  ): RazorpayPublicConfig {
    const updated = razorpayServerService.updateConfig(updates, actorEmail);

    this.logAudit(
      'RAZORPAY_SETTINGS_UPDATED',
      'PAYMENTS',
      `Updated Razorpay gateway configuration: environment=${updated.environment}, enabled=${updated.enabled}`,
      actorEmail,
      'SUCCESS'
    );

    return updated;
  }

  public async testRazorpayConnection(
    _targetEnv: 'LIVE' = 'LIVE',
    actorEmail: string = 'Super Admin'
  ) {
    const result = await razorpayServerService.testConnection('LIVE', actorEmail);

    this.logAudit(
      'RAZORPAY_CONNECTIVITY_TEST',
      'PAYMENTS',
      `Connection test ${result.status} for LIVE mode: ${result.message}`,
      actorEmail,
      result.success ? 'SUCCESS' : 'FAILED'
    );

    return result;
  }

  public async switchRazorpayEnvironment(
    targetEnv: string,
    actorEmail: string = 'Super Admin'
  ) {
    const result = await razorpayServerService.switchEnvironment(targetEnv, actorEmail);

    this.logAudit(
      'RAZORPAY_ENVIRONMENT_SWITCHED',
      'PAYMENTS',
      `Payment environment verification for ${targetEnv}: ${result.message}`,
      actorEmail,
      result.success ? 'SUCCESS' : 'WARNING'
    );

    return result;
  }

  // ==========================================
  // SMTP Configuration
  // ==========================================

  public getSmtpConfig(): SmtpConfig {
    return { ...this.state.smtp };
  }

  public getSmtpPublicConfig() {
    const s = this.state.smtp;
    return {
      host: s.host,
      port: s.port,
      secure: s.secure,
      requireTLS: s.requireTLS,
      user: s.user,
      fromEmail: s.fromEmail,
      fromName: s.fromName,
      enabled: s.enabled,
      hasPassword: !!s.pass,
      maskedPassword: s.pass ? maskSecret(s.pass) : '',
      updatedAt: s.updatedAt,
      updatedBy: s.updatedBy,
    };
  }

  public updateSmtpConfig(updates: Partial<SmtpConfig>, actorEmail: string): SmtpConfig {
    const current = this.state.smtp;
    if (updates.host !== undefined) current.host = updates.host.trim();
    if (updates.port !== undefined) current.port = Number(updates.port);
    if (updates.secure !== undefined) current.secure = Boolean(updates.secure);
    if (updates.requireTLS !== undefined) current.requireTLS = Boolean(updates.requireTLS);
    if (updates.user !== undefined) current.user = updates.user.trim();
    if (updates.pass !== undefined && updates.pass.trim() && !updates.pass.includes('****') && !updates.pass.includes('••••')) {
      current.pass = updates.pass.trim();
    }
    if (updates.fromEmail !== undefined) current.fromEmail = updates.fromEmail.trim();
    if (updates.fromName !== undefined) current.fromName = updates.fromName.trim();
    if (updates.enabled !== undefined) current.enabled = Boolean(updates.enabled);

    current.updatedAt = new Date().toISOString();
    current.updatedBy = actorEmail;
    this.saveState();

    this.logAudit(
      'SMTP_SETTINGS_UPDATED',
      'SMTP',
      `Updated SMTP config: host=${current.host}:${current.port}, user=${current.user}, enabled=${current.enabled}`,
      actorEmail
    );

    return { ...current };
  }

  public async testSmtpConnection(targetRecipient?: string, actorEmail: string = 'business.wages@gmail.com') {
    const s = this.state.smtp;
    if (!s.enabled) {
      return { success: false, message: 'SMTP sending is currently disabled in master configuration.' };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: s.host,
        port: s.port,
        secure: s.secure,
        requireTLS: s.requireTLS,
        auth: {
          user: s.user,
          pass: s.pass,
        },
        connectionTimeout: 8000,
      });

      await transporter.verify();

      if (targetRecipient) {
        await transporter.sendMail({
          from: `"${s.fromName}" <${s.fromEmail}>`,
          to: targetRecipient,
          subject: 'Business & Wages - SMTP Verification Test',
          text: `This is a verification test email sent at ${new Date().toISOString()} by ${actorEmail}. Your SMTP configuration is fully operational.`,
        });
      }

      this.logAudit(
        'SMTP_CONNECTIVITY_TEST',
        'SMTP',
        `SMTP verified successfully against ${s.host}:${s.port}.${targetRecipient ? ` Test mail sent to ${targetRecipient}` : ''}`,
        actorEmail,
        'SUCCESS'
      );

      return {
        success: true,
        message: `SMTP connection established successfully!${targetRecipient ? ` Verification email dispatched to ${targetRecipient}.` : ''}`,
      };
    } catch (err: any) {
      const sanitized = sanitizeText(err.message || String(err));
      this.logAudit(
        'SMTP_CONNECTIVITY_TEST',
        'SMTP',
        `SMTP verification failed: ${sanitized}`,
        actorEmail,
        'FAILED'
      );
      return {
        success: false,
        message: `SMTP connection failed: ${sanitized}`,
      };
    }
  }

  // ==========================================
  // Pricing Configuration
  // ==========================================

  public getPricingConfig(): PricingConfig {
    return {
      ...this.state.pricing,
      monthlyPriceUsd: 19.99,
      trialDays: 7,
      currency: 'USD',
      durationDays: 30,
    };
  }

  public updatePricingConfig(updates: Partial<PricingConfig>, actorEmail: string): PricingConfig {
    const current = this.state.pricing;
    current.monthlyPriceUsd = 19.99;
    current.trialDays = 7;
    current.currency = 'USD';
    current.durationDays = 30;
    if (updates.planName !== undefined) current.planName = updates.planName.trim();
    if (updates.planDescription !== undefined) current.planDescription = updates.planDescription.trim();
    if (updates.allowManualRenewal !== undefined) current.allowManualRenewal = Boolean(updates.allowManualRenewal);
    if (updates.onlinePaymentsEnabled !== undefined) current.onlinePaymentsEnabled = Boolean(updates.onlinePaymentsEnabled);

    current.updatedAt = new Date().toISOString();
    current.updatedBy = actorEmail;
    this.saveState();

    this.logAudit(
      'PRICING_UPDATED',
      'PRICING',
      `Updated USD subscription plan settings: $19.99 USD / 30 days (7-day trial)`,
      actorEmail
    );

    return this.getPricingConfig();
  }

  // ==========================================
  // Google Maps Platform Integration
  // ==========================================

  public getGoogleMapsPublicConfig(): GoogleMapsConfig {
    return googleMapsServerService.getPublicConfig();
  }

  public async updateGoogleMapsConfig(updates: any, actorEmail: string, ip: string = '127.0.0.1'): Promise<GoogleMapsConfig> {
    const updated = await googleMapsServerService.updateConfig(updates, actorEmail, ip);
    this.logAudit(
      'GOOGLE_MAPS_CONFIG_UPDATED',
      'INTEGRATIONS',
      `Super Admin updated Google Maps Platform configuration (version: ${updated.version}, enabled: ${updated.enabled})`,
      actorEmail,
      'SUCCESS',
      ip
    );
    return updated;
  }

  public async testGoogleMapsConnection(actorEmail: string = 'Super Admin') {
    const res = await googleMapsServerService.testConfiguration(actorEmail);
    this.logAudit(
      'GOOGLE_MAPS_DIAGNOSTIC_TEST',
      'INTEGRATIONS',
      `Super Admin executed Google Maps diagnostics: ${res.overallStatus}`,
      actorEmail,
      res.overallStatus === 'VALID' ? 'SUCCESS' : 'WARNING'
    );
    return res;
  }

  // ==========================================
  // Audit Logging
  // ==========================================

  public logAudit(
    action: string,
    targetCategory: SystemAuditRecord['targetCategory'],
    details: string,
    actorEmail: string = 'SYSTEM',
    status: 'SUCCESS' | 'WARNING' | 'FAILED' = 'SUCCESS',
    ip: string = '127.0.0.1'
  ) {
    const entry: SystemAuditRecord = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      actorEmail,
      actorRole: 'SUPER_ADMIN',
      action,
      targetCategory,
      details,
      status,
      ip,
    };

    this.state.auditLogs.unshift(entry);
    if (this.state.auditLogs.length > 500) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 500);
    }
    this.saveState();
  }

  public getAuditLogs(limit: number = 200): SystemAuditRecord[] {
    return this.state.auditLogs.slice(0, limit);
  }
}

export const masterSystemConfigService = new MasterSystemConfigService();
export default masterSystemConfigService;
