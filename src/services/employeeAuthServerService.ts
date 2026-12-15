import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { gmailService } from './gmailService.ts';

export interface ServerBusinessRecord {
  id: string;
  authUserId?: string;
  code: string;
  name: string;
  type?: string;
  email: string;
  mobile: string;
  ownerName: string;
  ownerEmail: string;
  country?: string;
  countryCode?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  address?: string;
  currency?: string;
  currencyCode?: string;
  currencySymbol?: string;
  defaultPaymentType?: string;
  timezone?: string;
  status: string;
  logoUrl?: string;
  passwordHash?: string;
  legacyPin?: string;
  temporaryPasswordHash?: string;
  temporaryPasswordExpiresAt?: string;
  pinStatus?: 'Temporary' | 'Permanent';
  mustChangePassword?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface ServerWorkerRecord {
  id: string; // Globally unique ID (UUID or legacy unique ID)
  employeeCode: string; // Human-friendly per-business code e.g. EMP-0001
  authUserId?: string;
  businessCode: string; // Authoritative workspace code (NEVER 'SYSTEM')
  fullName: string;
  mobileNumber: string;
  countryName?: string;
  countryCode?: string;
  fullPhoneNumber?: string;
  emailAddress: string;
  paymentType: 'Daily' | 'Hourly' | 'Monthly';
  salaryAmount: number;
  dailyRate?: number;
  hourlyRate?: number;
  monthlySalary?: number;
  joiningDate: string;
  status: 'Active' | 'Pending' | 'Inactive' | 'Archived' | 'Suspended';
  avatarUrl?: string;
  workRole?: string;
  workType?: string;
  department?: string;
  address?: string;
  emergencyContact?: string;
  personalNotes?: string;
  passwordHash?: string; // Salted scrypt hash for permanent PIN/password
  legacyPin?: string; // Backwards-compatible legacy hash (auto-upgraded on login)
  temporaryPasswordHash?: string; // Salted scrypt hash for temporary onboarding/reset PIN
  temporaryPasswordExpiresAt?: string;
  pinStatus: 'Temporary' | 'Permanent';
  mustChangePassword: boolean;
  invitationStatus: 'Invited' | 'Accepted' | 'Not Sent';
  profileCompleted: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SanitizedWorker {
  id: string;
  employeeCode: string;
  authUserId?: string;
  businessCode: string;
  fullName: string;
  mobileNumber: string;
  countryName?: string;
  countryCode?: string;
  fullPhoneNumber?: string;
  emailAddress: string;
  paymentType: 'Daily' | 'Hourly' | 'Monthly';
  salaryAmount: number;
  dailyRate?: number;
  hourlyRate?: number;
  monthlySalary?: number;
  joiningDate: string;
  status: 'Active' | 'Pending' | 'Inactive' | 'Archived' | 'Suspended';
  avatarUrl?: string;
  workRole?: string;
  workType?: string;
  department?: string;
  address?: string;
  emergencyContact?: string;
  personalNotes?: string;
  pinStatus: 'Temporary' | 'Permanent';
  mustChangePassword: boolean;
  requiresPinReset: boolean;
  invitationStatus: 'Invited' | 'Accepted' | 'Not Sent';
  profileCompleted: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface VerifiedActorContext {
  id: string;
  email: string;
  role: 'SUPER_ADMIN' | 'admin' | 'worker';
  businessCode: string;
  fullName?: string;
  workerId?: string;
  supabaseAccessToken?: string;
}

interface LocalWorkspaceStore {
  businesses: ServerBusinessRecord[];
  workers: ServerWorkerRecord[];
}

const SCRYPT_PREFIX = 'scrypt$';
const SCRYPT_KEYLEN = 64;

/**
 * Cryptographically hashes a PIN or password using per-credential random salt + scrypt.
 * Never returns plaintext.
 */
export function hashPasswordSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, SCRYPT_KEYLEN).toString('hex');
  return `${SCRYPT_PREFIX}${salt}$${derived}`;
}

/**
 * Legacy encoding check (for migrating existing production accounts created with hashPin).
 */
function encodeLegacyPin(pin: string): string {
  return Buffer.from(`sec_pin_salt_${pin}`, 'utf-8').toString('base64');
}

/**
 * Constant-time verification supporting both scrypt hashes and legacy base64 hashes.
 */
export function verifyPasswordSecret(candidate: string, stored?: string | null): { valid: boolean; needsUpgrade: boolean } {
  if (!candidate || !stored) {
    return { valid: false, needsUpgrade: false };
  }

  if (stored.startsWith(SCRYPT_PREFIX)) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, storedHex] = parts;
    try {
      const derived = crypto.scryptSync(candidate, salt, SCRYPT_KEYLEN);
      const storedBuf = Buffer.from(storedHex, 'hex');
      if (derived.length !== storedBuf.length) return { valid: false, needsUpgrade: false };
      return { valid: crypto.timingSafeEqual(derived, storedBuf), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Legacy encoded PIN comparison (timing-safe)
  const legacyEncoded = encodeLegacyPin(candidate);
  const a = Buffer.from(legacyEncoded, 'utf-8');
  const b = Buffer.from(stored, 'utf-8');
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
    return { valid: true, needsUpgrade: true };
  }

  return { valid: false, needsUpgrade: false };
}

/**
 * Generates a cryptographically random 6-digit temporary PIN.
 * Never uses hardcoded defaults like '123456'.
 */
export function generateTemporaryPin(): string {
  let pin = '';
  for (let i = 0; i < 10; i++) {
    pin = String(crypto.randomInt(100000, 1000000));
    if (pin !== '123456' && !/^(\d)\1{5}$/.test(pin)) {
      return pin;
    }
  }
  return pin || String(crypto.randomInt(100000, 1000000));
}

export function sanitizeWorker(w: ServerWorkerRecord): SanitizedWorker {
  const mustChange = Boolean(w.mustChangePassword || w.pinStatus === 'Temporary');
  return {
    id: w.id,
    employeeCode: w.employeeCode || w.id,
    authUserId: w.authUserId,
    businessCode: w.businessCode.toUpperCase().trim(),
    fullName: w.fullName,
    mobileNumber: w.mobileNumber,
    countryName: w.countryName,
    countryCode: w.countryCode,
    fullPhoneNumber: w.fullPhoneNumber,
    emailAddress: w.emailAddress,
    paymentType: w.paymentType,
    salaryAmount: Number(w.salaryAmount || 0),
    dailyRate: w.dailyRate,
    hourlyRate: w.hourlyRate,
    monthlySalary: w.monthlySalary,
    joiningDate: w.joiningDate,
    status: w.status,
    avatarUrl: w.avatarUrl,
    workRole: w.workRole,
    workType: w.workType,
    department: w.department,
    address: w.address,
    emergencyContact: w.emergencyContact,
    personalNotes: w.personalNotes,
    pinStatus: mustChange ? 'Temporary' : 'Permanent',
    mustChangePassword: mustChange,
    requiresPinReset: mustChange,
    invitationStatus: w.invitationStatus || 'Invited',
    profileCompleted: Boolean(w.profileCompleted && !mustChange),
    lastLoginAt: w.lastLoginAt,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

function normalizePhoneDigits(phone: string): string {
  return (phone || '').replace(/[^\d]/g, '');
}

function normalizeBusinessCode(code?: string | null): string {
  return String(code || '').toUpperCase().trim();
}

function isReservedSystemCode(code: string): boolean {
  const c = normalizeBusinessCode(code);
  return !c || c === 'SYSTEM' || c === 'DEFAULT';
}

export class EmployeeAuthServerService {
  private supabaseAdmin: SupabaseClient | null = null;
  private supabaseAnon: SupabaseClient | null = null;
  private supabaseUrl: string = '';
  private supabaseAnonKey: string = '';
  private storePath: string;

  constructor(storePath?: string) {
    this.storePath = storePath || process.env.BW_WORKSPACE_STORE_PATH || path.join(process.cwd(), '.workspace_directory.json');
  }

  public configureSupabase(
    adminClient: SupabaseClient | null,
    anonClient: SupabaseClient | null,
    supabaseUrl: string = '',
    supabaseAnonKey: string = ''
  ) {
    this.supabaseAdmin = adminClient;
    this.supabaseAnon = anonClient;
    this.supabaseUrl = (supabaseUrl || '').trim();
    this.supabaseAnonKey = (supabaseAnonKey || '').trim();
  }

  /**
   * Returns an authorized Supabase client for DB operations:
   * 1. Server-side service_role admin client (when SUPABASE_SERVICE_ROLE_KEY is configured).
   * 2. User-scoped Supabase client carrying the authenticated caller's Supabase JWT (passes RLS as auth.uid()).
   * Never returns an unauthenticated anon client for RLS-protected writes.
   */
  private getDbClient(userSupabaseToken?: string): SupabaseClient | null {
    if (this.supabaseAdmin) return this.supabaseAdmin;
    if (userSupabaseToken && this.supabaseUrl && this.supabaseAnonKey) {
      return createClient(this.supabaseUrl, this.supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${userSupabaseToken}` } },
      });
    }
    return null;
  }

  /**
   * Read-only lookup client: prefers service_role or user-scoped client, falling back to anon
   * strictly for read queries (and always reconciled with the authoritative server store).
   */
  private getReadClient(userSupabaseToken?: string): SupabaseClient | null {
    return this.getDbClient(userSupabaseToken) || this.supabaseAnon;
  }

  private readStore(): LocalWorkspaceStore {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, 'utf-8');
        const parsed = JSON.parse(raw);
        return {
          businesses: Array.isArray(parsed?.businesses) ? parsed.businesses : [],
          workers: Array.isArray(parsed?.workers) ? parsed.workers : [],
        };
      }
    } catch (err) {
      console.warn('[EmployeeAuthServerService] Failed to read local store:', err);
    }
    return { businesses: [], workers: [] };
  }

  private writeStore(store: LocalWorkspaceStore) {
    try {
      fs.writeFileSync(this.storePath, JSON.stringify(store, null, 2), { mode: 0o600 });
    } catch (err) {
      console.error('[EmployeeAuthServerService] Failed to write local store:', err);
    }
  }

  private extractMissingColumn(errorMessage?: string): string | null {
    if (!errorMessage) return null;
    const cacheMatch = errorMessage.match(/Could not find the '([^']+)' column of '[^']+' in the schema cache/i);
    if (cacheMatch?.[1]) return cacheMatch[1];
    const pgMatch = errorMessage.match(/column\s+"?([a-zA-Z0-9_]+)"?\s+of relation\s+"?[^"\s]+"?\s+does not exist/i);
    if (pgMatch?.[1]) return pgMatch[1];
    const genericMatch = errorMessage.match(/column\s+"?([a-zA-Z0-9_]+)"?\s+does not exist/i);
    if (genericMatch?.[1]) return genericMatch[1];
    return null;
  }

  /**
   * Executes a Supabase insert/upsert/update while safely stripping optional columns that
   * are not yet present in the remote PostgREST schema cache (pre-migration compatibility).
   * If additive password hash columns are absent on the remote table, stores the salted scrypt
   * hash in the existing `pin` column (never plaintext).
   */
  private async runSchemaAdaptiveWrite(
    table: string,
    mode: 'insert' | 'upsert' | 'update',
    payload: Record<string, any>,
    options?: {
      onConflict?: string;
      matchEq?: Record<string, any>;
      fallbackPinHash?: string | null;
      client?: SupabaseClient | null;
    }
  ): Promise<{ error: any | null; strippedColumns: string[] }> {
    const client = options?.client ?? this.getDbClient();
    if (!client) return { error: null, strippedColumns: [] };
    const working: Record<string, any> = { ...payload };
    const stripped: string[] = [];

    for (let attempt = 0; attempt < 35; attempt++) {
      let result: { error: any | null };
      if (mode === 'insert') {
        result = await client.from(table).insert([working]);
      } else if (mode === 'upsert') {
        result = await client.from(table).upsert([working], {
          onConflict: options?.onConflict || 'id',
        });
      } else {
        let query = client.from(table).update(working);
        if (options?.matchEq) {
          for (const [k, v] of Object.entries(options.matchEq)) {
            query = query.eq(k, v);
          }
        }
        result = await query;
      }

      if (!result.error) {
        return { error: null, strippedColumns: stripped };
      }

      const missingCol = this.extractMissingColumn(result.error?.message || String(result.error));
      if (!missingCol || !(missingCol in working)) {
        return { error: result.error, strippedColumns: stripped };
      }

      delete working[missingCol];
      stripped.push(missingCol);

      if (
        (missingCol === 'temporary_password_hash' || missingCol === 'password_hash') &&
        options?.fallbackPinHash &&
        !stripped.includes('pin')
      ) {
        working.pin = options.fallbackPinHash;
      }
    }

    return {
      error: new Error(`Schema-adaptive write exceeded retry limit on ${table}`),
      strippedColumns: stripped,
    };
  }

  private mapSupabaseBusinessRow(row: any): ServerBusinessRecord {
    const localMatch =
      !('password_hash' in row) || !('must_change_password' in row)
        ? this.readStore().businesses.find((b) => normalizeBusinessCode(b.code) === normalizeBusinessCode(row.code))
        : undefined;
    const mustChange =
      'must_change_password' in row || 'pin_status' in row
        ? Boolean(row.must_change_password || row.pin_status === 'Temporary')
        : Boolean(localMatch?.mustChangePassword);
    const rawPin = typeof row.pin === 'string' ? row.pin : undefined;
    const pinIsScrypt = Boolean(rawPin && rawPin.startsWith(SCRYPT_PREFIX));

    return {
      id: String(row.id),
      authUserId: row.auth_user_id || localMatch?.authUserId || undefined,
      code: normalizeBusinessCode(row.code),
      name: row.name || row.code,
      type: row.type || undefined,
      email: (row.email || row.owner_email || '').toLowerCase().trim(),
      mobile: row.mobile || '',
      ownerName: row.owner_name || 'Business Owner',
      ownerEmail: (row.owner_email || row.email || '').toLowerCase().trim(),
      country: row.country || 'India',
      countryCode: row.country_code || '+91',
      city: row.city || '',
      state: row.state || '',
      postalCode: row.postal_code || '',
      address: row.address || '',
      currency: row.currency || 'INR',
      currencyCode: row.currency_code || row.currency || 'INR',
      currencySymbol: row.currency_symbol || '₹',
      defaultPaymentType: row.default_payment_type || 'Daily',
      timezone: row.timezone || 'Asia/Kolkata',
      status: row.status || 'Approved',
      logoUrl: row.logo_url || undefined,
      passwordHash: row.password_hash || (!mustChange && pinIsScrypt ? rawPin : localMatch?.passwordHash) || undefined,
      legacyPin: !pinIsScrypt ? rawPin : undefined,
      temporaryPasswordHash:
        row.temporary_password_hash || (mustChange && pinIsScrypt ? rawPin : localMatch?.temporaryPasswordHash) || undefined,
      temporaryPasswordExpiresAt: row.temporary_pin_created_at || localMatch?.temporaryPasswordExpiresAt || undefined,
      pinStatus: mustChange ? 'Temporary' : 'Permanent',
      mustChangePassword: mustChange,
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || undefined,
    };
  }

  private mapSupabaseWorkerRow(row: any): ServerWorkerRecord {
    const needsLocalEnrich =
      !('temporary_password_hash' in row) ||
      !('employee_code' in row) ||
      !('must_change_password' in row);
    const localMatch = needsLocalEnrich
      ? this.readStore().workers.find((w) => w.id === String(row.id))
      : undefined;

    const hasRemotePinState = 'must_change_password' in row || 'pin_status' in row;
    const mustChange = hasRemotePinState
      ? Boolean(row.must_change_password || row.pin_status === 'Temporary')
      : Boolean(localMatch?.mustChangePassword || localMatch?.pinStatus === 'Temporary');

    const rawPin = typeof row.pin === 'string' ? row.pin : undefined;
    const pinIsScrypt = Boolean(rawPin && rawPin.startsWith(SCRYPT_PREFIX));

    return {
      id: String(row.id),
      employeeCode: String(row.employee_code || localMatch?.employeeCode || row.id),
      authUserId: row.auth_user_id || localMatch?.authUserId || undefined,
      businessCode: normalizeBusinessCode(row.business_code),
      fullName: row.full_name || 'Employee',
      mobileNumber: row.mobile_number || '',
      countryName: row.country_name || localMatch?.countryName || undefined,
      countryCode: row.country_code || localMatch?.countryCode || undefined,
      fullPhoneNumber: row.full_phone_number || localMatch?.fullPhoneNumber || undefined,
      emailAddress: (row.email_address || '').toLowerCase().trim(),
      paymentType: (row.payment_type as any) || 'Daily',
      salaryAmount: Number(row.salary_amount || 0),
      dailyRate: row.daily_rate != null ? Number(row.daily_rate) : localMatch?.dailyRate,
      hourlyRate: row.hourly_rate != null ? Number(row.hourly_rate) : localMatch?.hourlyRate,
      monthlySalary: row.monthly_salary != null ? Number(row.monthly_salary) : localMatch?.monthlySalary,
      joiningDate: row.joining_date || new Date().toISOString().split('T')[0],
      status: (row.status as any) || 'Active',
      avatarUrl: row.avatar_url || localMatch?.avatarUrl || undefined,
      workRole: row.work_role || localMatch?.workRole || undefined,
      workType: row.work_type || localMatch?.workType || undefined,
      department: row.department || localMatch?.department || undefined,
      address: row.address || localMatch?.address || undefined,
      emergencyContact: row.emergency_contact || localMatch?.emergencyContact || undefined,
      personalNotes: row.personal_notes || localMatch?.personalNotes || undefined,
      passwordHash: row.password_hash || (!mustChange && pinIsScrypt ? rawPin : localMatch?.passwordHash) || undefined,
      legacyPin: !pinIsScrypt ? rawPin : undefined,
      temporaryPasswordHash:
        row.temporary_password_hash || (mustChange && pinIsScrypt ? rawPin : localMatch?.temporaryPasswordHash) || undefined,
      temporaryPasswordExpiresAt:
        row.temporary_password_expires_at ||
        row.temporary_pin_created_at ||
        localMatch?.temporaryPasswordExpiresAt ||
        undefined,
      pinStatus: mustChange ? 'Temporary' : 'Permanent',
      mustChangePassword: mustChange,
      invitationStatus: (row.invitation_status as any) || localMatch?.invitationStatus || (mustChange ? 'Invited' : 'Accepted'),
      profileCompleted: 'profile_completed' in row ? Boolean(row.profile_completed && !mustChange) : Boolean(localMatch?.profileCompleted && !mustChange),
      lastLoginAt: row.last_login_at || localMatch?.lastLoginAt || undefined,
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: row.updated_at || localMatch?.updatedAt || undefined,
    };
  }

  public getLocalBusinessCodes(): string[] {
    const store = this.readStore();
    return store.businesses.map((b) => normalizeBusinessCode(b.code)).filter(Boolean);
  }

  /**
   * Registers or syncs a Business Owner workspace into the authoritative store
   * (called during business registration or owner sync). Never overwrites with SYSTEM.
   */
  public async registerOrSyncBusiness(input: {
    id?: string;
    authUserId?: string;
    code: string;
    name: string;
    ownerName: string;
    ownerEmail: string;
    email?: string;
    mobile?: string;
    pin?: string;
    passwordHash?: string;
    type?: string;
    country?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    address?: string;
    timezone?: string;
    defaultPaymentType?: string;
    userSupabaseToken?: string;
    skipSupabaseWrite?: boolean;
    requireSupabaseInsert?: boolean;
  }): Promise<ServerBusinessRecord> {
    let code = normalizeBusinessCode(input.code);
    if (isReservedSystemCode(code)) {
      throw new Error('Invalid business code. Reserved codes are not permitted.');
    }
    const cleanOwnerEmail = (input.ownerEmail || input.email || '').toLowerCase().trim();
    if (!cleanOwnerEmail) {
      throw new Error('Owner email is required.');
    }

    const now = new Date().toISOString();
    const passwordHash = input.passwordHash || (input.pin ? hashPasswordSecret(input.pin) : undefined);

    // Sync to Supabase first when requireSupabaseInsert is requested so local store never diverges on failure
    const writeClient = input.skipSupabaseWrite ? null : this.getDbClient(input.userSupabaseToken);
    if (input.requireSupabaseInsert && !writeClient) {
      throw new Error('Server-side Supabase client is not configured to persist the business record.');
    }

    if (writeClient) {
      const buildDbPayload = (bizCode: string): Record<string, any> => {
        const p: Record<string, any> = {
          id: input.authUserId || input.id || `b-${bizCode.toLowerCase()}`,
          code: bizCode,
          name: (input.name || bizCode).trim(),
          type: input.type || null,
          email: (input.email || cleanOwnerEmail).toLowerCase().trim(),
          mobile: (input.mobile || '').trim(),
          owner_name: (input.ownerName || 'Business Owner').trim(),
          owner_email: cleanOwnerEmail,
          country: input.country || 'India',
          city: input.city || '',
          state: input.state || '',
          postal_code: input.postalCode || '',
          address: input.address || '',
          default_payment_type: input.defaultPaymentType || 'Daily',
          timezone: input.timezone || 'Asia/Kolkata',
          status: 'Approved',
          created_at: now,
        };
        if (input.authUserId) p.auth_user_id = input.authUserId;
        if (passwordHash) p.password_hash = passwordHash;
        return p;
      };

      const writeMode: 'insert' | 'upsert' = input.requireSupabaseInsert ? 'insert' : 'upsert';
      let lastError: any = null;
      let persisted = false;

      for (let attempt = 0; attempt < 3; attempt++) {
        const dbPayload = buildDbPayload(code);
        const { error } = await this.runSchemaAdaptiveWrite('businesses', writeMode, dbPayload, {
          onConflict: 'code',
          fallbackPinHash: passwordHash || null,
          client: writeClient,
        });

        if (!error) {
          persisted = true;
          break;
        }

        lastError = error;
        const msg = String(error?.message || error || '');
        // Retry with a fresh code if there is a unique code collision during strict insert
        if (writeMode === 'insert' && error?.code === '23505' && msg.toLowerCase().includes('code') && attempt < 2) {
          code = `BIZ${String(crypto.randomInt(100000, 1000000))}`;
          continue;
        }
        break;
      }

      if (!persisted) {
        if (input.requireSupabaseInsert) {
          throw new Error(`Failed to persist business record to Supabase: ${lastError?.message || String(lastError)}`);
        }
        console.warn('[EmployeeAuthServerService] Supabase business sync error:', lastError?.message || lastError);
      }
    }

    const record: ServerBusinessRecord = {
      id: input.authUserId || input.id || `b-${code.toLowerCase()}`,
      authUserId: input.authUserId,
      code,
      name: (input.name || code).trim(),
      type: input.type,
      email: (input.email || cleanOwnerEmail).toLowerCase().trim(),
      mobile: (input.mobile || '').trim(),
      ownerName: (input.ownerName || 'Business Owner').trim(),
      ownerEmail: cleanOwnerEmail,
      country: input.country || 'India',
      city: input.city || '',
      state: input.state || '',
      postalCode: input.postalCode || '',
      address: input.address || '',
      defaultPaymentType: input.defaultPaymentType || 'Daily',
      timezone: input.timezone || 'Asia/Kolkata',
      status: 'Approved',
      passwordHash,
      pinStatus: 'Permanent',
      mustChangePassword: false,
      createdAt: now,
      updatedAt: now,
    };

    // Persist in local authoritative store
    const store = this.readStore();
    const idx = store.businesses.findIndex((b) => normalizeBusinessCode(b.code) === code);
    if (idx >= 0) {
      store.businesses[idx] = {
        ...store.businesses[idx],
        ...record,
        passwordHash: passwordHash || store.businesses[idx].passwordHash,
        authUserId: input.authUserId || store.businesses[idx].authUserId,
        createdAt: store.businesses[idx].createdAt,
        updatedAt: now,
      };
    } else {
      store.businesses.push(record);
    }
    this.writeStore(store);

    return store.businesses.find((b) => normalizeBusinessCode(b.code) === code) || record;
  }

  public async getBusinessByCode(code: string, userSupabaseToken?: string): Promise<ServerBusinessRecord | null> {
    const cleanCode = normalizeBusinessCode(code);
    if (isReservedSystemCode(cleanCode)) return null;

    const readClient = this.getReadClient(userSupabaseToken);
    if (readClient) {
      try {
        const { data } = await readClient
          .from('businesses')
          .select('*')
          .eq('code', cleanCode)
          .maybeSingle();
        if (data) return this.mapSupabaseBusinessRow(data);
      } catch {
        // fallback to local store
      }
    }

    const store = this.readStore();
    return store.businesses.find((b) => normalizeBusinessCode(b.code) === cleanCode) || null;
  }

  /**
   * Authoritatively resolves the Business owned by the authenticated Business Owner.
   * Checks Supabase (auth_user_id -> id -> owner_email -> email) and local store.
   * NEVER falls back to 'SYSTEM' or another user's business.
   */
  public async resolveOwnedBusiness(actor: {
    id?: string;
    email?: string;
    businessCode?: string;
    supabaseAccessToken?: string;
  }): Promise<ServerBusinessRecord | null> {
    const cleanEmail = (actor.email || '').toLowerCase().trim();
    const cleanId = (actor.id || '').trim();
    const claimedCode = normalizeBusinessCode(actor.businessCode);

    const readClient = this.getReadClient(actor.supabaseAccessToken);
    if (readClient) {
      try {
        // 1. Check by auth_user_id / id
        if (cleanId) {
          const { data: byAuth } = await readClient
            .from('businesses')
            .select('*')
            .eq('auth_user_id', cleanId)
            .limit(1);
          if (byAuth && byAuth.length > 0 && !isReservedSystemCode(byAuth[0].code)) {
            return this.mapSupabaseBusinessRow(byAuth[0]);
          }

          const { data: byId } = await readClient
            .from('businesses')
            .select('*')
            .eq('id', cleanId)
            .limit(1);
          if (byId && byId.length > 0 && !isReservedSystemCode(byId[0].code)) {
            return this.mapSupabaseBusinessRow(byId[0]);
          }
        }

        // 2. Check by owner_email or email (case-insensitive)
        if (cleanEmail) {
          const { data: byOwnerEmail } = await readClient
            .from('businesses')
            .select('*')
            .ilike('owner_email', cleanEmail)
            .limit(5);
          if (byOwnerEmail && byOwnerEmail.length > 0) {
            const matched = (claimedCode && byOwnerEmail.find((b: any) => normalizeBusinessCode(b.code) === claimedCode)) || byOwnerEmail[0];
            if (matched && !isReservedSystemCode(matched.code)) {
              return this.mapSupabaseBusinessRow(matched);
            }
          }

          const { data: byEmail } = await readClient
            .from('businesses')
            .select('*')
            .ilike('email', cleanEmail)
            .limit(5);
          if (byEmail && byEmail.length > 0) {
            const matched = (claimedCode && byEmail.find((b: any) => normalizeBusinessCode(b.code) === claimedCode)) || byEmail[0];
            if (matched && !isReservedSystemCode(matched.code)) {
              return this.mapSupabaseBusinessRow(matched);
            }
          }
        }
      } catch (err) {
        console.warn('[EmployeeAuthServerService] resolveOwnedBusiness Supabase warning:', err);
      }
    }

    // 3. Local authoritative store
    const store = this.readStore();
    const matches = store.businesses.filter((b) => {
      if (isReservedSystemCode(b.code)) return false;
      const idMatch = cleanId && (b.authUserId === cleanId || b.id === cleanId);
      const emailMatch = cleanEmail && (b.ownerEmail.toLowerCase() === cleanEmail || b.email.toLowerCase() === cleanEmail);
      return Boolean(idMatch || emailMatch);
    });

    if (matches.length === 0) return null;
    if (claimedCode) {
      const exact = matches.find((b) => normalizeBusinessCode(b.code) === claimedCode);
      if (exact) return exact;
    }
    return matches[0];
  }

  /**
   * Authoritatively resolves a worker record by auth_user_id, workerId, or email.
   */
  public async resolveWorkerIdentity(actor: {
    id?: string;
    workerId?: string;
    email?: string;
    supabaseAccessToken?: string;
  }): Promise<ServerWorkerRecord | null> {
    const cleanEmail = (actor.email || '').toLowerCase().trim();
    const cleanWorkerId = (actor.workerId || '').trim();
    const cleanAuthId = (actor.id || '').trim();

    const readClient = this.getReadClient(actor.supabaseAccessToken);
    if (readClient) {
      try {
        if (cleanWorkerId) {
          const { data } = await readClient.from('workers').select('*').eq('id', cleanWorkerId).maybeSingle();
          if (data && !isReservedSystemCode(data.business_code)) return this.mapSupabaseWorkerRow(data);
        }
        if (cleanAuthId) {
          const { data: byAuth } = await readClient.from('workers').select('*').eq('auth_user_id', cleanAuthId).maybeSingle();
          if (byAuth && !isReservedSystemCode(byAuth.business_code)) return this.mapSupabaseWorkerRow(byAuth);
          const { data: byId } = await readClient.from('workers').select('*').eq('id', cleanAuthId).maybeSingle();
          if (byId && !isReservedSystemCode(byId.business_code)) return this.mapSupabaseWorkerRow(byId);
        }
        if (cleanEmail) {
          const { data } = await readClient.from('workers').select('*').ilike('email_address', cleanEmail).limit(1);
          if (data && data.length > 0 && !isReservedSystemCode(data[0].business_code)) {
            return this.mapSupabaseWorkerRow(data[0]);
          }
        }
      } catch (err) {
        console.warn('[EmployeeAuthServerService] resolveWorkerIdentity Supabase warning:', err);
      }
    }

    const store = this.readStore();
    return (
      store.workers.find((w) => {
        if (isReservedSystemCode(w.businessCode)) return false;
        if (cleanWorkerId && w.id === cleanWorkerId) return true;
        if (cleanAuthId && (w.authUserId === cleanAuthId || w.id === cleanAuthId)) return true;
        if (cleanEmail && w.emailAddress.toLowerCase() === cleanEmail) return true;
        return false;
      }) || null
    );
  }

  /**
   * Computes the next per-business human-friendly employee code (EMP-0001, EMP-0002...)
   * while keeping workers.id globally unique via UUID.
   */
  private async generateNextEmployeeCode(businessCode: string, userSupabaseToken?: string): Promise<string> {
    const cleanBiz = normalizeBusinessCode(businessCode);
    const existing = await this.listRawWorkersForBusiness(cleanBiz, userSupabaseToken);
    let maxNum = 0;
    for (const w of existing) {
      const code = w.employeeCode || w.id || '';
      const m = code.match(/^EMP-(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
    return `EMP-${String(maxNum + 1).padStart(4, '0')}`;
  }

  private async listRawWorkersForBusiness(businessCode: string, userSupabaseToken?: string): Promise<ServerWorkerRecord[]> {
    const cleanBiz = normalizeBusinessCode(businessCode);
    if (isReservedSystemCode(cleanBiz)) return [];

    const mergedById = new Map<string, ServerWorkerRecord>();

    // Load local authoritative workspace records first
    const store = this.readStore();
    for (const w of store.workers) {
      if (normalizeBusinessCode(w.businessCode) === cleanBiz) {
        mergedById.set(w.id, w);
      }
    }

    // Overlay authoritative Supabase rows (when admin or authenticated user-scoped client is available)
    const readClient = this.getReadClient(userSupabaseToken);
    if (readClient) {
      try {
        const { data, error } = await readClient
          .from('workers')
          .select('*')
          .eq('business_code', cleanBiz);
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            const mapped = this.mapSupabaseWorkerRow(row);
            if (mapped.businessCode === cleanBiz) {
              mergedById.set(mapped.id, mapped);
            }
          }
        }
      } catch (err) {
        console.warn('[EmployeeAuthServerService] listRawWorkersForBusiness Supabase warning:', err);
      }
    }

    return Array.from(mergedById.values());
  }

  /**
   * Idempotently provisions or links a Supabase Auth user via the Admin API
   * (auto-confirmed so the employee can immediately log in without email-confirm deadlocks).
   */
  private async provisionOrLinkSupabaseAuthUser(params: {
    email: string;
    password: string;
    fullName: string;
    businessCode: string;
    workerId: string;
    employeeCode: string;
  }): Promise<{ authUserId?: string; linkedExisting?: boolean; error?: string }> {
    if (!this.supabaseAdmin) {
      return {};
    }

    const cleanEmail = params.email.toLowerCase().trim();
    const metadata = {
      role: 'worker',
      fullName: params.fullName,
      businessCode: normalizeBusinessCode(params.businessCode),
      workerId: params.workerId,
      employeeCode: params.employeeCode,
    };

    try {
      const { data: created, error: createError } = await this.supabaseAdmin.auth.admin.createUser({
        email: cleanEmail,
        password: params.password,
        email_confirm: true,
        user_metadata: metadata,
      });

      if (!createError && created?.user?.id) {
        return { authUserId: created.user.id, linkedExisting: false };
      }

      const alreadyExists =
        createError &&
        (createError.message?.toLowerCase().includes('already') ||
          createError.message?.toLowerCase().includes('registered') ||
          createError.status === 422);

      if (alreadyExists) {
        // Safely look up existing Auth user and link/reconcile without creating duplicates
        const { data: listData } = await this.supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const existingUser = (listData?.users as any[] | undefined)?.find(
          (u: any) => (u?.email || '').toLowerCase().trim() === cleanEmail
        );
        if (existingUser) {
          await this.supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
            password: params.password,
            email_confirm: true,
            user_metadata: { ...(existingUser.user_metadata || {}), ...metadata },
          });
          return { authUserId: existingUser.id, linkedExisting: true };
        }
      }

      return { error: createError?.message || 'Failed to provision Supabase Auth account.' };
    } catch (err: any) {
      return { error: err?.message || 'Supabase Auth admin provisioning failed.' };
    }
  }

  /**
   * Authoritative Employee Creation — strictly scoped to the verified Business Owner's workspace.
   */
  public async createEmployee(
    ownerActor: VerifiedActorContext,
    payload: {
      fullName: string;
      emailAddress: string;
      mobileNumber: string;
      countryName?: string;
      countryCode?: string;
      fullPhoneNumber?: string;
      paymentType: 'Daily' | 'Hourly' | 'Monthly';
      salaryAmount: number;
      joiningDate?: string;
      workRole?: string;
      workType?: string;
      department?: string;
      address?: string;
      emergencyContact?: string;
      personalNotes?: string;
      avatarUrl?: string;
      businessCode?: string;
      sendInvitationEmail?: boolean;
    }
  ): Promise<{
    success: boolean;
    statusCode: number;
    worker?: SanitizedWorker;
    temporaryPin?: string;
    emailSent?: boolean;
    emailMode?: string;
    emailError?: string;
    error?: string;
  }> {
    if (ownerActor.role !== 'admin' && ownerActor.role !== 'SUPER_ADMIN') {
      return { success: false, statusCode: 403, error: 'Only Business Owners can add employees.' };
    }

    // 1. Resolve authoritative workspace from verified owner identity
    let targetBusiness: ServerBusinessRecord | null = null;
    if (ownerActor.role === 'SUPER_ADMIN') {
      const requested = normalizeBusinessCode(payload.businessCode || ownerActor.businessCode);
      if (isReservedSystemCode(requested)) {
        return { success: false, statusCode: 400, error: 'A valid business workspace code is required.' };
      }
      targetBusiness = await this.getBusinessByCode(requested);
    } else {
      targetBusiness = await this.resolveOwnedBusiness({
        id: ownerActor.id,
        email: ownerActor.email,
        businessCode: ownerActor.businessCode,
      });

      // If owner has a valid JWT-verified businessCode and no DB business record exists yet (local mode),
      // auto-anchor from their verified JWT workspace ONLY if it matches (never SYSTEM).
      if (!targetBusiness && !isReservedSystemCode(ownerActor.businessCode)) {
        targetBusiness = await this.registerOrSyncBusiness({
          id: ownerActor.id,
          authUserId: ownerActor.id,
          code: ownerActor.businessCode,
          name: ownerActor.businessCode,
          ownerName: ownerActor.fullName || 'Business Owner',
          ownerEmail: ownerActor.email,
        });
      }

      if (!targetBusiness) {
        return { success: false, statusCode: 403, error: 'Unable to verify your business workspace ownership.' };
      }

      // Reject explicit cross-workspace spoofing
      const requestedCode = normalizeBusinessCode(payload.businessCode);
      if (requestedCode && requestedCode !== targetBusiness.code) {
        return {
          success: false,
          statusCode: 403,
          error: `Cross-workspace employee creation denied. You may only add employees to your own workspace (${targetBusiness.code}).`,
        };
      }
    }

    if (!targetBusiness || isReservedSystemCode(targetBusiness.code)) {
      return { success: false, statusCode: 403, error: 'Valid non-SYSTEM business workspace is required.' };
    }

    // 2. Validate required employee inputs
    const fullName = String(payload.fullName || '').trim();
    const emailAddress = String(payload.emailAddress || '').toLowerCase().trim();
    const mobileNumber = String(payload.mobileNumber || '').trim();
    const salaryAmount = Number(payload.salaryAmount);

    if (!fullName) return { success: false, statusCode: 400, error: 'Employee full name is required.' };
    if (!emailAddress || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress)) {
      return { success: false, statusCode: 400, error: 'A valid employee email address is required.' };
    }
    if (!mobileNumber) return { success: false, statusCode: 400, error: 'Employee mobile number is required.' };
    if (Number.isNaN(salaryAmount) || salaryAmount < 0) {
      return { success: false, statusCode: 400, error: 'Valid wage / salary amount is required.' };
    }
    if (emailAddress === targetBusiness.ownerEmail.toLowerCase()) {
      return { success: false, statusCode: 400, error: 'Employee email cannot be the same as the Business Owner email.' };
    }

    // 3. Enforce uniqueness (prevent duplicate employee records or cross-tenant email collision)
    const existingByEmail = await this.resolveWorkerIdentity({ email: emailAddress });
    if (existingByEmail) {
      if (existingByEmail.businessCode === targetBusiness.code) {
        return {
          success: false,
          statusCode: 409,
          error: `An employee with email ${emailAddress} already exists in your workspace (${targetBusiness.code}).`,
        };
      }
      return {
        success: false,
        statusCode: 409,
        error: `Email ${emailAddress} is already registered to another employee account. Please use a unique email address.`,
      };
    }

    const existingBusinessWorkers = await this.listRawWorkersForBusiness(
      targetBusiness.code,
      ownerActor.supabaseAccessToken
    );
    const mobileDigits = normalizePhoneDigits(mobileNumber);
    if (
      mobileDigits.length >= 7 &&
      existingBusinessWorkers.some((w) => normalizePhoneDigits(w.mobileNumber) === mobileDigits)
    ) {
      return {
        success: false,
        statusCode: 409,
        error: `An employee with mobile number ${mobileNumber} already exists in your workspace.`,
      };
    }

    // 4. Generate globally unique ID, per-business employeeCode, and random temporary PIN
    const workerId = crypto.randomUUID();
    const employeeCode = await this.generateNextEmployeeCode(targetBusiness.code, ownerActor.supabaseAccessToken);
    const temporaryPin = generateTemporaryPin();
    const temporaryPasswordHash = hashPasswordSecret(temporaryPin);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString(); // 72h onboarding window

    // 5. Provision or link Supabase Auth user (when Supabase Admin is configured)
    const authResult = await this.provisionOrLinkSupabaseAuthUser({
      email: emailAddress,
      password: temporaryPin,
      fullName,
      businessCode: targetBusiness.code,
      workerId,
      employeeCode,
    });

    if (authResult.error) {
      console.warn('[EmployeeAuthServerService] Supabase Auth provisioning notice:', authResult.error);
    }

    const paymentType = (['Daily', 'Hourly', 'Monthly'].includes(payload.paymentType)
      ? payload.paymentType
      : 'Daily') as 'Daily' | 'Hourly' | 'Monthly';

    const newWorker: ServerWorkerRecord = {
      id: workerId,
      employeeCode,
      authUserId: authResult.authUserId,
      businessCode: targetBusiness.code,
      fullName,
      mobileNumber,
      countryName: payload.countryName || targetBusiness.country || 'United States',
      countryCode: payload.countryCode || targetBusiness.countryCode || '+1',
      fullPhoneNumber: payload.fullPhoneNumber || `${payload.countryCode || '+1'}${mobileNumber}`,
      emailAddress,
      paymentType,
      salaryAmount,
      dailyRate: paymentType === 'Daily' ? salaryAmount : 0,
      hourlyRate: paymentType === 'Hourly' ? salaryAmount : 0,
      monthlySalary: paymentType === 'Monthly' ? salaryAmount : 0,
      joiningDate: payload.joiningDate || now.toISOString().split('T')[0],
      status: 'Active',
      avatarUrl: payload.avatarUrl,
      workRole: payload.workRole || 'Employee',
      workType: payload.workType || 'Full-Time',
      department: payload.department || 'General',
      address: payload.address || '',
      emergencyContact: payload.emergencyContact || '',
      personalNotes: payload.personalNotes || '',
      passwordHash: undefined,
      temporaryPasswordHash,
      temporaryPasswordExpiresAt: expiresAt,
      pinStatus: 'Temporary',
      mustChangePassword: true,
      invitationStatus: 'Invited',
      profileCompleted: false,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    // 6. Persist to Supabase (when service_role admin OR authenticated owner Supabase JWT is available)
    // & authoritative local workspace store
    const writeClient = this.getDbClient(ownerActor.supabaseAccessToken);
    if (writeClient) {
      const dbRow: Record<string, any> = {
        id: newWorker.id,
        employee_code: newWorker.employeeCode,
        auth_user_id: newWorker.authUserId || null,
        business_code: newWorker.businessCode,
        full_name: newWorker.fullName,
        mobile_number: newWorker.mobileNumber,
        email_address: newWorker.emailAddress,
        payment_type: newWorker.paymentType,
        salary_amount: newWorker.salaryAmount,
        daily_rate: newWorker.dailyRate,
        hourly_rate: newWorker.hourlyRate,
        monthly_salary: newWorker.monthlySalary,
        joining_date: newWorker.joiningDate,
        status: newWorker.status,
        avatar_url: newWorker.avatarUrl || null,
        work_role: newWorker.workRole,
        work_type: newWorker.workType,
        department: newWorker.department,
        address: newWorker.address,
        emergency_contact: newWorker.emergencyContact,
        personal_notes: newWorker.personalNotes,
        pin: null,
        temporary_pin: null, // Never persist plaintext password/PIN
        password_hash: null,
        temporary_password_hash: newWorker.temporaryPasswordHash,
        temporary_password_expires_at: newWorker.temporaryPasswordExpiresAt,
        temporary_pin_created_at: newWorker.createdAt,
        pin_status: 'Temporary',
        must_change_password: true,
        invitation_status: 'Invited',
        profile_completed: false,
        created_at: newWorker.createdAt,
        updated_at: newWorker.updatedAt,
      };

      const { error: insertErr } = await this.runSchemaAdaptiveWrite('workers', 'insert', dbRow, {
        fallbackPinHash: newWorker.temporaryPasswordHash || null,
        client: writeClient,
      });
      if (insertErr) {
        return {
          success: false,
          statusCode: 500,
          error: `Failed to save employee record: ${insertErr.message || String(insertErr)}`,
        };
      }
    }

    // Save to local authoritative store
    const store = this.readStore();
    store.workers.push(newWorker);
    this.writeStore(store);

    // 7. Send onboarding invitation email truthfully (only report emailSent: true if SMTP/provider succeeds)
    let emailSent = false;
    let emailMode: string | undefined;
    let emailError: string | undefined;

    if (payload.sendInvitationEmail !== false) {
      try {
        const portalUrl = process.env.PUBLIC_APP_URL || 'https://business-wages.ai.studio/';
        const mailRes = await gmailService.sendEmployeeInvitation(
          newWorker.fullName,
          targetBusiness.name,
          newWorker.emailAddress,
          newWorker.mobileNumber,
          temporaryPin,
          portalUrl,
          targetBusiness.ownerEmail,
          newWorker.emailAddress,
          newWorker.employeeCode
        );
        emailSent = Boolean(mailRes?.success);
        emailMode = mailRes?.mode;
        if (!mailRes?.success) {
          emailError = mailRes?.error || 'Email service is not configured or failed to deliver.';
        }
      } catch (err: any) {
        emailSent = false;
        emailError = err?.message || 'Failed to dispatch invitation email.';
      }
    }

    return {
      success: true,
      statusCode: 201,
      worker: sanitizeWorker(newWorker),
      temporaryPin,
      emailSent,
      emailMode,
      emailError,
    };
  }

  /**
   * Lists employees strictly isolated to the caller's authorized workspace.
   */
  public async listEmployees(
    actor: VerifiedActorContext,
    requestedBusinessCode?: string
  ): Promise<{ success: boolean; statusCode: number; workers?: SanitizedWorker[]; error?: string }> {
    const reqCode = normalizeBusinessCode(requestedBusinessCode);

    if (actor.role === 'SUPER_ADMIN') {
      if (!reqCode || isReservedSystemCode(reqCode)) {
        return { success: false, statusCode: 400, error: 'businessCode is required for Super Admin listing.' };
      }
      const list = await this.listRawWorkersForBusiness(reqCode, actor.supabaseAccessToken);
      return { success: true, statusCode: 200, workers: list.map(sanitizeWorker) };
    }

    if (actor.role === 'admin') {
      const owned = await this.resolveOwnedBusiness({
        id: actor.id,
        email: actor.email,
        businessCode: actor.businessCode,
        supabaseAccessToken: actor.supabaseAccessToken,
      });
      const authBizCode = owned?.code || normalizeBusinessCode(actor.businessCode);
      if (isReservedSystemCode(authBizCode)) {
        return { success: false, statusCode: 403, error: 'Workspace ownership could not be verified.' };
      }
      if (reqCode && reqCode !== authBizCode) {
        return {
          success: false,
          statusCode: 403,
          error: `Access denied: Cannot list employees of workspace ${reqCode}.`,
        };
      }
      const list = await this.listRawWorkersForBusiness(authBizCode, actor.supabaseAccessToken);
      return { success: true, statusCode: 200, workers: list.map(sanitizeWorker) };
    }

    // Worker role: can ONLY view their own worker record within their own workspace
    const worker = await this.resolveWorkerIdentity({
      id: actor.id,
      workerId: actor.workerId,
      email: actor.email,
    });
    if (!worker || isReservedSystemCode(worker.businessCode)) {
      return { success: false, statusCode: 403, error: 'Employee workspace membership not found.' };
    }
    if (reqCode && reqCode !== worker.businessCode) {
      return {
        success: false,
        statusCode: 403,
        error: `Access denied: Employee cannot access workspace ${reqCode}.`,
      };
    }
    return { success: true, statusCode: 200, workers: [sanitizeWorker(worker)] };
  }

  /**
   * Fetches a single employee record with strict workspace & role authorization.
   */
  public async getEmployee(
    actor: VerifiedActorContext,
    workerId: string
  ): Promise<{ success: boolean; statusCode: number; worker?: SanitizedWorker; error?: string }> {
    const worker = await this.resolveWorkerIdentity({ workerId });
    if (!worker) {
      return { success: false, statusCode: 404, error: 'Employee not found.' };
    }

    if (actor.role === 'SUPER_ADMIN') {
      return { success: true, statusCode: 200, worker: sanitizeWorker(worker) };
    }

    if (actor.role === 'admin') {
      const owned = await this.resolveOwnedBusiness({
        id: actor.id,
        email: actor.email,
        businessCode: actor.businessCode,
      });
      const authBizCode = owned?.code || normalizeBusinessCode(actor.businessCode);
      if (worker.businessCode !== authBizCode) {
        return { success: false, statusCode: 403, error: 'Access denied: Employee belongs to another business.' };
      }
      return { success: true, statusCode: 200, worker: sanitizeWorker(worker) };
    }

    // Worker can only view own record
    if (worker.id !== actor.workerId && worker.id !== actor.id) {
      return { success: false, statusCode: 403, error: 'Access denied: Employees may only access their own record.' };
    }
    if (worker.businessCode !== normalizeBusinessCode(actor.businessCode)) {
      return { success: false, statusCode: 403, error: 'Access denied: Workspace mismatch.' };
    }
    return { success: true, statusCode: 200, worker: sanitizeWorker(worker) };
  }

  /**
   * Authenticates an employee using email or mobile + PIN/password.
   * - Never bypasses password verification.
   * - Never accepts hardcoded default PINs.
   * - Enforces active status & non-SYSTEM workspace membership.
   */
  public async authenticateEmployee(params: {
    identifier: string;
    pin: string;
    businessCode?: string;
  }): Promise<{
    success: boolean;
    statusCode: number;
    worker?: SanitizedWorker;
    business?: ServerBusinessRecord;
    mustChangePassword?: boolean;
    error?: string;
  }> {
    const identifier = String(params.identifier || '').trim();
    const pin = String(params.pin || '').trim();
    const requestedBiz = normalizeBusinessCode(params.businessCode);

    if (!identifier || !pin) {
      return { success: false, statusCode: 400, error: 'Email/mobile and password/PIN are required.' };
    }

    const isEmail = identifier.includes('@');
    const cleanEmail = identifier.toLowerCase();
    const digitsOnly = normalizePhoneDigits(identifier);

    // 1. Locate employee using strictly valid columns (email_address, mobile_number)
    let candidates: ServerWorkerRecord[] = [];
    const readClient = this.getReadClient();
    if (readClient) {
      try {
        if (isEmail) {
          const { data } = await readClient
            .from('workers')
            .select('*')
            .ilike('email_address', cleanEmail);
          if (data && data.length > 0) {
            candidates = data.map((r: any) => this.mapSupabaseWorkerRow(r));
          }
        } else {
          const { data } = await readClient
            .from('workers')
            .select('*')
            .eq('mobile_number', identifier);
          if (data && data.length > 0) {
            candidates = data.map((r: any) => this.mapSupabaseWorkerRow(r));
          }
        }
      } catch (err) {
        console.warn('[EmployeeAuthServerService] authenticateEmployee DB lookup warning:', err);
      }
    }

    if (candidates.length === 0) {
      const store = this.readStore();
      candidates = store.workers.filter((w) => {
        if (isEmail) {
          return w.emailAddress.toLowerCase() === cleanEmail;
        }
        const wDigits = normalizePhoneDigits(w.mobileNumber);
        const wFullDigits = normalizePhoneDigits(w.fullPhoneNumber || '');
        return (
          w.mobileNumber === identifier ||
          (digitsOnly.length >= 7 && (wDigits === digitsOnly || wFullDigits.endsWith(digitsOnly)))
        );
      });
    }

    if (candidates.length === 0) {
      return { success: false, statusCode: 401, error: 'Invalid email/mobile or password.' };
    }

    // If a businessCode filter was explicitly provided, enforce it
    if (requestedBiz) {
      const matchingBiz = candidates.filter((w) => w.businessCode === requestedBiz);
      if (matchingBiz.length === 0) {
        return {
          success: false,
          statusCode: 403,
          error: 'Account does not belong to the specified business workspace.',
        };
      }
      candidates = matchingBiz;
    }

    // 2. Verify credentials strictly
    let verifiedWorker: ServerWorkerRecord | null = null;
    let usedTemporaryPin = false;
    let needsHashUpgrade = false;

    for (const candidate of candidates) {
      if (isReservedSystemCode(candidate.businessCode)) {
        continue;
      }

      // Check temporary password hash first
      if (candidate.temporaryPasswordHash) {
        const tempCheck = verifyPasswordSecret(pin, candidate.temporaryPasswordHash);
        if (tempCheck.valid) {
          if (candidate.temporaryPasswordExpiresAt) {
            const expTime = new Date(candidate.temporaryPasswordExpiresAt).getTime();
            if (!Number.isNaN(expTime) && Date.now() > expTime) {
              return {
                success: false,
                statusCode: 401,
                error: 'Temporary PIN has expired. Please ask your business owner or request a new reset.',
              };
            }
          }
          verifiedWorker = candidate;
          usedTemporaryPin = true;
          break;
        }
      }

      // Check permanent scrypt passwordHash
      if (candidate.passwordHash) {
        const permCheck = verifyPasswordSecret(pin, candidate.passwordHash);
        if (permCheck.valid) {
          verifiedWorker = candidate;
          needsHashUpgrade = permCheck.needsUpgrade;
          break;
        }
      }

      // Check legacy pin column (backwards compatibility for existing production records)
      if (candidate.legacyPin) {
        const legacyCheck = verifyPasswordSecret(pin, candidate.legacyPin);
        if (legacyCheck.valid) {
          verifiedWorker = candidate;
          needsHashUpgrade = true;
          break;
        }
      }

      // Fallback: check Supabase Auth signInWithPassword if configured and email matches
      if (this.supabaseAnon && candidate.emailAddress) {
        try {
          const { data: authSignIn, error: authErr } = await this.supabaseAnon.auth.signInWithPassword({
            email: candidate.emailAddress,
            password: pin,
          });
          if (!authErr && authSignIn?.user) {
            verifiedWorker = candidate;
            if (!verifiedWorker.authUserId) {
              verifiedWorker.authUserId = authSignIn.user.id;
            }
            needsHashUpgrade = true;
            break;
          }
        } catch {
          // ignore
        }
      }
    }

    if (!verifiedWorker) {
      return { success: false, statusCode: 401, error: 'Invalid email/mobile or password.' };
    }

    if (verifiedWorker.status === 'Archived' || verifiedWorker.status === 'Suspended' || verifiedWorker.status === 'Inactive') {
      return {
        success: false,
        statusCode: 403,
        error: `This employee account is ${verifiedWorker.status.toLowerCase()}. Please contact your business administrator.`,
      };
    }

    if (isReservedSystemCode(verifiedWorker.businessCode)) {
      return {
        success: false,
        statusCode: 403,
        error: 'Employee account is not assigned to a valid business workspace.',
      };
    }

    // 3. Ensure business exists & load workspace details
    const business = await this.getBusinessByCode(verifiedWorker.businessCode);
    const nowIso = new Date().toISOString();
    verifiedWorker.lastLoginAt = nowIso;
    verifiedWorker.updatedAt = nowIso;

    // Auto-upgrade legacy hash to scrypt on successful permanent login
    if (needsHashUpgrade && !usedTemporaryPin) {
      verifiedWorker.passwordHash = hashPasswordSecret(pin);
    }

    // Reconcile Supabase Auth link if missing
    if (this.supabaseAdmin && !verifiedWorker.authUserId && verifiedWorker.emailAddress) {
      const linkRes = await this.provisionOrLinkSupabaseAuthUser({
        email: verifiedWorker.emailAddress,
        password: pin,
        fullName: verifiedWorker.fullName,
        businessCode: verifiedWorker.businessCode,
        workerId: verifiedWorker.id,
        employeeCode: verifiedWorker.employeeCode,
      });
      if (linkRes.authUserId) {
        verifiedWorker.authUserId = linkRes.authUserId;
      }
    }

    await this.persistWorkerUpdate(verifiedWorker);

    const mustChangePassword = Boolean(usedTemporaryPin || verifiedWorker.mustChangePassword || verifiedWorker.pinStatus === 'Temporary');

    return {
      success: true,
      statusCode: 200,
      worker: sanitizeWorker({ ...verifiedWorker, mustChangePassword }),
      business: business || {
        id: `b-${verifiedWorker.businessCode.toLowerCase()}`,
        code: verifiedWorker.businessCode,
        name: verifiedWorker.businessCode,
        email: '',
        mobile: '',
        ownerName: 'Business Owner',
        ownerEmail: '',
        status: 'Approved',
        createdAt: nowIso,
      },
      mustChangePassword,
    };
  }

  /**
   * Authenticated employee changes their temporary or permanent 6-digit PIN.
   * Updates salted scrypt hash in DB/store AND synchronizes Supabase Auth password.
   */
  public async changeEmployeePin(
    actor: VerifiedActorContext,
    newPin: string,
    currentPin?: string
  ): Promise<{ success: boolean; statusCode: number; worker?: SanitizedWorker; error?: string }> {
    const cleanNewPin = String(newPin || '').trim();
    if (!/^\d{6}$/.test(cleanNewPin)) {
      return { success: false, statusCode: 400, error: 'New PIN must be exactly 6 numeric digits.' };
    }

    const worker = await this.resolveWorkerIdentity({
      id: actor.id,
      workerId: actor.workerId,
      email: actor.email,
    });

    if (!worker) {
      return { success: false, statusCode: 404, error: 'Employee account not found.' };
    }

    if (actor.role !== 'SUPER_ADMIN' && worker.businessCode !== normalizeBusinessCode(actor.businessCode)) {
      return { success: false, statusCode: 403, error: 'Workspace mismatch. Cannot update PIN.' };
    }

    // If employee already has a permanent PIN (not forced temp change), verify currentPin if supplied
    if (!worker.mustChangePassword && worker.pinStatus !== 'Temporary' && currentPin) {
      const check = verifyPasswordSecret(currentPin, worker.passwordHash || worker.legacyPin);
      if (!check.valid) {
        return { success: false, statusCode: 401, error: 'Current PIN is incorrect.' };
      }
    }

    const newHash = hashPasswordSecret(cleanNewPin);
    const nowIso = new Date().toISOString();

    worker.passwordHash = newHash;
    worker.legacyPin = undefined;
    worker.temporaryPasswordHash = undefined;
    worker.temporaryPasswordExpiresAt = undefined;
    worker.mustChangePassword = false;
    worker.pinStatus = 'Permanent';
    worker.invitationStatus = 'Accepted';
    worker.status = 'Active';
    worker.profileCompleted = true;
    worker.updatedAt = nowIso;

    // Synchronize Supabase Auth password so Supabase Auth & DB stay 100% consistent
    if (this.supabaseAdmin && worker.emailAddress) {
      if (worker.authUserId) {
        await this.supabaseAdmin.auth.admin.updateUserById(worker.authUserId, {
          password: cleanNewPin,
          email_confirm: true,
        }).catch((err) => console.warn('[EmployeeAuthServerService] Auth updateUserById warning:', err));
      } else {
        const linked = await this.provisionOrLinkSupabaseAuthUser({
          email: worker.emailAddress,
          password: cleanNewPin,
          fullName: worker.fullName,
          businessCode: worker.businessCode,
          workerId: worker.id,
          employeeCode: worker.employeeCode,
        });
        if (linked.authUserId) worker.authUserId = linked.authUserId;
      }
    }

    await this.persistWorkerUpdate(worker, actor.supabaseAccessToken);

    return { success: true, statusCode: 200, worker: sanitizeWorker(worker) };
  }

  /**
   * Owner-initiated PIN reset strictly scoped to an employee in the owner's verified workspace.
   */
  public async resetEmployeePinByOwner(
    ownerActor: VerifiedActorContext,
    workerId: string,
    sendEmail: boolean = true
  ): Promise<{
    success: boolean;
    statusCode: number;
    temporaryPin?: string;
    worker?: SanitizedWorker;
    emailSent?: boolean;
    emailError?: string;
    error?: string;
  }> {
    if (ownerActor.role !== 'admin' && ownerActor.role !== 'SUPER_ADMIN') {
      return { success: false, statusCode: 403, error: 'Only Business Owners can reset employee PINs.' };
    }

    const worker = await this.resolveWorkerIdentity({ workerId });
    if (!worker) {
      return { success: false, statusCode: 404, error: 'Employee not found.' };
    }

    if (ownerActor.role !== 'SUPER_ADMIN') {
      const owned = await this.resolveOwnedBusiness({
        id: ownerActor.id,
        email: ownerActor.email,
        businessCode: ownerActor.businessCode,
      });
      const authBizCode = owned?.code || normalizeBusinessCode(ownerActor.businessCode);
      if (worker.businessCode !== authBizCode) {
        return {
          success: false,
          statusCode: 403,
          error: 'Access denied: Cannot reset PIN for an employee in another workspace.',
        };
      }
    }

    const temporaryPin = generateTemporaryPin();
    const tempHash = hashPasswordSecret(temporaryPin);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();

    worker.passwordHash = undefined;
    worker.legacyPin = undefined;
    worker.temporaryPasswordHash = tempHash;
    worker.temporaryPasswordExpiresAt = expiresAt;
    worker.mustChangePassword = true;
    worker.pinStatus = 'Temporary';
    worker.updatedAt = now.toISOString();

    if (this.supabaseAdmin && worker.authUserId) {
      await this.supabaseAdmin.auth.admin.updateUserById(worker.authUserId, {
        password: temporaryPin,
      }).catch((err) => console.warn('[EmployeeAuthServerService] Auth reset warning:', err));
    }

    await this.persistWorkerUpdate(worker, ownerActor.supabaseAccessToken);

    let emailSent = false;
    let emailError: string | undefined;
    if (worker.emailAddress && sendEmail) {
      try {
        const res = await gmailService.sendTemporaryPinEmail(
          worker.emailAddress,
          worker.fullName,
          temporaryPin
        );
        emailSent = Boolean(res?.success);
        if (!res?.success) emailError = res?.error || 'Failed to deliver reset email.';
      } catch (err: any) {
        emailSent = false;
        emailError = err?.message || 'Failed to deliver reset email.';
      }
    }

    return {
      success: true,
      statusCode: 200,
      temporaryPin,
      worker: sanitizeWorker(worker),
      emailSent,
      emailError,
    };
  }

  /**
   * Self-service password/PIN reset for Employee (or Business Owner).
   * Generates a cryptographically random temporary PIN, stores scrypt hash, syncs Auth,
   * and emails via gmailService. Never exposes the temporary PIN in an unauthenticated response.
   */
  public async requestSelfServicePinReset(
    email: string,
    sendEmail: boolean = true
  ): Promise<{
    success: boolean;
    statusCode: number;
    code?: 'PIN_SENT' | 'EMAIL_DISABLED' | 'SMTP_CREDENTIALS_MISSING' | 'EMAIL_DELIVERY_FAILED' | 'NOT_FOUND' | 'INVALID_EMAIL';
    role?: 'worker' | 'admin';
    emailSent: boolean;
    pinGenerated?: boolean;
    emailError?: string;
    message: string;
    /** Only returned internally for server-side test assertions; never sent in unauthenticated HTTP responses */
    _internalTempPin?: string;
  }> {
    const cleanEmail = String(email || '').toLowerCase().trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return {
        success: false,
        statusCode: 400,
        code: 'INVALID_EMAIL',
        emailSent: false,
        pinGenerated: false,
        message: 'A valid email address is required.',
      };
    }

    const worker = await this.resolveWorkerIdentity({ email: cleanEmail });
    if (worker) {
      if (sendEmail && !gmailService.isEmailEnabled()) {
        return {
          success: false,
          statusCode: 503,
          code: 'EMAIL_DISABLED',
          role: 'worker',
          emailSent: false,
          pinGenerated: false,
          emailError: 'Outbound email delivery is disabled (EMAIL_ENABLED=false).',
          message: 'Outbound email delivery is currently disabled on the server (EMAIL_ENABLED=false). Please ask your business owner to reset your PIN.',
        };
      }
      if (sendEmail && !gmailService.hasSmtpCredentials()) {
        return {
          success: false,
          statusCode: 503,
          code: 'SMTP_CREDENTIALS_MISSING',
          role: 'worker',
          emailSent: false,
          pinGenerated: false,
          emailError: 'SMTP credentials are missing on the server.',
          message: 'Email delivery is not configured on the server (SMTP credentials missing). Please ask your business owner to reset your PIN.',
        };
      }

      const tempPin = generateTemporaryPin();
      const tempHash = hashPasswordSecret(tempPin);
      const now = new Date();
      worker.passwordHash = undefined;
      worker.legacyPin = undefined;
      worker.temporaryPasswordHash = tempHash;
      worker.temporaryPasswordExpiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
      worker.mustChangePassword = true;
      worker.pinStatus = 'Temporary';
      worker.updatedAt = now.toISOString();

      if (this.supabaseAdmin && worker.authUserId) {
        await this.supabaseAdmin.auth.admin.updateUserById(worker.authUserId, {
          password: tempPin,
        }).catch(() => {});
      }

      await this.persistWorkerUpdate(worker);

      let emailSent = false;
      let emailError: string | undefined;
      let deliveryCode: 'PIN_SENT' | 'SMTP_CREDENTIALS_MISSING' | 'EMAIL_DELIVERY_FAILED' = 'PIN_SENT';
      if (sendEmail) {
        try {
          const res = await gmailService.sendTemporaryPinEmail(cleanEmail, worker.fullName, tempPin);
          emailSent = Boolean(res?.success && res?.mode === 'real');
          if (!emailSent) {
            emailError = res?.error || 'Email delivery service unavailable.';
            deliveryCode =
              res?.errorCode === 'SMTP_CREDENTIALS_MISSING' || res?.errorCode === 'EMAIL_DISABLED'
                ? 'SMTP_CREDENTIALS_MISSING'
                : 'EMAIL_DELIVERY_FAILED';
          }
        } catch (err: any) {
          emailError = err?.message || 'Email delivery failed.';
          deliveryCode = 'EMAIL_DELIVERY_FAILED';
        }
      }

      return {
        success: !sendEmail || emailSent,
        statusCode: !sendEmail || emailSent ? 200 : deliveryCode === 'SMTP_CREDENTIALS_MISSING' ? 503 : 502,
        code: !sendEmail || emailSent ? 'PIN_SENT' : deliveryCode,
        role: 'worker',
        emailSent,
        pinGenerated: true,
        emailError,
        message: emailSent
          ? 'A temporary 6-digit PIN has been sent to your registered email address.'
          : deliveryCode === 'SMTP_CREDENTIALS_MISSING'
            ? 'Email delivery is not configured on the server (SMTP credentials missing). Please ask your business owner to reset your PIN.'
            : 'A temporary PIN was generated, but email delivery failed via SMTP. Please ask your business owner to reset your PIN.',
        _internalTempPin: tempPin,
      };
    }

    const ownedBiz = await this.resolveOwnedBusiness({ email: cleanEmail });
    if (ownedBiz) {
      if (sendEmail && !gmailService.isEmailEnabled()) {
        return {
          success: false,
          statusCode: 503,
          code: 'EMAIL_DISABLED',
          role: 'admin',
          emailSent: false,
          pinGenerated: false,
          emailError: 'Outbound email delivery is disabled (EMAIL_ENABLED=false).',
          message: 'Outbound email delivery is currently disabled on the server (EMAIL_ENABLED=false). Please contact support.',
        };
      }
      if (sendEmail && !gmailService.hasSmtpCredentials()) {
        return {
          success: false,
          statusCode: 503,
          code: 'SMTP_CREDENTIALS_MISSING',
          role: 'admin',
          emailSent: false,
          pinGenerated: false,
          emailError: 'SMTP credentials are missing on the server.',
          message: 'Email delivery is not configured on the server (SMTP credentials missing). Please contact support.',
        };
      }

      const tempPin = generateTemporaryPin();
      const tempHash = hashPasswordSecret(tempPin);
      const now = new Date();
      ownedBiz.temporaryPasswordHash = tempHash;
      ownedBiz.temporaryPasswordExpiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
      ownedBiz.mustChangePassword = true;
      ownedBiz.pinStatus = 'Temporary';
      ownedBiz.updatedAt = now.toISOString();

      const store = this.readStore();
      const idx = store.businesses.findIndex((b) => b.code === ownedBiz.code);
      if (idx >= 0) {
        store.businesses[idx] = ownedBiz;
        this.writeStore(store);
      }

      const bizWriteClient = this.getDbClient();
      if (bizWriteClient) {
        await this.runSchemaAdaptiveWrite(
          'businesses',
          'update',
          {
            temporary_password_hash: tempHash,
            temporary_pin_created_at: now.toISOString(),
            pin_status: 'Temporary',
            must_change_password: true,
            updated_at: now.toISOString(),
          },
          {
            matchEq: { code: ownedBiz.code },
            fallbackPinHash: tempHash,
            client: bizWriteClient,
          }
        ).catch(() => {});
      }

      if (this.supabaseAdmin && ownedBiz.authUserId) {
        await this.supabaseAdmin.auth.admin.updateUserById(ownedBiz.authUserId, {
          password: tempPin,
        }).catch(() => {});
      }

      let emailSent = false;
      let emailError: string | undefined;
      let deliveryCode: 'PIN_SENT' | 'SMTP_CREDENTIALS_MISSING' | 'EMAIL_DELIVERY_FAILED' = 'PIN_SENT';
      if (sendEmail) {
        try {
          const res = await gmailService.sendTemporaryPinEmail(cleanEmail, ownedBiz.ownerName, tempPin);
          emailSent = Boolean(res?.success && res?.mode === 'real');
          if (!emailSent) {
            emailError = res?.error || 'Email delivery service unavailable.';
            deliveryCode =
              res?.errorCode === 'SMTP_CREDENTIALS_MISSING' || res?.errorCode === 'EMAIL_DISABLED'
                ? 'SMTP_CREDENTIALS_MISSING'
                : 'EMAIL_DELIVERY_FAILED';
          }
        } catch (err: any) {
          emailError = err?.message || 'Email delivery failed.';
          deliveryCode = 'EMAIL_DELIVERY_FAILED';
        }
      }

      return {
        success: !sendEmail || emailSent,
        statusCode: !sendEmail || emailSent ? 200 : deliveryCode === 'SMTP_CREDENTIALS_MISSING' ? 503 : 502,
        code: !sendEmail || emailSent ? 'PIN_SENT' : deliveryCode,
        role: 'admin',
        emailSent,
        pinGenerated: true,
        emailError,
        message: emailSent
          ? 'A temporary 6-digit PIN has been sent to your registered email address.'
          : deliveryCode === 'SMTP_CREDENTIALS_MISSING'
            ? 'Email delivery is not configured on the server (SMTP credentials missing). Please contact support.'
            : 'A temporary PIN was generated, but email delivery failed via SMTP. Please try again later.',
        _internalTempPin: tempPin,
      };
    }

    return {
      success: false,
      statusCode: 404,
      code: 'NOT_FOUND',
      emailSent: false,
      pinGenerated: false,
      message: 'No account found with this email address.',
    };
  }

  /**
   * Authenticates a Business Owner on the server (preserves existing owner login flow).
   */
  public async authenticateOwner(params: {
    identifier: string;
    pin: string;
  }): Promise<{
    success: boolean;
    statusCode: number;
    business?: ServerBusinessRecord;
    mustChangePassword?: boolean;
    error?: string;
  }> {
    const identifier = String(params.identifier || '').trim();
    const pin = String(params.pin || '').trim();
    if (!identifier || !pin) {
      return { success: false, statusCode: 400, error: 'Email/mobile and password/PIN are required.' };
    }

    const isEmail = identifier.includes('@');
    const cleanEmail = identifier.toLowerCase();
    const digitsOnly = normalizePhoneDigits(identifier);

    let candidates: ServerBusinessRecord[] = [];
    const ownerReadClient = this.getReadClient();
    if (ownerReadClient) {
      try {
        if (isEmail) {
          const { data } = await ownerReadClient
            .from('businesses')
            .select('*')
            .or(`owner_email.ilike.${cleanEmail},email.ilike.${cleanEmail}`);
          if (data && data.length > 0) {
            candidates = data.map((r: any) => this.mapSupabaseBusinessRow(r));
          }
        } else {
          const { data } = await ownerReadClient
            .from('businesses')
            .select('*')
            .eq('mobile', identifier);
          if (data && data.length > 0) {
            candidates = data.map((r: any) => this.mapSupabaseBusinessRow(r));
          }
        }
      } catch {
        // fallback to local store
      }
    }

    if (candidates.length === 0) {
      const store = this.readStore();
      candidates = store.businesses.filter((b) => {
        if (isEmail) {
          return b.ownerEmail.toLowerCase() === cleanEmail || b.email.toLowerCase() === cleanEmail;
        }
        const bDigits = normalizePhoneDigits(b.mobile);
        return b.mobile === identifier || (digitsOnly.length >= 7 && bDigits.endsWith(digitsOnly));
      });
    }

    for (const biz of candidates) {
      if (isReservedSystemCode(biz.code)) continue;

      if (biz.temporaryPasswordHash) {
        const tempCheck = verifyPasswordSecret(pin, biz.temporaryPasswordHash);
        if (tempCheck.valid) {
          return { success: true, statusCode: 200, business: biz, mustChangePassword: true };
        }
      }

      if (biz.passwordHash) {
        const check = verifyPasswordSecret(pin, biz.passwordHash);
        if (check.valid) {
          return { success: true, statusCode: 200, business: biz, mustChangePassword: Boolean(biz.mustChangePassword) };
        }
      }

      if (biz.legacyPin) {
        const legacyCheck = verifyPasswordSecret(pin, biz.legacyPin);
        if (legacyCheck.valid) {
          return { success: true, statusCode: 200, business: biz, mustChangePassword: Boolean(biz.mustChangePassword) };
        }
      }

      if (this.supabaseAnon && (biz.ownerEmail || biz.email)) {
        try {
          const { data: authSignIn, error: authErr } = await this.supabaseAnon.auth.signInWithPassword({
            email: biz.ownerEmail || biz.email,
            password: pin,
          });
          if (!authErr && authSignIn?.user) {
            return { success: true, statusCode: 200, business: biz, mustChangePassword: Boolean(biz.mustChangePassword) };
          }
        } catch {
          // ignore
        }
      }
    }

    return { success: false, statusCode: 401, error: 'Invalid business owner credentials.' };
  }

  /**
   * Updates an employee's allowed profile fields with strict workspace isolation.
   */
  public async updateEmployee(
    actor: VerifiedActorContext,
    workerId: string,
    updates: Partial<ServerWorkerRecord>
  ): Promise<{ success: boolean; statusCode: number; worker?: SanitizedWorker; error?: string }> {
    const worker = await this.resolveWorkerIdentity({ workerId });
    if (!worker) {
      return { success: false, statusCode: 404, error: 'Employee not found.' };
    }

    if (actor.role === 'worker') {
      if (worker.id !== actor.workerId && worker.id !== actor.id) {
        return { success: false, statusCode: 403, error: 'Employees may only update their own profile.' };
      }
      if (worker.businessCode !== normalizeBusinessCode(actor.businessCode)) {
        return { success: false, statusCode: 403, error: 'Workspace mismatch.' };
      }
      // Workers can only update safe personal profile fields (never businessCode, salary, status)
      if (updates.fullName !== undefined) worker.fullName = String(updates.fullName).trim();
      if (updates.mobileNumber !== undefined) worker.mobileNumber = String(updates.mobileNumber).trim();
      if (updates.address !== undefined) worker.address = String(updates.address);
      if (updates.emergencyContact !== undefined) worker.emergencyContact = String(updates.emergencyContact);
      if (updates.personalNotes !== undefined) worker.personalNotes = String(updates.personalNotes);
      if (updates.avatarUrl !== undefined) worker.avatarUrl = updates.avatarUrl;
    } else if (actor.role === 'admin' || actor.role === 'SUPER_ADMIN') {
      if (actor.role === 'admin') {
        const owned = await this.resolveOwnedBusiness({
          id: actor.id,
          email: actor.email,
          businessCode: actor.businessCode,
        });
        const authBizCode = owned?.code || normalizeBusinessCode(actor.businessCode);
        if (worker.businessCode !== authBizCode) {
          return { success: false, statusCode: 403, error: 'Access denied: Employee belongs to another workspace.' };
        }
      }
      // Explicitly prohibit reassigning businessCode
      if (updates.businessCode && normalizeBusinessCode(updates.businessCode) !== worker.businessCode) {
        return { success: false, statusCode: 403, error: 'Changing an employee business workspace is not permitted.' };
      }

      if (updates.fullName !== undefined) worker.fullName = String(updates.fullName).trim();
      if (updates.mobileNumber !== undefined) worker.mobileNumber = String(updates.mobileNumber).trim();
      if (updates.paymentType !== undefined) worker.paymentType = updates.paymentType;
      if (updates.salaryAmount !== undefined) worker.salaryAmount = Number(updates.salaryAmount);
      if (updates.status !== undefined) worker.status = updates.status;
      if (updates.workRole !== undefined) worker.workRole = updates.workRole;
      if (updates.workType !== undefined) worker.workType = updates.workType;
      if (updates.department !== undefined) worker.department = updates.department;
      if (updates.address !== undefined) worker.address = updates.address;
      if (updates.emergencyContact !== undefined) worker.emergencyContact = updates.emergencyContact;
      if (updates.personalNotes !== undefined) worker.personalNotes = updates.personalNotes;
      if (updates.avatarUrl !== undefined) worker.avatarUrl = updates.avatarUrl;
    } else {
      return { success: false, statusCode: 403, error: 'Unauthorized role.' };
    }

    worker.updatedAt = new Date().toISOString();
    await this.persistWorkerUpdate(worker, actor.supabaseAccessToken);
    return { success: true, statusCode: 200, worker: sanitizeWorker(worker) };
  }

  private async persistWorkerUpdate(worker: ServerWorkerRecord, userSupabaseToken?: string): Promise<void> {
    const store = this.readStore();
    const idx = store.workers.findIndex((w) => w.id === worker.id);
    if (idx >= 0) {
      store.workers[idx] = worker;
    } else {
      store.workers.push(worker);
    }
    this.writeStore(store);

    const writeClient = this.getDbClient(userSupabaseToken);
    if (writeClient) {
      try {
        const dbPatch: Record<string, any> = {
          auth_user_id: worker.authUserId || null,
          employee_code: worker.employeeCode,
          full_name: worker.fullName,
          mobile_number: worker.mobileNumber,
          payment_type: worker.paymentType,
          salary_amount: worker.salaryAmount,
          status: worker.status,
          work_role: worker.workRole || null,
          work_type: worker.workType || null,
          department: worker.department || null,
          address: worker.address || '',
          emergency_contact: worker.emergencyContact || '',
          personal_notes: worker.personalNotes || '',
          avatar_url: worker.avatarUrl || null,
          pin: null,
          temporary_pin: null,
          password_hash: worker.passwordHash || null,
          temporary_password_hash: worker.temporaryPasswordHash || null,
          temporary_password_expires_at: worker.temporaryPasswordExpiresAt || null,
          pin_status: worker.pinStatus,
          must_change_password: worker.mustChangePassword,
          invitation_status: worker.invitationStatus,
          profile_completed: worker.profileCompleted,
          last_login_at: worker.lastLoginAt || null,
          updated_at: worker.updatedAt || new Date().toISOString(),
        };

        const { error } = await this.runSchemaAdaptiveWrite('workers', 'update', dbPatch, {
          matchEq: { id: worker.id, business_code: worker.businessCode },
          fallbackPinHash: worker.passwordHash || worker.temporaryPasswordHash || null,
          client: writeClient,
        });
        if (error) {
          console.warn('[EmployeeAuthServerService] persistWorkerUpdate Supabase error:', error.message || error);
        }
      } catch (err) {
        console.warn('[EmployeeAuthServerService] persistWorkerUpdate Supabase warning:', err);
      }
    }
  }
}

export const employeeAuthServerService = new EmployeeAuthServerService();
export default employeeAuthServerService;
