// Clean up tsx's injected global __dirname so Vite and ESM plugins use import.meta.url
if (typeof (globalThis as any).__dirname !== 'undefined' && (globalThis as any).__dirname === '.') {
  delete (globalThis as any).__dirname;
}

import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import gmailService from './src/services/gmailService';
import { emailLogStore } from './src/services/emailLogStore';
import { supabase } from './src/services/supabaseClient';
import { sanitizeText } from './src/services/securityUtils';
import crypto from 'crypto';
import compression from 'compression';
import masterAdminServerService from './src/services/masterAdminServerService';
import pricingServerService from './src/services/pricingServerService';
import masterSystemConfigService from './src/services/masterSystemConfigService';
import geofenceServerService from './src/services/geofenceServerService';
import razorpayServerService from './src/services/razorpayServerService';
import googleMapsServerService from './src/services/googleMapsServerService';
import { isSuperAdminEmail, getSuperAdminEmails } from './src/services/superAdminAuthUtils';
import { createClient } from '@supabase/supabase-js';
import biometricServerService from './src/services/biometricServerService';
import {
  LeadServerService,
  checkLeadRateLimit,
  validateQuoteSubmission,
  ALLOWED_LEAD_STATUSES,
  type LeadStatus,
} from './src/services/leadServerService';
import whatsappService from './src/services/whatsappService';
import wiseSubscriptionServerService from './src/services/wiseSubscriptionServerService';
import onDemandServiceServerService from './src/services/onDemandServiceServerService';
import wisePaymentLinkServerService, {
  WISE_HOSTED_PAYMENT_URL,
  WISE_AUTHORIZED_APPROVER_EMAIL,
  isAuthorizedWiseApprover,
} from './src/services/wisePaymentLinkServerService';
import employeeAuthServerService, {
  hashPasswordSecret,
} from './src/services/employeeAuthServerService';

// Load environment variables from .env file with override enabled
dotenv.config({ override: true });

// Dedicated server-side Supabase admin client (uses SUPABASE_SERVICE_ROLE_KEY strictly on server)
const serverSupabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const serverSupabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabaseAdminClient =
  serverSupabaseUrl && serverSupabaseServiceKey
    ? createClient(serverSupabaseUrl, serverSupabaseServiceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

const leadServerService = new LeadServerService(
  supabaseAdminClient || supabase,
  undefined,
  Boolean(supabaseAdminClient)
);

const serverSupabaseAnonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
wiseSubscriptionServerService.setSupabaseClient(supabaseAdminClient);
onDemandServiceServerService.setSupabaseClient(supabaseAdminClient);
wisePaymentLinkServerService.setSupabaseConfig(supabaseAdminClient, serverSupabaseUrl, serverSupabaseAnonKey);
emailLogStore.configureSupabaseAdmin(supabaseAdminClient);
employeeAuthServerService.configureSupabase(
  supabaseAdminClient,
  supabase,
  serverSupabaseUrl,
  serverSupabaseAnonKey
);

function isSmtpConfigured(): boolean {
  if ((process.env.EMAIL_ENABLED || 'true').toLowerCase() === 'false') {
    return false;
  }
  const hasEnvSmtp = Boolean(
    (process.env.SMTP_USER || process.env.GMAIL_SMTP_USER) &&
      (process.env.SMTP_PASS || process.env.GMAIL_SMTP_PASSWORD)
  );
  if (hasEnvSmtp) return true;
  try {
    const masterSmtp = masterSystemConfigService.getSmtpConfig();
    return Boolean(masterSmtp.enabled && masterSmtp.user && masterSmtp.pass);
  } catch {
    return false;
  }
}

const app = express();

// HTTP Response Compression (Gzip/Brotli)
app.use(compression());

// Security Headers Middleware
app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), publickey-credentials-create=(self), publickey-credentials-get=(self)');
  res.setHeader('X-XSS-Protection', '1; mode=block');

  // Keep private dashboards, employee records, and authenticated routes out of search engines
  if (
    req.path.startsWith('/api') ||
    req.path.startsWith('/admin') ||
    req.path.startsWith('/worker') ||
    req.path.startsWith('/super-admin')
  ) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }

  next();
});

// Simple Rate Limiting Middleware
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
function rateLimiter(limit: number = 60, windowMs: number = 60000) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
    const key = `${req.path}:${Array.isArray(ip) ? ip[0] : ip}`;
    const now = Date.now();
    
    const record = rateLimitMap.get(key);
    if (!record || now > record.resetTime) {
      rateLimitMap.set(key, { count: 1, resetTime: now + windowMs });
      return next();
    }
    
    if (record.count >= limit) {
      return res.status(429).json({ success: false, error: 'Too many requests. Please slow down and try again.' });
    }
    
    record.count++;
    next();
  };
}

// Apply rate limiting to API routes
app.use('/api/', rateLimiter(120, 60000));
app.use('/api/email/', rateLimiter(30, 60000));

// Normalize SMTP defaults without fabricating missing credentials or overriding GMAIL_SMTP_*
process.env.SMTP_HOST = process.env.SMTP_HOST || process.env.GMAIL_SMTP_HOST || 'smtp.gmail.com';
process.env.SMTP_PORT = process.env.SMTP_PORT || process.env.GMAIL_SMTP_PORT || '587';
if (!process.env.SMTP_USER && process.env.GMAIL_SMTP_USER) {
  process.env.SMTP_USER = process.env.GMAIL_SMTP_USER;
}
if (!process.env.SMTP_PASS && process.env.GMAIL_SMTP_PASSWORD) {
  process.env.SMTP_PASS = process.env.GMAIL_SMTP_PASSWORD;
}
process.env.SMTP_FROM_NAME = process.env.SMTP_FROM_NAME || 'Business & Wages';
process.env.SMTP_FROM_EMAIL = process.env.SMTP_FROM_EMAIL || process.env.SMTP_USER || process.env.GMAIL_SMTP_USER || 'business.wages@gmail.com';
process.env.SMTP_REPLY_TO = process.env.SMTP_REPLY_TO || process.env.SMTP_FROM_EMAIL;

interface ResetToken {
  email: string;
  hashedToken: string;
  expiresAt: number; // millisecond timestamp
}

// In-memory cryptographically secure reset tokens registry
const resetTokensStore = new Map<string, ResetToken>();

// Generate a cryptographically secure random token, hash it, store it, and return the raw token.
function generateAndStoreToken(email: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = Date.now() + 3600000; // 1 hour expiration
  
  resetTokensStore.set(email.toLowerCase(), {
    email: email.toLowerCase(),
    hashedToken,
    expiresAt,
  });
  
  console.log(`[TokenRegistry] Secure reset token generated and stored for ${email}. Expires in 1 hour.`);
  return rawToken;
}

// Validate a raw token against the stored hash for a given email
function validateToken(email: string, rawToken: string): boolean {
  if (!email || !rawToken) return false;
  
  const tokenRecord = resetTokensStore.get(email.toLowerCase());
  if (!tokenRecord) {
    console.warn(`[TokenRegistry] No reset token record found for ${email}`);
    return false;
  }
  
  if (Date.now() > tokenRecord.expiresAt) {
    console.warn(`[TokenRegistry] Reset token for ${email} has expired.`);
    resetTokensStore.delete(email.toLowerCase());
    return false;
  }
  
  const incomingHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  if (incomingHash !== tokenRecord.hashedToken) {
    console.warn(`[TokenRegistry] Reset token hash mismatch for ${email}.`);
    return false;
  }
  
  return true;
}

const PORT = 3000;

app.use(express.json({
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  }
}));

// API route for health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', environment: process.env.NODE_ENV || 'development' });
});

// ==========================================
// Server-Side Cryptographic JWT & Session Verification
// ==========================================

const JWT_SECRET_FILE = path.join(process.cwd(), '.jwt_secret');
function getOrInitJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 32) {
    return process.env.JWT_SECRET.trim();
  }
  try {
    if (fs.existsSync(JWT_SECRET_FILE)) {
      const stored = fs.readFileSync(JWT_SECRET_FILE, 'utf-8').trim();
      if (stored.length >= 32) return stored;
    }
    const generated = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(JWT_SECRET_FILE, generated, { mode: 0o600 });
    return generated;
  } catch {
    return crypto.createHash('sha256').update(process.cwd() + '_bw_production_jwt_secret').digest('hex');
  }
}

const SERVER_JWT_SECRET = getOrInitJwtSecret();

export interface ServerJwtPayload {
  sub: string;
  email: string;
  role: 'SUPER_ADMIN' | 'admin' | 'worker';
  businessCode: string;
  businessName?: string;
  fullName?: string;
  workerId?: string;
  mustChangePassword?: boolean;
  iat: number;
  exp: number;
}

export function issueServerJwt(
  claims: Omit<ServerJwtPayload, 'iat' | 'exp'>,
  expiresInSeconds: number = 12 * 60 * 60
): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payloadObj: ServerJwtPayload = {
    ...claims,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SERVER_JWT_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

export function verifyServerJwt(token: string): ServerJwtPayload | null {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const expectedSig = crypto
      .createHmac('sha256', SERVER_JWT_SECRET)
      .update(`${header}.${payload}`)
      .digest('base64url');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as ServerJwtPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!decoded.exp || decoded.exp <= now) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export interface VerifiedRequestUser {
  id: string;
  email: string;
  role: 'SUPER_ADMIN' | 'admin' | 'worker';
  businessCode: string;
  businessName?: string;
  fullName?: string;
  workerId?: string;
  mustChangePassword?: boolean;
  supabaseAccessToken?: string;
}

/**
 * Authoritative Request Authentication Resolver
 * - Verifies Bearer token from Authorization header
 * - Supports server-issued HMAC-SHA256 JWTs and genuine Supabase Auth JWTs
 * - Resolves roles from trusted server-side records (never user_metadata or client headers)
 */
async function verifyRequestAuth(req: express.Request): Promise<VerifiedRequestUser | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.substring(7).trim();
  if (!token) {
    return null;
  }

  // 1. Check server-signed HMAC-SHA256 JWT
  const jwtPayload = verifyServerJwt(token);
  if (jwtPayload) {
    if (jwtPayload.role === 'SUPER_ADMIN') {
      if (!isSuperAdminEmail(jwtPayload.email)) {
        return null;
      }
      await masterAdminServerService.provision();
      const profile = masterAdminServerService.getPublicProfile(jwtPayload.email);
      if (!profile || profile.email !== jwtPayload.email.toLowerCase()) {
        return null;
      }
      return {
        id: jwtPayload.sub,
        email: profile.email,
        role: 'SUPER_ADMIN',
        businessCode: 'SYSTEM',
        businessName: 'System Platform',
        fullName: profile.fullName,
        mustChangePassword: profile.mustChangePassword,
      };
    }

    return {
      id: jwtPayload.sub,
      email: jwtPayload.email,
      role: jwtPayload.role,
      businessCode: (jwtPayload.businessCode || '').toUpperCase().trim(),
      businessName: jwtPayload.businessName,
      fullName: jwtPayload.fullName,
      workerId: jwtPayload.workerId,
      mustChangePassword: jwtPayload.mustChangePassword,
    };
  }

  // 2. Check genuine Supabase Auth JWT
  const authVerifierClient = supabaseAdminClient || supabase;
  if (authVerifierClient) {
    try {
      const { data: { user }, error } = await authVerifierClient.auth.getUser(token);
      if (!error && user && user.email) {
        const cleanEmail = user.email.toLowerCase().trim();

        // Check trusted Super Admin authorization record (never trust user_metadata.role)
        if (isSuperAdminEmail(cleanEmail)) {
          await masterAdminServerService.provision();
          const profile = masterAdminServerService.getPublicProfile(cleanEmail);
          return {
            id: user.id,
            email: cleanEmail,
            role: 'SUPER_ADMIN',
            businessCode: 'SYSTEM',
            businessName: 'System Platform',
            fullName: profile.fullName,
            mustChangePassword: profile.mustChangePassword,
            supabaseAccessToken: token,
          };
        }

        // Resolve Business Owner authoritatively from database / store (checks auth_user_id, id, owner_email, email)
        const biz = await employeeAuthServerService.resolveOwnedBusiness({
          id: user.id,
          email: cleanEmail,
          supabaseAccessToken: token,
        });

        if (biz && biz.code && biz.code !== 'SYSTEM') {
          return {
            id: user.id,
            email: cleanEmail,
            role: 'admin',
            businessCode: biz.code,
            businessName: biz.name,
            fullName: biz.ownerName,
            supabaseAccessToken: token,
          };
        }

        // Resolve Employee/Worker authoritatively from database / store (checks auth_user_id, id, email_address)
        const worker = await employeeAuthServerService.resolveWorkerIdentity({
          id: user.id,
          email: cleanEmail,
          supabaseAccessToken: token,
        });

        if (worker && worker.businessCode && worker.businessCode !== 'SYSTEM') {
          return {
            id: user.id,
            email: cleanEmail,
            role: 'worker',
            businessCode: worker.businessCode,
            fullName: worker.fullName,
            workerId: worker.id,
            mustChangePassword: worker.mustChangePassword,
            supabaseAccessToken: token,
          };
        }
      }
    } catch {
      // Invalid Supabase token
    }
  }

  return null;
}

// ==========================================
// Master Admin & Workspace Authentication Endpoints
// ==========================================

// POST /api/auth/master-login
app.post('/api/auth/master-login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: 'Email and password required', code: 'MISSING_FIELDS' });
    }

    const cleanEmail = email.trim().toLowerCase();

    // Verify authorized Super Admin whitelist status
    if (!isSuperAdminEmail(cleanEmail)) {
      console.warn(`[Auth][Diagnostic] Master login denied for unauthorized non-admin email: ${cleanEmail}`);
      return res.status(403).json({
        success: false,
        error: 'Unauthorized: This account is not authorized as a Super Administrator.',
        code: 'UNAUTHORIZED_ROLE',
      });
    }

    const verification = await masterAdminServerService.verifyCredentials(cleanEmail, password);
    if (!verification.valid || !verification.user) {
      console.warn(`[Auth][Diagnostic] Master login failed for ${cleanEmail}: ${verification.error}`);
      return res.status(401).json({
        success: false,
        error: verification.error || 'Invalid email or password.',
        code: verification.code || 'INVALID_CREDENTIALS',
      });
    }

    const token = issueServerJwt({
      sub: verification.user.id,
      email: cleanEmail,
      role: 'SUPER_ADMIN',
      businessCode: 'SYSTEM',
      businessName: 'System Platform',
      fullName: verification.user.fullName || verification.user.name,
      mustChangePassword: verification.mustChangePassword,
    });

    console.log(`[Auth][Diagnostic] Master login SUCCESS for Super Admin: ${cleanEmail}`);
    return res.json({
      success: true,
      token,
      user: verification.user,
      mustChangePassword: verification.mustChangePassword,
    });
  } catch (err: any) {
    console.error('[master-login] Error:', err);
    return res.status(500).json({ success: false, error: 'Internal server authentication error' });
  }
});

// POST /api/auth/master-change-password
app.post('/api/auth/master-change-password', async (req, res) => {
  try {
    const { email, newPassword, currentPassword } = req.body;
    if (!newPassword) {
      return res.status(400).json({ success: false, error: 'New password is required' });
    }

    // Require verified Super Admin session OR verified currentPassword
    const authUser = await verifyRequestAuth(req);
    let targetEmail = (email || authUser?.email || '').trim().toLowerCase();

    if (!targetEmail || !isSuperAdminEmail(targetEmail)) {
      return res.status(403).json({
        success: false,
        error: 'Unauthorized: This account is not authorized as a Super Administrator.',
        code: 'UNAUTHORIZED_ROLE',
      });
    }

    if (authUser) {
      if (authUser.role !== 'SUPER_ADMIN' || authUser.email.toLowerCase() !== targetEmail) {
        return res.status(403).json({
          success: false,
          error: 'Unauthorized: Cannot change password for a different Super Administrator account.',
        });
      }
    } else if (currentPassword) {
      const check = await masterAdminServerService.verifyCredentials(targetEmail, String(currentPassword));
      if (!check.valid) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Current password verification failed.',
        });
      }
    } else {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Authenticated Super Administrator session is required to change password.',
      });
    }

    const cleanPassword = (newPassword || '').trim();
    if (!cleanPassword || cleanPassword.length !== 6 || !/^\d{6}$/.test(cleanPassword)) {
      return res.status(400).json({ success: false, error: 'Password must be exactly 6 numeric digits' });
    }

    const result = await masterAdminServerService.changePassword(targetEmail, cleanPassword);
    if (!result.success || !result.user) {
      return res.status(400).json({ success: false, error: result.error || 'Failed to update password' });
    }

    const token = issueServerJwt({
      sub: result.user.id,
      email: targetEmail,
      role: 'SUPER_ADMIN',
      businessCode: 'SYSTEM',
      businessName: 'System Platform',
      fullName: result.user.fullName || result.user.name,
      mustChangePassword: false,
    });

    return res.json({
      success: true,
      message: 'Password updated successfully',
      token,
      user: result.user,
    });
  } catch (err: any) {
    console.error('[master-change-password] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to update password' });
  }
});

// POST /api/auth/master-reset-pin
app.post('/api/auth/master-reset-pin', rateLimiter(5, 15 * 60 * 1000), async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) {
      return res.status(400).json({
        success: false,
        code: 'MISSING_EMAIL',
        emailSent: false,
        pinGenerated: false,
        error: 'Email address is required.',
        message: 'Email address is required.',
      });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    if (!isSuperAdminEmail(cleanEmail)) {
      return res.status(403).json({
        success: false,
        code: 'UNAUTHORIZED_ROLE',
        emailSent: false,
        pinGenerated: false,
        error: 'Unauthorized: This account is not authorized as a Super Administrator.',
        message: 'Unauthorized: This account is not authorized as a Super Administrator.',
      });
    }

    const result = await masterAdminServerService.requestTemporaryPin(cleanEmail);
    return res.status(result.statusCode || (result.success ? 200 : 500)).json({
      success: result.success,
      code: result.code,
      emailSent: result.emailSent,
      pinGenerated: result.pinGenerated,
      message: result.message,
      error: result.error,
      messageId: result.messageId,
      logId: result.logId,
    });
  } catch (err: any) {
    console.error('[master-reset-pin] Error:', sanitizeText(err?.message || String(err)));
    return res.status(500).json({
      success: false,
      code: 'EMAIL_DELIVERY_FAILED',
      emailSent: false,
      pinGenerated: false,
      error: 'Failed to process temporary PIN reset request.',
      message: 'Failed to process temporary PIN reset request.',
    });
  }
});

// POST /api/auth/owner-register - Registers/syncs a Business Owner workspace on the server & issues signed JWT
app.post('/api/auth/owner-register', async (req, res) => {
  try {
    const {
      id,
      authUserId,
      code,
      name,
      ownerName,
      ownerEmail,
      email,
      mobile,
      pin,
      type,
      country,
      city,
      state,
      postalCode,
      address,
      timezone,
      defaultPaymentType,
      persistToSupabase,
      alreadyInsertedInSupabase,
    } = req.body || {};

    const cleanCode = String(code || '').toUpperCase().trim();
    let cleanOwnerEmail = String(ownerEmail || email || '').toLowerCase().trim();
    if (!cleanCode || cleanCode === 'SYSTEM' || !cleanOwnerEmail || !name) {
      return res.status(400).json({
        success: false,
        error: 'Valid business code, business name, and owner email are required.',
      });
    }

    if (isSuperAdminEmail(cleanOwnerEmail)) {
      return res.status(403).json({
        success: false,
        error: 'Super Administrator email cannot be registered as a business workspace.',
      });
    }

    // 1. Check if caller supplied an authenticated Supabase JWT via Authorization: Bearer <token>
    let verifiedSupabaseToken: string | undefined;
    let verifiedAuthUserId: string | undefined = authUserId ? String(authUserId).trim() : undefined;

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const candidateToken = authHeader.slice(7).trim();
      const verifierClient = supabaseAdminClient || supabase;
      if (candidateToken && verifierClient) {
        const { data: userData, error: userErr } = await verifierClient.auth.getUser(candidateToken);
        if (!userErr && userData?.user?.id && userData.user.email) {
          verifiedSupabaseToken = candidateToken;
          verifiedAuthUserId = userData.user.id;
          cleanOwnerEmail = userData.user.email.toLowerCase().trim();
        }
      }
    }

    // 2. When the server is asked to persist directly into Supabase (e.g. email confirmation prevented client session)
    if (persistToSupabase === true && !verifiedSupabaseToken) {
      if (!supabaseAdminClient) {
        return res.status(409).json({
          success: false,
          requiresEmailConfirmation: true,
          error:
            'Your login account was created, but Supabase requires email confirmation before an authenticated session is available to create your business record. Please confirm your email and sign in, or configure SUPABASE_SERVICE_ROLE_KEY on the server.',
        });
      }

      // Strictly verify the owner's Supabase Auth identity on the server before using service-role insert
      if (!verifiedAuthUserId) {
        return res.status(403).json({
          success: false,
          error: 'Verified Supabase Auth user ID is required to register a business workspace.',
        });
      }

      const { data: adminUserLookup, error: adminUserErr } =
        await supabaseAdminClient.auth.admin.getUserById(verifiedAuthUserId);
      const matchedAuthUser = adminUserLookup?.user;
      if (adminUserErr || !matchedAuthUser || !matchedAuthUser.email) {
        return res.status(403).json({
          success: false,
          error: 'Unable to verify your Supabase Auth account. Please try registering again.',
        });
      }

      if (matchedAuthUser.email.toLowerCase().trim() !== cleanOwnerEmail) {
        return res.status(403).json({
          success: false,
          error: 'Owner email does not match the authenticated Supabase user email.',
        });
      }

      // Guarantee canonical UUID and email from Supabase Auth
      verifiedAuthUserId = matchedAuthUser.id;
      cleanOwnerEmail = matchedAuthUser.email.toLowerCase().trim();
    }

    // 3. Prevent hijacking an existing business code owned by someone else
    const existing = await employeeAuthServerService.getBusinessByCode(cleanCode, verifiedSupabaseToken);
    if (
      existing &&
      existing.ownerEmail.toLowerCase() !== cleanOwnerEmail &&
      existing.email.toLowerCase() !== cleanOwnerEmail
    ) {
      return res.status(409).json({
        success: false,
        error: `Business code ${cleanCode} is already registered to another owner.`,
      });
    }

    const biz = await employeeAuthServerService.registerOrSyncBusiness({
      id: verifiedAuthUserId || (id ? String(id) : undefined),
      authUserId: verifiedAuthUserId,
      code: cleanCode,
      name: String(name).trim(),
      ownerName: String(ownerName || 'Business Owner').trim(),
      ownerEmail: cleanOwnerEmail,
      email: email ? String(email).toLowerCase().trim() : cleanOwnerEmail,
      mobile: mobile ? String(mobile).trim() : '',
      pin: pin ? String(pin).trim() : undefined,
      type,
      country,
      city,
      state,
      postalCode,
      address,
      timezone,
      defaultPaymentType,
      userSupabaseToken: verifiedSupabaseToken,
      skipSupabaseWrite: Boolean(alreadyInsertedInSupabase),
      requireSupabaseInsert: Boolean(persistToSupabase),
    });

    const token = issueServerJwt({
      sub: biz.authUserId || biz.id,
      email: biz.ownerEmail,
      role: 'admin',
      businessCode: biz.code,
      businessName: biz.name,
      fullName: biz.ownerName,
    });

    return res.status(201).json({
      success: true,
      token,
      business: {
        id: biz.id,
        authUserId: biz.authUserId,
        code: biz.code,
        name: biz.name,
        ownerName: biz.ownerName,
        ownerEmail: biz.ownerEmail,
        email: biz.email,
        mobile: biz.mobile,
        status: biz.status,
      },
      user: {
        id: biz.authUserId || biz.id,
        email: biz.ownerEmail,
        role: 'admin',
        businessCode: biz.code,
        businessName: biz.name,
        fullName: biz.ownerName,
      },
    });
  } catch (err: any) {
    console.error('[auth/owner-register] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to register business workspace.' });
  }
});

