import { emailService } from './emailService';
import { businessService } from './businessService';
import { hashPin } from './supabaseClient';
import { isSuperAdminEmail } from './superAdminAuthUtils';

export type PinResetResultCode =
  | 'PIN_SENT'
  | 'EMAIL_DISABLED'
  | 'SMTP_CREDENTIALS_MISSING'
  | 'EMAIL_DELIVERY_FAILED'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED_ROLE'
  | 'NETWORK_ERROR'
  | 'ACCOUNT_GENERIC';

export interface PinResetResult {
  success: boolean;
  emailSent: boolean;
  pinGenerated?: boolean;
  code: PinResetResultCode;
  message: string;
}

export const PasswordResetService = {
  /**
   * Requests a temporary 6-digit PIN reset for a user (Super Admin, Business Owner, or Employee).
   * Never reports "PIN sent" unless SMTP confirms successful submission.
   */
  async requestTemporaryPinReset(email: string): Promise<PinResetResult> {
    const cleanEmail = email.toLowerCase().trim();
    const genericSentMsg =
      'A temporary 6-digit PIN has been sent to your registered email. Use it to log in and create a new PIN.';
    const genericAccountMsg =
      'If an account is registered with this email address, a temporary 6-digit PIN has been sent.';

    try {
      // 0. Super Administrator PIN Reset (authoritative server-side only; never generate an unsaved client-side PIN)
      if (isSuperAdminEmail(cleanEmail)) {
        try {
          const res = await fetch('/api/auth/master-reset-pin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: cleanEmail }),
          });
          const data = await res.json().catch(() => ({}));

          if (res.ok && data.success && data.emailSent === true) {
            return {
              success: true,
              emailSent: true,
              pinGenerated: true,
              code: 'PIN_SENT',
              message: data.message || genericSentMsg,
            };
          }

          const code: PinResetResultCode =
            data.code === 'EMAIL_DISABLED'
              ? 'EMAIL_DISABLED'
              : data.code === 'SMTP_CREDENTIALS_MISSING'
                ? 'SMTP_CREDENTIALS_MISSING'
                : data.code === 'RATE_LIMITED' || res.status === 429
                  ? 'RATE_LIMITED'
                  : data.code === 'UNAUTHORIZED_ROLE' || res.status === 403
                    ? 'UNAUTHORIZED_ROLE'
                    : 'EMAIL_DELIVERY_FAILED';

          const defaultErrMsg =
            code === 'EMAIL_DISABLED'
              ? 'Outbound email delivery is currently disabled on the server (EMAIL_ENABLED=false). Set EMAIL_ENABLED=true in server environment secrets.'
              : code === 'SMTP_CREDENTIALS_MISSING'
                ? 'Email delivery is not configured: SMTP credentials are missing on the server.'
                : code === 'RATE_LIMITED'
                  ? 'Too many PIN reset requests. Please wait before requesting another temporary PIN.'
                  : data.pinGenerated
                    ? 'A temporary PIN was generated, but email delivery failed via SMTP. Please check server SMTP settings and try again.'
                    : 'Failed to send temporary PIN email via SMTP. Please try again.';

          return {
            success: false,
            emailSent: false,
            pinGenerated: Boolean(data.pinGenerated),
            code,
            message: data.message || data.error || defaultErrMsg,
          };
        } catch (apiErr: any) {
          console.error('[PasswordResetService] Super Admin reset request failed:', apiErr);
          return {
            success: false,
            emailSent: false,
            pinGenerated: false,
            code: 'NETWORK_ERROR',
            message: 'Unable to reach the authentication server to send a temporary PIN. Please try again.',
          };
        }
      }

      // 1. Authoritative server-side PIN reset for Employee or Business Owner
      try {
        const apiRes = await fetch('/api/auth/request-pin-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: cleanEmail }),
        });
        const apiData = await apiRes.json().catch(() => ({}));

        if (apiRes.ok && apiData.success && apiData.emailSent === true) {
          return {
            success: true,
            emailSent: true,
            pinGenerated: true,
            code: 'PIN_SENT',
            message: apiData.message || genericSentMsg,
          };
        }

        if (apiRes.status === 429) {
          return {
            success: false,
            emailSent: false,
            pinGenerated: false,
            code: 'RATE_LIMITED',
            message: apiData.error || 'Too many PIN reset requests. Please wait and try again.',
          };
        }

        if (apiData.code === 'EMAIL_DISABLED' || apiData.code === 'SMTP_CREDENTIALS_MISSING' || apiRes.status === 503) {
          return {
            success: false,
            emailSent: false,
            pinGenerated: false,
            code: apiData.code === 'EMAIL_DISABLED' ? 'EMAIL_DISABLED' : 'SMTP_CREDENTIALS_MISSING',
            message:
              apiData.message ||
              apiData.error ||
              (apiData.code === 'EMAIL_DISABLED'
                ? 'Outbound email delivery is currently disabled on the server (EMAIL_ENABLED=false).'
                : 'Email delivery is not configured on the server (SMTP credentials missing).'),
          };
        }

        if (apiData.code === 'EMAIL_DELIVERY_FAILED' || apiRes.status === 502) {
          return {
            success: false,
            emailSent: false,
            pinGenerated: Boolean(apiData.pinGenerated),
            code: 'EMAIL_DELIVERY_FAILED',
            message:
              apiData.message ||
              apiData.error ||
              'A temporary PIN was generated, but email delivery failed via SMTP.',
          };
        }

        if (apiRes.status === 404) {
          // Account not found in server directory; fall through to local-only owner check or generic response
        }
      } catch (apiErr) {
        console.warn('[PasswordResetService] Backend request-pin-reset error:', apiErr);
      }

      // 2. Fallback for local-only owner accounts not yet synced to server
      const owner = await businessService.getBusinessByEmail(cleanEmail);
      if (owner) {
        const registeredEmail = (owner.ownerEmail || owner.email || cleanEmail).toLowerCase().trim();
        const tempPin = Math.floor(100000 + Math.random() * 900000).toString();
        const hashedTempPin = hashPin(tempPin);

        await businessService.setTemporaryPin(owner.code, tempPin, hashedTempPin);

        const res = await emailService.sendTemporaryPinEmail(
          registeredEmail,
          owner.ownerName || 'Business Owner',
          tempPin
        );
        if (res.success && res.mode === 'real') {
          return {
            success: true,
            emailSent: true,
            pinGenerated: true,
            code: 'PIN_SENT',
            message: genericSentMsg,
          };
        }
        return {
          success: false,
          emailSent: false,
          pinGenerated: true,
          code: 'EMAIL_DELIVERY_FAILED',
          message:
            res.error ||
            'A temporary PIN was generated, but email delivery failed via SMTP. Please try again later.',
        };
      }

      // 3. Account not found (generic message to prevent account enumeration for non-Super-Admin addresses)
      return {
        success: true,
        emailSent: false,
        pinGenerated: false,
        code: 'ACCOUNT_GENERIC',
        message: genericAccountMsg,
      };
    } catch (err: any) {
      console.error('[PasswordResetService] Error during temporary PIN reset:', err);
      return {
        success: false,
        emailSent: false,
        pinGenerated: false,
        code: 'NETWORK_ERROR',
        message: err?.message || 'An unexpected error occurred while processing your request.',
      };
    }
  },

  // Backwards compatibility methods
  async requestBusinessPasswordReset(email: string): Promise<PinResetResult> {
    return this.requestTemporaryPinReset(email);
  },

  async requestWorkerPinReset(email: string): Promise<PinResetResult> {
    return this.requestTemporaryPinReset(email);
  },
};

export default PasswordResetService;
