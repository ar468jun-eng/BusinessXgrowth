import { createClient } from '@supabase/supabase-js';
import { Business, Worker, Attendance, CorrectionRequest, LeaveRequest, Payment } from '../types';

// Safe Node-compatible btoa/atob polyfills
if (typeof btoa === 'undefined') {
  (globalThis as any).btoa = (str: string) => Buffer.from(str, 'binary').toString('base64');
}
if (typeof atob === 'undefined') {
  (globalThis as any).atob = (str: string) => Buffer.from(str, 'base64').toString('binary');
}

// Feature Flags / Configuration for Cloud-Only Mode (Milestone 1.5)
export const CONFIG = {
  CLOUD_ONLY_MODE: true, // Set to false to re-enable local storage persistence, offline queues, background sync, and deferred writes.
};

// Helper to retrieve environment variables safely across client (Vite) and server (Node) environments
const getEnvVar = (name: string): string => {
  if (typeof process !== 'undefined' && process.env && process.env[name]) {
    return process.env[name] || '';
  }
  if (typeof window !== 'undefined' && (import.meta as any).env && (import.meta as any).env[name]) {
    return (import.meta as any).env[name] || '';
  }
  return '';
};

const supabaseUrl = getEnvVar('VITE_SUPABASE_URL') || getEnvVar('SUPABASE_URL');
const supabaseAnonKey = getEnvVar('VITE_SUPABASE_ANON_KEY') || getEnvVar('SUPABASE_ANON_KEY') || getEnvVar('SUPABASE_KEY');

// Safely initialize client without crashing if variables are missing
export const isSupabaseConfigured = !!supabaseUrl && !!supabaseAnonKey;

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

export interface AuthenticatedSession {
  user: any;
  role: 'admin' | 'worker' | 'SUPER_ADMIN';
  businessCode: string;
  token?: string;
}

const AUTH_TOKEN_STORAGE_KEY = 'bw_auth_token';
const AUTH_SESSION_STORAGE_KEY = 'bw_auth_session';

let currentAuthSession: AuthenticatedSession | null = (() => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    const stored = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!stored) return null;
    const parsed = JSON.parse(stored) as AuthenticatedSession;
    if (token) {
      parsed.token = token;
    }
    return parsed;
  } catch {
    return null;
  }
})();

export function getAuthToken(): string | null {
  if (typeof localStorage === 'undefined') return currentAuthSession?.token || null;
  return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || currentAuthSession?.token || null;
}

export function setAuthToken(token: string | null): void {
  if (typeof localStorage === 'undefined') return;
  if (token) {
    localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    if (currentAuthSession) {
      currentAuthSession.token = token;
    }
  } else {
    localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    if (currentAuthSession) {
      delete currentAuthSession.token;
    }
  }
}

export function getActiveAuthSession(): AuthenticatedSession | null {
  if (typeof localStorage !== 'undefined') {
    try {
      const stored = localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
      const token = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as AuthenticatedSession;
        if (token) parsed.token = token;
        currentAuthSession = parsed;
        return parsed;
      }
    } catch {
      return null;
    }
  }
  return currentAuthSession;
}

export function setActiveAuthSession(
  session: AuthenticatedSession | null,
  token?: string | null
): void {
  if (token !== undefined) {
    setAuthToken(token);
  }
  if (session) {
    const activeToken = token !== undefined ? (token || undefined) : (getAuthToken() || session.token);
    currentAuthSession = {
      ...session,
      token: activeToken,
    };
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(currentAuthSession));
      if (activeToken) {
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, activeToken);
      }
    }
  } else {
    currentAuthSession = null;
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  }
}

export async function establishServerSession(
  session: AuthenticatedSession,
  existingToken?: string | null
): Promise<string | null> {
  if (existingToken) {
    setActiveAuthSession(session, existingToken);
  } else {
    setActiveAuthSession(session);
  }

  // Super Admin tokens are issued directly by /api/auth/master-login
  if (session.role === 'SUPER_ADMIN') {
    return existingToken || getAuthToken();
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (existingToken) {
      headers['Authorization'] = `Bearer ${existingToken}`;
    }

    const res = await fetch('/api/auth/establish-session', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        email: session.user?.email || session.user?.emailAddress || '',
        role: session.role,
        businessCode: session.businessCode,
        businessName: session.user?.businessName || session.businessCode,
        fullName: session.user?.fullName || session.user?.name || '',
        userId: session.user?.id || '',
        workerId: session.role === 'worker' ? session.user?.id : undefined,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.success && data.token) {
        setActiveAuthSession(session, data.token);
        return data.token;
      }
    }
  } catch {
    // Offline fallback preserves current token if any
  }

  return getAuthToken();
}

export function getAuthenticatedHeaders(
  extraHeaders: Record<string, string> = {}
): Record<string, string> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export function hashPin(pin: string): string {
  if (!pin) return '';
  if (pin.startsWith('sec_pin_salt_')) {
    return pin;
  }
  return btoa('sec_pin_salt_' + pin);
}

if (!isSupabaseConfigured) {
  console.warn(
    'Supabase environment variables (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY) are not set. ' +
    'The application is running in persistent Offline-Sync Local mode (using localStorage). ' +
    'To connect your real database, define these environment variables in your workspace Secrets.'
  );
}

// ==========================================
// Fallback Local Database (Sync Engine)
// ==========================================
const memoryCache: Record<string, string> = {};

export const getLocalData = <T>(key: string, defaultVal: T): T => {
  if (CONFIG.CLOUD_ONLY_MODE && isSupabaseConfigured) {
    const data = memoryCache[`bw_wages_${key}`];
    return data ? JSON.parse(data) : defaultVal;
  }
  if (typeof localStorage === 'undefined') {
    return defaultVal;
  }
  const data = localStorage.getItem(`bw_wages_${key}`);
  return data ? JSON.parse(data) : defaultVal;
};

export const setLocalData = <T>(key: string, data: T): void => {
  if (CONFIG.CLOUD_ONLY_MODE && isSupabaseConfigured) {
    memoryCache[`bw_wages_${key}`] = JSON.stringify(data);
    return;
  }
  if (typeof localStorage === 'undefined') {
    memoryCache[`bw_wages_${key}`] = JSON.stringify(data);
    return;
  }
  localStorage.setItem(`bw_wages_${key}`, JSON.stringify(data));
};

// Initial Seed Data - Empty to ensure all displayed information comes exclusively from live database
export const INITIAL_BUSINESSES: Business[] = [];
export const INITIAL_WORKERS: Worker[] = [];
export const INITIAL_ATTENDANCE: Attendance[] = [];
export const INITIAL_PAYMENTS: Payment[] = [];
export const INITIAL_CORRECTIONS: CorrectionRequest[] = [];
export const INITIAL_LEAVES: LeaveRequest[] = [];

// Initialize local DB lists
export const initializeOfflineDatabase = () => {
  if (typeof localStorage === 'undefined') {
    return;
  }
  // Clear any legacy mock items from local storage to enforce strict no-mock data rules
  const seedCleanedKey = 'bw_wages_no_mock_v1';
  if (!localStorage.getItem(seedCleanedKey)) {
    ['payments', 'corrections', 'leaves'].forEach(key => {
      localStorage.removeItem(`bw_wages_${key}`);
    });
    localStorage.setItem(seedCleanedKey, 'true');
  }
};

initializeOfflineDatabase();