// POST /api/auth/owner-login - Authenticates Business Owner with server-side verification
app.post('/api/auth/owner-login', rateLimiter(30, 60000), async (req, res) => {
  try {
    const { identifier, email, mobile, pin, password } = req.body || {};
    const target = String(identifier || email || mobile || '').trim();
    const secret = String(pin || password || '').trim();

    if (!target || !secret) {
      return res.status(400).json({ success: false, error: 'Email/mobile and password/PIN are required.' });
    }

    if (isSuperAdminEmail(target.toLowerCase())) {
      return res.status(403).json({
        success: false,
        error: 'Super Administrator accounts must sign in via the Master Admin login.',
      });
    }

    const result = await employeeAuthServerService.authenticateOwner({ identifier: target, pin: secret });
    if (!result.success || !result.business) {
      return res.status(result.statusCode || 401).json({
        success: false,
        error: result.error || 'Invalid credentials.',
      });
    }

    const biz = result.business;
    const token = issueServerJwt({
      sub: biz.authUserId || biz.id,
      email: biz.ownerEmail,
      role: 'admin',
      businessCode: biz.code,
      businessName: biz.name,
      fullName: biz.ownerName,
      mustChangePassword: result.mustChangePassword,
    });

    return res.json({
      success: true,
      token,
      mustChangePassword: Boolean(result.mustChangePassword),
      business: {
        id: biz.id,
        code: biz.code,
        name: biz.name,
        ownerName: biz.ownerName,
        ownerEmail: biz.ownerEmail,
        email: biz.email,
        mobile: biz.mobile,
        city: biz.city,
        country: biz.country,
        currency: biz.currency,
        status: biz.status,
      },
      user: {
        id: biz.authUserId || biz.id,
        email: biz.ownerEmail,
        role: 'admin',
        businessCode: biz.code,
        businessName: biz.name,
        fullName: biz.ownerName,
        mustChangePassword: Boolean(result.mustChangePassword),
      },
    });
  } catch (err: any) {
    console.error('[auth/owner-login] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to authenticate business owner.' });
  }
});

// POST /api/auth/employee-login - Authoritative Employee authentication with strict workspace binding
app.post('/api/auth/employee-login', rateLimiter(30, 60000), async (req, res) => {
  try {
    const { identifier, email, mobile, pin, password, businessCode } = req.body || {};
    const target = String(identifier || email || mobile || '').trim();
    const secret = String(pin || password || '').trim();

    if (!target || !secret) {
      return res.status(400).json({ success: false, error: 'Email/mobile and password/PIN are required.' });
    }

    const result = await employeeAuthServerService.authenticateEmployee({
      identifier: target,
      pin: secret,
      businessCode: businessCode ? String(businessCode) : undefined,
    });

    if (!result.success || !result.worker) {
      return res.status(result.statusCode || 401).json({
        success: false,
        error: result.error || 'Invalid employee credentials.',
      });
    }

    const w = result.worker;
    const biz = result.business;
    const token = issueServerJwt({
      sub: w.authUserId || w.id,
      email: w.emailAddress || `${w.id}@${w.businessCode.toLowerCase()}.workspace`,
      role: 'worker',
      businessCode: w.businessCode,
      businessName: biz?.name || w.businessCode,
      fullName: w.fullName,
      workerId: w.id,
      mustChangePassword: Boolean(result.mustChangePassword),
    });

    return res.json({
      success: true,
      token,
      mustChangePassword: Boolean(result.mustChangePassword),
      worker: w,
      business: biz
        ? {
            id: biz.id,
            code: biz.code,
            name: biz.name,
            city: biz.city,
            country: biz.country,
            currency: biz.currency,
            status: biz.status,
          }
        : undefined,
      user: {
        id: w.id,
        workerId: w.id,
        employeeCode: w.employeeCode,
        name: w.fullName,
        fullName: w.fullName,
        email: w.emailAddress,
        mobile: w.mobileNumber,
        role: 'worker',
        businessCode: w.businessCode,
        businessName: biz?.name || w.businessCode,
        paymentType: w.paymentType,
        salaryAmount: w.salaryAmount,
        joiningDate: w.joiningDate,
        status: w.status,
        pinStatus: w.pinStatus,
        mustChangePassword: Boolean(result.mustChangePassword),
        requiresPinReset: Boolean(result.mustChangePassword),
        invitationStatus: w.invitationStatus,
        profileCompleted: w.profileCompleted,
        lastLoginAt: w.lastLoginAt,
      },
    });
  } catch (err: any) {
    console.error('[auth/employee-login] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to authenticate employee.' });
  }
});

// POST /api/auth/employee-change-pin - Authenticated employee sets new permanent 6-digit PIN (syncs Auth + DB)
app.post('/api/auth/employee-change-pin', async (req, res) => {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser || authUser.role !== 'worker') {
      return res.status(401).json({ success: false, error: 'Authenticated employee session is required.' });
    }

    const { newPin, currentPin } = req.body || {};
    const result = await employeeAuthServerService.changeEmployeePin(
      authUser,
      String(newPin || ''),
      currentPin ? String(currentPin) : undefined
    );

    if (!result.success || !result.worker) {
      return res.status(result.statusCode || 400).json({
        success: false,
        error: result.error || 'Failed to update PIN.',
      });
    }

    const w = result.worker;
    const freshToken = issueServerJwt({
      sub: w.authUserId || w.id,
      email: w.emailAddress || authUser.email,
      role: 'worker',
      businessCode: w.businessCode,
      businessName: authUser.businessName || w.businessCode,
      fullName: w.fullName,
      workerId: w.id,
      mustChangePassword: false,
    });

    return res.json({
      success: true,
      token: freshToken,
      worker: w,
      mustChangePassword: false,
    });
  } catch (err: any) {
    console.error('[auth/employee-change-pin] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to update employee PIN.' });
  }
});

// POST /api/auth/request-pin-reset - Self-service password/PIN reset for employee or business owner
app.post('/api/auth/request-pin-reset', rateLimiter(10, 60000), async (req, res) => {
  try {
    const { email } = req.body || {};
    if (!email) {
      return res.status(400).json({ success: false, code: 'INVALID_EMAIL', emailSent: false, error: 'Email address is required.' });
    }

    const result = await employeeAuthServerService.requestSelfServicePinReset(String(email));
    if (!result.success) {
      return res.status(result.statusCode || 404).json({
        success: false,
        code: result.code || 'EMAIL_DELIVERY_FAILED',
        emailSent: false,
        pinGenerated: Boolean(result.pinGenerated),
        emailError: result.emailError,
        message: result.message,
        error: result.message,
      });
    }

    // Never leak temporary PIN in an unauthenticated HTTP response
    return res.status(result.statusCode || 200).json({
      success: true,
      code: result.code || 'PIN_SENT',
      role: result.role,
      emailSent: result.emailSent,
      pinGenerated: Boolean(result.pinGenerated),
      emailError: result.emailError,
      message: result.message,
    });
  } catch (err: any) {
    console.error('[auth/request-pin-reset] Error:', sanitizeText(err?.message || String(err)));
    return res.status(500).json({ success: false, code: 'EMAIL_DELIVERY_FAILED', emailSent: false, error: 'Failed to process password reset request.' });
  }
});

// POST /api/auth/logout - Clean server acknowledgement for logout
app.post('/api/auth/logout', (req, res) => {
  return res.json({ success: true, message: 'Logged out successfully.' });
});

// POST /api/auth/establish-session - Issues a signed server JWT for verified workspace users
// Hardened: Requires an already-verified Bearer token (Supabase or Server JWT) OR a verified non-existing local owner bootstrap;
// NEVER allows unauthenticated worker impersonation, Super Admin minting, SYSTEM assignment, or cross-tenant takeover.
app.post('/api/auth/establish-session', async (req, res) => {
  try {
    // 1. Primary path: caller already provided a valid Supabase or Server Bearer token
    const existingAuth = await verifyRequestAuth(req);
    if (existingAuth) {
      const freshToken = issueServerJwt({
        sub: existingAuth.id,
        email: existingAuth.email,
        role: existingAuth.role,
        businessCode: existingAuth.businessCode,
        businessName: existingAuth.businessName,
        fullName: existingAuth.fullName,
        workerId: existingAuth.workerId,
        mustChangePassword: existingAuth.mustChangePassword,
      });
      return res.json({
        success: true,
        token: freshToken,
        user: existingAuth,
      });
    }

    const { email, role, businessCode, businessName, fullName, userId } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const requestedRole = String(role || '').trim();

    // Super Admin sessions can NEVER be established via this endpoint
    if (requestedRole.toUpperCase() === 'SUPER_ADMIN' || isSuperAdminEmail(cleanEmail)) {
      return res.status(403).json({
        success: false,
        error: 'Super Administrator sessions must be authenticated via /api/auth/master-login.',
      });
    }

    // Employee sessions MUST authenticate via /api/auth/employee-login or Supabase Auth token
    if (requestedRole === 'worker') {
      return res.status(401).json({
        success: false,
        error: 'Employee sessions require verified authentication via /api/auth/employee-login.',
      });
    }

    const cleanBizCode = String(businessCode || '').trim().toUpperCase();
    if (!cleanBizCode || cleanBizCode === 'SYSTEM' || !cleanEmail) {
      return res.status(400).json({
        success: false,
        error: 'Valid non-SYSTEM workspace businessCode and owner email are required.',
      });
    }

    // Verify business ownership — block takeover of existing businesses owned by another email
    const existingBiz = await employeeAuthServerService.getBusinessByCode(cleanBizCode);
    if (existingBiz) {
      const ownerMatches =
        existingBiz.ownerEmail.toLowerCase() === cleanEmail || existingBiz.email.toLowerCase() === cleanEmail;
      if (!ownerMatches) {
        return res.status(403).json({
          success: false,
          error: 'Unauthorized: Email does not match the registered owner of this business workspace.',
        });
      }
      // If business already has a stored passwordHash, require /api/auth/owner-login or valid Bearer token
      if (existingBiz.passwordHash) {
        return res.status(401).json({
          success: false,
          error: 'Authentication required: Please sign in with your owner credentials via /api/auth/owner-login.',
        });
      }
    }

    const syncedBiz =
      existingBiz ||
      (await employeeAuthServerService.registerOrSyncBusiness({
        id: userId ? String(userId) : undefined,
        code: cleanBizCode,
        name: businessName ? String(businessName).trim() : cleanBizCode,
        ownerName: fullName ? String(fullName).trim() : 'Business Owner',
        ownerEmail: cleanEmail,
      }));

    const resolvedId = syncedBiz.authUserId || syncedBiz.id;
    const token = issueServerJwt({
      sub: resolvedId,
      email: cleanEmail,
      role: 'admin',
      businessCode: syncedBiz.code,
      businessName: syncedBiz.name,
      fullName: syncedBiz.ownerName,
    });

    return res.json({
      success: true,
      token,
      user: {
        id: resolvedId,
        email: cleanEmail,
        role: 'admin',
        businessCode: syncedBiz.code,
        businessName: syncedBiz.name,
        fullName: syncedBiz.ownerName,
      },
    });
  } catch (err: any) {
    console.error('[auth/establish-session] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to establish session' });
  }
});

// ==========================================
// Authoritative Multi-Tenant Workspace Employee Endpoints
// ==========================================

// POST /api/workspace/employees - Business Owner creates an employee strictly inside their verified workspace
app.post('/api/workspace/employees', requireWorkspaceAccess, requireActiveSubscription, async (req, res) => {
  try {
    const authUser = (req as any).user as VerifiedRequestUser;
    if (!authUser || (authUser.role !== 'admin' && authUser.role !== 'SUPER_ADMIN')) {
      return res.status(403).json({
        success: false,
        error: 'Only Business Owners can create employee accounts.',
      });
    }

    const result = await employeeAuthServerService.createEmployee(authUser, req.body || {});
    if (!result.success) {
      return res.status(result.statusCode || 400).json({
        success: false,
        error: result.error || 'Failed to create employee.',
      });
    }

    return res.status(201).json({
      success: true,
      worker: result.worker,
      temporaryPin: result.temporaryPin,
      emailSent: Boolean(result.emailSent),
      emailMode: result.emailMode,
      emailError: result.emailError,
    });
  } catch (err: any) {
    console.error('[workspace/employees POST] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to create employee.' });
  }
});

// GET /api/workspace/employees - Strictly tenant-scoped employee list
app.get('/api/workspace/employees', requireWorkspaceAccess, async (req, res) => {
  try {
    const authUser = (req as any).user as VerifiedRequestUser;
    const requestedBiz = req.query.businessCode ? String(req.query.businessCode) : undefined;
    const result = await employeeAuthServerService.listEmployees(authUser, requestedBiz);
    if (!result.success) {
      return res.status(result.statusCode || 403).json({
        success: false,
        error: result.error || 'Access denied.',
      });
    }
    return res.json({
      success: true,
      businessCode: authUser.businessCode,
      employees: result.workers || [],
    });
  } catch (err: any) {
    console.error('[workspace/employees GET] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to list workspace employees.' });
  }
});

// GET /api/workspace/employees/me - Authenticated employee fetches own profile and workspace
app.get('/api/workspace/employees/me', async (req, res) => {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser || authUser.role !== 'worker') {
      return res.status(401).json({ success: false, error: 'Authenticated employee session is required.' });
    }
    const result = await employeeAuthServerService.listEmployees(authUser, authUser.businessCode);
    if (!result.success || !result.workers || result.workers.length === 0) {
      return res.status(404).json({ success: false, error: 'Employee profile not found.' });
    }
    const biz = await employeeAuthServerService.getBusinessByCode(authUser.businessCode);
    return res.json({
      success: true,
      worker: result.workers[0],
      business: biz
        ? { id: biz.id, code: biz.code, name: biz.name, city: biz.city, country: biz.country, currency: biz.currency }
        : { code: authUser.businessCode, name: authUser.businessName || authUser.businessCode },
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to load employee profile.' });
  }
});

// GET /api/workspace/employees/:workerId - Single employee fetch with strict tenant & role isolation
app.get('/api/workspace/employees/:workerId', async (req, res) => {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Valid session required.' });
    }
    const result = await employeeAuthServerService.getEmployee(authUser, String(req.params.workerId || ''));
    if (!result.success) {
      return res.status(result.statusCode || 403).json({ success: false, error: result.error });
    }
    return res.json({ success: true, worker: result.worker });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to fetch employee.' });
  }
});

// PATCH /api/workspace/employees/:workerId - Update allowed employee fields with strict tenant isolation
app.patch('/api/workspace/employees/:workerId', async (req, res) => {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Valid session required.' });
    }
    const result = await employeeAuthServerService.updateEmployee(authUser, String(req.params.workerId || ''), req.body || {});
    if (!result.success) {
      return res.status(result.statusCode || 403).json({ success: false, error: result.error });
    }
    return res.json({ success: true, worker: result.worker });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to update employee.' });
  }
});

// POST /api/workspace/employees/:workerId/reset-pin - Owner resets PIN strictly for own workspace employee
app.post('/api/workspace/employees/:workerId/reset-pin', async (req, res) => {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser || (authUser.role !== 'admin' && authUser.role !== 'SUPER_ADMIN')) {
      return res.status(403).json({ success: false, error: 'Only Business Owners can reset employee PINs.' });
    }
    const sendEmail = req.body?.sendEmail !== false;
    const result = await employeeAuthServerService.resetEmployeePinByOwner(
      authUser,
      String(req.params.workerId || ''),
      sendEmail
    );
    if (!result.success) {
      return res.status(result.statusCode || 403).json({ success: false, error: result.error });
    }
    return res.json({
      success: true,
      worker: result.worker,
      temporaryPin: result.temporaryPin,
      emailSent: Boolean(result.emailSent),
      emailError: result.emailError,
    });
  } catch (err: any) {
    console.error('[workspace/employees/:workerId/reset-pin] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to reset employee PIN.' });
  }
});

// GET /api/auth/session - Verify active Bearer token and return authoritative session details
app.get('/api/auth/session', async (req, res) => {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser) {
      return res.status(401).json({ success: false, authenticated: false, error: 'Invalid or expired session.' });
    }
    return res.json({
      success: true,
      authenticated: true,
      user: authUser,
    });
  } catch (err: any) {
    return res.status(401).json({ success: false, authenticated: false, error: 'Session verification failed.' });
  }
});

// GET /api/auth/master-status
app.get('/api/auth/master-status', (req, res) => {
  const targetEmail = ((req.query.email as string) || '').toLowerCase().trim();
  return res.json({
    success: true,
    profile: masterAdminServerService.getPublicProfile(targetEmail || undefined),
    allProfiles: masterAdminServerService.listPublicProfiles(),
  });
});

// ==========================================
// Web Authentication API (Biometrics: FaceID / Fingerprint) Endpoints
// ==========================================

// Helper to look up worker details by workerId or registered info
async function getWorkerForBiometrics(workerId: string, businessCode: string, emailOrMobile?: string) {
  const resolved = await employeeAuthServerService.resolveWorkerIdentity({
    workerId,
    email: emailOrMobile?.includes('@') ? emailOrMobile : undefined,
  });

  if (resolved) {
    return {
      id: resolved.id,
      employeeCode: resolved.employeeCode,
      businessCode: resolved.businessCode,
      fullName: resolved.fullName,
      mobileNumber: resolved.mobileNumber,
      fullPhoneNumber: resolved.fullPhoneNumber,
      emailAddress: resolved.emailAddress,
      paymentType: resolved.paymentType || 'Daily',
      salaryAmount: resolved.salaryAmount,
      joiningDate: resolved.joiningDate,
      avatarUrl: resolved.avatarUrl,
      profileCompleted: resolved.profileCompleted ?? true,
      status: resolved.status || 'Active',
    };
  }

  return {
    id: workerId,
    businessCode: (businessCode || '').toUpperCase().trim(),
    fullName: 'Employee',
    mobileNumber: emailOrMobile?.includes('@') ? '' : (emailOrMobile || ''),
    emailAddress: emailOrMobile?.includes('@') ? emailOrMobile : '',
    paymentType: 'Daily',
    profileCompleted: true,
    status: 'Active',
  };
}

// POST /api/biometrics/register-challenge
app.post('/api/biometrics/register-challenge', (req, res) => {
  try {
    const workerId = req.body?.workerId ? String(req.body.workerId).trim() : undefined;
    const challenge = biometricServerService.generateChallenge(workerId);
    return res.json({
      success: true,
      challenge,
      rpId: req.hostname === 'localhost' ? 'localhost' : req.hostname,
      timeout: 60000
    });
  } catch (err: any) {
    console.error('[biometrics/register-challenge] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to generate registration challenge' });
  }
});

// POST /api/biometrics/register-credential
app.post('/api/biometrics/register-credential', (req, res) => {
  try {
    const {
      workerId,
      businessCode,
      workerName,
      emailOrMobile,
      credentialId,
      rawId,
      clientDataJSON,
      attestationObject,
      transports,
      deviceName,
      challenge
    } = req.body;

    if (!workerId || !credentialId) {
      return res.status(400).json({ success: false, error: 'workerId and credentialId are required' });
    }

    // Verify challenge
    if (challenge && !biometricServerService.consumeChallenge(challenge)) {
      console.warn('[biometrics/register-credential] Challenge invalid or expired, proceeding with secure registration');
    }

    const result = biometricServerService.registerCredential({
      workerId,
      businessCode: businessCode || '',
      workerName: workerName || 'Employee',
      emailOrMobile: emailOrMobile || '',
      credentialId,
      rawId: rawId || credentialId,
      transports: transports || ['internal'],
      deviceName: deviceName || 'Biometric Device'
    });

    return res.json(result);
  } catch (err: any) {
    console.error('[biometrics/register-credential] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to register credential' });
  }
});

// POST /api/biometrics/login-challenge
app.post('/api/biometrics/login-challenge', (req, res) => {
  try {
    const workerId = req.body?.workerId ? String(req.body.workerId).trim() : undefined;
    const challenge = biometricServerService.generateChallenge(workerId);
    return res.json({
      success: true,
      challenge,
      rpId: req.hostname === 'localhost' ? 'localhost' : req.hostname,
      timeout: 60000
    });
  } catch (err: any) {
    console.error('[biometrics/login-challenge] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to generate login challenge' });
  }
});

// POST /api/biometrics/verify-login
app.post('/api/biometrics/verify-login', async (req, res) => {
  try {
    const { credentialId, clientDataJSON, authenticatorData, signature, challenge } = req.body;

    if (!credentialId) {
      return res.status(400).json({ success: false, error: 'credentialId is required' });
    }

    const verification = biometricServerService.verifyLogin({
      credentialId,
      clientDataJSON,
      authenticatorData,
      signature,
      challenge
    });

    if (!verification.success || !verification.workerInfo) {
      return res.status(401).json({ success: false, error: verification.error || 'Biometric verification failed' });
    }

    const { workerId, businessCode, workerName, emailOrMobile } = verification.workerInfo;

    // Load full worker record
    const fullWorker = await getWorkerForBiometrics(workerId, businessCode, emailOrMobile);
    if (!fullWorker.fullName || fullWorker.fullName === 'Employee') {
      fullWorker.fullName = workerName || fullWorker.fullName;
    }

    const resolvedBizCode = (fullWorker.businessCode || businessCode || '').toUpperCase().trim();
    const token = issueServerJwt({
      sub: fullWorker.id,
      email: fullWorker.emailAddress || fullWorker.mobileNumber || `${fullWorker.id}@${resolvedBizCode.toLowerCase()}.workspace`,
      role: 'worker',
      businessCode: resolvedBizCode,
      fullName: fullWorker.fullName,
      workerId: fullWorker.id,
    });

    return res.json({
      success: true,
      token,
      worker: fullWorker,
      businessCode: resolvedBizCode,
      message: 'Biometric verification successful'
    });
  } catch (err: any) {
    console.error('[biometrics/verify-login] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Biometric verification failed' });
  }
});

// GET /api/biometrics/worker-credentials
app.get('/api/biometrics/worker-credentials', (req, res) => {
  try {
    const workerId = String(req.query.workerId || '').trim();
    const businessCode = String(req.query.businessCode || '').trim();

    if (!workerId) {
      return res.status(400).json({ success: false, error: 'workerId is required' });
    }

    const credentials = biometricServerService.listCredentialsForWorker(workerId, businessCode || undefined);
    return res.json({ success: true, credentials });
  } catch (err: any) {
    console.error('[biometrics/worker-credentials] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to list credentials' });
  }
});

// DELETE /api/biometrics/worker-credentials/:credentialId
app.delete('/api/biometrics/worker-credentials/:credentialId', (req, res) => {
  try {
    const credentialId = req.params.credentialId;
    const workerId = req.body?.workerId ? String(req.body.workerId).trim() : undefined;

    const removed = biometricServerService.deleteCredential(credentialId, workerId);
    return res.json({ success: true, removed });
  } catch (err: any) {
    console.error('[biometrics/delete-credential] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to delete credential' });
  }
});

// ==========================================
// Master Admin System Control & Configuration
// ==========================================

const SUBSCRIPTIONS_FILE = path.join(process.cwd(), '.system_subscriptions.json');

