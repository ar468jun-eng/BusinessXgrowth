/**
 * Security & Sanitization Utilities for Business & Wages
 */

// Sensitive keys/patterns to redact or mask
const SENSITIVE_KEY_PATTERNS = [
  /pass/i,
  /secret/i,
  /token/i,
  /key/i,
  /auth/i,
  /bearer/i,
  /cookie/i,
  /credential/i,
  /session/i,
  /pwd/i
];

/**
 * Masks a secret string showing only the last 4 characters.
 * Example: 'abcdefghijklmnop' -> '************mnop'
 */
export function maskSecret(secret?: string | null): string {
  if (!secret) return '';
  const trimmed = secret.trim();
  if (trimmed.length <= 4) {
    return '****';
  }
  const visible = trimmed.slice(-4);
  const maskedLength = Math.max(8, trimmed.length - 4);
  return '*'.repeat(maskedLength) + visible;
}

/**
 * Redacts secrets from a plain text string or error message.
 */
export function sanitizeText(text?: string | null): string {
  if (!text) return '';
  let sanitized = text;

  // Redact authorization headers / Bearer tokens
  sanitized = sanitized.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]');

  // Redact potential passwords in URLs / SMTP strings (e.g., smtp://user:pass@host)
  sanitized = sanitized.replace(/(smtp:\/\/[^:]+:)([^@]+)(@)/gi, '$1[REDACTED_PASSWORD]$3');

  // Redact common password or key assignments in error stacks or strings (e.g., password=xyz, pass: xyz)
  sanitized = sanitized.replace(/(password|pass|secret|token|apiKey|api_key)\s*[:=]\s*['"]?([^'"\s,;]+)['"]?/gi, '$1=[REDACTED]');

  return sanitized;
}

/**
 * Sanitizes any JavaScript object or error for safe logging.
 */
export function sanitizeLogData(data: any): any {
  if (data === null || data === undefined) return data;

  if (typeof data === 'string') {
    return sanitizeText(data);
  }

  if (data instanceof Error) {
    return {
      name: data.name,
      message: sanitizeText(data.message),
      stack: sanitizeText(data.stack)
    };
  }

  if (Array.isArray(data)) {
    return data.map(sanitizeLogData);
  }

  if (typeof data === 'object') {
    const cleanObj: Record<string, any> = {};
    for (const key of Object.keys(data)) {
      const isSensitive = SENSITIVE_KEY_PATTERNS.some(pattern => pattern.test(key));
      if (isSensitive && typeof data[key] === 'string') {
        cleanObj[key] = maskSecret(data[key]);
      } else {
        cleanObj[key] = sanitizeLogData(data[key]);
      }
    }
    return cleanObj;
  }

  return data;
}
