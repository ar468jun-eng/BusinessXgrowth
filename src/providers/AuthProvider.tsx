import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  supabase,
  isSupabaseConfigured,
  getActiveAuthSession,
  setActiveAuthSession,
  getAuthToken,
  establishServerSession,
  getAuthenticatedHeaders,
} from '../services/supabaseClient';
import { syncService } from '../services/syncService';
import {
  getSuperAdminEmails,
  isSuperAdminEmail,
  DEFAULT_SUPER_ADMIN_EMAILS,
} from '../services/superAdminAuthUtils';

export { DEFAULT_SUPER_ADMIN_EMAILS };
export const SUPER_ADMIN_EMAILS = getSuperAdminEmails();

export type UserRole = 'SUPER_ADMIN' | 'admin' | 'worker';

export function resolveUserRole(email?: string | null, rawRole?: string | null): UserRole {
  const normalizedEmail = (email || '').trim().toLowerCase();

  // Super Admin privilege requires verified Super Admin email whitelist membership (never trust raw user_metadata claim alone)
  if (normalizedEmail && isSuperAdminEmail(normalizedEmail)) {
    return 'SUPER_ADMIN';
  }

  // Business Owner
  if (rawRole === 'admin' || rawRole === 'owner') {
    return 'admin';
  }

  // Employee
  return 'worker';
}

interface AuthUser {
  id: string;
  name: string;
  email: string;
  businessCode?: string;
  businessName?: string;
  [key: string]: any;
}

interface AuthContextType {
  user: AuthUser | null;
  role: UserRole | null;
  businessCode: string | null;
  loading: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  currentUser: () => AuthUser | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [businessCode, setBusinessCode] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const resolveBusinessCodeForUser = async (userEmail: string, explicitCode?: string | null): Promise<string | null> => {
    if (explicitCode) return explicitCode;
    if (!userEmail || !supabase) return null;

    try {
      // 1. Check if user is a Business Owner
      const { data: bizData } = await supabase
        .from('businesses')
        .select('code')
        .ilike('owner_email', userEmail.trim())
        .limit(1);
      if (bizData && bizData.length > 0 && bizData[0].code) {
        return bizData[0].code;
      }

      // 2. Check if user is an Employee/Worker
      const { data: workerData } = await supabase
        .from('workers')
        .select('business_code')
        .ilike('email_address', userEmail.trim())
        .limit(1);
      if (workerData && workerData.length > 0 && workerData[0].business_code) {
        return workerData[0].business_code;
      }
    } catch (err) {
      console.warn('[AuthProvider] Failed to resolve business code from DB:', err);
    }

    return null;
  };

  const resolveUserAccount = async (userEmail: string, explicitMetadata?: any) => {
    const cleanEmail = (userEmail || '').trim();
    if (!supabase) return null;

    try {
      // 1. Check if user is a Business Owner
      if (cleanEmail) {
        const { data: bizData } = await supabase
          .from('businesses')
          .select('*')
          .or(`owner_email.ilike.${cleanEmail},email.ilike.${cleanEmail}`)
          .limit(1);

        if (bizData && bizData.length > 0) {
          const biz = bizData[0];
          return {
            role: 'admin' as UserRole,
            businessCode: biz.code,
            businessName: biz.name,
            userProps: {
              name: biz.owner_name,
              fullName: biz.owner_name,
              email: biz.owner_email || cleanEmail,
              businessCode: biz.code,
              businessName: biz.name
            }
          };
        }
      }

      // 2. Check if user is an Employee/Worker
      const conditions: string[] = [];
      if (cleanEmail) conditions.push(`email_address.ilike.${cleanEmail}`);
      if (explicitMetadata?.mobileNumber) conditions.push(`mobile_number.eq.${explicitMetadata.mobileNumber}`);
      if (explicitMetadata?.mobile) conditions.push(`mobile_number.eq.${explicitMetadata.mobile}`);
      if (explicitMetadata?.id && typeof explicitMetadata.id === 'string' && explicitMetadata.id.startsWith('EMP-')) {
        conditions.push(`id.eq.${explicitMetadata.id}`);
      }
      if (explicitMetadata?.workerId && typeof explicitMetadata.workerId === 'string') {
        conditions.push(`id.eq.${explicitMetadata.workerId}`);
      }

      if (conditions.length > 0) {
        const { data: workerData } = await supabase
          .from('workers')
          .select('*')
          .or(conditions.join(','))
          .limit(1);

        if (workerData && workerData.length > 0) {
          const w = workerData[0];
          return {
            role: 'worker' as UserRole,
            businessCode: w.business_code,
            businessName: explicitMetadata?.businessName || 'Your Workspace',
            workerRecord: w,
            userProps: {
              id: w.id,
              workerId: w.id,
              name: w.full_name,
              fullName: w.full_name,
              email: w.email_address || cleanEmail,
              mobile: w.mobile_number,
              businessCode: w.business_code,
              profileCompleted: w.profile_completed
            }
          };
        }
      }
    } catch (err) {
      console.warn('[AuthProvider] Failed to resolve user account from DB:', err);
    }

    return null;
  };