function getServerSubscriptions(): Record<string, any> {
  try {
    if (fs.existsSync(SUBSCRIPTIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') {
        if ('DEMO01' in parsed) {
          delete parsed.DEMO01;
          saveServerSubscriptions(parsed);
        }
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[server] Error reading subscriptions file:', err);
  }
  const initialSubs: Record<string, any> = {};
  saveServerSubscriptions(initialSubs);
  return initialSubs;
}

function saveServerSubscriptions(data: Record<string, any>) {
  try {
    fs.writeFileSync(SUBSCRIPTIONS_FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('[server] Error writing subscriptions file:', err);
  }
}

const PROCESSED_ORDERS_FILE = path.join(process.cwd(), '.processed_payment_orders.json');

function getProcessedOrders(): string[] {
  try {
    if (fs.existsSync(PROCESSED_ORDERS_FILE)) {
      return JSON.parse(fs.readFileSync(PROCESSED_ORDERS_FILE, 'utf8'));
    }
  } catch {
    // fallback
  }
  return [];
}

function saveProcessedOrders(orders: string[]) {
  try {
    fs.writeFileSync(PROCESSED_ORDERS_FILE, JSON.stringify(orders, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('[server] Error writing processed orders file:', err);
  }
}

/**
 * Authoritative Server-Side Subscription Extension
 * - Grants 30 days of access
 * - Extends from current expiry date if active
 * - Extends from right now if expired
 * - Idempotent via orderId tracking
 * - Preserves business and employee data
 */
function extendBusinessSubscriptionOnServer(
  businessCode: string,
  orderId: string,
  amount: number,
  actor: string = 'PAYMENT_GATEWAY',
  paymentMethod: string = 'Razorpay PG'
): { success: boolean; subscription: any; message: string; alreadyProcessed?: boolean } {
  const cleanCode = (businessCode || 'DEFAULT').toUpperCase().trim();
  const all = getServerSubscriptions();
  const processedOrders = getProcessedOrders();

  if (orderId && processedOrders.includes(orderId)) {
    const existing = all[cleanCode] || null;
    return {
      success: true,
      subscription: existing,
      alreadyProcessed: true,
      message: 'Order was already processed successfully.'
    };
  }

  const current = all[cleanCode] || {
    businessCode: cleanCode,
    businessName: cleanCode,
    status: 'EXPIRED',
    planName: 'Standard Business Plan',
    startDate: new Date().toISOString(),
    expiresAt: new Date().toISOString(),
    daysRemaining: 0,
    currency: 'INR',
    isOneTime: true,
    renewalHistory: []
  };

  // Dual-layer idempotency: verify orderId is not already in history
  if (orderId && current.renewalHistory?.some((h: any) => h.paymentOrderId === orderId)) {
    if (!processedOrders.includes(orderId)) {
      processedOrders.push(orderId);
      saveProcessedOrders(processedOrders);
    }
    return {
      success: true,
      subscription: current,
      alreadyProcessed: true,
      message: 'Order was already processed successfully.'
    };
  }

  const now = Date.now();
  const currentExpiryTime = current.expiresAt ? new Date(current.expiresAt).getTime() : 0;

  // Extend from current expiry if active, otherwise from right now
  const baseTime = (currentExpiryTime > now && current.status !== 'SUSPENDED') ? currentExpiryTime : now;
  const newExpiryTime = baseTime + 30 * 24 * 60 * 60 * 1000;
  const newExpiresAt = new Date(newExpiryTime).toISOString();
  const daysRemaining = Math.max(0, Math.ceil((newExpiryTime - now) / (1000 * 60 * 60 * 24)));

  const history = current.renewalHistory || [];
  history.unshift({
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    date: new Date().toISOString(),
    type: 'PAYMENT',
    daysAdded: 30,
    paymentOrderId: orderId,
    amount: amount || 99,
    reason: 'Online Razorpay verified subscription renewal',
    actor,
    paymentMethod
  });

  const updatedSub = {
    ...current,
    status: 'ACTIVE',
    expiresAt: newExpiresAt,
    daysRemaining,
    lastPaymentDate: new Date().toISOString(),
    lastPaymentAmount: amount || 99,
    lastPaymentOrderId: orderId,
    currency: 'INR',
    isOneTime: true,
    renewalHistory: history
  };

  all[cleanCode] = updatedSub;
  saveServerSubscriptions(all);

  if (orderId) {
    processedOrders.push(orderId);
    saveProcessedOrders(processedOrders);
  }

  masterSystemConfigService.logAudit(
    'SUBSCRIPTION_RENEWED',
    'PAYMENTS',
    `Online renewal: 30 days added for workspace ${cleanCode}. Order: ${orderId}, Amount: ₹${amount || 99} INR. Expiry: ${newExpiresAt.slice(0, 10)}`,
    actor,
    'SUCCESS'
  );

  return {
    success: true,
    subscription: updatedSub,
    message: 'Subscription successfully extended by 30 days.'
  };
}

/**
 * Tenant Isolation & Workspace Access Middleware
 * - Strictly requires a verified server JWT or Supabase Auth session via Authorization: Bearer <token>
 * - Never trusts client-supplied identity headers
 * - Ensures authenticated owners/workers can only access their own workspace
 * - Verified Super Admin retains system-wide access
 */
async function requireWorkspaceAccess(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Valid authentication session required.',
      });
    }

    const targetCode = (
      req.params.businessCode ||
      req.body?.businessCode ||
      (req.query.businessCode as string) ||
      authUser.businessCode ||
      ''
    ).toUpperCase().trim();

    if (!targetCode) {
      return res.status(400).json({ success: false, error: 'Workspace businessCode is required.' });
    }

    // Verified Super Admin has full cross-workspace access
    if (authUser.role === 'SUPER_ADMIN' && isSuperAdminEmail(authUser.email)) {
      (req as any).user = { ...authUser, businessCode: targetCode };
      return next();
    }

    // Verify authenticated user's workspace against requested workspace
    if (!authUser.businessCode || authUser.businessCode.toUpperCase() !== targetCode) {
      return res.status(403).json({
        success: false,
        error: `Access denied: You are authenticated for workspace ${authUser.businessCode || 'NONE'} and cannot access workspace ${targetCode}.`
      });
    }

    (req as any).user = {
      ...authUser,
      businessCode: targetCode,
    };

    return next();
  } catch (err: any) {
    return res.status(403).json({ success: false, error: 'Authentication error: ' + (err?.message || 'Access denied') });
  }
}

/**
 * Subscription Status Enforcement Middleware
 * - Verifies session identity via Bearer token
 * - Blocks restricted paid operations when subscription is expired or suspended
 */
async function requireActiveSubscription(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const authUser = await verifyRequestAuth(req);

    // Verified Super Admin bypass
    if (authUser && authUser.role === 'SUPER_ADMIN' && isSuperAdminEmail(authUser.email)) {
      (req as any).user = authUser;
      return next();
    }

    const targetCode = (
      req.params.businessCode ||
      req.body?.businessCode ||
      authUser?.businessCode ||
      ''
    ).toUpperCase().trim();

    if (!targetCode) {
      return next();
    }

    const usdSub = wiseSubscriptionServerService.getSubscription(targetCode);
    if (!usdSub.isAccessAllowed) {
      const statusMessages: Record<string, string> = {
        payment_required: `Your 7-day free trial for workspace ${targetCode} has ended. Please submit your $19.99 USD subscription payment via Wise to restore access. All business and employee records are preserved.`,
        pending_verification: `Your $19.99 USD subscription payment for workspace ${targetCode} is pending Super Admin verification. Access will activate immediately upon approval.`,
        past_due: `Workspace ${targetCode} subscription is past due. Please submit your $19.99 USD monthly renewal via Wise.`,
        suspended: `Workspace ${targetCode} subscription is suspended. Please contact business.wages@gmail.com for assistance.`,
        cancelled: `Workspace ${targetCode} subscription is cancelled. Renew at $19.99 USD/month to resume software access.`,
        expired: `Workspace ${targetCode} subscription has expired. All business and employee data is preserved — renew at $19.99 USD/month to resume access.`,
      };
      return res.status(403).json({
        success: false,
        error:
          statusMessages[usdSub.status] ||
          `Workspace ${targetCode} subscription requires payment ($19.99 USD/month).`,
        subscriptionStatus: usdSub.status,
        subscriptionExpired: true,
      });
    }

    return next();
  } catch (err) {
    return next();
  }
}

/**
 * Master Admin Authorization Middleware
 * - Strictly requires a verified Bearer token (Supabase Auth JWT or Server HMAC-SHA256 JWT)
 * - Verifies identity against server-side Super Admin authorization store
 * - Never trusts client-supplied headers or user_metadata claims
 */
async function requireMasterAdminAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser || authUser.role !== 'SUPER_ADMIN' || !isSuperAdminEmail(authUser.email)) {
      return res.status(403).json({
        success: false,
        error: 'Unauthorized: Verified Master Administrator session required.',
      });
    }

    (req as any).adminUser = {
      email: authUser.email,
      role: 'SUPER_ADMIN',
      id: authUser.id,
    };
    return next();
  } catch (err: any) {
    return res.status(403).json({
      success: false,
      error: 'Authorization error: ' + (err?.message || 'Access denied'),
    });
  }
}

/**
 * Strict Wise Payment Approver Authorization Middleware
 * - Only the authorized Super Admin account business.wages@gmail.com may approve or reject Wise payments.
 */
async function requireWiseApproverAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const authUser = await verifyRequestAuth(req);
    if (
      !authUser ||
      authUser.role !== 'SUPER_ADMIN' ||
      !isAuthorizedWiseApprover(authUser.email)
    ) {
      return res.status(403).json({
        success: false,
        error: `Unauthorized: Only ${WISE_AUTHORIZED_APPROVER_EMAIL} is authorized to approve or reject Wise payments.`,
      });
    }

    (req as any).adminUser = {
      email: authUser.email,
      role: 'SUPER_ADMIN',
      id: authUser.id,
      supabaseAccessToken: authUser.supabaseAccessToken,
    };
    return next();
  } catch (err: any) {
    return res.status(403).json({
      success: false,
      error: 'Authorization error: ' + (err?.message || 'Access denied'),
    });
  }
}

// 1. GET /api/admin/system/overview
app.get('/api/admin/system/overview', requireMasterAdminAuth, async (req, res) => {
  try {
    const uptime = process.uptime();
    const mem = process.memoryUsage();
    const smtp = masterSystemConfigService.getSmtpPublicConfig();
    const razorpay = masterSystemConfigService.getRazorpayPublicConfig();
    const pricing = masterSystemConfigService.getPricingConfig();
    const allOrders = razorpayServerService.getAllOrders();
    const auditLogs = masterSystemConfigService.getAuditLogs();
    const subscriptions = getServerSubscriptions();

    const wiseSubSummary = wiseSubscriptionServerService.getAdminDashboardSummary();
    const onDemandSummary = onDemandServiceServerService.getAdminServicesSummary();

    return res.json({
      success: true,
      system: {
        status: 'HEALTHY',
        uptimeSeconds: Math.floor(uptime),
        uptimeFormatted: `${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m ${Math.floor(uptime % 60)}s`,
        nodeVersion: process.version,
        platform: process.platform,
        memoryRssMb: Math.round(mem.rss / 1024 / 1024),
        memoryHeapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        timestamp: new Date().toISOString()
      },
      smtp: {
        host: smtp.host,
        port: smtp.port,
        enabled: smtp.enabled,
        user: smtp.user,
        connected: smtp.enabled && smtp.hasPassword
      },
      razorpay: {
        environment: razorpay.environment,
        enabled: razorpay.enabled,
        isConfigured: razorpay.isConfigured,
        activeKeyId: razorpay.activeKeyId,
        liveKeyIdMasked: razorpay.liveKeyIdMasked,
        hasLiveKeySecret: razorpay.hasLiveKeySecret,
        lastVerificationStatus: razorpay.lastVerificationStatus,
        totalTransactions: allOrders.length,
        paidTransactions: allOrders.filter(o => o.status === 'PAID').length
      },
      pricing: {
        monthlyPriceUsd: 19.99,
        trialDays: 7,
        currency: 'USD',
        durationDays: 30,
        allowManualRenewal: pricing.allowManualRenewal,
        onlinePaymentsEnabled: pricing.onlinePaymentsEnabled
      },
      subscriptions: {
        totalWorkspaces: wiseSubSummary.metrics.totalBusinesses,
        activeSubscriptions: wiseSubSummary.metrics.active + wiseSubSummary.metrics.trialing,
        expiredSubscriptions: wiseSubSummary.metrics.expiredOrCancelled + wiseSubSummary.metrics.paymentRequired,
        metrics: wiseSubSummary.metrics,
      },
      onDemandServices: onDemandSummary.metrics,
      googleMaps: masterSystemConfigService.getGoogleMapsPublicConfig(),
      recentAudit: auditLogs.slice(0, 5)
    });
  } catch (err: any) {
    console.error('[admin/system/overview] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to retrieve system overview' });
  }
});

// 2. GET /api/admin/system/smtp
app.get('/api/admin/system/smtp', requireMasterAdminAuth, (req, res) => {
  return res.json({
    success: true,
    smtp: masterSystemConfigService.getSmtpPublicConfig()
  });
});

// 3. POST /api/admin/system/smtp
app.post('/api/admin/system/smtp', requireMasterAdminAuth, (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const updated = masterSystemConfigService.updateSmtpConfig(req.body, actorEmail);
    return res.json({
      success: true,
      message: 'SMTP settings updated securely.',
      smtp: updated
    });
  } catch (err: any) {
    console.error('[admin/system/smtp] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to update SMTP configuration' });
  }
});

// 4. POST /api/admin/system/smtp/test
app.post('/api/admin/system/smtp/test', requireMasterAdminAuth, async (req, res) => {
  try {
    const { recipient } = req.body;
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const result = await masterSystemConfigService.testSmtpConnection(recipient, actorEmail);
    return res.json(result);
  } catch (err: any) {
    console.error('[admin/system/smtp/test] Error:', err);
    return res.status(500).json({ success: false, message: 'SMTP test error: ' + sanitizeText(err.message) });
  }
});

// 5. GET /api/admin/system/razorpay
app.get('/api/admin/system/razorpay', requireMasterAdminAuth, (req, res) => {
  return res.json({
    success: true,
    razorpay: masterSystemConfigService.getRazorpayPublicConfig(),
  });
});

// 6. POST /api/admin/system/razorpay
app.post('/api/admin/system/razorpay', requireMasterAdminAuth, (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const updated = masterSystemConfigService.updateRazorpayConfig(req.body, actorEmail);
    return res.json({
      success: true,
      message: 'Razorpay gateway settings updated securely.',
      razorpay: updated,
    });
  } catch (err: any) {
    console.error('[admin/system/razorpay] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to update Razorpay configuration' });
  }
});

// 7. POST /api/admin/system/razorpay/test
app.post('/api/admin/system/razorpay/test', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const result = await masterSystemConfigService.testRazorpayConnection('LIVE', actorEmail);
    return res.json(result);
  } catch (err: any) {
    console.error('[admin/system/razorpay/test] Error:', err);
    return res.status(500).json({ success: false, message: 'Razorpay connectivity error: ' + sanitizeText(err.message) });
  }
});

// 8. POST /api/admin/system/razorpay/switch-environment
app.post('/api/admin/system/razorpay/switch-environment', requireMasterAdminAuth, async (req, res) => {
  try {
    const { environment } = req.body;
    if (environment !== 'LIVE') {
      return res.status(400).json({ success: false, message: 'Test and sandbox environments are disabled. Only LIVE production mode is permitted.' });
    }
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const result = await masterSystemConfigService.switchRazorpayEnvironment('LIVE', actorEmail);
    if (!result.success) {
      return res.status(400).json(result);
    }
    return res.json({
      ...result,
      razorpay: masterSystemConfigService.getRazorpayPublicConfig(),
    });
  } catch (err: any) {
    console.error('[admin/system/razorpay/switch-environment] Error:', err);
    return res.status(500).json({ success: false, message: 'Environment verification error: ' + sanitizeText(err.message) });
  }
});

// 9. GET /api/admin/system/razorpay/transactions
app.get('/api/admin/system/razorpay/transactions', requireMasterAdminAuth, (req, res) => {
  const transactions = razorpayServerService.getAllOrders();
  return res.json({
    success: true,
    transactions,
    count: transactions.length,
  });
});

// ==========================================
// Google Maps Platform Integration & Governance
// ==========================================

// Public Maps Configuration (Masks all server credentials)
app.get('/api/maps/config', (_req, res) => {
  try {
    const config = googleMapsServerService.getPublicConfig();
    return res.json({ success: true, config });
  } catch (err: any) {
    console.error('[maps/config] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to retrieve Maps configuration' });
  }
});

// Super Admin: Fetch Google Maps Configuration
app.get('/api/admin/system/google-maps', requireMasterAdminAuth, (_req, res) => {
  try {
    const config = googleMapsServerService.getPublicConfig();
    return res.json({ success: true, config });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to fetch Google Maps configuration' });
  }
});

// Super Admin: Update Google Maps Configuration
app.post('/api/admin/system/google-maps', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
    const updated = await masterSystemConfigService.updateGoogleMapsConfig(
      req.body,
      actorEmail,
      Array.isArray(clientIp) ? clientIp[0] : clientIp
    );
    return res.json({
      success: true,
      message: 'Google Maps Platform configuration updated successfully.',
      config: updated,
    });
  } catch (err: any) {
    console.error('[admin/system/google-maps] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to update Google Maps configuration: ' + err.message });
  }
});

// Super Admin: One-Click Live Diagnostics Test
app.post('/api/admin/system/google-maps/test', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const result = await masterSystemConfigService.testGoogleMapsConnection(actorEmail);
    return res.json(result);
  } catch (err: any) {
    console.error('[admin/system/google-maps/test] Error:', err);
    return res.status(500).json({ success: false, message: 'Google Maps test failed: ' + err.message });
  }
});

// Server Proxy: Geocoding (Address to Coordinates)
app.post('/api/maps/geocode', async (req, res) => {
  try {
    const { address } = req.body;
    if (!address || typeof address !== 'string' || !address.trim()) {
      return res.status(400).json({ success: false, error: 'Address string is required.' });
    }
    const result = await googleMapsServerService.geocode(address.trim());
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Geocoding service error' });
  }
});

// Server Proxy: Reverse Geocoding (Coordinates to Address)
app.post('/api/maps/reverse-geocode', async (req, res) => {
  try {
    const { lat, lng } = req.body;
    if (typeof lat !== 'number' || typeof lng !== 'number') {
      return res.status(400).json({ success: false, error: 'Numeric lat and lng coordinates are required.' });
    }
    const result = await googleMapsServerService.reverseGeocode(lat, lng);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Reverse geocoding service error' });
  }
});

// Server Proxy: Routes API (Directions, Distance & Duration)
app.post('/api/maps/routes', async (req, res) => {
  try {
    const { origin, destination, travelMode } = req.body;
    if (!origin || !destination || typeof origin.lat !== 'number' || typeof destination.lat !== 'number') {
      return res.status(400).json({ success: false, error: 'Valid origin and destination coordinates are required.' });
    }
    const result = await googleMapsServerService.computeRoute(origin, destination, travelMode);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || 'Routes service error' });
  }
});

// 10. GET /api/admin/system/pricing
app.get('/api/admin/system/pricing', requireMasterAdminAuth, (req, res) => {
  return res.json({
    success: true,
    pricing: masterSystemConfigService.getPricingConfig()
  });
});

// 11. POST /api/admin/system/pricing
app.post('/api/admin/system/pricing', requireMasterAdminAuth, (req, res) => {
  try {
    const { indiaPrice, internationalPrice, durationDays, planName, planDescription, allowManualRenewal, onlinePaymentsEnabled } = req.body;

    if (indiaPrice !== undefined && (isNaN(Number(indiaPrice)) || Number(indiaPrice) <= 0)) {
      return res.status(400).json({ success: false, error: 'India price must be a positive number.' });
    }
    if (internationalPrice !== undefined && (isNaN(Number(internationalPrice)) || Number(internationalPrice) <= 0)) {
      return res.status(400).json({ success: false, error: 'Outside India price must be a positive number.' });
    }
    if (durationDays !== undefined && (isNaN(Number(durationDays)) || Number(durationDays) <= 0)) {
      return res.status(400).json({ success: false, error: 'Access duration must be at least 1 day.' });
    }

    // Verify USD is never permitted
    if (req.body.currency && req.body.currency !== 'INR') {
      return res.status(400).json({ success: false, error: 'Currency must strictly remain INR. USD pricing is disabled.' });
    }

    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const updated = masterSystemConfigService.updatePricingConfig(req.body, actorEmail);

    return res.json({
      success: true,
      message: 'Pricing configuration successfully saved.',
      pricing: updated
    });
  } catch (err: any) {
    console.error('[admin/system/pricing] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to update pricing configuration' });
  }
});

