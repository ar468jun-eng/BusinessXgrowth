/**
 * Super Administrator Authentication & Authorization Utilities
 * Centralized whitelist management, role resolution, and diagnostic helpers.
 */

export const DEFAULT_SUPER_ADMIN_EMAILS: string[] = [
  'business.wages@gmail.com',
  'ar468jun@gmail.com',
  'tejastratechdistrubutors@gmail.com',
].map((e) => e.toLowerCase().trim());

/**
 * Returns the complete list of authorized Super Admin emails,
 * combining environment configurations with the built-in defaults.
 */
export function getSuperAdminEmails(): string[] {
  let envVal = '';

  if (typeof process !== 'undefined' && process.env) {
    envVal = process.env.VITE_SUPER_ADMIN_EMAILS || process.env.SUPER_ADMIN_EMAILS || '';
  }

  if (!envVal && typeof window !== 'undefined') {
    try {
      envVal =
        (import.meta as any).env?.VITE_SUPER_ADMIN_EMAILS ||
        (import.meta as any).env?.SUPER_ADMIN_EMAILS ||
        '';
    } catch {
      // In non-Vite environments, ignore
    }
  }

  const envList = envVal
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  return Array.from(new Set([...envList, ...DEFAULT_SUPER_ADMIN_EMAILS]));
}

/**
 * Checks whether a given email address is an authorized Super Administrator.
 * Case-insensitive and whitespace-tolerant.
 */
export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email || typeof email !== 'string') return false;
  const normalized = email.trim().toLowerCase();
  return getSuperAdminEmails().includes(normalized);
}

/**
 * Returns a human-friendly display name for an authorized Super Administrator.
 */
export function getSuperAdminDisplayName(email?: string | null): string {
  if (!email) return 'Super Administrator';
  const normalized = email.trim().toLowerCase();
  if (normalized === 'business.wages@gmail.com') return 'Business & Wages Master Admin';
  if (normalized.startsWith('ar468jun')) return 'Super Administrator (Arjun)';
  if (normalized.includes('tejastratech')) return 'Super Administrator (Tejas)';
  return 'Super Administrator';
}