  const verifyBackendSession = async (): Promise<boolean> => {
    const token = getAuthToken();
    if (!token) return false;

    try {
      const res = await fetch('/api/auth/session', {
        method: 'GET',
        headers: getAuthenticatedHeaders(),
      });
      if (res.status === 401 || res.status === 403) {
        setActiveAuthSession(null);
        return false;
      }
      if (res.ok) {
        const data = await res.json();
        return Boolean(data.success && data.authenticated);
      }
    } catch {
      // Allow active token if temporarily offline
      return true;
    }
    return false;
  };

  const syncAuthSession = async () => {
    try {
      // 1. Check genuine Supabase Auth session when configured
      if (isSupabaseConfigured && supabase) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const userEmail = session.user.email || '';
          const metadata = session.user.user_metadata || {};
          const storedSession = getActiveAuthSession();

          const effectiveRole = resolveUserRole(userEmail, metadata.role);
          if (effectiveRole === 'SUPER_ADMIN') {
            // Super Admin must have a valid server-issued or Supabase token verified by backend
            const isChangeRequired = storedSession?.user?.mustChangePassword !== undefined
              ? !!storedSession.user.mustChangePassword
              : !!(metadata.must_change_password || metadata.mustChangePassword);

            const superUser: AuthUser = {
              id: session.user.id,
              name: metadata.fullName || metadata.name || 'Master Administrator',
              email: userEmail,
              ...metadata,
              mustChangePassword: isChangeRequired,
              must_change_password: isChangeRequired,
              requiresPinReset: isChangeRequired,
              pinStatus: isChangeRequired ? 'Temporary' : 'Permanent',
              role: 'SUPER_ADMIN',
              businessCode: 'SYSTEM',
              businessName: 'System Platform'
            };

            if (!getAuthToken() && session.access_token) {
              setActiveAuthSession({ user: superUser, role: 'SUPER_ADMIN', businessCode: 'SYSTEM' }, session.access_token);
            }
            setUser(superUser);
            setRole('SUPER_ADMIN');
            setBusinessCode('SYSTEM');
            return;
          }

          const account = await resolveUserAccount(userEmail, metadata);

          if (account?.role === 'worker') {
            const workerUser: AuthUser = {
              ...metadata,
              ...account.userProps,
              authUid: session.user.id,
              id: account.userProps.id,
              workerId: account.userProps.id,
              role: 'worker',
              businessCode: account.businessCode
            };
            await establishServerSession(
              { user: workerUser, role: 'worker', businessCode: account.businessCode },
              getAuthToken() || session.access_token
            );
            setUser(workerUser);
            setRole('worker');
            setBusinessCode(account.businessCode);
            return;
          }

          if (account?.role === 'admin') {
            const adminUser: AuthUser = {
              id: session.user.id,
              ...metadata,
              ...account.userProps,
              role: 'admin',
              businessCode: account.businessCode
            };
            await establishServerSession(
              { user: adminUser, role: 'admin', businessCode: account.businessCode },
              getAuthToken() || session.access_token
            );
            setUser(adminUser);
            setRole('admin');
            setBusinessCode(account.businessCode);
            return;
          }

          const resolvedBizCode = await resolveBusinessCodeForUser(userEmail, metadata.businessCode);
          const fallbackBiz = resolvedBizCode || metadata.businessCode || '';
          const genericUser: AuthUser = {
            id: session.user.id,
            name: metadata.fullName || metadata.name || userEmail.split('@')[0],
            email: userEmail,
            ...metadata,
            role: effectiveRole,
            businessCode: fallbackBiz || undefined,
          };
          if (fallbackBiz) {
            await establishServerSession(
              { user: genericUser, role: effectiveRole, businessCode: fallbackBiz },
              getAuthToken() || session.access_token
            );
          }
          setUser(genericUser);
          setRole(effectiveRole);
          setBusinessCode(fallbackBiz || null);
          return;
        }
      }