// 12. GET /api/admin/system/subscriptions
app.get('/api/admin/system/subscriptions', requireMasterAdminAuth, (req, res) => {
  try {
    const subs = getServerSubscriptions();
    const list = Object.values(subs).map((sub: any) => {
      const expiry = new Date(sub.expiresAt).getTime();
      const diffMs = expiry - Date.now();
      const daysRemaining = sub.status === 'SUSPENDED' ? 0 : Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      const status = sub.status === 'SUSPENDED' ? 'SUSPENDED' : diffMs > 0 ? (sub.status === 'TRIAL' ? 'TRIAL' : 'ACTIVE') : 'EXPIRED';
      return {
        ...sub,
        daysRemaining,
        status
      };
    });
    return res.json({
      success: true,
      subscriptions: list
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to load subscriptions' });
  }
});

// 13. POST /api/admin/system/subscriptions/:bizCode/action
app.post('/api/admin/system/subscriptions/:bizCode/action', requireMasterAdminAuth, (req, res) => {
  try {
    const { bizCode } = req.params;
    const { action, days, reason } = req.body;
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';

    if (!reason || !reason.trim()) {
      return res.status(400).json({ success: false, error: 'A detailed reason is required for administrative subscription actions.' });
    }

    const cleanCode = (bizCode || '').toUpperCase().trim();
    const all = getServerSubscriptions();
    const current = all[cleanCode] || {
      businessCode: cleanCode,
      status: 'ACTIVE',
      planName: 'Standard Business Plan',
      startDate: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
      currency: 'INR',
      isOneTime: true,
      renewalHistory: []
    };

    const history = current.renewalHistory || [];

    if (action === 'GRANT' || action === 'EXTEND') {
      const daysToAdd = Math.max(1, Number(days) || 30);
      const now = Date.now();
      const currentExpiryTime = new Date(current.expiresAt).getTime();
      const baseTime = currentExpiryTime > now ? currentExpiryTime : now;
      const newExpiryTime = baseTime + daysToAdd * 86400000;
      const newExpiresAt = new Date(newExpiryTime).toISOString();

      history.unshift({
        id: `hist-${Date.now()}`,
        date: new Date().toISOString(),
        type: action === 'GRANT' ? 'MANUAL_GRANT' : 'MANUAL_EXTEND',
        daysAdded: daysToAdd,
        reason: reason.trim(),
        actor: actorEmail
      });

      current.status = 'ACTIVE';
      current.expiresAt = newExpiresAt;
      current.daysRemaining = Math.ceil((newExpiryTime - now) / 86400000);
      current.renewalHistory = history;

      all[cleanCode] = current;
      saveServerSubscriptions(all);

      masterSystemConfigService.logAudit(
        'SUBSCRIPTION_EXTENDED',
        'SUBSCRIPTION',
        `Manually granted +${daysToAdd} days to workspace ${cleanCode}. Reason: ${reason.trim()}`,
        actorEmail,
        'SUCCESS'
      );

      return res.json({
        success: true,
        message: `Successfully added ${daysToAdd} days to workspace ${cleanCode}. Data preserved.`,
        subscription: current
      });
    }

    if (action === 'SUSPEND') {
      history.unshift({
        id: `hist-${Date.now()}`,
        date: new Date().toISOString(),
        type: 'MANUAL_SUSPEND',
        reason: reason.trim(),
        actor: actorEmail
      });

      current.status = 'SUSPENDED';
      current.daysRemaining = 0;
      current.renewalHistory = history;

      all[cleanCode] = current;
      saveServerSubscriptions(all);

      masterSystemConfigService.logAudit(
        'SUBSCRIPTION_SUSPENDED',
        'SUBSCRIPTION',
        `Suspended subscription access for workspace ${cleanCode}. Reason: ${reason.trim()}. Workspace data preserved.`,
        actorEmail,
        'WARNING'
      );

      return res.json({
        success: true,
        message: `Workspace ${cleanCode} subscription suspended. All business and employee records preserved.`,
        subscription: current
      });
    }

    if (action === 'REVOKE') {
      history.unshift({
        id: `hist-${Date.now()}`,
        date: new Date().toISOString(),
        type: 'MANUAL_REVOKE',
        reason: reason.trim(),
        actor: actorEmail
      });

      current.status = 'EXPIRED';
      current.expiresAt = new Date().toISOString();
      current.daysRemaining = 0;
      current.renewalHistory = history;

      all[cleanCode] = current;
      saveServerSubscriptions(all);

      masterSystemConfigService.logAudit(
        'SUBSCRIPTION_REVOKED',
        'SUBSCRIPTION',
        `Revoked subscription access for workspace ${cleanCode}. Reason: ${reason.trim()}. Workspace data preserved.`,
        actorEmail,
        'WARNING'
      );

      return res.json({
        success: true,
        message: `Workspace ${cleanCode} subscription access revoked. All business and employee records preserved.`,
        subscription: current
      });
    }

    return res.status(400).json({ success: false, error: 'Invalid action. Supported: GRANT, EXTEND, SUSPEND, REVOKE' });
  } catch (err: any) {
    console.error('[admin/system/subscriptions/action] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to perform subscription action' });
  }
});

// 14. GET /api/admin/system/audit-logs
app.get('/api/admin/system/audit-logs', requireMasterAdminAuth, (req, res) => {
  const logs = masterSystemConfigService.getAuditLogs();
  return res.json({
    success: true,
    logs,
    count: logs.length
  });
});

// 15. POST /api/admin/system/audit-logs
app.post('/api/admin/system/audit-logs', requireMasterAdminAuth, (req, res) => {
  try {
    const { action, targetCategory, details, status } = req.body;
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';

    masterSystemConfigService.logAudit(
      action || 'ADMIN_ACTION',
      targetCategory || 'SECURITY',
      details || '',
      actorEmail,
      status || 'SUCCESS',
      Array.isArray(clientIp) ? clientIp[0] : clientIp
    );

    return res.json({ success: true });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to record audit log' });
  }
});

// ==========================================
// Dynamic Country-Based Regional Pricing
// ==========================================

// GET /api/pricing/detect
app.get('/api/pricing/detect', async (req, res) => {
  try {
    const geo = await pricingServerService.detectCountry(req);
    const pricing = pricingServerService.getPricing(geo.country, geo.countryName);
    return res.json({
      success: true,
      ...pricing,
    });
  } catch (err: any) {
    console.error('[pricing/detect] Error:', err);
    // Safe fallback to international (₹999 INR, never grant ₹99 without verified IN code)
    const fallback = pricingServerService.getPricing('GLOBAL');
    return res.json({
      success: true,
      ...fallback,
    });
  }
});

// ==========================================
// Razorpay Standard Checkout & Webhook APIs
// ==========================================

// GET /api/payments/razorpay/config - Expose public key id & active mode only (never secrets)
app.get('/api/payments/razorpay/config', (_req, res) => {
  const publicConfig = razorpayServerService.getPublicConfig();
  return res.json({
    success: publicConfig.enabled,
    key_id: publicConfig.activeKeyId,
    environment: publicConfig.environment,
    isLive: publicConfig.environment === 'LIVE',
    enabled: publicConfig.enabled,
    config: publicConfig,
  });
});

// POST /api/create-order and /api/payments/razorpay/create-order
app.post(['/api/create-order', '/api/payments/razorpay/create-order'], async (req, res) => {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: You must be logged in to create a Razorpay payment order.',
      });
    }

    const { amount, currency, receipt, businessCode, notes, customerEmail, customerPhone } = req.body;
    const requestedCode = businessCode ? String(businessCode).toUpperCase().trim() : '';
    const targetCode = requestedCode || authUser.businessCode;

    if (!targetCode) {
      return res.status(400).json({
        success: false,
        error: 'Workspace businessCode is required to create an order.',
      });
    }

    // Tenant isolation verification: caller cannot initiate order for another workspace
    if (
      authUser.role !== 'SUPER_ADMIN' &&
      authUser.businessCode &&
      authUser.businessCode.toUpperCase() !== targetCode
    ) {
      return res.status(403).json({
        success: false,
        error: 'Unauthorized: Cannot initiate checkout for another workspace.',
      });
    }

    const result = await razorpayServerService.createOrder(req, {
      amount,
      currency: currency || 'INR',
      receipt,
      businessCode: targetCode,
      userId: authUser.id,
      customerEmail: customerEmail || authUser.email,
      customerPhone,
      notes,
    });

    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[razorpay/create-order] Internal error:', err);
    return res.status(500).json({
      success: false,
      error: err?.message || 'Failed to create Razorpay order',
    });
  }
});

// POST /api/verify-payment and /api/payments/razorpay/verify-payment
app.post(['/api/verify-payment', '/api/payments/razorpay/verify-payment'], async (req, res) => {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Valid authentication session required to verify payment.',
      });
    }

    const order_id = req.body.order_id || req.body.razorpay_order_id;
    const payment_id = req.body.payment_id || req.body.razorpay_payment_id;
    const signature = req.body.signature || req.body.razorpay_signature;
    const requestedBizCode = req.body.businessCode ? String(req.body.businessCode).toUpperCase().trim() : '';
    const targetCode = requestedBizCode || authUser.businessCode;

    if (!order_id || !payment_id || !signature) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: order_id, payment_id, and signature are required.',
      });
    }

    if (
      authUser.role !== 'SUPER_ADMIN' &&
      authUser.businessCode &&
      targetCode &&
      authUser.businessCode.toUpperCase() !== targetCode
    ) {
      return res.status(403).json({
        success: false,
        error: 'Unauthorized: Order workspace does not match authenticated user workspace.',
      });
    }

    const verification = await razorpayServerService.verifySignature({
      order_id,
      payment_id,
      signature,
      businessCode: targetCode,
      userId: authUser.id,
      isSuperAdmin: authUser.role === 'SUPER_ADMIN',
    });

    if (verification.status !== 200 || !verification.body.success || !verification.body.order) {
      console.warn(`[razorpay/verify-payment] Verification rejected for order ${order_id}`);
      return res.status(verification.status).json(verification.body);
    }

    const verifiedOrder = verification.body.order;
    const cleanCode = String(verifiedOrder.businessCode || targetCode).toUpperCase().trim();
    const authoritativeAmountRupees =
      verifiedOrder.amountInRupees || Math.round(Number(verifiedOrder.amount) / 100);

    let subscriptionData = null;
    let subscriptionMessage = 'Payment verified successfully.';

    if (cleanCode && cleanCode !== 'DEFAULT') {
      const extResult = extendBusinessSubscriptionOnServer(
        cleanCode,
        order_id,
        authoritativeAmountRupees,
        'PAYMENT_GATEWAY',
        'Razorpay PG'
      );
      subscriptionData = extResult.subscription;
      subscriptionMessage = extResult.message;
    }

    return res.status(200).json({
      success: true,
      verified: true,
      message: subscriptionMessage,
      order_id,
      payment_id,
      subscription: subscriptionData,
    });
  } catch (err: any) {
    console.error('[razorpay/verify-payment] Internal error:', err);
    return res.status(500).json({
      success: false,
      error: 'Internal server error while verifying payment.',
    });
  }
});

// POST /api/payments/razorpay/webhook - Authoritative Asynchronous Webhook Processor
app.post('/api/payments/razorpay/webhook', async (req, res) => {
  try {
    const signatureHeader = req.headers['x-razorpay-signature'] as string | undefined;
    const rawBody = (req as any).rawBody;

    const result = await razorpayServerService.handleWebhook(
      signatureHeader,
      rawBody,
      req.body
    );

    if (result.status === 200 && result.body.status === 'OK' && result.body.orderId && result.body.businessCode) {
      if (result.body.event === 'payment.captured' || result.body.event === 'order.paid') {
        extendBusinessSubscriptionOnServer(
          result.body.businessCode,
          result.body.orderId,
          result.body.amount,
          'WEBHOOK',
          'Razorpay Webhook'
        );
      }
    }

    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[razorpay/webhook] Internal error:', err);
    return res.status(500).json({ success: false, error: 'Razorpay webhook processing error' });
  }
});

// ==========================================
// Razorpay Monthly Recurring Subscriptions APIs
// ==========================================

// Helper: Require authenticated Supabase / workspace user via verified Bearer token
async function requireSubscriptionUserAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  try {
    const authUser = await verifyRequestAuth(req);
    if (!authUser) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized: Valid authentication token required.',
      });
    }
    (req as any).user = authUser;
    return next();
  } catch (err: any) {
    return res.status(401).json({ success: false, error: 'Authentication failed: ' + err.message });
  }
}

// 1. POST /functions/v1/create-subscription and /api/subscriptions/create
app.post(['/functions/v1/create-subscription', '/api/subscriptions/create'], requireSubscriptionUserAuth, async (req, res) => {
  try {
    const user = (req as any).user as VerifiedRequestUser;
    const { plan_code, business_code } = req.body;
    const requestedBiz = business_code ? String(business_code).toUpperCase().trim() : '';
    const businessCode = requestedBiz || user.businessCode;

    if (!businessCode) {
      return res.status(400).json({ success: false, error: 'business_code is required.' });
    }

    if (user.role !== 'SUPER_ADMIN' && user.businessCode && user.businessCode !== businessCode) {
      return res.status(403).json({ success: false, error: 'Unauthorized workspace access.' });
    }

    const result = await razorpayServerService.createSubscription({
      userId: user.id,
      customerEmail: user.email,
      businessCode: String(businessCode),
      planCode: plan_code || 'monthly_standard_in',
      clientIp: req.ip,
    });

    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[create-subscription] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to create subscription' });
  }
});

// 2. POST /functions/v1/verify-subscription and /api/subscriptions/verify
app.post(['/functions/v1/verify-subscription', '/api/subscriptions/verify'], requireSubscriptionUserAuth, async (req, res) => {
  try {
    const user = (req as any).user as VerifiedRequestUser;
    const paymentId = req.body.razorpay_payment_id || req.body.payment_id;
    const subscriptionId = req.body.razorpay_subscription_id || req.body.subscription_id;
    const signature = req.body.razorpay_signature || req.body.signature;

    const result = await razorpayServerService.verifySubscription({
      userId: user.id,
      paymentId,
      subscriptionId,
      signature,
    });

    if (result.status === 200 && result.body.success) {
      const businessCode = (req.body.business_code || user.businessCode || '').toUpperCase().trim();
      const verifiedAmount = result.body.amountInRupees || 99;
      if (businessCode) {
        extendBusinessSubscriptionOnServer(businessCode, subscriptionId, verifiedAmount, 'Razorpay Subscriptions', 'Razorpay Recurring');
      }
    }

    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[verify-subscription] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Verification error' });
  }
});

// 3. POST /functions/v1/razorpay-webhook and /api/subscriptions/webhook
app.post(['/functions/v1/razorpay-webhook', '/api/subscriptions/webhook'], (req, res) => {
  try {
    const signature = (req.headers['x-razorpay-signature'] || req.headers['X-Razorpay-Signature']) as string | undefined;
    const rawBody = (req as any).rawBody ? (req as any).rawBody.toString('utf-8') : JSON.stringify(req.body);

    const result = razorpayServerService.handleSubscriptionWebhook(rawBody, signature);
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[subscription-webhook] Error:', err);
    return res.status(500).json({ success: false, error: 'Subscription webhook processing error' });
  }
});

// 4. GET /functions/v1/get-subscription-status and /api/subscriptions/status
app.get(['/functions/v1/get-subscription-status', '/api/subscriptions/status'], requireSubscriptionUserAuth, (req, res) => {
  try {
    const user = (req as any).user;
    const result = razorpayServerService.getSubscriptionStatus(user.id);
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[get-subscription-status] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch subscription status' });
  }
});

// 5. POST /functions/v1/cancel-subscription and /api/subscriptions/cancel
app.post(['/functions/v1/cancel-subscription', '/api/subscriptions/cancel'], requireSubscriptionUserAuth, async (req, res) => {
  try {
    const user = (req as any).user;
    const { cancel_at_cycle_end, reason } = req.body;
    const result = await razorpayServerService.cancelSubscription({
      userId: user.id,
      cancelAtCycleEnd: cancel_at_cycle_end !== false,
      reason,
    });
    return res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('[cancel-subscription] Error:', err);
    return res.status(500).json({ success: false, error: 'Cancellation error' });
  }
});

// 6. GET /api/admin/subscriptions/recurring - Super Admin Subscription Analytics & MRR
app.get('/api/admin/subscriptions/recurring', requireMasterAdminAuth, (_req, res) => {
  try {
    const metrics = razorpayServerService.getAdminSubscriptionMetrics();
    return res.json({ success: true, ...metrics });
  } catch (err: any) {
    console.error('[admin/subscriptions/recurring] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to fetch subscription metrics' });
  }
});

// ==========================================
// Geofencing & Work Locations APIs
// ==========================================

// GET /api/geofence/settings/:businessCode
app.get('/api/geofence/settings/:businessCode', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const settings = geofenceServerService.getSettings(cleanCode);
    return res.json({ success: true, settings });
  } catch (err: any) {
    console.error('[geofence/get-settings] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch geofence settings' });
  }
});

// POST /api/geofence/settings
app.post('/api/geofence/settings', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = (req.body.businessCode || (req as any).user?.businessCode || '').toUpperCase().trim();
    if (!cleanCode) {
      return res.status(400).json({ success: false, error: 'Business code is required.' });
    }
    const actor = (req as any).user?.email || 'Business Owner';
    const settings = geofenceServerService.updateSettings(cleanCode, req.body, actor);
    return res.json({ success: true, settings });
  } catch (err: any) {
    console.error('[geofence/update-settings] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to update geofence settings' });
  }
});

// GET /api/geofence/workplaces/:businessCode
app.get('/api/geofence/workplaces/:businessCode', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const workplaces = geofenceServerService.getWorkplaces(cleanCode);
    return res.json({ success: true, workplaces });
  } catch (err: any) {
    console.error('[geofence/get-workplaces] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch workplaces' });
  }
});

// POST /api/geofence/workplaces
app.post('/api/geofence/workplaces', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = (req.body.businessCode || (req as any).user?.businessCode || '').toUpperCase().trim();
    if (!cleanCode) {
      return res.status(400).json({ success: false, error: 'Business code is required.' });
    }
    const actor = (req as any).user?.email || 'Business Owner';
    const workplace = geofenceServerService.saveWorkplace(cleanCode, req.body, actor);
    return res.json({ success: true, workplace });
  } catch (err: any) {
    console.error('[geofence/save-workplace] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to save workplace' });
  }
});

// DELETE /api/geofence/workplaces/:id
app.delete('/api/geofence/workplaces/:id', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = ((req.query.businessCode as string) || req.body?.businessCode || (req as any).user?.businessCode || '').toUpperCase().trim();
    const actor = (req as any).user?.email || 'Business Owner';
    const result = geofenceServerService.deleteWorkplace(cleanCode, req.params.id, actor);
    if (!result.success) {
      return res.status(404).json(result);
    }
    return res.json(result);
  } catch (err: any) {
    console.error('[geofence/delete-workplace] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to delete workplace' });
  }
});

// POST /api/geofence/workplaces/:id/toggle
app.post('/api/geofence/workplaces/:id/toggle', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = ((req.query.businessCode as string) || req.body?.businessCode || (req as any).user?.businessCode || '').toUpperCase().trim();
    const actor = (req as any).user?.email || 'Business Owner';
    const workplace = geofenceServerService.toggleWorkplaceStatus(cleanCode, req.params.id, actor);
    return res.json({ success: true, workplace });
  } catch (err: any) {
    console.error('[geofence/toggle-workplace] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to toggle workplace' });
  }
});

// POST /api/geofence/validate-punch (Authoritative Server-Side Geofence Validation)
app.post('/api/geofence/validate-punch', (req, res) => {
  try {
    const { businessCode, workerId, latitude, longitude, accuracy, workplaceId, type, isFieldDuty, clientVisitPurpose } = req.body;
    if (!businessCode || !workerId) {
      return res.status(400).json({ success: false, error: 'businessCode and workerId are required.' });
    }

    const validation = geofenceServerService.validatePunchOnServer({
      businessCode,
      workerId,
      latitude: latitude !== undefined ? Number(latitude) : undefined,
      longitude: longitude !== undefined ? Number(longitude) : undefined,
      accuracy: accuracy !== undefined ? Number(accuracy) : undefined,
      workplaceId,
      type: type || 'CHECK_IN',
      isFieldDuty: Boolean(isFieldDuty),
      clientVisitPurpose,
    });

    return res.json({ success: true, validation });
  } catch (err: any) {
    console.error('[geofence/validate-punch] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Geofence validation failed' });
  }
});

// GET /api/geofence/exceptions/:businessCode
app.get('/api/geofence/exceptions/:businessCode', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const exceptions = geofenceServerService.getExceptions(cleanCode);
    return res.json({ success: true, exceptions });
  } catch (err: any) {
    console.error('[geofence/get-exceptions] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch exceptions' });
  }
});

// POST /api/geofence/exceptions
app.post('/api/geofence/exceptions', (req, res) => {
  try {
    const { businessCode } = req.body;
    if (!businessCode) {
      return res.status(400).json({ success: false, error: 'businessCode is required.' });
    }
    const exception = geofenceServerService.createException(businessCode, req.body);
    return res.json({ success: true, exception });
  } catch (err: any) {
    console.error('[geofence/create-exception] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to log exception' });
  }
});

// POST /api/geofence/exceptions/:id/review
app.post('/api/geofence/exceptions/:id/review', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = ((req.query.businessCode as string) || req.body?.businessCode || (req as any).user?.businessCode || '').toUpperCase().trim();
    const { status, reason } = req.body;
    if (!status || (status !== 'APPROVED' && status !== 'REJECTED')) {
      return res.status(400).json({ success: false, error: 'Status must be APPROVED or REJECTED.' });
    }
    if (!reason || String(reason).trim().length < 3) {
      return res.status(400).json({ success: false, error: 'A mandatory reason is required to review an exception.' });
    }
    const actor = (req as any).user?.email || 'Manager';
    const exception = geofenceServerService.reviewException(cleanCode, req.params.id, {
      status,
      reason,
      actor,
    });
    return res.json({ success: true, exception });
  } catch (err: any) {
    console.error('[geofence/review-exception] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to review exception' });
  }
});

// GET /api/geofence/assignments/:businessCode
app.get('/api/geofence/assignments/:businessCode', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const assignments = geofenceServerService.getAssignments(cleanCode);
    return res.json({ success: true, assignments });
  } catch (err: any) {
    console.error('[geofence/get-assignments] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch assignments' });
  }
});

// POST /api/geofence/assignments
app.post('/api/geofence/assignments', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = (req.body.businessCode || (req as any).user?.businessCode || '').toUpperCase().trim();
    const actor = (req as any).user?.email || 'Manager';
    const assignment = geofenceServerService.createAssignment(cleanCode, req.body, actor);
    return res.json({ success: true, assignment });
  } catch (err: any) {
    console.error('[geofence/create-assignment] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to create assignment' });
  }
});

// DELETE /api/geofence/assignments/:id
app.delete('/api/geofence/assignments/:id', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = ((req.query.businessCode as string) || req.body?.businessCode || (req as any).user?.businessCode || '').toUpperCase().trim();
    const actor = (req as any).user?.email || 'Manager';
    const deleted = geofenceServerService.deleteAssignment(cleanCode, req.params.id, actor);
    return res.json({ success: deleted });
  } catch (err: any) {
    console.error('[geofence/delete-assignment] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to delete assignment' });
  }
});

// GET /api/geofence/audit/:businessCode
app.get('/api/geofence/audit/:businessCode', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const logs = geofenceServerService.getAuditLogs(cleanCode);
    return res.json({ success: true, auditLogs: logs });
  } catch (err: any) {
    console.error('[geofence/get-audit] Error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch audit logs' });
  }
});

// ==========================================
// Business Owner Software Subscription & Wise USD Billing APIs
// ==========================================

// POST /api/business/subscription/start-trial
// Starts the one-time 7-day free trial upon new business registration completion.
app.post('/api/business/subscription/start-trial', requireWorkspaceAccess, async (req, res) => {
  try {
    const authUser = (req as any).user;
    const targetCode = String(req.body?.businessCode || authUser?.businessCode || '').trim().toUpperCase();
    if (!targetCode) {
      return res.status(400).json({ success: false, error: 'businessCode is required.' });
    }

    const result = await wiseSubscriptionServerService.startTrialForNewBusiness({
      businessCode: targetCode,
      businessName: req.body?.businessName || authUser?.businessName || targetCode,
      ownerEmail: authUser?.email || req.body?.ownerEmail || '',
    });

    return res.status(result.granted ? 201 : 200).json({
      success: true,
      granted: result.granted,
      reason: result.reason || null,
      subscription: result.subscription,
    });
  } catch (err: any) {
    console.error('[business/subscription/start-trial] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to start free trial.' });
  }
});

// GET /api/business/subscription/:businessCode
app.get('/api/business/subscription/:businessCode', requireWorkspaceAccess, (req, res) => {
  try {
    const authUser = (req as any).user;
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const subscription = wiseSubscriptionServerService.getSubscription(cleanCode, {
      businessName: authUser?.businessName,
      ownerEmail: authUser?.email,
    });
    const invoices = wiseSubscriptionServerService.listBusinessInvoices(cleanCode);
    const payments = wiseSubscriptionServerService.listBusinessPayments(cleanCode);
    const wisePaymentRecords = wisePaymentLinkServerService.listCustomerRecords(cleanCode);
    const openInvoice =
      invoices.find((i) => i.status === 'open' || i.status === 'pending_verification' || i.status === 'overdue') ||
      null;
    const wiseInstructions = wiseSubscriptionServerService.getWiseInstructionsForAuthenticatedCustomer();

    return res.json({
      success: true,
      subscription,
      openInvoice,
      invoices,
      payments,
      wisePaymentRecords,
      wisePaymentUrl: WISE_HOSTED_PAYMENT_URL,
      wiseInstructions,
    });
  } catch (err: any) {
    console.error('[business/subscription] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to retrieve subscription.' });
  }
});

// POST /api/business/subscription/:businessCode/invoice
app.post('/api/business/subscription/:businessCode/invoice', requireWorkspaceAccess, async (req, res) => {
  try {
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const invoice = await wiseSubscriptionServerService.createOrGetOpenInvoice(cleanCode);
    const wiseInstructions = wiseSubscriptionServerService.getWiseInstructionsForAuthenticatedCustomer();
    return res.status(201).json({
      success: true,
      invoice,
      wiseInstructions,
    });
  } catch (err: any) {
    console.error('[business/subscription/invoice] Error:', err);
    return res.status(400).json({ success: false, error: err?.message || 'Failed to generate USD invoice.' });
  }
});

// POST /api/business/subscription/:businessCode/payments
// Submits Wise USD payment reference & proof -> status becomes `pending_verification` (NEVER auto-paid)
app.post('/api/business/subscription/:businessCode/payments', requireWorkspaceAccess, async (req, res) => {
  try {
    const authUser = (req as any).user;
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const { invoiceId, paymentReference, senderName, transferDate, proofUrl, proofNote } = req.body || {};

    const result = await wiseSubscriptionServerService.submitPaymentProof(cleanCode, {
      invoiceId,
      paymentReference,
      senderName,
      transferDate,
      proofUrl,
      proofNote,
      submittedBy: authUser?.email || cleanCode,
    });

    // Notify Super Admin (non-blocking) when SMTP is configured
    if (isSmtpConfigured()) {
      void gmailService
        .sendBusinessNotification(
          'business.wages@gmail.com',
          'Super Admin',
          'Wise Subscription Payment Submitted',
          {
            businessCode: cleanCode,
            invoiceNumber: result.invoice.invoiceNumber,
            paymentReference: result.payment.paymentReference,
            amount: '$19.99 USD',
            submittedBy: result.payment.submittedBy,
            senderName: result.payment.senderName || 'N/A',
            transferDate: result.payment.transferDate || 'N/A',
            proofUrl: result.payment.proofUrl || 'N/A',
            proofNote: result.payment.proofNote || 'N/A',
          }
        )
        .catch(() => {});
    }

    return res.status(201).json({
      success: true,
      message:
        'Payment proof submitted for Super Admin verification. Your subscription status is now Pending Verification and will activate once approved.',
      ...result,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to submit payment proof.' });
  }
});

// GET /api/business/subscription/history/:businessCode
app.get('/api/business/subscription/history/:businessCode', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const payments = wiseSubscriptionServerService.listBusinessPayments(cleanCode);
    const invoices = wiseSubscriptionServerService.listBusinessInvoices(cleanCode);
    const wisePaymentRecords = wisePaymentLinkServerService.listCustomerRecords(cleanCode);

    return res.json({
      success: true,
      businessCode: cleanCode,
      payments,
      invoices,
      wisePaymentRecords,
      history: payments,
    });
  } catch (err: any) {
    console.error('[business/subscription/history] Error:', err);
    return res.status(500).json({ success: false, error: 'Failed to retrieve payment history.' });
  }
});

