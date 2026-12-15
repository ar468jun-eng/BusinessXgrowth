import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { supabase } from './supabaseClient';
import gmailService, { SmtpSendResult } from './gmailService';
import { getSuperAdminEmails, isSuperAdminEmail, getSuperAdminDisplayName, DEFAULT_SUPER_ADMIN_EMAILS } from './superAdminAuthUtils';

export interface MasterAdminRecord {
  email: string;
  role: 'SUPER_ADMIN';
  fullName: string;
  passwordHash: string; // PBKDF2 HMAC-SHA512 with 100k iterations
  salt: string;
  mustChangePassword: boolean;
  /** Legacy plaintext field — automatically cleared whenever migrated or updated */
  temporaryPin?: string;
  /** Salted PBKDF2 hash of the active temporary 6-digit PIN */
  temporaryPinHash?: string;
  temporaryPinSalt?: string;
  temporaryPinCreatedAt?: string;
  temporaryPinExpiresAt?: string;
  lastLoginAt?: string;
  updatedAt: string;
}

export interface MasterAdminStore {
  accounts: Record<string, MasterAdminRecord>;
  version: number;
}

export type MasterResetPinCode =
  | 'PIN_SENT'
  | 'EMAIL_DISABLED'
  | 'SMTP_CREDENTIALS_MISSING'
  | 'EMAIL_DELIVERY_FAILED'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED_ROLE'
  | 'ACCOUNT_NOT_FOUND';

export interface MasterResetPinResult {
  success: boolean;
  statusCode: number;
  code: MasterResetPinCode;
  emailSent: boolean;
  pinGenerated: boolean;
  message: string;
  error?: string;
  messageId?: string;
  logId?: string;
}

export interface MasterAdminEmailSender {
  hasSmtpCredentials(): boolean;
  isEmailEnabled?(): boolean;
  sendTemporaryPinEmail(email: string, name: string, tempPin: string): Promise<SmtpSendResult>;
}

const PRIMARY_MASTER_EMAIL = DEFAULT_SUPER_ADMIN_EMAILS[0]; // 'business.wages@gmail.com'
const DEFAULT_STATE_FILE_PATH = path.join(process.cwd(), '.master_admin_state.json');
const TEMP_PIN_TTL_MS = 30 * 60 * 1000; // 30 minutes
const RESET_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RESET_RATE_MAX_ATTEMPTS = 5;
const RESET_MIN_INTERVAL_MS = 15 * 1000; // 15 seconds cooldown between consecutive resets

// Generate a cryptographically secure random salt
function generateSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

// Compute key derivation using PBKDF2 with HMAC-SHA512 (100,000 iterations)
function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
}