      // 2. Check server-verified JWT session (from /api/auth/master-login, /api/biometrics/verify-login, or /api/auth/establish-session)
      const activeSession = getActiveAuthSession();
      if (activeSession && activeSession.user) {
        // Ensure a valid token exists or establish one for workspace users
        if (!getAuthToken() && activeSession.role !== 'SUPER_ADMIN') {
          await establishServerSession(activeSession);
        }

        const isBackendValid = await verifyBackendSession();
        if (!isBackendValid) {
          setActiveAuthSession(null);
          setUser(null);
          setRole(null);
          setBusinessCode(null);
          return;
        }

        const userEmail = activeSession.user.email || activeSession.user.ownerEmail || '';
        const rawRole = activeSession.role || activeSession.user.role;
        const effectiveRole = resolveUserRole(userEmail, rawRole);

        if (effectiveRole === 'SUPER_ADMIN') {
          setUser({
            ...activeSession.user,
            id: activeSession.user.id || 'master-super-admin',
            name: activeSession.user.name || activeSession.user.fullName || 'Master Administrator',
            email: userEmail,
            role: 'SUPER_ADMIN',
            businessCode: 'SYSTEM',
            businessName: 'System Platform'
          });
          setRole('SUPER_ADMIN');
          setBusinessCode('SYSTEM');
          return;
        }

        const account = await resolveUserAccount(userEmail, activeSession.user);

        if (account?.role === 'worker' && account.businessCode && account.businessCode !== 'SYSTEM') {
          const workerId = account.userProps.id;
          setUser({
            ...activeSession.user,
            ...account.userProps,
            id: workerId,
            workerId: workerId,
            role: 'worker',
            businessCode: account.businessCode
          });
          setRole('worker');
          setBusinessCode(account.businessCode);
          return;
        }

        const candidateBizCode =
          account?.businessCode ||
          (await resolveBusinessCodeForUser(userEmail, activeSession.businessCode || activeSession.user.businessCode)) ||
          activeSession.businessCode ||
          '';
        const resolvedBizCode =
          candidateBizCode.toUpperCase() === 'SYSTEM'
            ? ''
            : candidateBizCode.toUpperCase();
        const workerId = activeSession.user.workerId || activeSession.user.id;

        if (effectiveRole === 'worker' && !resolvedBizCode) {
          setActiveAuthSession(null);
          setUser(null);
          setRole(null);
          setBusinessCode(null);
          return;
        }

        setUser({
          ...activeSession.user,
          id: effectiveRole === 'worker' ? workerId : activeSession.user.id,
          workerId: effectiveRole === 'worker' ? workerId : undefined,
          name: activeSession.user.name || activeSession.user.fullName,
          email: userEmail,
          businessCode: resolvedBizCode,
          role: effectiveRole,
        });
        setRole(effectiveRole);
        setBusinessCode(resolvedBizCode || null);
      } else {
        setUser(null);
        setRole(null);
        setBusinessCode(null);
      }
    } catch (err) {
      console.error('Error synchronizing auth session:', err);
    }
  };

  useEffect(() => {
    async function initializeAuth() {
      try {
        await syncAuthSession();

        if (isSupabaseConfigured && supabase) {
          const { data: { subscription } } = supabase.auth.onAuthStateChange(
            async (_event, _session) => {
              await syncAuthSession();
            }
          );

          return () => {
            subscription.unsubscribe();
          };
        }
      } catch (error) {
        console.error('Error during auth initialization:', error);
      } finally {
        setLoading(false);
      }
    }

    initializeAuth();
  }, []);

  useEffect(() => {
    if (businessCode) {
      syncService.migrateLocalData();
      syncService.downloadAndMerge(businessCode, user?.id || undefined, role || undefined);
    }
  }, [businessCode, user, role]);

  const login = async () => {
    setLoading(true);
    try {
      await syncAuthSession();
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      try {
        await fetch('/api/auth/logout', { method: 'POST' });
      } catch {
        // non-blocking
      }
      setActiveAuthSession(null);
      if (isSupabaseConfigured && supabase) {
        await supabase.auth.signOut();
      }
      setUser(null);
      setRole(null);
      setBusinessCode(null);
    } finally {
      setLoading(false);
    }
  };

  const currentUser = () => {
    return user;
  };

  return (
    <AuthContext.Provider value={{ user, role, businessCode, loading, login, logout, currentUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