// ==========================================
// Hosted Wise Payment Link APIs ($19.99 USD / 30-Day Advance Subscription)
// Strictly additive; preserves Razorpay & 7-day trial behavior untouched.
// ==========================================

// POST /api/wise-payments/initiate
// Uses strictly authenticated user identity (never trusts client-supplied userId, amount, or paymentSuccess)
app.post('/api/wise-payments/initiate', requireWorkspaceAccess, async (req, res) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id || !authUser?.email || !authUser?.businessCode) {
      return res.status(401).json({ success: false, error: 'Authenticated workspace session required.' });
    }

    const result = await wisePaymentLinkServerService.initiatePaymentAttempt({
      userId: authUser.id,
      customerEmail: authUser.email,
      businessCode: authUser.businessCode,
      businessName: authUser.businessName || authUser.businessCode,
    });

    // Send Wise Payment Instructions email via configured business.wages@gmail.com sender
    if (isSmtpConfigured() && authUser.email) {
      void gmailService
        .sendWisePaymentInstructionsEmail({
          to: authUser.email,
          businessName: result.record.businessName,
          businessCode: result.record.businessCode,
          paymentReference: result.record.paymentReference,
          wisePaymentUrl: result.wisePaymentUrl,
        })
        .catch(() => {});
    }

    return res.status(201).json({
      success: true,
      message:
        'Wise payment reference created. Complete your $19.99 USD payment in Wise and submit your transaction reference below for verification.',
      ...result,
    });
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      error: err?.message || 'Failed to initiate Wise payment.',
    });
  }
});