// Constant-time string comparison for hex hashes
function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Generate a cryptographically secure 6-digit numeric PIN in [100000, 999999]
function generateSecureSixDigitPin(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export class MasterAdminServerService {
  private accounts: Map<string, MasterAdminRecord> = new Map();
  private isProvisioned: boolean = false;
  private stateFilePath: string;
  private emailSender: MasterAdminEmailSender;
  private resetRateMap: Map<string, number[]> = new Map();

  constructor(options?: {
    stateFilePath?: string;
    emailSender?: MasterAdminEmailSender;
  }) {
    this.stateFilePath = options?.stateFilePath || DEFAULT_STATE_FILE_PATH;
    this.emailSender = options?.emailSender || gmailService;
    this.loadState();
  }

  public setEmailSender(sender: MasterAdminEmailSender): void {
    this.emailSender = sender;
  }

  public clearRateLimitForTests(email?: string): void {
    if (email) {
      this.resetRateMap.delete(email.toLowerCase().trim());
    } else {
      this.resetRateMap.clear();
    }
  }

  private loadState(): void {
    try {
      if (fs.existsSync(this.stateFilePath)) {
        const raw = fs.readFileSync(this.stateFilePath, 'utf-8');
        const parsed = JSON.parse(raw);

        if (parsed.accounts && typeof parsed.accounts === 'object') {
          let migratedLegacyPin = false;
          for (const [email, rawRec] of Object.entries(parsed.accounts)) {
            if (rawRec && typeof rawRec === 'object') {
              const record = { ...(rawRec as MasterAdminRecord) };
              // Migrate any legacy plaintext temporaryPin to salted PBKDF2 hash immediately
              if (record.temporaryPin && !record.temporaryPinHash) {
                const tempSalt = generateSalt();
                record.temporaryPinSalt = tempSalt;
                record.temporaryPinHash = hashPassword(record.temporaryPin, tempSalt);
                record.temporaryPin = undefined;
                migratedLegacyPin = true;
              }
              this.accounts.set(email.toLowerCase().trim(), record);
            }
          }
          if (migratedLegacyPin) {
            this.saveState();
          }
        } else if (parsed.email && parsed.passwordHash) {
          // Legacy single-account format - migrate smoothly preserving existing credentials
          const legacyEmail = parsed.email.toLowerCase().trim();
          let temporaryPinHash: string | undefined;
          let temporaryPinSalt: string | undefined;
          if (parsed.temporaryPin) {
            temporaryPinSalt = generateSalt();
            temporaryPinHash = hashPassword(parsed.temporaryPin, temporaryPinSalt);
          }
          this.accounts.set(legacyEmail, {
            email: legacyEmail,
            role: 'SUPER_ADMIN',
            fullName: parsed.fullName || 'Business & Wages Master Admin',
            passwordHash: parsed.passwordHash,
            salt: parsed.salt,
            mustChangePassword: !!parsed.mustChangePassword,
            temporaryPinHash,
            temporaryPinSalt,
            temporaryPinCreatedAt: parsed.temporaryPinCreatedAt,
            temporaryPinExpiresAt: parsed.temporaryPinCreatedAt
              ? new Date(new Date(parsed.temporaryPinCreatedAt).getTime() + TEMP_PIN_TTL_MS).toISOString()
              : undefined,
            lastLoginAt: parsed.lastLoginAt,
            updatedAt: parsed.updatedAt || new Date().toISOString(),
          });
          this.saveState();
          console.log(`[MasterAdmin][Diagnostic] Migrated legacy single-admin state for ${legacyEmail}`);
        }
      }
    } catch (err: any) {
      console.warn('[MasterAdmin][Diagnostic] Could not load state from disk, using clean store:', err?.message || err);
      this.accounts.clear();
    }
  }

  private saveState(): void {
    try {
      const accountsObj: Record<string, MasterAdminRecord> = {};
      for (const [email, record] of this.accounts.entries()) {
        // Never write plaintext temporaryPin to disk
        const { temporaryPin: _omitted, ...safeRecord } = record;
        accountsObj[email] = safeRecord;
      }

      const store: MasterAdminStore = {
        version: 3,
        accounts: accountsObj,
      };

      fs.writeFileSync(this.stateFilePath, JSON.stringify(store, null, 2), { mode: 0o600 });
    } catch (err: any) {
      console.warn('[MasterAdmin][Diagnostic] Could not persist state to disk:', err?.message || err);
    }
  }

  private clearTemporaryPinFields(record: MasterAdminRecord): void {
    record.temporaryPin = undefined;
    record.temporaryPinHash = undefined;
    record.temporaryPinSalt = undefined;
    record.temporaryPinCreatedAt = undefined;
    record.temporaryPinExpiresAt = undefined;
  }

  private matchesTemporaryPin(record: MasterAdminRecord, candidate: string): boolean {
    if (!candidate) return false;
    if (record.temporaryPinHash && record.temporaryPinSalt) {
      const computed = hashPassword(candidate, record.temporaryPinSalt);
      return timingSafeEqualStr(computed, record.temporaryPinHash);
    }
    if (record.temporaryPin) {
      return timingSafeEqualStr(candidate, record.temporaryPin);
    }
    return false;
  }

  private hasActiveTemporaryPin(record: MasterAdminRecord): boolean {
    return Boolean(
      (record.temporaryPinHash && record.temporaryPinSalt) || record.temporaryPin
    );
  }

  private getTemporaryPinExpiryMs(record: MasterAdminRecord): number | null {
    if (record.temporaryPinExpiresAt) {
      const ts = new Date(record.temporaryPinExpiresAt).getTime();
      if (Number.isFinite(ts)) return ts;
    }
    if (record.temporaryPinCreatedAt) {
      const ts = new Date(record.temporaryPinCreatedAt).getTime();
      if (Number.isFinite(ts)) return ts + TEMP_PIN_TTL_MS;
    }
    return null;
  }

  /**
   * Trusted Server-Side Super Admin Provisioning Routine
   * - Ensures every authorized Super Admin email has a local server record
   * - Preserves existing passwords, salts, and update timestamps
   * - Does NOT recreate or modify Supabase Auth accounts, private.global_roles, or DB roles
   * - Never exposes secrets to logs or responses
   */
  public async provision(): Promise<void> {
    if (this.isProvisioned && this.accounts.size > 0) {
      return;
    }

    const configuredPassword =
      process.env.MASTER_ADMIN_PASSWORD ||
      process.env.SUPER_ADMIN_PASSWORD ||
      process.env.INITIAL_ADMIN_PASSWORD ||
      '';

    const authorizedEmails = getSuperAdminEmails();
    let stateModified = false;

    for (const email of authorizedEmails) {
      const normalizedEmail = email.toLowerCase().trim();
      let record = this.accounts.get(normalizedEmail);

      if (!record) {
        const salt = generateSalt();
        const passwordHash = configuredPassword ? hashPassword(configuredPassword, salt) : '';
        record = {
          email: normalizedEmail,
          role: 'SUPER_ADMIN',
          fullName: getSuperAdminDisplayName(normalizedEmail),
          passwordHash,
          salt,
          mustChangePassword: !configuredPassword || normalizedEmail !== PRIMARY_MASTER_EMAIL,
          updatedAt: new Date().toISOString(),
        };
        this.accounts.set(normalizedEmail, record);
        stateModified = true;
        console.log(`[MasterAdmin][Diagnostic] Initialized Super Admin server record for: ${normalizedEmail}`);
      } else {
        if (record.role !== 'SUPER_ADMIN') {
          record.role = 'SUPER_ADMIN';
          stateModified = true;
        }
      }
    }

    if (stateModified) {
      this.saveState();
    }

    this.isProvisioned = true;
  }

  /**
   * Verify Super Administrator credentials securely.
   * Supports both (email, passwordOrPin) and legacy (passwordOrPin) callers.
   * Distinguishes expired temporary PIN, invalid temporary PIN, and invalid credentials.
   */
  public async verifyCredentials(
    emailOrPassword: string,
    maybePassword?: string
  ): Promise<{
    valid: boolean;
    mustChangePassword: boolean;
    user?: any;
    error?: string;
    code?: 'INVALID_CREDENTIALS' | 'INVALID_TEMPORARY_PIN' | 'UNAUTHORIZED_ROLE' | 'ACCOUNT_NOT_FOUND' | 'PIN_EXPIRED';
  }> {
    await this.provision();

    let email: string;
    let passwordOrPin: string;

    if (maybePassword !== undefined) {
      email = (emailOrPassword || '').toLowerCase().trim();
      passwordOrPin = (maybePassword || '').trim();
    } else {
      email = PRIMARY_MASTER_EMAIL;
      passwordOrPin = (emailOrPassword || '').trim();
    }

    if (!email) {
      return {
        valid: false,
        mustChangePassword: false,
        error: 'Email is required for authentication.',
        code: 'ACCOUNT_NOT_FOUND',
      };
    }

    if (!isSuperAdminEmail(email)) {
      console.warn(`[MasterAdmin][Diagnostic] Denied unauthorized Super Admin login attempt for: ${email}`);
      return {
        valid: false,
        mustChangePassword: false,
        error: 'Unauthorized: This account is not authorized as a Super Administrator.',
        code: 'UNAUTHORIZED_ROLE',
      };
    }

    if (!passwordOrPin) {
      return {
        valid: false,
        mustChangePassword: false,
        error: 'Password or PIN is required.',
        code: 'INVALID_CREDENTIALS',
      };
    }

    let record = this.accounts.get(email);
    if (!record) {
      await this.provision();
      record = this.accounts.get(email);
    }

    if (!record) {
      console.warn(`[MasterAdmin][Diagnostic] Super Admin record not found for email: ${email}`);
      return {
        valid: false,
        mustChangePassword: false,
        error: 'Account record not found. Please contact system support.',
        code: 'ACCOUNT_NOT_FOUND',
      };
    }

    // 1. Verify Temporary PIN first (if present)
    let hasUnexpiredTempPin = false;
    if (this.hasActiveTemporaryPin(record)) {
      const expiresAtMs = this.getTemporaryPinExpiryMs(record);
      const isExpired = expiresAtMs !== null ? Date.now() > expiresAtMs : true;
      // Compare BEFORE clearing expired fields so PIN_EXPIRED is accurately reported
      const matchesTempPin = this.matchesTemporaryPin(record, passwordOrPin);

      if (isExpired) {
        console.warn(`[MasterAdmin][Diagnostic] Temporary PIN expired for: ${email}`);
        this.clearTemporaryPinFields(record);
        this.saveState();

        if (matchesTempPin) {
          return {
            valid: false,
            mustChangePassword: true,
            error: 'Your temporary PIN has expired (30-minute limit). Please request a new temporary PIN.',
            code: 'PIN_EXPIRED',
          };
        }
      } else {
        hasUnexpiredTempPin = true;
        if (matchesTempPin) {
          console.log(`[MasterAdmin][Diagnostic] Temporary PIN authenticated successfully for: ${email}`);
          record.lastLoginAt = new Date().toISOString();
          this.saveState();

          return {
            valid: true,
            mustChangePassword: true,
            user: {
              id: `super-admin-${email.replace(/[^a-z0-9]/gi, '_')}`,
              email: record.email,
              name: record.fullName,
              fullName: record.fullName,
              role: 'SUPER_ADMIN',
              businessCode: 'SYSTEM',
              businessName: 'System Platform',
              requiresPinReset: true,
              mustChangePassword: true,
              pinStatus: 'Temporary',
            },
          };
        }
      }
    }

    // 2. Verify stored PBKDF2 password hash (constant-time)
    const matchesStoredHash = Boolean(
      record.passwordHash &&
      record.salt &&
      timingSafeEqualStr(hashPassword(passwordOrPin, record.salt), record.passwordHash)
    );

    // 3. Check configured initial password from environment only when no permanent hash is set yet
    const configuredPassword =
      process.env.MASTER_ADMIN_PASSWORD ||
      process.env.SUPER_ADMIN_PASSWORD ||
      process.env.INITIAL_ADMIN_PASSWORD ||
      '';
    const matchesConfigured = Boolean(
      !record.passwordHash && configuredPassword && timingSafeEqualStr(passwordOrPin, configuredPassword)
    );

    // 4. Fallback check: Supabase Auth direct verification (read-only sign-in preserving existing account)
    let supabaseAuthMatched = false;
    if (!matchesStoredHash && !matchesConfigured && supabase) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: record.email,
          password: passwordOrPin,
        });
        if (!error && data?.user) {
          supabaseAuthMatched = true;
        }
      } catch {
        // Ignore fallback exception
      }
    }

    if (matchesStoredHash || matchesConfigured || supabaseAuthMatched) {
      console.log(`[MasterAdmin][Diagnostic] Super Admin credentials authenticated successfully for: ${email}`);
      record.lastLoginAt = new Date().toISOString();
      this.saveState();

      return {
        valid: true,
        mustChangePassword: record.mustChangePassword,
        user: {
          id: `super-admin-${email.replace(/[^a-z0-9]/gi, '_')}`,
          email: record.email,
          name: record.fullName,
          fullName: record.fullName,
          role: 'SUPER_ADMIN',
          businessCode: 'SYSTEM',
          businessName: 'System Platform',
          requiresPinReset: record.mustChangePassword,
          mustChangePassword: record.mustChangePassword,
          pinStatus: record.mustChangePassword ? 'Temporary' : 'Permanent',
        },
      };
    }

    if (hasUnexpiredTempPin) {
      console.warn(`[MasterAdmin][Diagnostic] Invalid temporary PIN attempt for: ${email}`);
      return {
        valid: false,
        mustChangePassword: true,
        error: 'Invalid temporary PIN. Please check the latest 6-digit PIN sent to your email or request a new one.',
        code: 'INVALID_TEMPORARY_PIN',
      };
    }

    console.warn(`[MasterAdmin][Diagnostic] Credential verification failed for: ${email} (Reason: Invalid password)`);
    return {
      valid: false,
      mustChangePassword: false,
      error: 'Invalid password. Please check your credentials or use Forgot Password to reset.',
      code: 'INVALID_CREDENTIALS',
    };
  }

  /**
   * Update Super Admin password (e.g. during first-login password change or temporary PIN reset).
   * Permanently invalidates any active temporary PIN so it can never be reused.
   */
  public async changePassword(
    emailOrNewPassword: string,
    maybeNewPassword?: string
  ): Promise<{ success: boolean; error?: string; user?: any }> {
    await this.provision();

    let email: string;
    let newPassword: string;

    if (maybeNewPassword !== undefined) {
      email = (emailOrNewPassword || '').toLowerCase().trim();
      newPassword = (maybeNewPassword || '').trim();
    } else {
      email = PRIMARY_MASTER_EMAIL;
      newPassword = (emailOrNewPassword || '').trim();
    }

    if (!isSuperAdminEmail(email)) {
      return { success: false, error: 'Unauthorized: Not an authorized Super Administrator account.' };
    }

    const record = this.accounts.get(email);
    if (!record) {
      return { success: false, error: 'Super Admin account not initialized.' };
    }

    if (!newPassword || newPassword.length !== 6 || !/^\d{6}$/.test(newPassword)) {
      return { success: false, error: 'Password must be exactly 6 numeric digits.' };
    }

    // Update password hash and permanently invalidate any temporary PIN
    const newSalt = generateSalt();
    record.salt = newSalt;
    record.passwordHash = hashPassword(newPassword, newSalt);
    record.mustChangePassword = false;
    this.clearTemporaryPinFields(record);
    record.updatedAt = new Date().toISOString();
    this.saveState();

    console.log(`[MasterAdmin][Diagnostic] Super Admin PIN successfully updated for: ${email}`);

    return {
      success: true,
      user: {
        id: `super-admin-${email.replace(/[^a-z0-9]/gi, '_')}`,
        email: record.email,
        name: record.fullName,
        fullName: record.fullName,
        role: 'SUPER_ADMIN',
        businessCode: 'SYSTEM',
        businessName: 'System Platform',
        requiresPinReset: false,
        mustChangePassword: false,
        pinStatus: 'Permanent',
      },
    };
  }

  /**
   * Generate a cryptographically secure 6-digit temporary PIN (30-minute expiry),
   * invalidate any previous temporary PIN, store its salted hash securely on the server,
   * and dispatch it via Gmail SMTP.
   *
   * Returns success ONLY after SMTP confirms real submission.
   * Never returns or logs the temporary PIN or SMTP credentials.
   */
  public async requestTemporaryPin(
    targetEmail?: string,
    options?: { bypassCooldown?: boolean }
  ): Promise<MasterResetPinResult> {
    await this.provision();

    const email = (targetEmail || PRIMARY_MASTER_EMAIL).toLowerCase().trim();

    if (!isSuperAdminEmail(email)) {
      return {
        success: false,
        statusCode: 403,
        code: 'UNAUTHORIZED_ROLE',
        emailSent: false,
        pinGenerated: false,
        message: 'Unauthorized: This account is not authorized as a Super Administrator.',
        error: 'Unauthorized account',
      };
    }

    let record = this.accounts.get(email);
    if (!record) {
      await this.provision();
      record = this.accounts.get(email);
    }

    if (!record) {
      return {
        success: false,
        statusCode: 404,
        code: 'ACCOUNT_NOT_FOUND',
        emailSent: false,
        pinGenerated: false,
        message: 'Super Admin account not initialized.',
        error: 'Super Admin account not initialized.',
      };
    }

    // 1. Per-account rate limiting (prevents excessive reset requests)
    const nowMs = Date.now();
    const recentTimestamps = (this.resetRateMap.get(email) || []).filter(
      (ts) => nowMs - ts < RESET_RATE_WINDOW_MS
    );
    const lastAttemptMs = recentTimestamps.length > 0 ? recentTimestamps[recentTimestamps.length - 1] : 0;

    if (
      recentTimestamps.length >= RESET_RATE_MAX_ATTEMPTS ||
      (!options?.bypassCooldown && lastAttemptMs > 0 && nowMs - lastAttemptMs < RESET_MIN_INTERVAL_MS)
    ) {
      this.resetRateMap.set(email, recentTimestamps);
      return {
        success: false,
        statusCode: 429,
        code: 'RATE_LIMITED',
        emailSent: false,
        pinGenerated: false,
        message: 'Too many PIN reset requests. Please wait a moment before requesting another temporary PIN.',
        error: 'Rate limit exceeded for Super Admin PIN reset.',
      };
    }

    // 2a. Verify outbound email is not explicitly disabled via EMAIL_ENABLED=false
    if (this.emailSender.isEmailEnabled && !this.emailSender.isEmailEnabled()) {
      console.error(`[MasterAdmin][Diagnostic] PIN reset aborted for ${email}: Outbound email delivery is disabled (EMAIL_ENABLED=false).`);
      return {
        success: false,
        statusCode: 503,
        code: 'EMAIL_DISABLED',
        emailSent: false,
        pinGenerated: false,
        message: 'Outbound email delivery is currently disabled on the server (EMAIL_ENABLED=false). Set EMAIL_ENABLED=true in server environment secrets to send PIN reset emails.',
        error: 'Outbound email delivery is disabled (EMAIL_ENABLED=false).',
      };
    }

    // 2b. Verify SMTP credentials are available BEFORE generating/replacing a PIN
    if (!this.emailSender.hasSmtpCredentials()) {
      console.error(`[MasterAdmin][Diagnostic] PIN reset aborted for ${email}: SMTP credentials missing.`);
      return {
        success: false,
        statusCode: 503,
        code: 'SMTP_CREDENTIALS_MISSING',
        emailSent: false,
        pinGenerated: false,
        message: 'Email delivery is not configured: SMTP credentials are missing on the server. Please configure SMTP_USER and SMTP_PASS (or GMAIL_SMTP_USER and GMAIL_SMTP_PASSWORD) in server secrets.',
        error: 'SMTP credentials missing on the server.',
      };
    }

    // Record rate-limit timestamp
    recentTimestamps.push(nowMs);
    this.resetRateMap.set(email, recentTimestamps);

    // 3. Generate cryptographically secure 6-digit PIN, invalidate previous PIN, store salted hash with 30-min expiry
    const tempPin = generateSecureSixDigitPin();
    const tempSalt = generateSalt();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + TEMP_PIN_TTL_MS).toISOString();

    record.temporaryPin = undefined; // Never store plaintext PIN
    record.temporaryPinSalt = tempSalt;
    record.temporaryPinHash = hashPassword(tempPin, tempSalt);
    record.temporaryPinCreatedAt = nowIso;
    record.temporaryPinExpiresAt = expiresAtIso;
    record.mustChangePassword = true;
    record.updatedAt = nowIso;
    this.saveState();

    console.log(`[MasterAdmin][Diagnostic] Temporary PIN hash stored for ${email} (expires in 30 minutes). Submitting via SMTP...`);

    // 4. Send via Gmail SMTP and confirm submission strictly before returning success
    try {
      const sendResult = await this.emailSender.sendTemporaryPinEmail(
        email,
        record.fullName || 'Super Administrator',
        tempPin
      );

      if (sendResult && sendResult.success && sendResult.mode === 'real') {
        return {
          success: true,
          statusCode: 200,
          code: 'PIN_SENT',
          emailSent: true,
          pinGenerated: true,
          messageId: sendResult.messageId,
          logId: sendResult.logId,
          message: 'A temporary 6-digit PIN has been sent to your registered email. It expires in 30 minutes. Use it to log in and create a new PIN.',
        };
      }

      if (sendResult?.errorCode === 'EMAIL_DISABLED') {
        this.clearTemporaryPinFields(record);
        this.saveState();
        return {
          success: false,
          statusCode: 503,
          code: 'EMAIL_DISABLED',
          emailSent: false,
          pinGenerated: false,
          logId: sendResult?.logId,
          message: 'Outbound email delivery is currently disabled on the server (EMAIL_ENABLED=false). Set EMAIL_ENABLED=true in server environment secrets to send PIN reset emails.',
          error: sendResult?.error || 'Outbound email delivery is disabled (EMAIL_ENABLED=false).',
        };
      }

      if (sendResult?.errorCode === 'SMTP_CREDENTIALS_MISSING') {
        // Clear newly generated PIN if SMTP was actually unconfigured
        this.clearTemporaryPinFields(record);
        this.saveState();
        return {
          success: false,
          statusCode: 503,
          code: 'SMTP_CREDENTIALS_MISSING',
          emailSent: false,
          pinGenerated: false,
          logId: sendResult?.logId,
          message: 'Email delivery is not configured: SMTP credentials are missing on the server.',
          error: sendResult?.error || 'SMTP credentials missing on server.',
        };
      }

      // PIN was generated & saved, but SMTP rejected or failed delivery
      console.error(`[MasterAdmin][Diagnostic] SMTP rejected/failed PIN email for ${email}: ${sendResult?.error || 'Unknown SMTP failure'}`);
      return {
        success: false,
        statusCode: 502,
        code: 'EMAIL_DELIVERY_FAILED',
        emailSent: false,
        pinGenerated: true,
        logId: sendResult?.logId,
        message: 'A temporary PIN was generated, but email delivery failed via SMTP. Please check the server SMTP settings and email logs, then try again.',
        error: sendResult?.error || 'SMTP delivery failed.',
      };
    } catch (err: any) {
      const errMsg = err?.message || 'Unexpected SMTP delivery error.';
      console.error(`[MasterAdmin][Diagnostic] SMTP dispatch exception for ${email}:`, errMsg);
      return {
        success: false,
        statusCode: 502,
        code: 'EMAIL_DELIVERY_FAILED',
        emailSent: false,
        pinGenerated: true,
        message: 'A temporary PIN was generated, but email delivery failed via SMTP. Please check the server SMTP settings and email logs, then try again.',
        error: errMsg,
      };
    }
  }

  /**
   * Test helper: expires an active temporary PIN without exposing any secret.
   */
  public expireTemporaryPinForTests(email: string): void {
    const record = this.accounts.get(email.toLowerCase().trim());
    if (record) {
      const past = new Date(Date.now() - TEMP_PIN_TTL_MS - 60000).toISOString();
      record.temporaryPinCreatedAt = past;
      record.temporaryPinExpiresAt = past;
      this.saveState();
    }
  }

  /**
   * Get public Super Admin profile (excluding hashes and sensitive secrets)
   */
  public getPublicProfile(email?: string) {
    const targetEmail = (email || PRIMARY_MASTER_EMAIL).toLowerCase().trim();
    const record = this.accounts.get(targetEmail);

    return {
      email: targetEmail,
      role: 'SUPER_ADMIN' as const,
      fullName: record?.fullName || getSuperAdminDisplayName(targetEmail),
      businessCode: 'SYSTEM',
      mustChangePassword: record?.mustChangePassword ?? false,
    };
  }

  /**
   * List all configured Super Admin public profiles
   */
  public listPublicProfiles() {
    return Array.from(this.accounts.values()).map((acc) => ({
      email: acc.email,
      role: acc.role,
      fullName: acc.fullName,
      businessCode: 'SYSTEM',
      mustChangePassword: acc.mustChangePassword,
      lastLoginAt: acc.lastLoginAt,
    }));
  }
}

export const masterAdminServerService = new MasterAdminServerService();
export default masterAdminServerService;