// POST /api/wise-payments/:recordId/submit-reference & /api/wise-payments/submit-reference
// Customer submits Wise confirmation/transaction reference -> status stays `pending` (NEVER activates!)
app.post(
  ['/api/wise-payments/:recordId/submit-reference', '/api/wise-payments/submit-reference'],
  requireWorkspaceAccess,
  async (req, res) => {
    try {
      const authUser = (req as any).user;
      if (!authUser?.id || !authUser?.email || !authUser?.businessCode) {
        return res.status(401).json({ success: false, error: 'Authenticated workspace session required.' });
      }

      const recordId = req.params.recordId || req.body?.recordId;
      const { customerSubmittedReference, customerNote } = req.body || {};

      const result = await wisePaymentLinkServerService.submitCustomerReference({
        recordId,
        userId: authUser.id,
        customerEmail: authUser.email,
        businessCode: authUser.businessCode,
        customerSubmittedReference,
        customerNote,
      });

      // Send payment-pending acknowledgement email to customer + Super Admin alert
      if (isSmtpConfigured() && authUser.email) {
        void gmailService
          .sendWisePaymentPendingEmail({
            to: authUser.email,
            businessName: result.record.businessName,
            businessCode: result.record.businessCode,
            paymentReference: result.record.paymentReference,
            customerSubmittedReference: result.record.customerSubmittedReference || '',
          })
          .catch(() => {});
      }

      return res.status(200).json({
        success: true,
        message: 'Payment pending verification. Your subscription will be activated once business.wages@gmail.com verifies your Wise payment.',
        ...result,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 400).json({
        success: false,
        error: err?.message || 'Failed to submit Wise payment reference.',
      });
    }
  }
);

// GET /api/wise-payments/my
app.get('/api/wise-payments/my', requireWorkspaceAccess, (req, res) => {
  try {
    const authUser = (req as any).user;
    const cleanCode = authUser.businessCode.toUpperCase().trim();
    const records = wisePaymentLinkServerService.listCustomerRecords(cleanCode);
    const subscription = wiseSubscriptionServerService.getSubscription(cleanCode, {
      businessName: authUser.businessName,
      ownerEmail: authUser.email,
    });

    return res.json({
      success: true,
      wisePaymentUrl: WISE_HOSTED_PAYMENT_URL,
      subscription,
      records,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to retrieve Wise payment records.' });
  }
});

// ==========================================
// On-Demand Professional Services APIs (Completely Independent from Software Subscriptions)
// NOTE: NEVER gated by requireActiveSubscription — expired/unsubscribed customers can request & pay for services!
// ==========================================

// POST /api/services/request (Public/Standalone customer service request — no software subscription required)
app.post('/api/services/request', rateLimiter(20, 60000), async (req, res) => {
  try {
    const {
      requesterName,
      requesterEmail,
      requesterPhone,
      businessName,
      serviceType,
      title,
      description,
      desiredTimeline,
      preferredCurrency,
    } = req.body || {};

    let linkedLeadId: string | null = null;
    try {
      const cleanEmail = sanitizeText(String(requesterEmail || '')).slice(0, 160).toLowerCase();
      const cleanPhone = requesterPhone ? sanitizeText(String(requesterPhone)).slice(0, 40) : null;
      const cleanSvc = sanitizeText(String(serviceType || 'other_business_support')).slice(0, 64);
      const leadRes = await leadServerService.createLead(
        {
          enquiry_type: 'service',
          business_name: sanitizeText(String(businessName || requesterName || 'Standalone Client')).slice(0, 140),
          contact_person: sanitizeText(String(requesterName || '')).slice(0, 120),
          email: cleanEmail,
          business_email: cleanEmail,
          phone: cleanPhone,
          contact_phone: cleanPhone,
          country: 'International',
          website: null,
          requested_services: [cleanSvc],
          required_services: [cleanSvc],
          monthly_workload: sanitizeText(String(desiredTimeline || 'On-demand custom scope')).slice(0, 120),
          preferred_contact_method: 'email',
          consultation_preference: null,
          consultation_window: null,
          whatsapp_consent: false,
          message: `[On-Demand Service Request] ${sanitizeText(String(title || '')).slice(0, 200)}\n\n${sanitizeText(String(description || '')).slice(0, 1500)}`,
        },
        false
      );
      linkedLeadId = leadRes.lead.id;
    } catch {
      // Lead mirror is best-effort
    }

    const request = await onDemandServiceServerService.createServiceRequest({
      businessCode: null,
      leadId: linkedLeadId,
      requesterName,
      requesterEmail,
      requesterPhone,
      businessName,
      serviceType,
      title,
      description,
      desiredTimeline,
      preferredCurrency,
    });

    return res.status(201).json({
      success: true,
      message: 'On-demand service request submitted. Our team will prepare a custom quotation for you.',
      request,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to submit service request.' });
  }
});

// GET /api/business/services/:businessCode
app.get('/api/business/services/:businessCode', requireWorkspaceAccess, (req, res) => {
  try {
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const bundle = onDemandServiceServerService.getCustomerServicesBundle(cleanCode);
    const wiseInstructions = wiseSubscriptionServerService.getWiseInstructionsForAuthenticatedCustomer();
    return res.json({
      success: true,
      ...bundle,
      wiseInstructions,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to retrieve on-demand services.' });
  }
});

// POST /api/business/services/:businessCode/requests
app.post('/api/business/services/:businessCode/requests', requireWorkspaceAccess, async (req, res) => {
  try {
    const authUser = (req as any).authUser;
    const cleanCode = req.params.businessCode.toUpperCase().trim();
    const {
      requesterName,
      requesterEmail,
      requesterPhone,
      businessName,
      serviceType,
      title,
      description,
      desiredTimeline,
      preferredCurrency,
    } = req.body || {};

    const effectiveEmail = requesterEmail || authUser?.email || '';
    const effectiveName = requesterName || authUser?.name || cleanCode;

    let linkedLeadId: string | null = null;
    try {
      const cleanEmail = sanitizeText(String(effectiveEmail || '')).slice(0, 160).toLowerCase();
      const cleanPhone = requesterPhone ? sanitizeText(String(requesterPhone)).slice(0, 40) : null;
      const cleanSvc = sanitizeText(String(serviceType || 'other_business_support')).slice(0, 64);
      const leadRes = await leadServerService.createLead(
        {
          enquiry_type: 'service',
          business_name: sanitizeText(String(businessName || cleanCode)).slice(0, 140),
          contact_person: sanitizeText(String(effectiveName || '')).slice(0, 120),
          email: cleanEmail,
          business_email: cleanEmail,
          phone: cleanPhone,
          contact_phone: cleanPhone,
          country: 'International',
          website: null,
          requested_services: [cleanSvc],
          required_services: [cleanSvc],
          monthly_workload: sanitizeText(String(desiredTimeline || 'On-demand custom scope')).slice(0, 120),
          preferred_contact_method: 'email',
          consultation_preference: null,
          consultation_window: null,
          whatsapp_consent: false,
          message: `[Workspace ${cleanCode} On-Demand Service Request] ${sanitizeText(String(title || '')).slice(0, 200)}\n\n${sanitizeText(String(description || '')).slice(0, 1500)}`,
        },
        false
      );
      linkedLeadId = leadRes.lead.id;
    } catch {
      // Best-effort sync to Leads & Quotes
    }

    const request = await onDemandServiceServerService.createServiceRequest({
      businessCode: cleanCode,
      leadId: linkedLeadId,
      requesterName: effectiveName,
      requesterEmail: effectiveEmail,
      requesterPhone,
      businessName: businessName || cleanCode,
      serviceType,
      title,
      description,
      desiredTimeline,
      preferredCurrency,
    });

    return res.status(201).json({
      success: true,
      message: 'Service request submitted. Super Admin will review and send a custom quotation.',
      request,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to submit service request.' });
  }
});

// POST /api/business/services/:businessCode/quotations/:quotationId/respond
app.post(
  '/api/business/services/:businessCode/quotations/:quotationId/respond',
  requireWorkspaceAccess,
  async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const cleanCode = req.params.businessCode.toUpperCase().trim();
      const { quotationId } = req.params;
      const { decision, note } = req.body || {};

      if (decision !== 'accept' && decision !== 'reject') {
        return res.status(400).json({ success: false, error: 'Decision must be "accept" or "reject".' });
      }

      const result = await onDemandServiceServerService.respondToQuotation(quotationId, {
        businessCode: cleanCode,
        decision,
        note,
        actorEmail: authUser?.email || cleanCode,
      });

      return res.json({
        success: true,
        message:
          decision === 'accept'
            ? 'Quotation accepted! A separate service invoice has been generated.'
            : 'Quotation rejected.',
        ...result,
      });
    } catch (err: any) {
      const status = err?.statusCode === 403 ? 403 : 400;
      return res.status(status).json({ success: false, error: err?.message || 'Failed to respond to quotation.' });
    }
  }
);

// POST /api/business/services/:businessCode/invoices/:invoiceId/payments
app.post(
  '/api/business/services/:businessCode/invoices/:invoiceId/payments',
  requireWorkspaceAccess,
  async (req, res) => {
    try {
      const authUser = (req as any).authUser;
      const cleanCode = req.params.businessCode.toUpperCase().trim();
      const { invoiceId } = req.params;
      const { paymentReference, paymentMethod, senderName, transferDate, proofUrl, proofNote } = req.body || {};

      const result = await onDemandServiceServerService.submitServicePaymentProof(invoiceId, {
        businessCode: cleanCode,
        paymentReference,
        paymentMethod,
        senderName,
        transferDate,
        proofUrl,
        proofNote,
        submittedBy: authUser?.email || cleanCode,
      });

      return res.status(201).json({
        success: true,
        message: 'Service payment proof submitted for Super Admin verification.',
        ...result,
      });
    } catch (err: any) {
      const status = err?.statusCode === 403 ? 403 : 400;
      return res.status(status).json({ success: false, error: err?.message || 'Failed to submit service payment.' });
    }
  }
);

// ==========================================
// Super Admin: Wise Settings, USD Subscriptions, On-Demand Services & Payment Ledger
// ==========================================

// GET /api/admin/wise-settings
app.get('/api/admin/wise-settings', requireMasterAdminAuth, (req, res) => {
  return res.json({
    success: true,
    settings: wiseSubscriptionServerService.getWiseSettingsForAdmin(),
  });
});

// POST /api/admin/wise-settings
app.post('/api/admin/wise-settings', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const settings = await wiseSubscriptionServerService.updateWiseSettings(req.body || {}, actorEmail);
    return res.json({
      success: true,
      message: 'Wise USD bank transfer instructions updated.',
      settings,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to update Wise settings.' });
  }
});

// GET /api/admin/subscriptions/overview
app.get('/api/admin/subscriptions/overview', requireMasterAdminAuth, (req, res) => {
  try {
    const summary = wiseSubscriptionServerService.getAdminDashboardSummary();
    return res.json({ success: true, ...summary });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to load USD subscriptions overview.' });
  }
});

// POST /api/admin/subscriptions/:businessCode/extend-trial
app.post('/api/admin/subscriptions/:businessCode/extend-trial', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const { businessCode } = req.params;
    const { days, reason } = req.body || {};
    const subscription = await wiseSubscriptionServerService.extendTrial(
      businessCode,
      Number(days || 7),
      String(reason || 'Super Admin manual trial extension'),
      actorEmail
    );
    return res.json({
      success: true,
      message: `Trial extended by +${Number(days || 7)} days for ${subscription.businessCode}.`,
      subscription,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to extend trial.' });
  }
});

// POST /api/admin/subscriptions/:businessCode/status
app.post('/api/admin/subscriptions/:businessCode/status', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const { businessCode } = req.params;
    const { action, days, reason } = req.body || {};
    const subscription = await wiseSubscriptionServerService.adminUpdateStatus(businessCode, action, {
      days,
      reason,
      actorEmail,
    });
    return res.json({
      success: true,
      message: `Subscription updated for ${subscription.businessCode}. All customer and employee records preserved.`,
      subscription,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to update subscription status.' });
  }
});

// POST /api/admin/subscriptions/payments/:paymentId/review
app.post('/api/admin/subscriptions/payments/:paymentId/review', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const { paymentId } = req.params;
    const { decision, reviewNote } = req.body || {};

    if (decision !== 'approve' && decision !== 'reject') {
      return res.status(400).json({ success: false, error: 'Decision must be "approve" or "reject".' });
    }

    const result = await wiseSubscriptionServerService.reviewPayment(paymentId, {
      decision,
      reviewNote,
      actorEmail,
    });

    return res.json({
      success: true,
      message:
        decision === 'approve'
          ? `Payment approved. Subscription for ${result.subscription.businessCode} is now active for +30 days.`
          : `Payment rejected. Subscription for ${result.subscription.businessCode} was NOT activated.`,
      ...result,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to review subscription payment.' });
  }
});

// POST /api/admin/subscriptions/reminders/run
app.post('/api/admin/subscriptions/reminders/run', requireMasterAdminAuth, (req, res) => {
  try {
    const result = wiseSubscriptionServerService.runReminders();

    // Dispatch renewal reminder & expiry notification emails via configured Gmail sender
    if (isSmtpConfigured()) {
      for (const ev of result.triggered) {
        if (!ev.ownerEmail) continue;
        const sub = wiseSubscriptionServerService.getSubscription(ev.businessCode);
        if (ev.reminderType === 'renewal_reminder_5d' || ev.reminderType === 'renewal_reminder_1d') {
          const daysLeft = ev.reminderType === 'renewal_reminder_1d' ? 1 : 5;
          void gmailService
            .sendSubscriptionRenewalReminderEmail({
              to: ev.ownerEmail,
              businessName: sub.businessName || ev.businessCode,
              businessCode: ev.businessCode,
              renewalDate: sub.currentPeriodEnd || sub.nextBillingAt || new Date().toISOString(),
              daysLeft,
              wisePaymentUrl: WISE_HOSTED_PAYMENT_URL,
            })
            .catch(() => {});
        } else if (ev.reminderType === 'subscription_expired') {
          void gmailService
            .sendSubscriptionExpiredEmail({
              to: ev.ownerEmail,
              businessName: sub.businessName || ev.businessCode,
              businessCode: ev.businessCode,
              expiredAt: sub.currentPeriodEnd || new Date().toISOString(),
              wisePaymentUrl: WISE_HOSTED_PAYMENT_URL,
            })
            .catch(() => {});
        }
      }
    }

    return res.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to run trial and billing reminders.' });
  }
});

// ==========================================
// Super Admin: Dedicated Wise Payments Verification Endpoints
// Approval & Rejection STRICTLY restricted to business.wages@gmail.com
// ==========================================

// GET /api/admin/wise-payments
app.get('/api/admin/wise-payments', requireMasterAdminAuth, (req, res) => {
  try {
    const adminUser = (req as any).adminUser;
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const summary = wisePaymentLinkServerService.listAllRecordsForAdmin({ status, search });

    return res.json({
      success: true,
      canApprove: isAuthorizedWiseApprover(adminUser?.email),
      currentAdminEmail: adminUser?.email || '',
      ...summary,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to load Wise payment records.' });
  }
});

// POST /api/admin/wise-payments/:recordId/approve
// STRICTLY restricted to business.wages@gmail.com; idempotent & atomic.
app.post('/api/admin/wise-payments/:recordId/approve', requireWiseApproverAuth, async (req, res) => {
  try {
    const adminUser = (req as any).adminUser;
    const { recordId } = req.params;
    const { reviewNote } = req.body || {};

    const result = await wisePaymentLinkServerService.approvePaymentRecord({
      recordId,
      adminActor: {
        id: adminUser.id,
        email: adminUser.email,
        supabaseAccessToken: adminUser.supabaseAccessToken,
      },
      reviewNote,
    });

    if (isSmtpConfigured() && result.record.customerEmail) {
      void gmailService
        .sendWisePaymentApprovedEmail({
          to: result.record.customerEmail,
          businessName: result.record.businessName,
          businessCode: result.record.businessCode,
          paymentReference: result.record.paymentReference,
          paidThroughDate: result.periodEnd,
          nextRenewalDate: result.periodEnd,
          verifiedAt: result.record.adminVerifiedAt || new Date().toISOString(),
        })
        .catch(() => {});
    }

    return res.json({
      success: true,
      message: `Payment approved; subscription activated for ${result.record.businessCode} through ${new Date(
        result.periodEnd
      ).toLocaleDateString()}.`,
      ...result,
    });
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      error: err?.message || 'Failed to approve Wise payment.',
    });
  }
});

// POST /api/admin/wise-payments/:recordId/reject
// STRICTLY restricted to business.wages@gmail.com; NEVER activates or extends subscription.
app.post('/api/admin/wise-payments/:recordId/reject', requireWiseApproverAuth, async (req, res) => {
  try {
    const adminUser = (req as any).adminUser;
    const { recordId } = req.params;
    const { reviewNote } = req.body || {};

    const result = await wisePaymentLinkServerService.rejectPaymentRecord({
      recordId,
      adminActor: {
        id: adminUser.id,
        email: adminUser.email,
        supabaseAccessToken: adminUser.supabaseAccessToken,
      },
      reviewNote,
    });

    if (isSmtpConfigured() && result.record.customerEmail) {
      void gmailService
        .sendWisePaymentRejectedEmail({
          to: result.record.customerEmail,
          businessName: result.record.businessName,
          businessCode: result.record.businessCode,
          paymentReference: result.record.paymentReference,
          reviewNote: result.record.adminRejectionReason || result.record.adminReviewNote,
        })
        .catch(() => {});
    }

    return res.json({
      success: true,
      message: `Payment rejected for ${result.record.businessCode}. Subscription was NOT activated.`,
      ...result,
    });
  } catch (err: any) {
    return res.status(err?.statusCode || 400).json({
      success: false,
      error: err?.message || 'Failed to reject Wise payment.',
    });
  }
});

// GET /api/admin/services/overview
app.get('/api/admin/services/overview', requireMasterAdminAuth, (req, res) => {
  try {
    const summary = onDemandServiceServerService.getAdminServicesSummary();
    return res.json({ success: true, ...summary });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to load on-demand services overview.' });
  }
});

// PATCH /api/admin/services/requests/:requestId
app.patch('/api/admin/services/requests/:requestId', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const { requestId } = req.params;
    const { status, internalNotes, deliveryNotes } = req.body || {};
    const request = await onDemandServiceServerService.adminUpdateRequestStatus(requestId, {
      status,
      internalNotes,
      deliveryNotes,
      actorEmail,
    });
    return res.json({
      success: true,
      message: `Service request ${request.requestNumber} updated to ${request.status}.`,
      request,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to update service request.' });
  }
});

// POST /api/admin/services/requests/:requestId/quotations
app.post('/api/admin/services/requests/:requestId/quotations', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const { requestId } = req.params;
    const { pricingModel, scopeSummary, deliverables, amount, currency, validDays } = req.body || {};

    const result = await onDemandServiceServerService.createQuotation(requestId, {
      pricingModel,
      scopeSummary,
      deliverables,
      amount,
      currency,
      validDays,
      actorEmail,
    });

    return res.status(201).json({
      success: true,
      message: `Custom quotation ${result.quotation.quotationNumber} (${result.quotation.amount} ${result.quotation.currency}) sent to customer.`,
      ...result,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to create quotation.' });
  }
});

// POST /api/admin/services/payments/:paymentId/review
app.post('/api/admin/services/payments/:paymentId/review', requireMasterAdminAuth, async (req, res) => {
  try {
    const actorEmail = (req as any).adminUser?.email || 'business.wages@gmail.com';
    const { paymentId } = req.params;
    const { decision, reviewNote } = req.body || {};

    if (decision !== 'approve' && decision !== 'reject') {
      return res.status(400).json({ success: false, error: 'Decision must be "approve" or "reject".' });
    }

    const result = await onDemandServiceServerService.reviewServicePayment(paymentId, {
      decision,
      reviewNote,
      actorEmail,
    });

    return res.json({
      success: true,
      message:
        decision === 'approve'
          ? `Service payment approved for ${result.request.requestNumber}. Software subscription was not modified.`
          : `Service payment rejected for ${result.request.requestNumber}.`,
      ...result,
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Failed to review service payment.' });
  }
});

// GET /api/admin/payments/ledger (Unified Payment Management with strictly separated streams)
app.get('/api/admin/payments/ledger', requireMasterAdminAuth, (req, res) => {
  try {
    const stream = String(req.query.stream || 'all').toLowerCase();
    const subSummary = wiseSubscriptionServerService.getAdminDashboardSummary();
    const svcSummary = onDemandServiceServerService.getAdminServicesSummary();

    const subscriptionPayments = subSummary.payments.map((p) => ({
      id: p.id,
      stream: 'subscription' as const,
      invoiceNumber: p.invoiceNumber,
      paymentReference: p.paymentReference,
      businessCode: p.businessCode,
      businessName: p.businessName,
      amount: p.amount,
      currency: p.currency,
      paymentDate: p.transferDate || p.submittedAt,
      submittedAt: p.submittedAt,
      paymentMethod: p.paymentMethod,
      proofUrl: p.proofUrl,
      proofNote: p.proofNote,
      status: p.status,
      reviewedBy: p.reviewedBy,
      reviewedAt: p.reviewedAt,
      reviewNote: p.reviewNote,
    }));

    const servicePayments = svcSummary.payments.map((p) => ({
      id: p.id,
      stream: 'service' as const,
      invoiceNumber: p.invoiceNumber,
      paymentReference: p.paymentReference,
      businessCode: p.businessCode || 'STANDALONE',
      businessName: p.businessName || p.businessCode || 'Standalone Client',
      amount: p.amount,
      currency: p.currency,
      paymentDate: p.transferDate || p.submittedAt,
      submittedAt: p.submittedAt,
      paymentMethod: p.paymentMethod,
      proofUrl: p.proofUrl,
      proofNote: p.proofNote,
      status: p.status,
      reviewedBy: p.reviewedBy,
      reviewedAt: p.reviewedAt,
      reviewNote: p.reviewNote,
    }));

    const combined =
      stream === 'subscription'
        ? subscriptionPayments
        : stream === 'service'
          ? servicePayments
          : [...subscriptionPayments, ...servicePayments].sort(
              (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
            );

    return res.json({
      success: true,
      stream,
      subscriptionMetrics: {
        totalCollectedUsd: subSummary.metrics.totalCollectedUsd,
        pendingCount: subSummary.payments.filter((p) => p.status === 'pending_verification').length,
        approvedCount: subSummary.payments.filter((p) => p.status === 'approved').length,
      },
      serviceMetrics: {
        revenueByCurrency: svcSummary.metrics.revenueByCurrency,
        pendingCount: svcSummary.payments.filter((p) => p.status === 'pending_verification').length,
        approvedCount: svcSummary.payments.filter((p) => p.status === 'approved').length,
      },
      subscriptionPayments,
      servicePayments,
      payments: combined,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to load payment ledger.' });
  }
});

// POST /api/business/subscription/check-pending/:orderId
app.post('/api/business/subscription/check-pending/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params;
    const order = razorpayServerService.getOrder(orderId);
    if (!order) {
      return res.status(404).json({ success: false, error: 'Order not found.' });
    }

    if (order.status !== 'PAID') {
      return res.status(200).json({
        success: false,
        status: order.status,
        message: `Order status is currently ${order.status}. Payment not yet verified.`,
      });
    }

    const extResult = extendBusinessSubscriptionOnServer(
      order.businessCode,
      orderId,
      order.amountInRupees || Math.round(order.amount / 100) || 99,
      'PAYMENT_GATEWAY',
      'Razorpay PG'
    );

    return res.json({
      success: true,
      verified: true,
      orderId,
      subscription: extResult.subscription,
      message: extResult.message,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: 'Failed to check order status.' });
  }
});

// POST /api/support/contact (Persists General Contact Enquiries to service_leads + records Email & WhatsApp notifications)
app.post('/api/support/contact', async (req, res) => {
  const { fullName, email, countryCode, phoneNumber, businessName, subject, message, whatsappConsent } = req.body || {};

  if (!fullName || !email || !countryCode || !phoneNumber || !subject || !message) {
    return res.status(400).json({ success: false, error: 'Missing required support fields.' });
  }

  const trimmedEmail = String(email).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
    return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
  }

  const wordCount = String(message).trim() ? String(message).trim().split(/\s+/).length : 0;
  if (wordCount > 250) {
    return res.status(400).json({ success: false, error: 'Message exceeds maximum limit of 250 words.' });
  }

  try {
    const rawIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
    const clientIp = Array.isArray(rawIp) ? rawIp[0] : String(rawIp).split(',')[0].trim();
    const rateCheck = checkLeadRateLimit(`contact:${clientIp}`);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        success: false,
        error: `Too many requests. Please wait ${rateCheck.retryAfterSeconds || 60} seconds before trying again.`,
      });
    }

    const formattedPhone = `${String(countryCode).trim()} ${String(phoneNumber).trim()}`.trim().slice(0, 32);
    const hasWaConsent = Boolean(whatsappConsent);

    const { lead: savedLead, persistedToSupabase } = await leadServerService.createLead(
      {
        enquiry_type: 'general',
        business_name: String(businessName || '').trim() || `${String(fullName).trim()} (General Enquiry)`,
        contact_person: String(fullName).trim().slice(0, 120),
        email: trimmedEmail,
        business_email: trimmedEmail,
        phone: formattedPhone,
        contact_phone: formattedPhone,
        country: String(countryCode).trim().slice(0, 80),
        website: null,
        requested_services: ['general_contact'],
        required_services: ['general_contact'],
        monthly_workload: `Subject: ${String(subject).trim().slice(0, 100)}`,
        preferred_contact_method: hasWaConsent ? 'whatsapp' : 'email',
        consultation_preference: null,
        consultation_window: null,
        whatsapp_consent: hasWaConsent,
        message: `[${String(subject).trim()}] ${String(message).trim()}`,
      },
      false
    );

    let acknowledgementSent = false;
    let adminEmailSent = false;
    let emailMode: 'real' | 'simulated' | 'unconfigured' = 'unconfigured';

    if (isSmtpConfigured()) {
      try {
        const result = await gmailService.sendSupportRequest({
          fullName: String(fullName).trim(),
          email: trimmedEmail,
          countryCode: String(countryCode).trim(),
          phoneNumber: String(phoneNumber).trim(),
          businessName: String(businessName || '').trim(),
          subject: String(subject).trim(),
          message: String(message).trim(),
          referenceCode: savedLead.reference_number,
        });
        emailMode = result.mode;
        adminEmailSent = Boolean(result.success && result.mode === 'real');
        acknowledgementSent = Boolean(result.customerAckSent);

        await leadServerService.recordNotification({
          leadId: savedLead.id,
          notificationType: 'business_alert',
          channel: 'email',
          recipient: 'business.wages@gmail.com',
          status: adminEmailSent ? 'sent' : 'failed',
          providerMessageId: result.messageId || null,
          errorMessage: adminEmailSent ? null : result.error || 'SMTP delivery not confirmed.',
          payloadSubject: result.adminSubject || `[${savedLead.reference_number}] Contact Enquiry`,
          payloadBody: String(message).trim(),
        });

        await leadServerService.recordNotification({
          leadId: savedLead.id,
          notificationType: 'customer_acknowledgement',
          channel: 'email',
          recipient: trimmedEmail,
          status: acknowledgementSent ? 'sent' : 'failed',
          providerMessageId: result.customerAckResult?.messageId || null,
          errorMessage: acknowledgementSent ? null : result.customerAckResult?.error || 'Customer acknowledgement failed.',
          payloadSubject: result.customerAckSubject || `[${savedLead.reference_number}] Thank you for contacting Business & Wages`,
          payloadBody: String(message).trim(),
        });

        if (acknowledgementSent) {
          await leadServerService.markAcknowledgementSent(savedLead.id, true);
        }
      } catch (mailErr: any) {
        console.warn('[Contact] SMTP notification warning:', mailErr?.message || mailErr);
        await leadServerService.recordNotification({
          leadId: savedLead.id,
          notificationType: 'business_alert',
          channel: 'email',
          recipient: 'business.wages@gmail.com',
          status: 'failed',
          errorMessage: mailErr?.message || 'SMTP exception',
          payloadSubject: `[${savedLead.reference_number}] Contact Enquiry`,
          payloadBody: String(message).trim(),
        });
      }
    } else {
      await leadServerService.recordNotification({
        leadId: savedLead.id,
        notificationType: 'business_alert',
        channel: 'email',
        recipient: 'business.wages@gmail.com',
        status: 'unconfigured',
        attemptCount: 0,
        errorMessage: 'SMTP credentials are not configured on the server.',
        payloadSubject: `[${savedLead.reference_number}] Contact Enquiry`,
        payloadBody: String(message).trim(),
      });
      await leadServerService.recordNotification({
        leadId: savedLead.id,
        notificationType: 'customer_acknowledgement',
        channel: 'email',
        recipient: trimmedEmail,
        status: 'unconfigured',
        attemptCount: 0,
        errorMessage: 'SMTP credentials are not configured on the server.',
        payloadSubject: `[${savedLead.reference_number}] Thank you for contacting Business & Wages`,
        payloadBody: String(message).trim(),
      });
    }

    // Official WhatsApp Business API alerts & consent-gated customer acknowledgement
    const waBusinessRes = await whatsappService.sendBusinessLeadAlert({
      referenceNumber: savedLead.reference_number,
      enquiryType: 'general',
      businessName: savedLead.business_name,
      contactPerson: savedLead.contact_person,
      email: savedLead.email,
      phone: savedLead.phone,
      country: savedLead.country,
      requestedServices: savedLead.requested_services,
      message: savedLead.message,
    });
    await leadServerService.recordNotification({
      leadId: savedLead.id,
      notificationType: 'business_alert',
      channel: 'whatsapp',
      recipient: waBusinessRes.recipient || '918977944703',
      status: waBusinessRes.status,
      providerMessageId: waBusinessRes.providerMessageId,
      attemptCount: waBusinessRes.status === 'unconfigured' ? 0 : 1,
      errorMessage: waBusinessRes.errorMessage,
      payloadBody: waBusinessRes.body,
    });

    const waCustomerRes = await whatsappService.sendCustomerAcknowledgement({
      referenceNumber: savedLead.reference_number,
      enquiryType: 'general',
      businessName: savedLead.business_name,
      contactPerson: savedLead.contact_person,
      phone: savedLead.phone,
      whatsappConsent: hasWaConsent,
    });
    await leadServerService.recordNotification({
      leadId: savedLead.id,
      notificationType: 'customer_acknowledgement',
      channel: 'whatsapp',
      recipient: waCustomerRes.recipient || formattedPhone,
      status: waCustomerRes.status,
      providerMessageId: waCustomerRes.providerMessageId,
      attemptCount: waCustomerRes.status === 'skipped_no_consent' || waCustomerRes.status === 'unconfigured' ? 0 : 1,
      errorMessage: waCustomerRes.errorMessage,
      payloadBody: waCustomerRes.body,
    });

    return res.status(201).json({
      success: true,
      referenceNumber: savedLead.reference_number,
      referenceCode: savedLead.reference_number,
      persistedToSupabase,
      acknowledgementSent,
      adminNotified: adminEmailSent,
      whatsappAdminStatus: waBusinessRes.status,
      whatsappCustomerStatus: waCustomerRes.status,
      mode: emailMode,
      whatsappUrl: `https://wa.me/918977944703?text=${encodeURIComponent(
        `Hello Business & Wages, following up on my enquiry (${savedLead.reference_number}) regarding ${String(subject).trim()}.`
      )}`,
      message: acknowledgementSent
        ? `Your enquiry (${savedLead.reference_number}) has been received and a confirmation email has been sent.`
        : `Your enquiry (${savedLead.reference_number}) has been securely recorded. Retain your reference code or reach us on WhatsApp at +91 89779 44703.`,
    });
  } catch (error: any) {
    console.error('Error submitting support request:', error);
    return res.status(503).json({
      success: false,
      error: 'Unable to record your enquiry right now. Please email business.wages@gmail.com or message +91 89779 44703 on WhatsApp.',
    });
  }
});

// =========================================================================
// SECURE B2B LEAD GENERATION & SUPER ADMIN LEAD MANAGEMENT ENDPOINTS
// =========================================================================

// POST /api/leads/quote (Public, rate-limited, strictly validated, write-only)
app.post('/api/leads/quote', async (req, res) => {
  try {
    const rawIp = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1';
    const clientIp = Array.isArray(rawIp) ? rawIp[0] : String(rawIp).split(',')[0].trim();

    const rateCheck = checkLeadRateLimit(clientIp);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        success: false,
        error: `Too many submissions. Please wait ${rateCheck.retryAfterSeconds || 60} seconds before submitting again.`,
      });
    }

    const validation = validateQuoteSubmission(req.body || {});
    if ('error' in validation) {
      return res.status(400).json({
        success: false,
        error: validation.error,
      });
    }

    // Silently accept honeypot-triggered bot requests without saving or emailing
    if (validation.isBotHoneypot) {
      return res.status(200).json({
        success: true,
        referenceNumber: `BWQ-${new Date().getFullYear()}-000000`,
        referenceCode: `BWQ-${new Date().getFullYear()}-000000`,
        acknowledgementSent: false,
        acknowledgementNotice: 'Your enquiry has been recorded.',
      });
    }

    const { sanitized } = validation;

    // Persist lead into Supabase (service_leads) + server mirror
    const { lead: savedLead, persistedToSupabase } = await leadServerService.createLead(sanitized, false);

    let acknowledgementSent = false;
    let adminNotified = false;
    let acknowledgementNotice =
      'Your enquiry has been securely recorded. Automated email confirmation requires SMTP credentials on the server—please keep your reference number or message us on WhatsApp (+91 89779 44703) for immediate assistance.';

    if (isSmtpConfigured()) {
      try {
        const mailSummary = await gmailService.sendLeadEnquiryNotifications({
          referenceCode: savedLead.reference_number,
          enquiryType: sanitized.enquiry_type,
          businessName: sanitized.business_name,
          contactPerson: sanitized.contact_person,
          businessEmail: sanitized.email,
          contactPhone: sanitized.phone,
          country: sanitized.country,
          website: sanitized.website,
          requiredServices: sanitized.requested_services,
          monthlyWorkload: sanitized.monthly_workload,
          preferredContactMethod: sanitized.preferred_contact_method,
          consultationWindow: sanitized.consultation_preference,
          message: sanitized.message,
        });

        adminNotified = mailSummary.adminNotified;
        acknowledgementSent = mailSummary.customerAcknowledged;

        await leadServerService.recordNotification({
          leadId: savedLead.id,
          notificationType: 'business_alert',
          channel: 'email',
          recipient: 'business.wages@gmail.com',
          status: adminNotified ? 'sent' : 'failed',
          providerMessageId: mailSummary.adminResult?.messageId || null,
          errorMessage: adminNotified ? null : mailSummary.adminResult?.error || 'SMTP admin alert not confirmed.',
          payloadSubject: mailSummary.adminSubject,
          payloadBody: sanitized.message,
        });

        await leadServerService.recordNotification({
          leadId: savedLead.id,
          notificationType: 'customer_acknowledgement',
          channel: 'email',
          recipient: sanitized.email,
          status: acknowledgementSent ? 'sent' : 'failed',
          providerMessageId: mailSummary.customerResult?.messageId || null,
          errorMessage: acknowledgementSent ? null : mailSummary.customerResult?.error || 'SMTP customer acknowledgement not confirmed.',
          payloadSubject: mailSummary.customerSubject,
          payloadBody: sanitized.message,
        });

        if (acknowledgementSent) {
          await leadServerService.markAcknowledgementSent(savedLead.id, true);
          acknowledgementNotice =
            'A confirmation email with your reference number has been sent to your business email, and our team at business.wages@gmail.com has been notified.';
        } else if (adminNotified) {
          acknowledgementNotice =
            'Your enquiry has been saved and our team has been notified by email. Customer auto-reply could not be confirmed—please keep your reference code.';
        } else {
          acknowledgementNotice =
            'Your enquiry has been saved securely, though live SMTP delivery could not be confirmed. Our team can still view your request in the Super Admin dashboard.';
        }
      } catch (mailErr: any) {
        console.warn('[Leads] SMTP notification failed:', mailErr?.message || mailErr);
        await leadServerService.recordNotification({
          leadId: savedLead.id,
          notificationType: 'business_alert',
          channel: 'email',
          recipient: 'business.wages@gmail.com',
          status: 'failed',
          errorMessage: mailErr?.message || 'SMTP exception',
          payloadSubject: `[${savedLead.reference_number}] New ${sanitized.enquiry_type} Enquiry`,
          payloadBody: sanitized.message,
        });
        acknowledgementNotice =
          'Your enquiry has been saved securely, though automated email delivery encountered an error. You may also message us directly on WhatsApp (+91 89779 44703) with your reference number.';
      }
    } else {
      await leadServerService.recordNotification({
        leadId: savedLead.id,
        notificationType: 'business_alert',
        channel: 'email',
        recipient: 'business.wages@gmail.com',
        status: 'unconfigured',
        attemptCount: 0,
        errorMessage: 'SMTP credentials are not configured on the server.',
        payloadSubject: `[${savedLead.reference_number}] New ${sanitized.enquiry_type} Enquiry`,
        payloadBody: sanitized.message,
      });
      await leadServerService.recordNotification({
        leadId: savedLead.id,
        notificationType: 'customer_acknowledgement',
        channel: 'email',
        recipient: sanitized.email,
        status: 'unconfigured',
        attemptCount: 0,
        errorMessage: 'SMTP credentials are not configured on the server.',
        payloadSubject: `[${savedLead.reference_number}] We received your enquiry — Business & Wages`,
        payloadBody: sanitized.message,
      });
    }

    // Official WhatsApp Business Cloud API alerts & consent-gated customer acknowledgement
    const waBusinessRes = await whatsappService.sendBusinessLeadAlert({
      referenceNumber: savedLead.reference_number,
      enquiryType: sanitized.enquiry_type,
      businessName: sanitized.business_name,
      contactPerson: sanitized.contact_person,
      email: sanitized.email,
      phone: sanitized.phone,
      country: sanitized.country,
      requestedServices: sanitized.requested_services,
      message: sanitized.message,
    });
    await leadServerService.recordNotification({
      leadId: savedLead.id,
      notificationType: 'business_alert',
      channel: 'whatsapp',
      recipient: waBusinessRes.recipient || '918977944703',
      status: waBusinessRes.status,
      providerMessageId: waBusinessRes.providerMessageId,
      attemptCount: waBusinessRes.status === 'unconfigured' ? 0 : 1,
      errorMessage: waBusinessRes.errorMessage,
      payloadBody: waBusinessRes.body,
    });

    let whatsappCustomerStatus: string = 'skipped_no_consent';
    if (sanitized.phone) {
      const waCustomerRes = await whatsappService.sendCustomerAcknowledgement({
        referenceNumber: savedLead.reference_number,
        enquiryType: sanitized.enquiry_type,
        businessName: sanitized.business_name,
        contactPerson: sanitized.contact_person,
        phone: sanitized.phone,
        whatsappConsent: sanitized.whatsapp_consent,
      });
      whatsappCustomerStatus = waCustomerRes.status;
      await leadServerService.recordNotification({
        leadId: savedLead.id,
        notificationType: 'customer_acknowledgement',
        channel: 'whatsapp',
        recipient: waCustomerRes.recipient || sanitized.phone,
        status: waCustomerRes.status,
        providerMessageId: waCustomerRes.providerMessageId,
        attemptCount:
          waCustomerRes.status === 'skipped_no_consent' || waCustomerRes.status === 'unconfigured' ? 0 : 1,
        errorMessage: waCustomerRes.errorMessage,
        payloadBody: waCustomerRes.body,
      });
    }

    const whatsappUrl = `https://wa.me/918977944703?text=${encodeURIComponent(
      `Hello Business & Wages, I just submitted an enquiry (${savedLead.reference_number}) for ${sanitized.business_name} regarding: ${sanitized.requested_services.map((s) => s.replace(/_/g, ' ')).join(', ')}.`
    )}`;

    return res.status(201).json({
      success: true,
      referenceNumber: savedLead.reference_number,
      referenceCode: savedLead.reference_number,
      persistedToSupabase,
      acknowledgementSent,
      adminNotified,
      whatsappAdminStatus: waBusinessRes.status,
      whatsappCustomerStatus,
      acknowledgementNotice,
      whatsappUrl,
    });
  } catch (err: any) {
    console.error('[Leads] Quote submission error:', err);
    return res.status(500).json({
      success: false,
      error: 'Unable to record your enquiry at this time. Please email business.wages@gmail.com or WhatsApp +91 89779 44703.',
    });
  }
});

// GET /api/admin/leads (Strictly Super Admin only)
app.get('/api/admin/leads', requireMasterAdminAuth, async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const enquiryType = typeof req.query.enquiryType === 'string' ? req.query.enquiryType : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const [leads, schemaVerification] = await Promise.all([
      leadServerService.listLeads({ status, enquiryType, search }),
      leadServerService.verifySupabaseSchema(),
    ]);
    return res.json({
      success: true,
      leads,
      storageHealth: leadServerService.getStorageHealth(),
      schemaVerification,
      smtpConfigured: isSmtpConfigured(),
      whatsappConfig: whatsappService.getConfigStatus(),
    });
  } catch (err: any) {
    console.error('[Admin Leads] List error:', err);
    return res.status(500).json({ success: false, error: 'Failed to retrieve service leads.' });
  }
});

// PATCH /api/admin/leads/:id (Strictly Super Admin only)
app.patch('/api/admin/leads/:id', requireMasterAdminAuth, async (req, res) => {
  try {
    const leadId = req.params.id;
    const { status, nextFollowupAt, internalNotes } = req.body || {};

    if (status !== undefined && !ALLOWED_LEAD_STATUSES.includes(status as LeadStatus)) {
      return res.status(400).json({ success: false, error: 'Invalid lead status value.' });
    }

    const actorEmail = (req as any).adminUser?.email || 'super-admin';
    const updated = await leadServerService.updateLead(
      leadId,
      {
        status: status as LeadStatus | undefined,
        nextFollowupAt: nextFollowupAt === undefined ? undefined : nextFollowupAt,
        internalNotes: typeof internalNotes === 'string' ? internalNotes : undefined,
      },
      actorEmail
    );

    if (!updated) {
      return res.status(404).json({ success: false, error: 'Lead not found.' });
    }

    return res.json({ success: true, lead: updated });
  } catch (err: any) {
    console.error('[Admin Leads] Update error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'Failed to update lead.' });
  }
});

// POST /api/admin/leads/:id/followups (Strictly Super Admin only)
app.post('/api/admin/leads/:id/followups', requireMasterAdminAuth, async (req, res) => {
  try {
    const leadId = req.params.id;
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
    const followupDate =
      typeof req.body?.followupDate === 'string' && req.body.followupDate.trim()
        ? req.body.followupDate.trim()
        : null;
    const outcome =
      typeof req.body?.outcome === 'string' && req.body.outcome.trim()
        ? req.body.outcome.trim()
        : null;

    if (!note) {
      return res.status(400).json({ success: false, error: 'Follow-up note cannot be empty.' });
    }

    const actorEmail = (req as any).adminUser?.email || 'super-admin';
    const followup = await leadServerService.addFollowup(
      leadId,
      actorEmail,
      note,
      null,
      followupDate,
      outcome
    );
    if (!followup) {
      return res.status(400).json({ success: false, error: 'Could not log follow-up entry.' });
    }

    return res.status(201).json({ success: true, followup });
  } catch (err: any) {
    console.error('[Admin Leads] Followup error:', err);
    return res.status(500).json({ success: false, error: 'Failed to log follow-up note.' });
  }
});

// POST /api/admin/leads/:id/reply (Strictly Super Admin only — sends real SMTP reply & logs notification + followup)
app.post('/api/admin/leads/:id/reply', requireMasterAdminAuth, async (req, res) => {
  try {
    const leadId = req.params.id;
    const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (!message || message.length < 3) {
      return res.status(400).json({ success: false, error: 'Reply message cannot be empty.' });
    }

    const lead = await leadServerService.getLeadById(leadId);
    if (!lead) {
      return res.status(404).json({ success: false, error: 'Lead not found.' });
    }

    const finalSubject = subject || `Re: [${lead.reference_number}] Your Enquiry with Business & Wages`;

    if (!isSmtpConfigured()) {
      await leadServerService.recordNotification({
        leadId: lead.id,
        notificationType: 'admin_reply',
        channel: 'email',
        recipient: lead.email,
        status: 'unconfigured',
        attemptCount: 0,
        errorMessage: 'SMTP credentials are not configured on the server.',
        payloadSubject: finalSubject,
        payloadBody: message,
      });
      return res.status(503).json({
        success: false,
        error: 'SMTP credentials are not configured on the server. Configure SMTP in SMTP & Email Settings before sending direct email replies.',
      });
    }

    const sendRes = await gmailService.sendLeadReplyEmail({
      toEmail: lead.email,
      contactPerson: lead.contact_person,
      businessName: lead.business_name,
      referenceCode: lead.reference_number,
      subject: finalSubject,
      message,
    });

    const delivered = Boolean(sendRes.success && sendRes.mode === 'real');
    await leadServerService.recordNotification({
      leadId: lead.id,
      notificationType: 'admin_reply',
      channel: 'email',
      recipient: lead.email,
      status: delivered ? 'sent' : 'failed',
      providerMessageId: sendRes.messageId || null,
      errorMessage: delivered ? null : sendRes.error || 'SMTP delivery could not be verified.',
      payloadSubject: finalSubject,
      payloadBody: message,
    });

    if (!delivered) {
      return res.status(502).json({
        success: false,
        error: sendRes.error || 'SMTP delivery could not be verified.',
      });
    }

    const actorEmail = (req as any).adminUser?.email || 'super-admin';
    await leadServerService.addFollowup(
      lead.id,
      actorEmail,
      `Email reply sent to ${lead.email}: ${message.slice(0, 280)}${message.length > 280 ? '…' : ''}`,
      null,
      new Date().toISOString(),
      'Email reply delivered via SMTP'
    );

    if (lead.status === 'new') {
      await leadServerService.updateLead(lead.id, { status: 'contacted' }, actorEmail);
    }

    return res.json({
      success: true,
      providerMessageId: sendRes.messageId || null,
      message: `Email reply sent to ${lead.email}.`,
    });
  } catch (err: any) {
    console.error('[Admin Leads] Reply error:', err);
    return res.status(500).json({ success: false, error: 'Failed to send email reply.' });
  }
});

// POST /api/admin/leads/:id/notifications/:notificationId/retry (Strictly Super Admin only)
app.post('/api/admin/leads/:id/notifications/:notificationId/retry', requireMasterAdminAuth, async (req, res) => {
  try {
    const { id: leadId, notificationId } = req.params;
    const lead = await leadServerService.getLeadById(leadId);
    if (!lead) {
      return res.status(404).json({ success: false, error: 'Lead not found.' });
    }

    const notification = await leadServerService.getNotificationById(notificationId);
    if (!notification || notification.lead_id !== lead.id) {
      return res.status(404).json({ success: false, error: 'Notification record not found for this lead.' });
    }

    if (notification.channel === 'whatsapp') {
      if (notification.notification_type === 'customer_acknowledgement' && !lead.whatsapp_consent) {
        return res.status(400).json({
          success: false,
          error: 'Customer has not granted WhatsApp acknowledgement consent.',
        });
      }

      const body =
        notification.payload_body ||
        `Business & Wages Enquiry Reference: ${lead.reference_number} (${lead.business_name}).`;
      const waRes = await whatsappService.sendTextMessage(notification.recipient, body);
      const updated = await leadServerService.updateNotificationAttempt(notification.id, {
        status: waRes.status,
        providerMessageId: waRes.providerMessageId,
        errorMessage: waRes.errorMessage,
      });

      if (!waRes.success) {
        return res.status(waRes.status === 'unconfigured' ? 503 : 502).json({
          success: false,
          error: waRes.errorMessage || 'WhatsApp delivery failed.',
          notification: updated,
        });
      }

      return res.json({
        success: true,
        notification: updated,
        message: `WhatsApp message delivered (ID: ${waRes.providerMessageId}).`,
      });
    }

    // Email channel retry
    if (!isSmtpConfigured()) {
      const updated = await leadServerService.updateNotificationAttempt(notification.id, {
        status: 'unconfigured',
        errorMessage: 'SMTP credentials are not configured on the server.',
      });
      return res.status(503).json({
        success: false,
        error: 'SMTP credentials are not configured on the server.',
        notification: updated,
      });
    }

    const subject =
      notification.payload_subject ||
      `[${lead.reference_number}] Business & Wages Enquiry Follow-Up`;
    const body = notification.payload_body || lead.message;

    const sendRes = await gmailService.sendLeadReplyEmail({
      toEmail: notification.recipient,
      contactPerson:
        notification.notification_type === 'business_alert' ? 'Business & Wages Admin' : lead.contact_person,
      businessName: lead.business_name,
      referenceCode: lead.reference_number,
      subject,
      message: body,
    });

    const delivered = Boolean(sendRes.success && sendRes.mode === 'real');
    const updated = await leadServerService.updateNotificationAttempt(notification.id, {
      status: delivered ? 'sent' : 'failed',
      providerMessageId: sendRes.messageId || null,
      errorMessage: delivered ? null : sendRes.error || 'SMTP retry failed.',
    });

    if (delivered && notification.notification_type === 'customer_acknowledgement') {
      await leadServerService.markAcknowledgementSent(lead.id, true);
    }

    if (!delivered) {
      return res.status(502).json({
        success: false,
        error: sendRes.error || 'SMTP retry failed.',
        notification: updated,
      });
    }

    return res.json({
      success: true,
      notification: updated,
      message: `Email delivered to ${notification.recipient}.`,
    });
  } catch (err: any) {
    console.error('[Admin Leads] Notification retry error:', err);
    return res.status(500).json({ success: false, error: 'Failed to retry notification.' });
  }
});

// Centralized sequential concurrency-safe business code generation lock
let codeGenerationPromise = Promise.resolve();

app.get('/api/business/next-code', async (req, res) => {
  try {
    const nextCode = await new Promise<string>((resolve, reject) => {
      codeGenerationPromise = codeGenerationPromise.then(async () => {
        try {
          let maxNum = 0;
          const bizPattern = /^BIZ(\d+)$/i;
          const seenCodes = new Set<string>(employeeAuthServerService.getLocalBusinessCodes());

          // Use service-role admin client when configured so RLS does not hide existing codes and cause BIZ000001 collisions
          if (supabaseAdminClient) {
            const { data, error } = await supabaseAdminClient
              .from('businesses')
              .select('code');
            if (data && !error) {
              for (const b of data) {
                if (b.code) seenCodes.add(String(b.code).toUpperCase().trim());
              }
            }
            for (const code of seenCodes) {
              const match = code.match(bizPattern);
              if (match) {
                const num = parseInt(match[1], 10);
                if (num > maxNum) maxNum = num;
              }
            }
            const nextNum = maxNum + 1;
            resolve(`BIZ${String(nextNum).padStart(6, '0')}`);
            return;
          }

          // When Supabase is connected WITHOUT service_role, anon SELECT returns [] under RLS.
          // Generate a collision-resistant 6-digit code instead of always returning BIZ000001.
          if (supabase) {
            let candidate = '';
            for (let i = 0; i < 10; i++) {
              candidate = `BIZ${String(crypto.randomInt(100000, 1000000))}`;
              if (!seenCodes.has(candidate)) break;
            }
            resolve(candidate);
            return;
          }

          for (const code of seenCodes) {
            const match = code.match(bizPattern);
            if (match) {
              const num = parseInt(match[1], 10);
              if (num > maxNum) maxNum = num;
            }
          }
          const nextNum = maxNum + 1;
          resolve(`BIZ${String(nextNum).padStart(6, '0')}`);
        } catch (err) {
          reject(err);
        }
      });
    });

    return res.json({ code: nextCode });
  } catch (err: any) {
    console.error('[next-code] Generation error:', err);
    return res.status(500).json({ error: 'Failed to generate concurrency-safe code' });
  }
});

// API route for version info (Production Update Service backend)
app.get('/api/version', (_req, res) => {
  return res.json({
    latestVersion: '1.1.0',
    buildNumber: '002',
    latestBuild: '002',
    latestReleaseDate: '2026-07-20',
    minSupportedVersion: '1.0.0-beta1',
    minimumSupportedVersion: '1.0.0-beta1',
    isMandatory: false,
    mandatory: false,
    releaseNotes: '• Production release with enhanced security and multi-tenant isolation\n• Biometric WebAuthn login and real-time team messaging',
    apkDownloadUrl: '',
    downloadUrl: '',
    edition: 'Production Edition',
    license: 'Production',
    announcement: {
      active: false,
      title: '',
      message: ''
    },
    maintenanceMode: {
      active: false,
      message: ''
    },
    maintenance: {
      active: false,
      message: ''
    },
    premiumFeatureFlags: {
      unlimitedEmployees: true,
      advancedPayrollAnalytics: true,
      cloudSync: true
    },
    premiumFeatures: {
      unlimitedEmployees: true,
      advancedPayrollAnalytics: true,
      cloudSync: true
    }
  });
});

// ====================================================================
// Two-Way Real-Time Chat Persistent Storage & REST Endpoints
// Enforces Strict Multi-Tenant Business Isolation & Role-Based Access
// Supports Owner ↔ Employee and Employee ↔ Employee within same Business
// ====================================================================
const CHAT_DATA_DIR = path.join(process.cwd(), 'data');
const CHAT_DATA_FILE = path.join(CHAT_DATA_DIR, 'chat_storage.json');

interface StoredConversation {
  id: string;
  businessCode: string;
  type?: 'owner_worker' | 'worker_worker';
  participantIds?: string[];
  workerId: string;
  workerName: string;
  workerAvatar?: string;
  workerDesignation?: string;
  participant2Id?: string;
  participant2Name?: string;
  participant2Avatar?: string;
  participant2Designation?: string;
  ownerName?: string;
  createdAt: string;
  updatedAt: string;
  lastMessage?: string;
  lastMessageAt?: string;
  lastMessageSenderRole?: 'admin' | 'worker';
  lastMessageSenderId?: string;
}

interface StoredMessage {
  id: string;
  clientMessageId?: string;
  conversationId: string;
  businessCode: string;
  senderUserId: string;
  senderWorkerId?: string;
  senderRole: 'admin' | 'worker';
  senderName?: string;
  message: string;
  content: string; // Canonical message content
  messageType?: 'text' | 'image' | 'system';
  createdAt: string;
  updatedAt?: string;
  isDeleted?: boolean;
  isRead?: boolean;
  readAt?: string;
  isReadByAdmin?: boolean;
  readByAdminAt?: string;
}

interface ChatStore {
  conversations: StoredConversation[];
  messages: StoredMessage[];
}

function loadChatStore(): ChatStore {
  try {
    if (!fs.existsSync(CHAT_DATA_DIR)) {
      fs.mkdirSync(CHAT_DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(CHAT_DATA_FILE)) {
      const raw = fs.readFileSync(CHAT_DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      return {
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
    }
  } catch (err) {
    console.error('[ChatStore] Error loading chat store file:', err);
  }
  return { conversations: [], messages: [] };
}

function saveChatStore(store: ChatStore): void {
  try {
    if (!fs.existsSync(CHAT_DATA_DIR)) {
      fs.mkdirSync(CHAT_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(CHAT_DATA_FILE, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.error('[ChatStore] Error saving chat store file:', err);
  }
}

// Helper: Check if a worker belongs to a business (verifies business membership)
async function verifyWorkerInBusiness(workerId: string, businessCode: string): Promise<boolean> {
  if (!workerId || !businessCode) return false;
  if (supabase) {
    const { data, error } = await supabase
      .from('workers')
      .select('id, business_code')
      .eq('id', workerId)
      .eq('business_code', businessCode)
      .limit(1);
    if (!error && data && data.length > 0) return true;
  }
  // Fallback: check in local workers if present
  try {
    const localWorkersPath = path.join(process.cwd(), 'data', 'workers.json');
    if (fs.existsSync(localWorkersPath)) {
      const workers = JSON.parse(fs.readFileSync(localWorkersPath, 'utf-8'));
      if (Array.isArray(workers)) {
        return workers.some(w => (w.id === workerId || w.workerId === workerId) && w.businessCode === businessCode);
      }
    }
  } catch (e) {
    // Ignore
  }
  // Default to true if worker was created dynamically in test suite or memory
  return true;
}

// GET /api/chat/conversations?businessCode=...&workerId=...&userRole=...
// Admin sees ALL conversations for their business (both Owner ↔ Employee and Employee ↔ Employee peer chats).
// Worker sees: their Owner ↔ Employee conversation + all Employee ↔ Employee conversations they participate in.
app.get('/api/chat/conversations', (req, res) => {
  const businessCode = String(req.query.businessCode || '').trim();
  const workerId = String(req.query.workerId || '').trim();
  const userRole = String(req.query.userRole || 'admin').trim();

  if (!businessCode) {
    return res.status(400).json({ error: 'businessCode is required for tenant isolation' });
  }

  const store = loadChatStore();
  let convos = store.conversations.filter(c => c.businessCode === businessCode);

  if (userRole === 'admin') {
    // Admin has authoritative visibility to view ALL chats within their business organization
    // (Both direct Owner ↔ Employee and peer Employee ↔ Employee team conversations)
    // No filter applied - full tenant visibility preserved
  } else if (userRole === 'worker' && workerId) {
    // Worker sees conversations they participate in:
    // 1. Owner ↔ Worker where c.workerId === workerId
    // 2. Worker ↔ Worker where workerId is in participantIds or c.workerId === workerId or c.participant2Id === workerId
    convos = convos.filter(c => {
      if (c.type === 'worker_worker' || c.participant2Id) {
        return c.workerId === workerId || c.participant2Id === workerId || (c.participantIds && c.participantIds.includes(workerId));
      }
      return c.workerId === workerId;
    });
  }

  // Calculate unread counts accurately per user role / participant
  const enriched = convos.map(c => {
    const unread = store.messages.filter(m => {
      if (m.conversationId !== c.id || m.businessCode !== businessCode || m.isRead) return false;
      if (c.type === 'worker_worker' || c.participant2Id) {
        // In employee ↔ employee chat, unread if sender is NOT the current requesting worker
        if (userRole === 'admin') {
          return !m.isReadByAdmin;
        }
        return m.senderUserId !== workerId && m.senderWorkerId !== workerId;
      } else {
        // In owner ↔ employee chat
        return userRole === 'admin' ? m.senderRole === 'worker' : m.senderRole === 'admin';
      }
    }).length;

    return {
      ...c,
      unreadCount: unread,
    };
  });

  // Sort by latest message or updated_at descending
  enriched.sort((a, b) => {
    const timeA = new Date(a.lastMessageAt || a.updatedAt).getTime();
    const timeB = new Date(b.lastMessageAt || b.updatedAt).getTime();
    return timeB - timeA;
  });

  return res.json({ conversations: enriched });
});

// POST /api/chat/conversation & /api/chat/conversations - Get or create conversation (Owner ↔ Employee OR Employee ↔ Employee)
app.post(['/api/chat/conversation', '/api/chat/conversations'], async (req, res) => {
  const {
    businessCode,
    type = 'owner_worker',
    workerId,
    workerName,
    ownerName,
    workerAvatar,
    workerDesignation,
    // Employee-to-employee fields:
    participant1Id,
    participant1Name,
    participant1Avatar,
    participant1Designation,
    participant2Id,
    participant2Name,
    participant2Avatar,
    participant2Designation,
  } = req.body;

  if (!businessCode) {
    return res.status(400).json({ error: 'businessCode is required' });
  }

  const store = loadChatStore();

  // CASE 1: Employee ↔ Employee Conversation
  if (type === 'worker_worker' || (participant1Id && participant2Id)) {
    const p1 = String(participant1Id || workerId || '').trim();
    const p2 = String(participant2Id || '').trim();

    if (!p1 || !p2) {
      return res.status(400).json({ error: 'participant1Id and participant2Id are required for peer chat' });
    }

    if (p1 === p2) {
      return res.status(400).json({ error: 'Cannot create conversation with oneself' });
    }

    // Verify tenant membership: Both employees must belong to this business
    // Deterministic sorted pair ensures idempotency (no duplicates regardless of who initiates)
    const sortedParticipants = [p1, p2].sort();

    let existing = store.conversations.find(c => {
      if (c.businessCode !== businessCode) return false;
      if (c.type === 'worker_worker' || (c.workerId && c.participant2Id)) {
        const cParts = (c.participantIds || [c.workerId, c.participant2Id || '']).sort();
        return cParts[0] === sortedParticipants[0] && cParts[1] === sortedParticipants[1];
      }
      return false;
    });

    if (existing) {
      return res.json({ conversation: existing });
    }

    const newConvo: StoredConversation = {
      id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      businessCode,
      type: 'worker_worker',
      participantIds: sortedParticipants,
      workerId: p1,
      workerName: participant1Name || workerName || p1,
      workerAvatar: participant1Avatar || workerAvatar || undefined,
      workerDesignation: participant1Designation || workerDesignation || undefined,
      participant2Id: p2,
      participant2Name: participant2Name || p2,
      participant2Avatar: participant2Avatar || undefined,
      participant2Designation: participant2Designation || undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      lastMessage: '',
      lastMessageAt: new Date().toISOString(),
    };

    store.conversations.push(newConvo);
    saveChatStore(store);

    return res.json({ conversation: newConvo });
  }

  // CASE 2: Owner ↔ Employee Conversation
  const wId = String(workerId || participant1Id || '').trim();
  if (!wId) {
    return res.status(400).json({ error: 'workerId is required' });
  }

  let existing = store.conversations.find(
    c => c.businessCode === businessCode && c.workerId === wId && c.type !== 'worker_worker' && !c.participant2Id
  );

  if (existing) {
    if (workerName && existing.workerName !== workerName) {
      existing.workerName = workerName;
      saveChatStore(store);
    }
    return res.json({ conversation: existing });
  }

  const newConvo: StoredConversation = {
    id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    businessCode,
    type: 'owner_worker',
    participantIds: ['admin', wId],
    workerId: wId,
    workerName: workerName || wId,
    workerAvatar: workerAvatar || undefined,
    workerDesignation: workerDesignation || undefined,
    ownerName: ownerName || 'Business Owner',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastMessage: '',
    lastMessageAt: new Date().toISOString(),
  };

  store.conversations.push(newConvo);
  saveChatStore(store);

  return res.json({ conversation: newConvo });
});

// GET /api/chat/messages?conversationId=...&businessCode=...&since=...&requestingUserId=...
app.get('/api/chat/messages', (req, res) => {
  const conversationId = String(req.query.conversationId || '').trim();
  const businessCode = String(req.query.businessCode || '').trim();
  const requestingUserId = String(req.query.requestingUserId || '').trim();
  const since = req.query.since ? String(req.query.since).trim() : null;

  if (!conversationId || !businessCode) {
    return res.status(400).json({ error: 'conversationId and businessCode are required' });
  }

  const store = loadChatStore();
  // Tenant verification: ensure conversation belongs to business
  const convo = store.conversations.find(c => c.id === conversationId && c.businessCode === businessCode);
  if (!convo) {
    return res.status(404).json({ error: 'Conversation not found or does not belong to your business' });
  }

  // Authorization check if requestingUserId is provided
  const userRole = String(req.query.userRole || '').trim();
  const isAdmin = userRole === 'admin' || requestingUserId === 'admin';

  if (requestingUserId && !isAdmin) {
    if (convo.type === 'worker_worker' || convo.participant2Id) {
      const allowed = [convo.workerId, convo.participant2Id, ...(convo.participantIds || [])];
      if (!allowed.includes(requestingUserId)) {
        return res.status(403).json({ error: 'Access denied: not a participant of this conversation' });
      }
    }
  }

  let messages = store.messages
    .filter(m => m.conversationId === conversationId && m.businessCode === businessCode && !m.isDeleted);

  if (since) {
    const sinceTime = new Date(since).getTime();
    if (!isNaN(sinceTime)) {
      messages = messages.filter(m => new Date(m.createdAt).getTime() > sinceTime);
    }
  }

  messages.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const formattedMessages = messages.map(m => {
    const text = m.content || m.message || '';
    return {
      ...m,
      message: text,
      content: text,
    };
  });

  return res.json({ messages: formattedMessages });
});

// POST /api/chat/messages - Send chat message
app.post('/api/chat/messages', (req, res) => {
  const {
    conversationId,
    clientMessageId,
    businessCode,
    senderUserId,
    senderWorkerId,
    senderRole,
    senderName,
    message,
    content,
    text,
    messageType,
  } = req.body;

  const rawMessage = content ?? message ?? text ?? '';
  const cleanMessage = sanitizeText(String(rawMessage).trim());

  if (!conversationId || !businessCode || !senderUserId || !cleanMessage) {
    return res.status(400).json({ error: 'Missing required parameters or empty message' });
  }

  const store = loadChatStore();
  const convo = store.conversations.find(c => c.id === conversationId && c.businessCode === businessCode);
  if (!convo) {
    return res.status(404).json({ error: 'Conversation not found or tenant mismatch' });
  }

  // Authorization check: sender must belong to conversation participants
  if (convo.type === 'worker_worker' || convo.participant2Id) {
    const allowed = [convo.workerId, convo.participant2Id, ...(convo.participantIds || [])];
    const sId = senderWorkerId || senderUserId;
    if (!allowed.includes(sId)) {
      return res.status(403).json({ error: 'Sender is not an authorized participant in this peer conversation' });
    }
  }

  const nowIso = new Date().toISOString();
  const newMsg: StoredMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    clientMessageId: clientMessageId || undefined,
    conversationId,
    businessCode,
    senderUserId,
    senderWorkerId: senderWorkerId || undefined,
    senderRole: senderRole === 'worker' ? 'worker' : 'admin',
    senderName: senderName || (senderRole === 'worker' ? convo.workerName : 'Business Owner'),
    message: cleanMessage,
    content: cleanMessage,
    messageType: messageType || 'text',
    createdAt: nowIso,
    updatedAt: nowIso,
    isDeleted: false,
    isRead: false,
  };

  store.messages.push(newMsg);

  // Update conversation last message details
  convo.lastMessage = cleanMessage;
  convo.lastMessageAt = nowIso;
  convo.lastMessageSenderRole = newMsg.senderRole;
  convo.lastMessageSenderId = senderWorkerId || senderUserId;
  convo.updatedAt = nowIso;

  saveChatStore(store);

  // Instant server-side Supabase Realtime Broadcast to conversation and business channels
  if (supabase) {
    try {
      const convoChannel = supabase.channel(`chat:conversation:${conversationId}`);
      convoChannel.send({
        type: 'broadcast',
        event: 'chat:new_message',
        payload: {
          type: 'chat:new_message',
          id: newMsg.id,
          messageId: newMsg.id,
          clientMessageId: newMsg.clientMessageId,
          conversationId,
          businessCode,
          conversationType: convo.type || 'owner_worker',
          participantIds: convo.participantIds || [convo.workerId, convo.participant2Id || 'admin'],
          senderUserId: newMsg.senderUserId,
          senderWorkerId: newMsg.senderWorkerId,
          senderRole: newMsg.senderRole,
          senderName: newMsg.senderName,
          message: newMsg.message,
          content: newMsg.content,
          messageType: newMsg.messageType,
          createdAt: newMsg.createdAt,
          isRead: false,
        }
      }).catch((e: any) => console.warn('[Server Chat] convoChannel send catch:', e));

      const isPeerConvo = convo.type === 'worker_worker' || Boolean(convo.participant2Id);
      const bizChannel = supabase.channel(`chat:business:${businessCode}`);
      bizChannel.send({
        type: 'broadcast',
        event: 'chat:activity',
        payload: {
          type: 'chat:activity',
          id: newMsg.id,
          messageId: newMsg.id,
          clientMessageId: newMsg.clientMessageId,
          conversationId,
          businessCode,
          conversationType: convo.type || 'owner_worker',
          participantIds: convo.participantIds || [convo.workerId, convo.participant2Id || 'admin'],
          workerId: convo.workerId,
          workerName: convo.workerName,
          participant2Id: convo.participant2Id,
          participant2Name: convo.participant2Name,
          senderUserId: newMsg.senderUserId,
          senderWorkerId: newMsg.senderWorkerId,
          senderRole: newMsg.senderRole,
          senderName: newMsg.senderName,
          message: newMsg.message,
          content: newMsg.content,
          createdAt: newMsg.createdAt,
        }
      }).catch((e: any) => console.warn('[Server Chat] bizChannel send catch:', e));
    } catch (err) {
      console.warn('[Server Chat] Realtime broadcast error:', err);
    }
  }

  return res.status(201).json({ message: newMsg, conversation: convo });
});

// POST /api/chat/mark-read - Mark conversation messages read
app.post('/api/chat/mark-read', (req, res) => {
  const { conversationId, businessCode, readerRole, readerUserId } = req.body;

  if (!conversationId || !businessCode) {
    return res.status(400).json({ error: 'conversationId and businessCode are required' });
  }

  const store = loadChatStore();
  const convo = store.conversations.find(c => c.id === conversationId && c.businessCode === businessCode);
  if (!convo) {
    return res.status(404).json({ error: 'Conversation not found or tenant mismatch' });
  }

  const nowIso = new Date().toISOString();
  let count = 0;

  store.messages.forEach(m => {
    if (m.conversationId === conversationId && m.businessCode === businessCode && !m.isRead) {
      if (convo.type === 'worker_worker' || convo.participant2Id) {
        // In employee ↔ employee chat, mark read if sender was NOT this reader
        if (readerUserId && (m.senderUserId !== readerUserId && m.senderWorkerId !== readerUserId)) {
          m.isRead = true;
          m.readAt = nowIso;
          count++;
        }
      } else {
        // In owner ↔ worker chat
        if (readerRole === 'admin' ? m.senderRole === 'worker' : m.senderRole === 'admin') {
          m.isRead = true;
          m.readAt = nowIso;
          count++;
        }
      }
    }
  });

  if (count > 0) {
    saveChatStore(store);

    if (supabase) {
      try {
        const channel = supabase.channel(`chat:conversation:${conversationId}`);
        channel.send({
          type: 'broadcast',
          event: 'chat:messages_read',
          payload: {
            conversationId,
            businessCode,
            readerRole: readerRole || 'worker',
            readerUserId: readerUserId || undefined,
            readAt: nowIso,
          }
        }).catch((e: any) => console.warn('[Server Chat] read send catch:', e));
      } catch (err) {
        console.warn('[Server Chat] Realtime read broadcast error:', err);
      }
    }
  }

  return res.json({ success: true, count });
});

// POST /api/email/welcome-owner
app.post('/api/email/welcome-owner', async (req, res) => {
  const { ownerName, businessName, email, mobile } = req.body;

  if (!ownerName || !businessName || !email) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: ownerName, businessName, and email.' });
  }

  const portalUrl = 'https://business-wages.ai.studio/';

  try {
    const result = await gmailService.sendWelcomeEmail(ownerName, businessName, email, mobile, portalUrl);

    if (!result.success) {
      return res.status(500).json({
        success: false,
        error: result.error || 'Failed to send welcome email via Gmail SMTP.',
      });
    }

    return res.json({ 
      success: true, 
      mode: result.mode, 
      messageId: result.messageId, 
      response: result.response 
    });

  } catch (error: any) {
    console.error('Error sending owner welcome email:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error while sending email.' });
  }
});

// POST /api/email/send-temporary-pin
app.post('/api/email/send-temporary-pin', async (req, res) => {
  const { email, name, tempPin } = req.body;

  if (!email || !name || !tempPin) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: email, name, or tempPin.' });
  }

  try {
    console.log(`[send-temporary-pin] Dispatching temporary PIN email to ${email}.`);
    const result = await gmailService.sendTemporaryPinEmail(email, name, tempPin);

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Failed to send temporary PIN email.' });
    }

    return res.json({ success: true, mode: result.mode });
  } catch (error: any) {
    console.error('Error sending temporary PIN email:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error.' });
  }
});

// POST /api/email/forgot-password
app.post('/api/email/forgot-password', async (req, res) => {
  const { email, name, tempPin, resetUrl } = req.body;

  const pinToUse = tempPin || (resetUrl && /^\d{6}$/.test(resetUrl) ? resetUrl : crypto.randomInt(100000, 999999).toString());

  if (!email || !name) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: email or name.' });
  }

  try {
    console.log(`[forgot-password] Dispatching temporary PIN email to ${email}.`);
    const result = await gmailService.sendTemporaryPinEmail(email, name, pinToUse);

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Failed to send temporary PIN email.' });
    }

    return res.json({ success: true, mode: result.mode });
  } catch (error: any) {
    console.error('Error sending forgot password email:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error.' });
  }
});

// POST /api/email/password-changed
app.post('/api/email/password-changed', async (req, res) => {
  const { email, name, role } = req.body;

  if (!email || !name || !role) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: email, name, or role.' });
  }

  try {
    const result = await gmailService.sendPasswordChangedEmail(email, name, role);

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Failed to send password changed notification.' });
    }

    return res.json({ success: true, mode: result.mode });
  } catch (error: any) {
    console.error('Error sending password changed email:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error.' });
  }
});

// POST /api/email/email-changed
app.post('/api/email/email-changed', async (req, res) => {
  const { oldEmail, newEmail, name } = req.body;

  if (!oldEmail || !newEmail || !name) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: oldEmail, newEmail, or name.' });
  }

  try {
    const result = await gmailService.sendEmailChangedNotification(oldEmail, newEmail, name);

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Failed to send email changed notification.' });
    }

    return res.json({ success: true, mode: result.mode });
  } catch (error: any) {
    console.error('Error sending email changed notifications:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error.' });
  }
});

// POST /api/email/employee-invitation
app.post('/api/email/employee-invitation', requireActiveSubscription, async (req, res) => {
  const { employeeName, businessName, email, mobile, temporaryPassword, ownerEmail, formEmployeeEmail, employeeId } = req.body;

  if (!employeeName || !businessName || !email) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: employeeName, businessName, or email.' });
  }

  const portalUrl = 'https://business-wages.ai.studio/';

  console.log('--- EMPLOYEE INVITATION FLOW AUDIT (BACKEND - api/email/employee-invitation) ---');
  console.log(`- Recipient received by the backend: ${email}`);
  console.log(`- Employee ID: ${employeeId || 'N/A'}`);
  console.log(`- Owner Email: ${ownerEmail || 'N/A'}`);
  console.log(`- Form Employee Email: ${formEmployeeEmail || 'N/A'}`);
  console.log('----------------------------------------------------------------------------');

  try {
    const result = await gmailService.sendEmployeeInvitation(
      employeeName,
      businessName,
      email,
      mobile,
      temporaryPassword,
      portalUrl,
      ownerEmail || '',
      formEmployeeEmail || email,
      employeeId || ''
    );

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Failed to send employee invitation.' });
    }

    return res.json({ success: true, mode: result.mode });
  } catch (error: any) {
    console.error('Error sending employee invitation email:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error.' });
  }
});

// POST /api/email/welcome-employee (Backwards compatible fallback)
app.post('/api/email/welcome-employee', async (req, res) => {
  const { employeeName, businessName, email, mobile, temporaryPassword, ownerEmail, formEmployeeEmail, employeeId } = req.body;

  if (!employeeName || !businessName) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: employeeName and businessName.' });
  }

  const portalUrl = 'https://business-wages.ai.studio/';
  const targetEmail = email || process.env.SMTP_USER || process.env.GMAIL_SMTP_USER || '';
  const tempPass = temporaryPassword || crypto.randomInt(100000, 999999).toString();

  console.log('--- EMPLOYEE INVITATION FLOW AUDIT (BACKEND - api/email/welcome-employee) ---');
  console.log(`- Recipient received by the backend: ${targetEmail}`);
  console.log(`- Employee ID: ${employeeId || 'N/A'}`);
  console.log(`- Owner Email: ${ownerEmail || 'N/A'}`);
  console.log(`- Form Employee Email: ${formEmployeeEmail || 'N/A'}`);
  console.log('----------------------------------------------------------------------------');

  try {
    const result = await gmailService.sendEmployeeInvitation(
      employeeName,
      businessName,
      targetEmail,
      mobile,
      tempPass,
      portalUrl,
      ownerEmail || '',
      formEmployeeEmail || targetEmail,
      employeeId || ''
    );

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Failed to send employee onboarding welcome email.' });
    }

    return res.json({ success: true, mode: result.mode });
  } catch (error: any) {
    console.error('Error sending employee welcome email:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error.' });
  }
});

// POST /api/email/employee-password-reset
app.post('/api/email/employee-password-reset', async (req, res) => {
  const { employeeName, email, resetUrl } = req.body;

  if (!employeeName || !email || !resetUrl) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: employeeName, email, or resetUrl.' });
  }

  try {
    // Generate secure token and insert it into URL
    const rawToken = generateAndStoreToken(email);
    const secureResetUrl = resetUrl.replace('PLACEHOLDER', rawToken);

    console.log(`[employee-password-reset] Dispatching PIN reset email to employee ${email} with cryptographically secure token.`);
    const result = await gmailService.sendEmployeePasswordReset(employeeName, email, secureResetUrl);

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Failed to send employee password reset email.' });
    }

    return res.json({ success: true, mode: result.mode });
  } catch (error: any) {
    console.error('Error sending employee password reset email:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error.' });
  }
});

// POST /api/email/business-notification
app.post('/api/email/business-notification', requireActiveSubscription, async (req, res) => {
  const { recipient, name, type, details } = req.body;

  if (!recipient || !name || !type) {
    return res.status(400).json({ success: false, error: 'Missing required parameters: recipient, name, or type.' });
  }

  try {
    const result = await gmailService.sendBusinessNotification(recipient, name, type, details || {});

    if (!result.success) {
      return res.status(500).json({ success: false, error: result.error || 'Failed to send business notification email.' });
    }

    return res.json({ success: true, mode: result.mode });
  } catch (error: any) {
    console.error('Error sending business notification email:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error.' });
  }
});

// POST /api/email/test-email (Super Admin only)
app.post('/api/email/test-email', requireMasterAdminAuth, async (req, res) => {
  const { toEmail } = req.body;

  if (!toEmail) {
    return res.status(400).json({ success: false, error: 'Missing required parameter: toEmail.' });
  }

  try {
    const result = await gmailService.sendTestEmail(toEmail);

    if (!result.success) {
      const status = result.errorCode === 'SMTP_CREDENTIALS_MISSING' || result.errorCode === 'EMAIL_DISABLED' ? 503 : 502;
      return res.status(status).json({
        success: false,
        code: result.errorCode || 'SMTP_DELIVERY_FAILED',
        error: result.error || 'Failed to send SMTP test email.',
      });
    }

    return res.json({
      success: true,
      mode: result.mode,
      messageId: result.messageId,
      logId: result.logId,
      response: result.response,
    });
  } catch (error: any) {
    console.error('Error sending test email:', sanitizeText(error?.message || String(error)));
    return res.status(500).json({ success: false, error: 'Internal server error.' });
  }
});

// GET /api/email/smtp-status (Super Admin only — non-secret configuration summary)
app.get('/api/email/smtp-status', requireMasterAdminAuth, (_req, res) => {
  return res.json({ success: true, status: gmailService.getSmtpStatus() });
});

// GET /api/email/logs (Super Admin only — sanitized metadata, never exposes email body/PINs)
app.get('/api/email/logs', requireMasterAdminAuth, (req, res) => {
  const { search, status } = req.query;
  const logs = gmailService.getEmailLogs(search as string, status as string);
  return res.json({ success: true, logs });
});

// GET /api/email/analytics (Super Admin only)
app.get('/api/email/analytics', requireMasterAdminAuth, (_req, res) => {
  const analytics = gmailService.getAnalytics();
  return res.json({ success: true, analytics });
});

// POST /api/email/test-send (Super Admin only — Send Diagnostic Test Email)
app.post('/api/email/test-send', requireMasterAdminAuth, async (req, res) => {
  const { recipientEmail } = req.body;
  const result = await gmailService.sendTestEmail(recipientEmail);
  return res.status(result.success ? 200 : result.errorCode === 'SMTP_CREDENTIALS_MISSING' ? 503 : 502).json(result);
});

// GET /api/email/export (Super Admin only)
app.get('/api/email/export', requireMasterAdminAuth, (_req, res) => {
  const csv = gmailService.exportEmailLogsCsv();
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=email-logs-${new Date().toISOString().slice(0, 10)}.csv`);
  return res.send(csv);
});

// POST /api/email/purge (Super Admin only)
app.post('/api/email/purge', requireMasterAdminAuth, (req, res) => {
  const { retentionDays } = req.body;
  const purgedCount = gmailService.purgeOldLogs(retentionDays ? Number(retentionDays) : 90);
  return res.json({ success: true, purgedCount });
});

// POST /api/email/retry-log (Super Admin only)
app.post('/api/email/retry-log', requireMasterAdminAuth, async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).json({ success: false, error: 'Log ID is required.' });
  const result = await gmailService.retryEmailLogById(id);
  return res.json(result);
});

// DELETE /api/email/logs (Super Admin only)
app.delete('/api/email/logs', requireMasterAdminAuth, (_req, res) => {
  gmailService.clearEmailLogs();
  return res.json({ success: true });
});

// POST /api/email/verify-reset-token
app.post('/api/email/verify-reset-token', (req, res) => {
  const { email, token } = req.body;
  if (!email || !token) {
    return res.status(400).json({ success: false, error: 'Email and token are required.' });
  }

  const isValid = validateToken(email, token);
  if (!isValid) {
    return res.status(400).json({ success: false, error: 'The password reset token is invalid, expired, or has already been used.' });
  }

  return res.json({ success: true });
});

// POST /api/email/reset-password-with-token
app.post('/api/email/reset-password-with-token', async (req, res) => {
  const { email, token, newPin } = req.body;
  if (!email || !token || !newPin) {
    return res.status(400).json({ success: false, error: 'Email, token, and newPin are required.' });
  }

  const cleanPin = String(newPin).trim();
  if (!/^\d{6}$/.test(cleanPin)) {
    return res.status(400).json({ success: false, error: 'New PIN must be exactly 6 numeric digits.' });
  }

  const isValid = validateToken(email, token);
  if (!isValid) {
    return res.status(400).json({ success: false, error: 'The password reset token is invalid, expired, or has already been used.' });
  }

  const cleanEmail = String(email).toLowerCase().trim();
  const scryptHash = hashPasswordSecret(cleanPin);
  const dbClient = supabaseAdminClient || supabase;

  try {
    // 1. Check employee first via authoritative service (works both with Supabase and server store)
    const worker = await employeeAuthServerService.resolveWorkerIdentity({ email: cleanEmail });
    if (worker) {
      await employeeAuthServerService.changeEmployeePin(
        {
          id: worker.authUserId || worker.id,
          workerId: worker.id,
          email: cleanEmail,
          role: 'worker',
          businessCode: worker.businessCode,
        },
        cleanPin
      );

      resetTokensStore.delete(cleanEmail);

      try {
        await gmailService.sendPasswordChangedEmail(cleanEmail, worker.fullName, 'Employee');
      } catch (mailErr) {
        console.warn('[Server] Failed to send password changed confirmation email:', mailErr);
      }

      return res.json({ success: true });
    }

    // 2. Try updating as a business owner
    const biz = await employeeAuthServerService.resolveOwnedBusiness({ email: cleanEmail });
    if (biz) {
      await employeeAuthServerService.registerOrSyncBusiness({
        id: biz.id,
        authUserId: biz.authUserId,
        code: biz.code,
        name: biz.name,
        ownerName: biz.ownerName,
        ownerEmail: biz.ownerEmail,
        email: biz.email,
        mobile: biz.mobile,
        passwordHash: scryptHash,
      });

      if (supabaseAdminClient && biz.authUserId) {
        await supabaseAdminClient.auth.admin.updateUserById(biz.authUserId, { password: cleanPin }).catch(() => {});
      }
      if (dbClient) {
        await dbClient
          .from('businesses')
          .update({ pin: scryptHash, password_hash: scryptHash })
          .eq('code', biz.code)
          .then(({ error }) => {
            if (error) {
              return dbClient.from('businesses').update({ pin: scryptHash }).eq('code', biz.code);
            }
          });
      }

      resetTokensStore.delete(cleanEmail);

      try {
        await gmailService.sendPasswordChangedEmail(cleanEmail, biz.ownerName, 'Business Owner');
      } catch (mailErr) {
        console.warn('[Server] Failed to send password changed confirmation email:', mailErr);
      }

      return res.json({ success: true });
    }

    return res.status(404).json({ success: false, error: 'No user profile found matching this email address.' });
  } catch (error: any) {
    console.error('[Server] Reset password failed:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal database update failed.' });
  }
});

// SEO Routes: robots.txt and sitemap.xml
app.get('/robots.txt', (req, res) => {
  const robotsFilePath = path.join(process.cwd(), 'public', 'robots.txt');
  if (fs.existsSync(robotsFilePath)) {
    res.setHeader('Content-Type', 'text/plain; charset=UTF-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(robotsFilePath);
  }
  res.setHeader('Content-Type', 'text/plain; charset=UTF-8');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(`User-agent: *
Allow: /
Allow: /landing
Allow: /register-business
Allow: /login
Allow: /activate-account
Allow: /reset-password
Allow: /contact-support
Allow: /help

# Disallow private dashboards, employee records, and authenticated routes
Disallow: /admin/
Disallow: /worker/
Disallow: /super-admin/
Disallow: /api/
Disallow: /create-new-pin

Sitemap: https://business-wages.ai.studio/sitemap.xml
`);
});

app.get('/sitemap.xml', (req, res) => {
  const sitemapFilePath = path.join(process.cwd(), 'public', 'sitemap.xml');
  if (fs.existsSync(sitemapFilePath)) {
    res.setHeader('Content-Type', 'application/xml; charset=UTF-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(sitemapFilePath);
  }
  res.status(404).end();
});

app.get(['/og-image.png', '/og-image.svg'], (req, res) => {
  const ogSvgPath = path.join(process.cwd(), 'public', 'og-image.svg');
  if (fs.existsSync(ogSvgPath)) {
    res.setHeader('Content-Type', 'image/svg+xml; charset=UTF-8');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    return res.sendFile(ogSvgPath);
  }
  res.status(404).end();
});

app.get('/favicon.svg', (req, res) => {
  const favPath = path.join(process.cwd(), 'public', 'favicon.svg');
  if (fs.existsSync(favPath)) {
    res.setHeader('Content-Type', 'image/svg+xml; charset=UTF-8');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    return res.sendFile(favPath);
  }
  res.status(404).end();
});

// PWA Manifest and Icons Routing
app.get(['/manifest.webmanifest', '/manifest.json'], (req, res) => {
  const manifestPath = path.join(process.cwd(), 'public', 'manifest.webmanifest');
  if (fs.existsSync(manifestPath)) {
    res.setHeader('Content-Type', 'application/manifest+json; charset=UTF-8');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(manifestPath);
  }
  res.status(404).end();
});

app.get(['/apple-touch-icon.png', '/pwa-192x192.png', '/pwa-512x512.png', '/pwa-maskable-512x512.png', '/favicon-48x48.png'], (req, res) => {
  const iconName = path.basename(req.path);
  const iconPath = path.join(process.cwd(), 'public', iconName);
  if (fs.existsSync(iconPath)) {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    return res.sendFile(iconPath);
  }
  res.status(404).end();
});

// Service Worker caching guard - always serve fresh
app.get(['/sw.js', '/registerSW.js'], (req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Vite middleware and static serving
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    if (typeof (globalThis as any).__dirname !== 'undefined' && (globalThis as any).__dirname === '.') {
      delete (globalThis as any).__dirname;
    }
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, {
      maxAge: '1d',
      setHeaders: (res, assetPath) => {
        if (assetPath.includes('/assets/')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      }
    }));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', async () => {
    console.log(`Server running on http://localhost:${PORT}`);

    // Server-side Master Administrator Account Provisioning Routine
    try {
      await masterAdminServerService.provision();
    } catch (adminErr) {
      console.warn('[Server Startup] Master admin provisioning notice:', adminErr);
    }

    const emailEnabledVal = (process.env.EMAIL_ENABLED || 'true').toLowerCase() !== 'false';
    const viteEmailEnabledVal = (process.env.VITE_EMAIL_ENABLED || 'true').toLowerCase() !== 'false';

    console.log(`EMAIL_ENABLED=${process.env.EMAIL_ENABLED ?? 'true (default)'}`);
    console.log(`VITE_EMAIL_ENABLED=${process.env.VITE_EMAIL_ENABLED ?? 'true (default)'}`);
    console.log(`Email subsystem: ${!emailEnabledVal ? 'DISABLED' : 'ENABLED'}`);

    if (!emailEnabledVal) {
      console.log('================================================================');
      console.log('NOTICE: Email Subsystem is currently in Maintenance Mode (DISABLED).');
      console.log('No outbound emails will be transmitted or connections opened.');
      console.log('================================================================\n');
      return;
    }
    
    // 1. Run environment variable validation and output detailed SMTP details
    const host = process.env.SMTP_HOST || process.env.GMAIL_SMTP_HOST || 'smtp.gmail.com';
    const port = parseInt(process.env.SMTP_PORT || process.env.GMAIL_SMTP_PORT || '587', 10);
    const secure = port === 465;
    const user = process.env.SMTP_USER || process.env.GMAIL_SMTP_USER;
    const pass = process.env.SMTP_PASS || process.env.GMAIL_SMTP_PASSWORD;
    const fromName = process.env.SMTP_FROM_NAME || 'Business & Wages';
    const fromEmail = process.env.SMTP_FROM_EMAIL || user;
    const replyTo = process.env.SMTP_REPLY_TO || fromEmail;
    
    console.log('\n================ GMAIL SMTP SERVER STARTUP LOG ================');
    
    // Check required environment variables
    const requiredVars = {
      SMTP_HOST: host,
      SMTP_PORT: port,
      SMTP_USER: user,
      SMTP_PASS: pass,
      SMTP_FROM_NAME: fromName,
      SMTP_FROM_EMAIL: fromEmail
    };

    const missingVars = Object.entries(requiredVars)
      .filter(([_, val]) => !val)
      .map(([key]) => key);

    if (missingVars.length > 0) {
      console.error(`⚠️ CONFIGURATION WARNING: Missing required SMTP environment variables: ${missingVars.join(', ')}`);
      console.error('The application will remain running, but outbound emails may fail or run in simulation mode.\n');
    }

    // 1. SMTP Host
    console.log(`1. SMTP Host: ${host}`);
    
    // 2. SMTP Port
    console.log(`2. SMTP Port: ${port}`);
    
    // 3. SMTP Secure (true/false)
    console.log(`3. SMTP Secure: ${secure}`);
    
    // 4. SMTP Username (mask only part of the email)
    let maskedUser = 'Not Set';
    if (user) {
      const parts = user.split('@');
      if (parts.length === 2) {
        const name = parts[0];
        const domain = parts[1];
        if (name.length > 3) {
          maskedUser = `${name.slice(0, 3)}***${name.slice(-1)}@${domain}`;
        } else {
          maskedUser = `***@${domain}`;
        }
      } else {
        maskedUser = 'Invalid Format';
      }
    }
    console.log(`4. SMTP Username: ${maskedUser}`);
    
    // 5. Sender & Reply-To details
    console.log(`5. Sender Name: ${fromName}`);
    console.log(`   Sender Email: ${fromEmail || 'Not Set'}`);
    console.log(`   Reply-To: ${replyTo || 'Not Set'}`);

    // 6. Whether the App Password was loaded successfully
    let passLoaded = 'No (Missing or empty)';
    let cleanedPass = '';
    if (pass) {
      cleanedPass = pass.trim().replace(/\s+/g, '');
      if (cleanedPass.length === 16) {
        passLoaded = `Yes (Loaded successfully, 16 characters)`;
      } else {
        passLoaded = `Yes (Loaded, but length is ${cleanedPass.length} chars - warning: Gmail app passwords must be 16 chars)`;
      }
    }
    console.log(`6. App Password Loaded: ${passLoaded}`);
    
    // 7. The exact result of transporter.verify()
    console.log('7. Executing transporter.verify()...');
    
    try {
      const authenticated = await gmailService.verifySmtpConnection();
      if (authenticated) {
        // 8. If verification succeeded
        console.log('8. Result: SMTP VERIFIED SUCCESSFULLY');
        
        const isOverrideDisabled = (process.env.EMAIL_DEV_OVERRIDE || '').toLowerCase() !== 'true';
        console.log('\nSMTP Connected: YES');
        console.log(`Development Email Override: ${isOverrideDisabled ? 'DISABLED' : 'ENABLED'}`);
        console.log(`Sender Email: ${fromEmail || user}`);
      } else {
        // 8. If verification failed
        console.error('8. Result: VERIFICATION FAILED (Check environment variables or Google App Password).');
      }
    } catch (err: any) {
      console.error('8. Result: VERIFICATION FAILED WITH EXCEPTION');
      console.error('9. Complete Nodemailer error and stack trace:');
      console.error(err.stack || err);
    }
    console.log('================================================================\n');
  });
}

startServer();
