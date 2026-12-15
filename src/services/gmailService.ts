import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import { EmailConfig, getDynamicEmailConfig } from './emailConfig';
import { supabase } from './supabaseClient';
import { EmailFeatureManager } from './emailFeatureManager';
import {
  emailLogStore,
  EmailLogRecord,
  generateCorrelationId,
  generateEmailLogId,
} from './emailLogStore';
import { sanitizeText } from './securityUtils';
import masterSystemConfigService from './masterSystemConfigService';

// Load env variables
dotenv.config({ override: true });

export interface ServerEmailLog {
  id: string;
  recipient: string;
  emailType: string;
  subject: string;
  status: 'Delivered' | 'Failed' | 'Simulated';
  timestamp: string;
  errorMessage?: string;
  retryCount: number;
}

export type SmtpErrorCode =
  | 'SMTP_CREDENTIALS_MISSING'
  | 'EMAIL_DISABLED'
  | 'SMTP_DELIVERY_FAILED';

export interface ResolvedSmtpCredentials {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  user: string;
  pass: string;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  source: 'env' | 'master_config';
}

export interface SmtpSendResult {
  success: boolean;
  mode: 'real' | 'simulated';
  errorCode?: SmtpErrorCode;
  error?: string;
  messageId?: string;
  response?: string;
  logId?: string;
}

// Singleton Nodemailer Transporter
let singletonTransporter: nodemailer.Transporter | null = null;
let lastTransporterKey: string | null = null;

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveActiveSmtpCredentials(): ResolvedSmtpCredentials | null {
  const dynConfig = getDynamicEmailConfig();
  const envUser = (process.env.SMTP_USER || process.env.GMAIL_SMTP_USER || '').trim();
  const envPass = (process.env.SMTP_PASS || process.env.GMAIL_SMTP_PASSWORD || '').trim();

  if (envUser && envPass) {
    const port = dynConfig.smtpPort;
    const fromEmail = (process.env.SMTP_FROM_EMAIL || envUser).trim();
    const fromName = (process.env.SMTP_FROM_NAME || 'Business & Wages').trim();
    const replyTo = (process.env.SMTP_REPLY_TO || fromEmail).trim();
    return {
      host: dynConfig.smtpHost,
      port,
      secure: port === 465,
      requireTLS: port === 587,
      user: envUser,
      pass: envPass,
      fromEmail,
      fromName,
      replyTo,
      source: 'env',
    };
  }

  try {
    const masterSmtp = masterSystemConfigService.getSmtpConfig();
    if (masterSmtp.enabled && masterSmtp.user?.trim() && masterSmtp.pass?.trim()) {
      const port = Number(masterSmtp.port || dynConfig.smtpPort || 587);
      const fromEmail = (process.env.SMTP_FROM_EMAIL || masterSmtp.fromEmail || masterSmtp.user).trim();
      const fromName = (process.env.SMTP_FROM_NAME || masterSmtp.fromName || 'Business & Wages').trim();
      const replyTo = (process.env.SMTP_REPLY_TO || fromEmail).trim();
      return {
        host: (masterSmtp.host || dynConfig.smtpHost || 'smtp.gmail.com').trim(),
        port,
        secure: port === 465 ? true : Boolean(masterSmtp.secure),
        requireTLS: port === 587 ? true : Boolean(masterSmtp.requireTLS),
        user: masterSmtp.user.trim(),
        pass: masterSmtp.pass.trim(),
        fromEmail,
        fromName,
        replyTo,
        source: 'master_config',
      };
    }
  } catch {
    // Master config unavailable
  }

  return null;
}

export function hasConfiguredSmtpCredentials(): boolean {
  return resolveActiveSmtpCredentials() !== null;
}

export function isServerEmailEnabled(): boolean {
  return EmailFeatureManager.isEmailEnabled();
}

export function getSmtpConfigurationStatus() {
  const emailEnabled = EmailFeatureManager.isEmailEnabled();
  const creds = resolveActiveSmtpCredentials();
  const dyn = getDynamicEmailConfig();
  return {
    emailEnabled,
    configured: Boolean(emailEnabled && creds),
    host: creds?.host || dyn.smtpHost,
    port: creds?.port || dyn.smtpPort,
    fromEmail: creds?.fromEmail || dyn.senderEmail,
    fromName: creds?.fromName || dyn.senderName,
    source: creds?.source || 'none',
  };
}

function getTransporter(): { transporter: nodemailer.Transporter; creds: ResolvedSmtpCredentials } | null {
  const creds = resolveActiveSmtpCredentials();
  if (!creds) {
    singletonTransporter = null;
    lastTransporterKey = null;
    return null;
  }

  // Clean whitespace from 16-character Google App Passwords
  const cleanedPass = creds.pass.replace(/\s+/g, '');
  const finalPass = cleanedPass.length === 16 ? cleanedPass : creds.pass;

  const transporterKey = `${creds.host}:${creds.port}:${creds.secure}:${creds.user}:${finalPass.length}:${finalPass}`;
  if (transporterKey !== lastTransporterKey || !singletonTransporter) {
    console.log(`[SMTP Engine] Creating Nodemailer transporter for ${creds.host}:${creds.port} (source: ${creds.source})`);
    singletonTransporter = nodemailer.createTransport({
      host: creds.host,
      port: creds.port,
      secure: creds.secure,
      requireTLS: creds.requireTLS,
      auth: {
        user: creds.user,
        pass: finalPass,
      },
      connectionTimeout: getDynamicEmailConfig().timeout,
      socketTimeout: getDynamicEmailConfig().timeout,
    });
    lastTransporterKey = transporterKey;
  }

  return { transporter: singletonTransporter, creds };
}

/**
 * Verify SMTP connection on startup.
 */
export async function verifySMTP(): Promise<{ success: boolean; error?: string; errorCode?: SmtpErrorCode }> {
  if (!EmailFeatureManager.isEmailEnabled()) {
    console.log('[SMTP Startup Check] Email delivery is disabled by system configuration (EMAIL_ENABLED=false). Skipping SMTP verify.');
    return { success: true };
  }

  const active = getTransporter();
  if (!active) {
    const errorMsg = 'SMTP credentials are not configured on the server (set SMTP_USER/SMTP_PASS or GMAIL_SMTP_USER/GMAIL_SMTP_PASSWORD).';
    console.warn(`[SMTP Startup Check] ${errorMsg}`);
    return { success: false, errorCode: 'SMTP_CREDENTIALS_MISSING', error: errorMsg };
  }

  console.log(`[SMTP Startup Check] Verifying SMTP connection to ${active.creds.host}:${active.creds.port} (source: ${active.creds.source})...`);
  try {
    await active.transporter.verify();
    console.log('[SMTP Startup Check] Gmail SMTP Connected and Authenticated Successfully.');
    return { success: true };
  } catch (err: any) {
    const safeErr = sanitizeText(err?.message || String(err));
    console.error('[SMTP Startup Check] Gmail SMTP Verification FAILED:', safeErr);
    return { success: false, errorCode: 'SMTP_DELIVERY_FAILED', error: safeErr };
  }
}

/**
 * Triggers an in-app administrator notification if email delivery repeatedly fails.
 */
async function triggerAdminAlertForFailedEmail(log: EmailLogRecord): Promise<void> {
  console.error(`[ADMIN ALERT] Email delivery repeatedly failed for recipient ${log.recipient_email} (${log.email_type}).`);
  const notifId = `alert-email-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const title = `⚠️ Outbound Email Failure Alert`;
  const message = `Failed to send "${log.subject}" (${log.email_type}) to ${log.recipient_email} after ${log.attempts} attempts. Error: ${log.error_message || 'Unknown SMTP error'}`;

  if (supabase) {
    try {
      await supabase.from('notifications').insert([{
        id: notifId,
        business_id: 'SYSTEM',
        user_id: 'ALL_ADMINS',
        user_role: 'owner',
        type: 'Communication',
        title,
        message,
        is_read: false,
        created_at: new Date().toISOString()
      }]);
    } catch (e) {
      console.warn('[AdminAlert] Supabase notification insert error:', e);
    }
  }
}

/**
 * Background retry engine for pending/retrying emails.
 */
async function processBackgroundEmailRetries(): Promise<void> {
  const now = Date.now();
  const dueLogs = emailLogStore.getRetriesDue(now);

  for (const log of dueLogs) {
    const attempt = log.attempts + 1;
    log.attempts = attempt;
    console.log(`[Background Retry Engine] Executing retry attempt ${attempt}/3 for log ID ${log.id} (${log.recipient_email})`);

    const active = getTransporter();
    if (!active) {
      log.error_message = 'SMTP credentials are not configured on the server.';
      if (attempt >= 3) {
        log.status = 'failed';
        log.next_retry_at = null;
        await emailLogStore.saveLog(log);
        await triggerAdminAlertForFailedEmail(log);
      } else {
        const nextDelay = attempt === 1 ? 30 * 1000 : attempt === 2 ? 120 * 1000 : 600 * 1000;
        log.status = 'retrying';
        log.next_retry_at = Date.now() + nextDelay;
        await emailLogStore.saveLog(log);
      }
      continue;
    }

    try {
      const fromName = log.sender_name_override || active.creds.fromName;
      const replyToAddress = log.reply_to_override || active.creds.replyTo;

      const info = await active.transporter.sendMail({
        from: `"${fromName}" <${active.creds.fromEmail}>`,
        to: log.recipient_email,
        replyTo: replyToAddress,
        subject: log.subject,
        html: log.html_content || '<p>Notification</p>'
      });

      log.status = 'sent';
      log.sent_at = new Date().toISOString();
      log.message_id = info.messageId || null;
      log.error_message = null;
      log.next_retry_at = null;
      await emailLogStore.saveLog(log);
      console.log(`[Background Retry Engine] Retry attempt ${attempt} SUCCESSFUL for ${log.recipient_email}. MessageId: ${info.messageId}`);
    } catch (err: any) {
      const fullError = sanitizeText(err?.message || String(err));
      console.error(`[Background Retry Engine] Attempt ${attempt} failed for ${log.recipient_email}:`, fullError);
      log.error_message = fullError;

      if (attempt >= 3) {
        log.status = 'failed';
        log.next_retry_at = null;
        await emailLogStore.saveLog(log);
        await triggerAdminAlertForFailedEmail(log);
      } else {
        // Schedule retry intervals: 30s after 1st attempt, 2 mins after 2nd attempt, 10 mins after 3rd attempt
        const nextDelay = attempt === 1 ? 30 * 1000 : attempt === 2 ? 120 * 1000 : 600 * 1000;
        log.status = 'retrying';
        log.next_retry_at = Date.now() + nextDelay;
        await emailLogStore.saveLog(log);
        console.log(`[Background Retry Engine] Next retry scheduled in ${nextDelay / 1000}s`);
      }
    }
  }
}

let retryTimer: any = null;
function startEmailRetryEngine() {
  if (retryTimer) return;
  retryTimer = setInterval(() => {
    processBackgroundEmailRetries().catch(err => console.error('[Background Retry Engine] Interval error:', err));
  }, 5000);
  if (typeof retryTimer.unref === 'function') {
    retryTimer.unref();
  }
}
startEmailRetryEngine();

const NO_DEDUP_AND_NO_BODY_LOG_TYPES = new Set([
  'temporary-pin-reset',
  'employee-password-reset',
  'employee-invitation',
]);

/**
 * Base email sender helper that handles logging, status updates, background retry queues, and error boundaries.
 */
async function sendEmailWithRetry(
  to: string,
  subject: string,
  htmlContent: string,
  emailType: string,
  maxRetries: number = 3,
  auditMetadata?: { ownerEmail?: string; formEmployeeEmail?: string; recipientPassedToApi?: string; recipientReceivedByBackend?: string },
  senderNameOverride?: string,
  replyToOverride?: string
): Promise<SmtpSendResult> {
  const dynConfig = getDynamicEmailConfig();
  const active = getTransporter();
  const providerHost = active?.creds.host || dynConfig.smtpHost;

  const emailDevOverride = (process.env.EMAIL_DEV_OVERRIDE || '').toLowerCase() === 'true';
  const devRecipient = process.env.EMAIL_DEV_RECIPIENT || active?.creds.fromEmail || dynConfig.senderEmail;
  const actualRecipient = (emailDevOverride ? devRecipient : to).trim();

  const isSensitivePinEmail = NO_DEDUP_AND_NO_BODY_LOG_TYPES.has(emailType.toLowerCase());
  const logId = generateEmailLogId();
  const correlationId = generateCorrelationId();
  const nowIso = new Date().toISOString();
  const startTime = Date.now();

  const logRecord: EmailLogRecord = {
    id: logId,
    correlation_id: correlationId,
    email_type: emailType,
    recipient_email: actualRecipient,
    subject,
    status: 'queued',
    attempts: 0,
    provider: providerHost,
    error_message: null,
    message_id: null,
    created_at: nowIso,
    queued_at: nowIso,
    sent_at: null,
    delivery_duration_ms: null,
    next_retry_at: null,
    // Never store sensitive PIN/credential email HTML bodies in logs
    html_content: isSensitivePinEmail ? null : htmlContent,
    sender_name_override: senderNameOverride,
    reply_to_override: replyToOverride
  };

  // Duplicate email protection (2-minute window) — bypassed for temporary PIN resets so regenerated PINs always send
  if (!isSensitivePinEmail && emailLogStore.isDuplicateEmail(actualRecipient, subject, emailType, 120000)) {
    console.warn(`[Duplicate Protection] Prevented duplicate email to ${actualRecipient} for subject "${subject}"`);
    logRecord.status = 'sent';
    logRecord.sent_at = new Date().toISOString();
    logRecord.delivery_duration_ms = Date.now() - startTime;
    logRecord.error_message = 'Duplicate email suppressed by 2-minute deduplication window.';
    logRecord.message_id = `duplicate-suppressed-${Date.now()}`;
    await emailLogStore.saveLog(logRecord);
    return {
      success: true,
      mode: 'simulated',
      messageId: logRecord.message_id,
      logId,
      error: 'Duplicate email suppressed by deduplication policy.'
    };
  }

  // Save initial Queued status
  await emailLogStore.saveLog(logRecord);

  if (!EmailFeatureManager.isEmailEnabled()) {
    console.warn(`[Email Feature Manager] Email delivery is disabled. Rejecting outbound email for recipient: ${actualRecipient}`);
    logRecord.status = 'failed';
    logRecord.delivery_duration_ms = Date.now() - startTime;
    logRecord.error_message = 'Email delivery is currently disabled by system configuration (EMAIL_ENABLED=false).';
    await emailLogStore.saveLog(logRecord);
    return {
      success: false,
      mode: 'real',
      errorCode: 'EMAIL_DISABLED',
      error: 'Email delivery is currently disabled by system configuration.',
      response: 'Email delivery is currently disabled by system configuration.',
      logId,
    };
  }

  if (!active) {
    console.error('[Gmail SMTP] SMTP credentials are not configured on the server.');
    logRecord.status = 'failed';
    logRecord.delivery_duration_ms = Date.now() - startTime;
    logRecord.error_message = 'SMTP credentials are not configured on the server.';
    await emailLogStore.saveLog(logRecord);
    return {
      success: false,
      mode: 'real',
      errorCode: 'SMTP_CREDENTIALS_MISSING',
      error: 'SMTP credentials are missing on the server. Configure SMTP_USER and SMTP_PASS (or GMAIL_SMTP_USER and GMAIL_SMTP_PASSWORD) in server secrets.',
      logId,
    };
  }

  // Update status to Sending
  logRecord.status = 'sending';
  logRecord.attempts = 1;
  await emailLogStore.saveLog(logRecord);

  try {
    const fromName = senderNameOverride || active.creds.fromName;
    const fromEmail = active.creds.fromEmail;
    const replyToAddress = replyToOverride || active.creds.replyTo;

    // Include Correlation ID in email headers & HTML footer for auditing
    const footerHtml = `<div style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #94a3b8; font-family: monospace;">Ref CID: ${correlationId} | Business & Wages System</div>`;
    const finalHtml = htmlContent + footerHtml;

    const info = await active.transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: actualRecipient,
      replyTo: replyToAddress,
      subject,
      html: finalHtml,
      headers: {
        'X-Correlation-ID': correlationId
      }
    });

    const acceptedList = Array.isArray(info?.accepted) ? info.accepted : [];
    const rejectedList = Array.isArray(info?.rejected) ? info.rejected : [];
    const smtpAccepted = acceptedList.length > 0 || (Boolean(info?.messageId) && rejectedList.length === 0);

    if (!smtpAccepted) {
      const rejectMsg = `SMTP server rejected recipient (${actualRecipient}).`;
      logRecord.status = 'failed';
      logRecord.delivery_duration_ms = Date.now() - startTime;
      logRecord.error_message = rejectMsg;
      logRecord.next_retry_at = null;
      await emailLogStore.saveLog(logRecord);
      return {
        success: false,
        mode: 'real',
        errorCode: 'SMTP_DELIVERY_FAILED',
        error: rejectMsg,
        logId,
      };
    }

    const endTime = Date.now();
    logRecord.status = 'sent';
    logRecord.sent_at = new Date().toISOString();
    logRecord.delivery_duration_ms = endTime - startTime;
    logRecord.message_id = info.messageId || `msg-${Date.now()}`;
    logRecord.error_message = null;
    logRecord.next_retry_at = null;
    await emailLogStore.saveLog(logRecord);

    console.log(`[SMTP Send Success] Email submitted to ${providerHost} in ${logRecord.delivery_duration_ms}ms (CID: ${correlationId}, MessageId: ${logRecord.message_id})`);

    return {
      success: true,
      mode: 'real',
      messageId: logRecord.message_id,
      response: info.response,
      logId,
    };
  } catch (err: any) {
    const rawError = err?.message || String(err);
    const fullError = sanitizeText(rawError);
    console.error(`[SMTP Send Error] Attempt failed for CID ${correlationId}: ${fullError}`);

    // Never enqueue background retries for temporary PIN emails so invalidated/stale PINs are never sent later
    if (isSensitivePinEmail || maxRetries <= 1) {
      logRecord.status = 'failed';
      logRecord.delivery_duration_ms = Date.now() - startTime;
      logRecord.error_message = fullError;
      logRecord.next_retry_at = null;
      await emailLogStore.saveLog(logRecord);
    } else {
      logRecord.status = 'retrying';
      logRecord.delivery_duration_ms = Date.now() - startTime;
      logRecord.error_message = fullError;
      logRecord.next_retry_at = Date.now() + 30 * 1000;
      await emailLogStore.saveLog(logRecord);
    }

    return {
      success: false,
      mode: 'real',
      errorCode: 'SMTP_DELIVERY_FAILED',
      error: `SMTP email delivery failed: ${fullError}`,
      logId,
    };
  }
}


/**
 * Standard responsive HTML wrapper for templates.
 */
function wrapHtmlTemplate(title: string, bodyContent: string): string {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${title}</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f6f9fc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
      <table border="0" cellpadding="0" cellspacing="0" width="100%" style="table-layout: fixed;">
        <tr>
          <td align="center" style="padding: 24px 0; background-color: #f6f9fc;">
            <!-- Outer Container -->
            <table border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 12px; box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05); overflow: hidden; border: 1px solid #eef2f6;">
              <!-- Header -->
              <tr>
                <td style="padding: 32px 40px; background-color: #6200EE; text-align: center;">
                  <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">Business & Wages</h1>
                  <p style="margin: 4px 0 0 0; color: #e1d5f5; font-size: 14px; font-weight: 500;">Professional Suite</p>
                </td>
              </tr>
              <!-- Body -->
              <tr>
                <td style="padding: 40px 40px 32px 40px; color: #1e293b;">
                  ${bodyContent}
                </td>
              </tr>
              <!-- Footer -->
              <tr>
                <td style="padding: 32px 40px; background-color: #f8fafc; border-top: 1px solid #f1f5f9; text-align: center; color: #64748b; font-size: 12px; line-height: 1.6;">
                  <p style="margin: 0 0 8px 0; font-weight: 700; color: #1e293b; font-size: 14px;">Business & Wages</p>
                  <p style="margin: 0 0 12px 0; color: #64748b;">Empowering enterprises with elegant payroll and operations management.</p>
                  <div style="font-size: 12px; color: #475569; line-height: 1.8;">
                    <p style="margin: 2px 0;"><strong>Email:</strong> <a href="mailto:business.wages@gmail.com" style="color: #6200EE; text-decoration: none; font-weight: 600;">business.wages@gmail.com</a></p>
                    <p style="margin: 2px 0;"><strong>Website:</strong> <a href="https://business-wages.ai.studio/" style="color: #6200EE; text-decoration: none; font-weight: 600;">https://business-wages.ai.studio/</a></p>
                    <p style="margin: 2px 0;"><strong>Support:</strong> <a href="mailto:business.wages@gmail.com" style="color: #6200EE; text-decoration: none; font-weight: 600;">business.wages@gmail.com</a></p>
                  </div>
                  <p style="margin: 20px 0 0 0; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 16px;">This is an automated notification from Business & Wages.</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
    </html>
  `;
}

async function getLatestGitHubReleaseUrl(): Promise<string> {
  try {
    const response = await fetch('https://api.github.com/repos/ar468jun-eng/business-wages/releases/latest', {
      headers: {
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'Business-and-Wages-Server'
      }
    });

    if (response.ok) {
      const data = await response.json();
      const assets = Array.isArray(data.assets) ? data.assets : [];
      const apkAsset = assets.find((asset: any) => {
        const name = (asset.name || '').toLowerCase();
        const contentType = asset.content_type || '';
        return name.endsWith('.apk') || contentType === 'application/vnd.android.package-archive';
      });

      if (apkAsset && apkAsset.browser_download_url) {
        return apkAsset.browser_download_url;
      }
    }
  } catch (err) {
    console.warn('[GmailService] Failed to fetch latest GitHub release for invitation email:', err);
  }

  return 'https://github.com/ar468jun-eng/business-wages/releases/latest';
}

export const gmailService = {
  /**
   * Sends owner welcome email.
   */
  async sendWelcomeEmail(ownerName: string, businessName: string, email: string, mobile: string, portalUrl?: string) {
    const subject = 'Welcome to Business & Wages';
    const targetPortalUrl = 'https://business-wages.ai.studio/';
    const bodyContent = `
      <h2 style="margin: 0 0 20px 0; color: #6200EE; font-size: 20px; font-weight: 700;">Welcome Onboard, ${ownerName}!</h2>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Congratulations on registering your business, <strong>${businessName}</strong>, with Business & Wages. Your professional workplace environment and payroll management suite are now ready for action.</p>
      
      <div style="margin: 24px 0; padding: 20px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
        <h3 style="margin: 0 0 12px 0; color: #1e293b; font-size: 14px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">Account Information</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px; line-height: 1.5;">
          <tr>
            <td style="padding: 4px 0; color: #64748b; width: 140px;"><strong>Business Name:</strong></td>
            <td style="padding: 4px 0; color: #1e293b; font-weight: 500;">${businessName}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;"><strong>Owner Name:</strong></td>
            <td style="padding: 4px 0; color: #1e293b; font-weight: 500;">${ownerName}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;"><strong>Registered Email:</strong></td>
            <td style="padding: 4px 0; color: #1e293b; font-weight: 500;">${email}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;"><strong>Registered Mobile:</strong></td>
            <td style="padding: 4px 0; color: #1e293b; font-weight: 500;">${mobile || 'Not Provided'}</td>
          </tr>
        </table>
      </div>

      <h3 style="margin: 24px 0 12px 0; color: #1e293b; font-size: 15px; font-weight: 600;">Quick Start Steps</h3>
      <ol style="margin: 0 0 24px 0; padding-left: 20px; font-size: 14px; line-height: 1.6; color: #475569;">
        <li style="margin-bottom: 8px;"><strong>Sign in</strong> to your workspace at <a href="${targetPortalUrl}" style="color: #6200EE; text-decoration: none; font-weight: 600;">Business & Wages Dashboard</a>.</li>
        <li style="margin-bottom: 8px;">Navigate to the <strong>Employees</strong> section to add your team members and configure their wage rates.</li>
        <li style="margin-bottom: 8px;">Share your secure, standardized business code with your workers so they can start punching in.</li>
        <li style="margin-bottom: 8px;">Track daily register books and auto-calculate compliant payroll.</li>
      </ol>

      <div style="text-align: center; margin-top: 32px;">
        <a href="${targetPortalUrl}" style="display: inline-block; padding: 12px 24px; background-color: #6200EE; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 14px;">Go to Portal</a>
      </div>
    `;

    return sendEmailWithRetry(email, subject, wrapHtmlTemplate(subject, bodyContent), 'welcome-owner');
  },

  /**
   * Sends Temporary Login PIN email for password reset.
   * Never logs the temporary PIN, bypasses duplicate suppression, and requires direct SMTP submission confirmation.
   */
  async sendTemporaryPinEmail(email: string, name: string, tempPin: string): Promise<SmtpSendResult> {
    if (!/^\d{6}$/.test(String(tempPin || '').trim())) {
      return {
        success: false,
        mode: 'real',
        errorCode: 'SMTP_DELIVERY_FAILED',
        error: 'A valid 6-digit temporary PIN is required.',
      };
    }

    const safeName = escapeHtml(name || 'User');
    const subject = 'Business & Wages – Temporary Login PIN';
    const bodyContent = `
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${safeName}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">A PIN reset has been requested for your Business &amp; Wages account.</p>
      <p style="margin: 0 0 12px 0; font-size: 15px; line-height: 1.6; color: #334155;">Use the temporary 6-digit PIN below to log in:</p>
      
      <div style="text-align: center; margin: 24px 0;">
        <span style="display: inline-block; padding: 14px 28px; background-color: #0f172a; color: #ffffff; font-size: 28px; font-weight: 700; letter-spacing: 6px; border-radius: 12px;">${tempPin}</span>
      </div>

      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">This temporary PIN expires in <strong>30 minutes</strong> and can only be used once.</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">After logging in, you will immediately be asked to create a new 6-digit PIN.</p>
      <p style="margin: 0 0 24px 0; font-size: 15px; line-height: 1.6; color: #334155;">If you did not request this reset, please ignore this email.</p>
      
      <p style="margin: 24px 0 0 0; font-size: 15px; line-height: 1.6; color: #334155;">Regards,<br><strong>Business &amp; Wages</strong></p>
    `;

    return sendEmailWithRetry(email, subject, wrapHtmlTemplate(subject, bodyContent), 'temporary-pin-reset', 1);
  },

  /**
   * Alias/Backwards-compatible forwarder for sendForgotPasswordEmail using Temporary PIN.
   */
  async sendForgotPasswordEmail(email: string, name: string, tempPinOrResetUrl: string, isOwner: boolean) {
    if (!/^\d{6}$/.test(tempPinOrResetUrl)) {
      return {
        success: false,
        mode: 'real' as const,
        error: 'A valid 6-digit temporary PIN is required for password reset.',
      };
    }
    return this.sendTemporaryPinEmail(email, name, tempPinOrResetUrl);
  },

  /**
   * Sends password changed notification.
   */
  async sendPasswordChangedEmail(email: string, name: string, role: string) {
    const subject = 'Security Notification: Password Changed';
    const dateStr = new Date().toLocaleString('en-US', { timeZoneName: 'short' });
    const bodyContent = `
      <h2 style="margin: 0 0 20px 0; color: #b3261e; font-size: 20px; font-weight: 700;">Password Changed Successfully</h2>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">This email confirms that the security password (PIN) for your <strong>${role}</strong> account was changed successfully.</p>
      
      <div style="margin: 24px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 4px 0; color: #64748b; width: 140px;"><strong>Date & Time:</strong></td>
            <td style="padding: 4px 0; color: #1e293b; font-weight: 500;">${dateStr}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;"><strong>Action Status:</strong></td>
            <td style="padding: 4px 0; color: #2b8a3e; font-weight: 600;">Success</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #fff5f5; border-left: 4px solid #c92a2a; padding: 12px 16px; margin: 24px 0; border-radius: 4px; font-size: 14px; color: #c92a2a; line-height: 1.5;">
        <strong>⚠️ Security Warning:</strong> If you did NOT authorize this password change, please contact our support team immediately or request another password reset from the login screen to protect your account.
      </div>
    `;

    return sendEmailWithRetry(email, subject, wrapHtmlTemplate(subject, bodyContent), 'password-changed');
  },

  /**
   * Sends two notifications for changing email address.
   */
  async sendEmailChangedNotification(oldEmail: string, newEmail: string, name: string) {
    const subject = 'Security Notification: Login Email Changed';
    const dateStr = new Date().toLocaleString('en-US', { timeZoneName: 'short' });

    // Email 1: Sent to Old email address
    const bodyContentOld = `
      <h2 style="margin: 0 0 20px 0; color: #b3261e; font-size: 20px; font-weight: 700;">Login Email Has Been Changed</h2>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">The registered email address for your Business & Wages account has been changed to <strong>${newEmail}</strong>.</p>
      
      <div style="margin: 24px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 4px 0; color: #64748b; width: 140px;"><strong>Date & Time:</strong></td>
            <td style="padding: 4px 0; color: #1e293b; font-weight: 500;">${dateStr}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;"><strong>Old Email:</strong></td>
            <td style="padding: 4px 0; color: #64748b; text-decoration: line-through;">${oldEmail}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;"><strong>New Email:</strong></td>
            <td style="padding: 4px 0; color: #1e293b; font-weight: 500;">${newEmail}</td>
          </tr>
        </table>
      </div>

      <div style="background-color: #fff5f5; border-left: 4px solid #c92a2a; padding: 12px 16px; margin: 24px 0; border-radius: 4px; font-size: 14px; color: #c92a2a; line-height: 1.5;">
        <strong>⚠️ Security Alert:</strong> If you did NOT authorize this change, please contact our support team immediately at <a href="mailto:${EmailConfig.senderEmail}" style="color: #c92a2a; font-weight: 600;">${EmailConfig.senderEmail}</a> to secure your account.
      </div>
    `;

    // Email 2: Sent to New email address
    const bodyContentNew = `
      <h2 style="margin: 0 0 20px 0; color: #6200EE; font-size: 20px; font-weight: 700;">Confirm New Associated Email</h2>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">This email confirms that your Business & Wages login credentials have been successfully updated to use this email address.</p>
      
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">You will now use this email address for all future logins, password reset requests, and company notifications.</p>

      <div style="margin: 24px 0; padding: 16px; background-color: #f4fce3; border: 1px solid #d8f5a2; border-radius: 8px; font-size: 14px; color: #2b8a3e;">
        <strong>✅ Verification Complete:</strong> Your new email address is fully linked and active.
      </div>
    `;

    const res1 = await sendEmailWithRetry(oldEmail, 'Security Notification: Login Email Changed', wrapHtmlTemplate(subject, bodyContentOld), 'email-changed-old');
    const res2 = await sendEmailWithRetry(newEmail, 'Security Confirmation: Associated Email Changed', wrapHtmlTemplate('Associated Email Changed', bodyContentNew), 'email-changed-new');

    return {
      success: res1.success && res2.success,
      mode: res1.mode === 'simulated' || res2.mode === 'simulated' ? 'simulated' : 'real',
      error: res1.error || res2.error
    };
  },

  /**
   * Sends employee invitation.
   */
  async sendEmployeeInvitation(
    employeeName: string,
    businessName: string,
    email: string,
    mobile: string,
    temporaryPassword: string,
    portalUrl: string,
    ownerEmail: string = '',
    formEmployeeEmail: string = '',
    employeeId: string = ''
  ) {
    if (!temporaryPassword) {
      return {
        success: false,
        mode: 'real' as const,
        error: 'Temporary password is required for employee invitation.',
      };
    }
    const subject = `You've been invited to join ${businessName}`;
    const tempPass = temporaryPassword;
    const apkDownloadUrl = await getLatestGitHubReleaseUrl();
    const loginUrl = 'https://business-wages.ai.studio/';

    const bodyContent = `
      <div style="text-align: center; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 2px solid #eef2f6;">
        <h2 style="margin: 0; color: #1e293b; font-size: 22px; font-weight: 700;">${businessName}</h2>
        <p style="margin: 4px 0 0 0; color: #64748b; font-size: 13px; font-weight: 500;">Powered by Business & Wages</p>
      </div>

      <p style="margin: 0 0 12px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${employeeName}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Welcome to <strong>${businessName}</strong>. Your employer has created your employee account and it is ready to use.</p>
      
      <div style="margin: 20px 0; padding: 20px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h3 style="margin: 0 0 14px 0; color: #0f172a; font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">Employee Details</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px; line-height: 1.8;">
          <tr>
            <td style="padding: 4px 0; color: #64748b; width: 150px;">🏢 <strong>Business Name:</strong></td>
            <td style="padding: 4px 0; color: #0f172a; font-weight: 600;">${businessName}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;">👤 <strong>Employee Name:</strong></td>
            <td style="padding: 4px 0; color: #0f172a; font-weight: 600;">${employeeName}</td>
          </tr>
          ${employeeId ? `
          <tr>
            <td style="padding: 4px 0; color: #64748b;">🆔 <strong>Employee ID:</strong></td>
            <td style="padding: 4px 0; color: #0f172a; font-weight: 600; font-family: monospace;">${employeeId}</td>
          </tr>
          ` : ''}
          <tr>
            <td style="padding: 4px 0; color: #64748b;">📧 <strong>Registered Email:</strong></td>
            <td style="padding: 4px 0; color: #0f172a; font-weight: 600;">${email}</td>
          </tr>
          <tr>
            <td style="padding: 4px 0; color: #64748b;">🔑 <strong>Temporary PIN:</strong></td>
            <td style="padding: 4px 0;"><span style="display: inline-block; padding: 4px 10px; background-color: #fef2f2; border: 1px solid #fecaca; color: #dc2626; font-weight: 700; font-family: monospace; font-size: 16px; border-radius: 6px; letter-spacing: 2px;">${tempPass}</span></td>
          </tr>
        </table>
      </div>

      <div style="margin: 24px 0;">
        <h3 style="margin: 0 0 8px 0; color: #0f172a; font-size: 15px; font-weight: 700;">SIGN IN</h3>
        <p style="margin: 0 0 8px 0; font-size: 14px; color: #334155;">Use the Business & Wages Employee Portal:</p>
        <p style="margin: 0 0 12px 0; font-size: 14px;">
          <a href="${loginUrl}" style="color: #6200EE; text-decoration: underline; font-weight: 600;">${loginUrl}</a>
        </p>
        <p style="margin: 0 0 16px 0; font-size: 14px; color: #64748b;">Sign in using your registered email address and temporary PIN.</p>
        <div style="text-align: center; margin: 16px 0;">
          <a href="${loginUrl}" style="display: inline-block; width: 100%; max-width: 280px; padding: 14px 24px; background-color: #6200EE; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 15px; text-align: center; box-shadow: 0 2px 4px rgba(98, 0, 238, 0.2);">
            Log in to Employee Portal
          </a>
        </div>
      </div>

      <div style="margin: 24px 0; padding-top: 16px; border-top: 1px solid #e2e8f0;">
        <h3 style="margin: 0 0 8px 0; color: #0f172a; font-size: 15px; font-weight: 700;">ANDROID APP</h3>
        <p style="margin: 0 0 12px 0; font-size: 14px; color: #334155;">Employees can also use the Business & Wages Android application.</p>
        <div style="text-align: center; margin: 12px 0;">
          <a href="${apkDownloadUrl}" style="display: inline-block; width: 100%; max-width: 280px; padding: 12px 24px; background-color: #1e293b; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px; text-align: center;">
            📱 Download the latest Android app
          </a>
        </div>
      </div>

      <div style="margin: 24px 0; padding-top: 16px; border-top: 1px solid #e2e8f0;">
        <h3 style="margin: 0 0 8px 0; color: #0f172a; font-size: 15px; font-weight: 700;">FIRST-TIME SETUP</h3>
        <p style="margin: 0 0 8px 0; font-size: 14px; color: #334155;">When you sign in for the first time you will be asked to:</p>
        <ul style="margin: 0 0 12px 0; padding-left: 20px; font-size: 14px; color: #334155; line-height: 1.6;">
          <li>Change your temporary 6-digit PIN.</li>
          <li>Complete your personal profile (one time only).</li>
        </ul>
        <p style="margin: 0 0 8px 0; font-size: 14px; color: #334155;">After completing these two steps, you will have full access to your employee dashboard.</p>
        <p style="margin: 0; font-size: 14px; color: #64748b;">Your employment information has already been configured by your employer.</p>
      </div>

      <div style="margin: 24px 0; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #64748b;">
        <p style="margin: 0;"><strong>HELP:</strong> If you need assistance accessing your account, please contact your manager or business administrator.</p>
      </div>

      <div style="margin-top: 28px; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 14px; color: #334155;">
        <p style="margin: 0 0 4px 0;">Regards,</p>
        <p style="margin: 0 0 2px 0; font-weight: 700; color: #0f172a;">${businessName}</p>
        <p style="margin: 0; font-size: 12px; color: #64748b;">Powered by Business & Wages</p>
      </div>
    `;

    return sendEmailWithRetry(
      email,
      subject,
      wrapHtmlTemplate(subject, bodyContent),
      'employee-invitation',
      3,
      {
        ownerEmail,
        formEmployeeEmail,
        recipientPassedToApi: email,
        recipientReceivedByBackend: email
      },
      businessName
    );
  },

  /**
   * Sends employee password reset instructions.
   */
  async sendEmployeePasswordReset(employeeName: string, email: string, resetUrl: string) {
    const subject = 'Employee Passcode Reset Request';
    const bodyContent = `
      <h2 style="margin: 0 0 20px 0; color: #6200EE; font-size: 20px; font-weight: 700;">Employee PIN Reset</h2>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${employeeName}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Your employer or you have requested to reset your security login passcode (6-digit PIN) for Business & Wages.</p>
      
      <div style="background-color: #fff9db; border-left: 4px solid #fcc419; padding: 12px 16px; margin: 24px 0; border-radius: 4px; font-size: 14px; color: #665200; line-height: 1.5;">
        <strong>⏱️ Expiration Notice:</strong> This password reset link is secure and will expire in exactly 24 hours.
      </div>

      <p style="margin: 0 0 24px 0; font-size: 15px; line-height: 1.6; color: #334155;">Click the button below to choose your new secure 6-digit passcode:</p>

      <div style="text-align: center; margin: 32px 0;">
        <a href="${resetUrl}" style="display: inline-block; padding: 12px 24px; background-color: #6200EE; color: #ffffff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 14px;">Reset Passcode</a>
      </div>

      <p style="margin: 24px 0 0 0; font-size: 13px; line-height: 1.5; color: #64748b;">If you did not make this request, you can safely ignore this email.</p>
    `;

    return sendEmailWithRetry(email, subject, wrapHtmlTemplate(subject, bodyContent), 'employee-password-reset');
  },

  /**
   * Reusable notification system for various events.
   */
  async sendBusinessNotification(recipient: string, name: string, type: string, details: any) {
    const subjectMap: Record<string, string> = {
      employee_joined: 'Business Notice: New Employee Onboarded',
      employee_accepted_invitation: 'Business Notice: Invitation Accepted',
      payroll_completed: 'Business Notice: Monthly Payroll Snapshots Computed',
      subscription_reminder: 'Business Notice: Subscription Renewal Pending',
      app_update: 'Application Update: Business & Wages Latest Features',
      security_alert: 'Security Alert: Account Access Warning',
    };

    const subject = subjectMap[type] || 'Business Notification';
    let bodyContent = ``;

    switch (type) {
      case 'employee_joined':
        bodyContent = `
          <h2 style="margin: 0 0 20px 0; color: #2b8a3e; font-size: 20px; font-weight: 700;">New Employee Onboarded Successfully</h2>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">A new employee profile has been added to your business database.</p>
          <div style="margin: 24px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
            <p style="margin: 4px 0;"><strong>Employee Name:</strong> ${details.employeeName || 'N/A'}</p>
            <p style="margin: 4px 0;"><strong>Employee Code/ID:</strong> ${details.employeeId || 'N/A'}</p>
            <p style="margin: 4px 0;"><strong>Joining Date:</strong> ${details.joiningDate || 'N/A'}</p>
          </div>
        `;
        break;
      case 'employee_accepted_invitation':
        bodyContent = `
          <h2 style="margin: 0 0 20px 0; color: #2b8a3e; font-size: 20px; font-weight: 700;">Employee Onboarding Invitation Accepted</h2>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">An invited team member has successfully completed activation of their workspace account.</p>
          <div style="margin: 24px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
            <p style="margin: 4px 0;"><strong>Employee Name:</strong> ${details.employeeName || 'N/A'}</p>
            <p style="margin: 4px 0;"><strong>Status:</strong> Active & Authenticated</p>
          </div>
        `;
        break;
      case 'payroll_completed':
        bodyContent = `
          <h2 style="margin: 0 0 20px 0; color: #6200EE; font-size: 20px; font-weight: 700;">Wages & Payroll Computing Completed</h2>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">The payroll process for the recent period was completed successfully. Compliant registers and pay sheets are computed and finalized.</p>
          <div style="margin: 24px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
            <p style="margin: 4px 0;"><strong>Payroll Period:</strong> ${details.period || 'Current Period'}</p>
            <p style="margin: 4px 0;"><strong>Total Wages Payable:</strong> ${details.totalWages || 'N/A'}</p>
            <p style="margin: 4px 0;"><strong>Total Staff Audited:</strong> ${details.totalEmployees || 'N/A'}</p>
          </div>
        `;
        break;
      case 'subscription_reminder':
        bodyContent = `
          <h2 style="margin: 0 0 20px 0; color: #fcc419; font-size: 20px; font-weight: 700;">Subscription Renewal Reminder</h2>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">This is a friendly reminder that your premium subscription for Business & Wages is scheduled to renew shortly to maintain uninterrupted cloud sync services.</p>
          <div style="margin: 24px 0; padding: 16px; background-color: #fff9db; border: 1px solid #fcc419; border-radius: 8px; font-size: 14px; color: #665200;">
            <p style="margin: 4px 0;"><strong>Renewal Date:</strong> ${details.renewalDate || 'N/A'}</p>
            <p style="margin: 4px 0;"><strong>Subscription Tier:</strong> Premium Edition</p>
          </div>
        `;
        break;
      case 'app_update':
        bodyContent = `
          <h2 style="margin: 0 0 20px 0; color: #6200EE; font-size: 20px; font-weight: 700;">New Platform Update Released</h2>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">We have published new features and performance enhancements to your Business & Wages Professional Suite.</p>
          <div style="margin: 24px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
            <p style="margin: 4px 0;"><strong>Release Version:</strong> ${details.version || 'v1.1.0'}</p>
            <p style="margin: 4px 0;"><strong>Key Changes:</strong> ${details.notes || 'Performance and security updates'}</p>
          </div>
        `;
        break;
      case 'security_alert':
        bodyContent = `
          <h2 style="margin: 0 0 20px 0; color: #c92a2a; font-size: 20px; font-weight: 700;">⚠️ Security Notice: Suspicious Login Detected</h2>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">We detected a security access or login update to your account that matches suspicious parameters.</p>
          <div style="margin: 24px 0; padding: 16px; background-color: #fff5f5; border: 1px solid #ffe3e3; border-radius: 8px; font-size: 14px; color: #c92a2a;">
            <p style="margin: 4px 0;"><strong>Ip Address:</strong> ${details.ip || 'Unknown'}</p>
            <p style="margin: 4px 0;"><strong>Location/Device:</strong> ${details.device || 'Web Browser'}</p>
            <p style="margin: 4px 0;"><strong>Time:</strong> ${new Date().toLocaleString()}</p>
          </div>
          <p style="margin: 16px 0 0 0; font-size: 14px; color: #495057;">If this was you, no action is needed. Otherwise, update your passcode immediately.</p>
        `;
        break;
      default:
        bodyContent = `
          <h2 style="margin: 0 0 20px 0; color: #6200EE; font-size: 20px; font-weight: 700;">Business Notification</h2>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${name}</strong>,</p>
          <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">This is an update regarding your workspace environment.</p>
          <div style="margin: 24px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
            <p style="margin: 0;">${details.message || 'No additional details.'}</p>
          </div>
        `;
    }

    return sendEmailWithRetry(recipient, subject, wrapHtmlTemplate(subject, bodyContent), `business-notification-${type}`);
  },

  /**
   * Sends connection test email and returns diagnostic status.
   */
  async sendTestEmail(toEmail?: string) {
    const dynamicCfg = getDynamicEmailConfig();
    const recipient = toEmail || dynamicCfg.senderEmail;
    const testSubject = `🧪 SMTP Diagnostic Test - ${new Date().toLocaleTimeString()}`;
    const testHtml = wrapHtmlTemplate(
      testSubject,
      `
      <h2 style="margin: 0 0 20px 0; color: #2563eb; font-size: 20px; font-weight: 700;">✅ Centralized Email System Diagnostic</h2>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">This test email confirms that your Business & Wages Gmail SMTP email system is fully functional, production-hardened, and secure.</p>
      
      <div style="margin: 24px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px; color: #1e293b;">
        <strong>SMTP Host:</strong> ${dynamicCfg.smtpHost}:${dynamicCfg.smtpPort}<br>
        <strong>Sender Email:</strong> ${dynamicCfg.senderEmail}<br>
        <strong>Timestamp:</strong> ${new Date().toISOString()}<br>
        <strong>Mode:</strong> Production SMTP Pipeline
      </div>

      <p style="margin: 0; font-size: 14px; color: #16a34a; font-weight: bold;">✓ SMTP Service Connected & Verified Healthy</p>
      `
    );

    const isVerified = await this.verifySmtpConnection();
    const sendResult = await sendEmailWithRetry(
      recipient,
      testSubject,
      testHtml,
      'smtp-diagnostic-test'
    );

    const logs = emailLogStore.getLogs();
    const lastSuccessful = logs.find(l => l.status === 'sent' || l.status === 'delivered');

    return {
      success: sendResult.success,
      mode: sendResult.mode,
      errorCode: sendResult.errorCode,
      smtpConnected: isVerified,
      lastSuccessfulAt: lastSuccessful ? lastSuccessful.sent_at : null,
      provider: dynamicCfg.smtpHost,
      messageId: sendResult.messageId,
      logId: sendResult.logId,
      response: sendResult.response,
      error: sendResult.error
    };
  },

  /**
   * Sends Support / Contact Form Request and an automatic confirmation email to customer.
   */
  async sendSupportRequest(data: {
    fullName: string;
    email: string;
    countryCode: string;
    phoneNumber: string;
    businessName?: string;
    subject: string;
    message: string;
    referenceCode?: string;
  }) {
    const safeName = sanitizeText(data.fullName);
    const safeEmail = sanitizeText(data.email);
    const safePhone = sanitizeText(`${data.countryCode} ${data.phoneNumber}`.trim());
    const safeBiz = sanitizeText(data.businessName || 'N/A');
    const safeSubject = sanitizeText(data.subject);
    const safeMessage = sanitizeText(data.message);
    const safeRef = data.referenceCode ? sanitizeText(data.referenceCode) : '';

    const emailSubject = safeRef
      ? `[${safeRef}] [Contact Enquiry - ${safeSubject}] from ${safeName}`
      : `[Support Request - ${safeSubject}] from ${safeName}`;

    const bodyContent = `
      <h2 style="margin: 0 0 20px 0; color: #1d4ed8; font-size: 20px; font-weight: 700;">New Website Contact Enquiry</h2>
      <div style="margin: 20px 0; padding: 20px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; font-size: 14px;">
        ${safeRef ? `<p style="margin: 6px 0;"><strong>Reference Number:</strong> <span style="font-family: monospace; font-weight: 700; color: #1d4ed8;">${safeRef}</span></p>` : ''}
        <p style="margin: 6px 0;"><strong>Full Name:</strong> ${safeName}</p>
        <p style="margin: 6px 0;"><strong>Email Address:</strong> ${safeEmail}</p>
        <p style="margin: 6px 0;"><strong>Phone / WhatsApp:</strong> ${safePhone}</p>
        <p style="margin: 6px 0;"><strong>Business Name:</strong> ${safeBiz}</p>
        <p style="margin: 6px 0;"><strong>Subject:</strong> ${safeSubject}</p>
      </div>
      <h3 style="margin: 20px 0 10px 0; color: #0f172a; font-size: 16px; font-weight: 600;">Message Content</h3>
      <div style="padding: 16px; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; color: #334155;">
        ${safeMessage}
      </div>
    `;

    // 1. Send support notification to business.wages@gmail.com with Reply-To set to customer's email
    const supportResult = await sendEmailWithRetry(
      'business.wages@gmail.com',
      emailSubject,
      wrapHtmlTemplate(emailSubject, bodyContent),
      'support-request',
      3,
      undefined,
      safeName,
      data.email
    );

    // 2. Send automatic support confirmation email to the customer
    const autoReplySubject = safeRef
      ? `[${safeRef}] Thank you for contacting Business & Wages`
      : 'Thank you for contacting Business & Wages';
    const autoReplyBody = `
      <h2 style="margin: 0 0 20px 0; color: #0f766e; font-size: 20px; font-weight: 700;">Enquiry Received</h2>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${safeName}</strong>,</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Thank you for contacting <strong>Business &amp; Wages</strong>. We have received your message regarding <strong>${safeSubject}</strong>.${safeRef ? ` Your reference number is <strong>${safeRef}</strong>.` : ''}</p>
      <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #334155;">Our team is reviewing your enquiry and will respond as soon as possible.</p>

      <div style="margin: 24px 0; padding: 20px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; font-size: 14px;">
        <h3 style="margin: 0 0 10px 0; color: #0f172a; font-size: 14px; font-weight: 700;">Official Business &amp; Wages Contact</h3>
        <p style="margin: 4px 0;"><strong>Email:</strong> <a href="mailto:business.wages@gmail.com" style="color: #1d4ed8; text-decoration: none;">business.wages@gmail.com</a></p>
        <p style="margin: 4px 0;"><strong>WhatsApp:</strong> <a href="https://wa.me/918977944703" style="color: #0f766e; text-decoration: none;">+91 89779 44703</a></p>
        <p style="margin: 4px 0;"><strong>Website:</strong> <a href="https://business-wages.ai.studio/" style="color: #1d4ed8; text-decoration: none;">https://business-wages.ai.studio/</a></p>
        <p style="margin: 4px 0;"><strong>Support Hours:</strong> Monday – Saturday, 9:00 AM – 6:00 PM</p>
      </div>

      <p style="margin: 24px 0 0 0; font-size: 14px; line-height: 1.6; color: #334155;">Regards,<br><strong>Business &amp; Wages Team</strong></p>
    `;

    let customerAckSent = false;
    let customerAckResult: { success: boolean; mode: 'real' | 'simulated'; messageId?: string; error?: string } = {
      success: false,
      mode: 'real',
      error: 'Customer auto-reply not attempted.',
    };
    try {
      const ackRes = await sendEmailWithRetry(
        data.email,
        autoReplySubject,
        wrapHtmlTemplate(autoReplySubject, autoReplyBody),
        'support-auto-reply',
        3,
        undefined,
        'Business & Wages'
      );
      customerAckResult = ackRes;
      customerAckSent = Boolean(ackRes?.success && ackRes?.mode === 'real');
    } catch (autoReplyErr: any) {
      customerAckResult = { success: false, mode: 'real', error: autoReplyErr?.message || 'Auto-reply failed.' };
      console.warn('[GmailService] Failed to send support auto-reply:', autoReplyErr);
    }

    return {
      ...supportResult,
      adminSubject: emailSubject,
      customerAckSubject: autoReplySubject,
      customerAckSent,
      customerAckResult,
    };
  },

  /**
   * Sends both Admin Alert Email (to business.wages@gmail.com) and Customer Acknowledgement Email
   * for Quote, Consultation, and Service Enquiries.
   */
  async sendLeadEnquiryNotifications(lead: {
    referenceCode: string;
    enquiryType: string;
    businessName: string;
    contactPerson: string;
    businessEmail: string;
    contactPhone?: string | null;
    country: string;
    website?: string | null;
    requiredServices: string[];
    monthlyWorkload: string;
    preferredContactMethod: string;
    consultationWindow?: string | null;
    message: string;
  }): Promise<{
    adminNotified: boolean;
    customerAcknowledged: boolean;
    mode: 'real' | 'simulated';
    adminSubject: string;
    customerSubject: string;
    adminResult: { success: boolean; mode: 'real' | 'simulated'; messageId?: string; error?: string };
    customerResult: { success: boolean; mode: 'real' | 'simulated'; messageId?: string; error?: string };
  }> {
    const safeRef = sanitizeText(lead.referenceCode);
    const safeType = sanitizeText(lead.enquiryType.toUpperCase());
    const safeBiz = sanitizeText(lead.businessName);
    const safeContact = sanitizeText(lead.contactPerson);
    const safeEmail = sanitizeText(lead.businessEmail);
    const safePhone = lead.contactPhone ? sanitizeText(lead.contactPhone) : 'Not provided';
    const safeCountry = sanitizeText(lead.country);
    const safeWebsite = lead.website ? sanitizeText(lead.website) : 'Not provided';
    const safeServices = sanitizeText(lead.requiredServices.map((s) => s.replace(/_/g, ' ')).join(', '));
    const safeWorkload = sanitizeText(lead.monthlyWorkload);
    const safeMethod = sanitizeText(lead.preferredContactMethod.replace(/_/g, ' '));
    const safeWindow = lead.consultationWindow ? sanitizeText(lead.consultationWindow) : 'Not specified';
    const safeMessage = sanitizeText(lead.message);

    const customerWaDigits = (lead.contactPhone || '').replace(/[^\d]/g, '');
    const customerWaLink =
      customerWaDigits.length >= 7 && customerWaDigits.length <= 15
        ? `https://wa.me/${customerWaDigits}?text=${encodeURIComponent(
            `Hello ${lead.contactPerson}, thank you for contacting Business & Wages regarding ${lead.businessName} (Ref: ${lead.referenceCode}).`
          )}`
        : null;

    const adminSubject = `[${safeRef}] New ${safeType} Enquiry — ${safeBiz}`;
    const adminBody = `
      <h2 style="margin: 0 0 16px 0; color: #0f172a; font-size: 20px; font-weight: 700;">New ${safeType} Enquiry Received</h2>
      <div style="margin: 16px 0; padding: 18px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; font-size: 14px; line-height: 1.6;">
        <p style="margin: 4px 0;"><strong>Reference Number:</strong> <span style="font-family: monospace; color: #1d4ed8; font-weight: 700;">${safeRef}</span></p>
        <p style="margin: 4px 0;"><strong>Business Name:</strong> ${safeBiz}</p>
        <p style="margin: 4px 0;"><strong>Contact Person:</strong> ${safeContact}</p>
        <p style="margin: 4px 0;"><strong>Customer Email:</strong> <a href="mailto:${safeEmail}" style="color: #1d4ed8;">${safeEmail}</a></p>
        <p style="margin: 4px 0;"><strong>Phone / WhatsApp:</strong> ${safePhone}${customerWaLink ? ` &nbsp;(<a href="${customerWaLink}" style="color: #0f766e; font-weight: 700;">Open WhatsApp</a>)` : ''}</p>
        <p style="margin: 4px 0;"><strong>Country:</strong> ${safeCountry}</p>
        <p style="margin: 4px 0;"><strong>Website:</strong> ${safeWebsite}</p>
        <p style="margin: 4px 0;"><strong>Requested Services:</strong> ${safeServices}</p>
        <p style="margin: 4px 0;"><strong>Monthly Workload:</strong> ${safeWorkload}</p>
        <p style="margin: 4px 0;"><strong>Preferred Contact:</strong> ${safeMethod}</p>
        <p style="margin: 4px 0;"><strong>Consultation Preference:</strong> ${safeWindow}</p>
      </div>
      <h3 style="margin: 18px 0 8px 0; color: #0f172a; font-size: 15px; font-weight: 600;">Customer Message</h3>
      <div style="padding: 16px; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; color: #334155;">
        ${safeMessage}
      </div>
      <p style="margin: 18px 0 0 0; font-size: 13px; color: #475569;">Manage this lead in the Super Admin Portal &rarr; <strong>Leads &amp; Quotes</strong>.</p>
    `;

    const adminRes = await sendEmailWithRetry(
      'business.wages@gmail.com',
      adminSubject,
      wrapHtmlTemplate(adminSubject, adminBody),
      'lead-admin-notification',
      3,
      undefined,
      safeContact,
      lead.businessEmail
    );

    const officialWaLink = `https://wa.me/918977944703?text=${encodeURIComponent(
      `Hello Business & Wages, following up on my enquiry ${lead.referenceCode} for ${lead.businessName}.`
    )}`;

    const customerSubject = `[${safeRef}] We received your enquiry — Business & Wages`;
    const customerBody = `
      <h2 style="margin: 0 0 16px 0; color: #0f766e; font-size: 20px; font-weight: 700;">Thank You for Contacting Business &amp; Wages</h2>
      <p style="margin: 0 0 14px 0; font-size: 15px; line-height: 1.6; color: #334155;">Hello <strong>${safeContact}</strong>,</p>
      <p style="margin: 0 0 14px 0; font-size: 15px; line-height: 1.6; color: #334155;">We have securely received your ${safeType.toLowerCase()} enquiry for <strong>${safeBiz}</strong>. Please keep your unique reference number below for future communication:</p>
      <div style="margin: 18px 0; padding: 16px 20px; background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; font-weight: 700;">Reference Number</div>
        <div style="font-size: 20px; font-family: monospace; font-weight: 700; color: #0f172a; margin-top: 4px;">${safeRef}</div>
        <div style="font-size: 13px; color: #475569; margin-top: 8px;"><strong>Services:</strong> ${safeServices}</div>
      </div>
      <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">Our team will review your requirements and follow up via your preferred contact method (<strong>${safeMethod}</strong>).</p>
      <div style="margin: 22px 0; padding: 18px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; font-size: 14px; line-height: 1.6;">
        <h3 style="margin: 0 0 8px 0; color: #0f172a; font-size: 14px; font-weight: 700;">Official Business &amp; Wages Contact Details</h3>
        <p style="margin: 4px 0;"><strong>Email:</strong> <a href="mailto:business.wages@gmail.com" style="color: #1d4ed8; text-decoration: none;">business.wages@gmail.com</a></p>
        <p style="margin: 4px 0;"><strong>WhatsApp:</strong> <a href="${officialWaLink}" style="color: #0f766e; text-decoration: none;">+91 89779 44703 (Chat on WhatsApp)</a></p>
        <p style="margin: 4px 0;"><strong>Website:</strong> <a href="https://business-wages.ai.studio/" style="color: #1d4ed8; text-decoration: none;">https://business-wages.ai.studio/</a></p>
      </div>
      <p style="margin: 18px 0 0 0; font-size: 14px; color: #334155;">Best regards,<br><strong>Business &amp; Wages</strong></p>
    `;

    let customerAcknowledged = false;
    let custRes: { success: boolean; mode: 'real' | 'simulated'; messageId?: string; error?: string } = {
      success: false,
      mode: 'real',
      error: 'Customer acknowledgement not attempted.',
    };
    try {
      custRes = await sendEmailWithRetry(
        lead.businessEmail,
        customerSubject,
        wrapHtmlTemplate(customerSubject, customerBody),
        'lead-customer-acknowledgement',
        3,
        undefined,
        'Business & Wages',
        'business.wages@gmail.com'
      );
      customerAcknowledged = Boolean(custRes?.success && custRes?.mode === 'real');
    } catch (err: any) {
      custRes = { success: false, mode: 'real', error: err?.message || 'Customer acknowledgement failed.' };
      console.warn('[GmailService] Customer lead acknowledgement failed:', err);
    }

    return {
      adminNotified: Boolean(adminRes?.success && adminRes?.mode === 'real'),
      customerAcknowledged,
      mode: adminRes?.mode || 'simulated',
      adminSubject,
      customerSubject,
      adminResult: adminRes,
      customerResult: custRes,
    };
  },

  /**
   * Sends a direct Super Admin email reply to a lead from the Leads & Quotes dashboard.
   */
  async sendLeadReplyEmail(data: {
    toEmail: string;
    contactPerson: string;
    businessName: string;
    referenceCode: string;
    subject: string;
    message: string;
  }) {
    const safeRef = sanitizeText(data.referenceCode);
    const safeContact = sanitizeText(data.contactPerson);
    const safeSubject = sanitizeText(data.subject || `Re: [${data.referenceCode}] Your Enquiry with Business & Wages`);
    const safeMessage = sanitizeText(data.message);

    const htmlBody = `
      <p style="margin: 0 0 14px 0; font-size: 15px; color: #334155;">Hello <strong>${safeContact}</strong>,</p>
      <div style="margin: 16px 0; padding: 16px; background-color: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 14px; line-height: 1.7; white-space: pre-wrap; color: #0f172a;">
        ${safeMessage}
      </div>
      <div style="margin: 22px 0 0 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 13px; color: #475569;">
        <p style="margin: 3px 0;"><strong>Reference:</strong> ${safeRef}</p>
        <p style="margin: 3px 0;"><strong>Business &amp; Wages</strong> · <a href="mailto:business.wages@gmail.com" style="color: #1d4ed8;">business.wages@gmail.com</a></p>
        <p style="margin: 3px 0;"><strong>WhatsApp:</strong> <a href="https://wa.me/918977944703" style="color: #0f766e;">+91 89779 44703</a></p>
      </div>
    `;

    return sendEmailWithRetry(
      data.toEmail,
      safeSubject,
      wrapHtmlTemplate(safeSubject, htmlBody),
      'lead-admin-reply',
      3,
      undefined,
      'Business & Wages',
      'business.wages@gmail.com'
    );
  },

  /**
   * Checks whether SMTP credentials are configured on the server.
   */
  hasSmtpCredentials(): boolean {
    return hasConfiguredSmtpCredentials();
  },

  /**
   * Checks whether outbound email delivery is enabled (EMAIL_ENABLED !== 'false').
   */
  isEmailEnabled(): boolean {
    return isServerEmailEnabled();
  },

  /**
   * Returns non-secret SMTP configuration status summary.
   */
  getSmtpStatus() {
    return getSmtpConfigurationStatus();
  },

  /**
   * Verifies the SMTP connection and credentials.
   */
  async verifySmtpConnection() {
    if (!EmailFeatureManager.isEmailEnabled()) {
      console.log('[Gmail SMTP] Email delivery is currently disabled by system configuration (EMAIL_ENABLED=false). SMTP Verification skipped.');
      return true;
    }
    const active = getTransporter();
    if (!active) {
      console.warn('[Gmail SMTP] SMTP credentials missing (SMTP_USER/SMTP_PASS or GMAIL_SMTP_USER/GMAIL_SMTP_PASSWORD).');
      return false;
    }
    try {
      await active.transporter.verify();
      console.log('[Gmail SMTP] Verification SUCCESS: SMTP authenticated successfully and ready to send emails.');
      return true;
    } catch (err: any) {
      const safeErr = sanitizeText(err?.message || String(err));
      console.error('[Gmail SMTP] Connection verification failed:', safeErr);
      return false;
    }
  },

  /**
   * Retrieves sanitized email logs filtered by search and status (never includes body HTML or PINs).
   */
  getEmailLogs(search?: string, status?: string) {
    return emailLogStore.getLogs(search, status);
  },

  /**
   * Manually triggers immediate retry for a specific non-sensitive email log ID.
   */
  async retryEmailLogById(id: string) {
    const log = emailLogStore.getLogById(id);
    if (!log) return { success: false, error: 'Email log record not found' };

    if (!log.html_content) {
      return {
        success: false,
        error: 'Sensitive security emails (such as temporary PINs) cannot be replayed from logs. Request a new PIN reset instead.',
      };
    }

    log.attempts += 1;
    const active = getTransporter();
    if (!active) {
      log.error_message = 'SMTP credentials are missing or disabled on the server.';
      if (log.attempts >= 3) {
        log.status = 'failed';
        log.next_retry_at = null;
        await triggerAdminAlertForFailedEmail(log);
      } else {
        log.status = 'retrying';
        log.next_retry_at = Date.now() + 30 * 1000;
      }
      await emailLogStore.saveLog(log);
      return { success: false, error: log.error_message };
    }

    try {
      const fromName = log.sender_name_override || active.creds.fromName;
      const replyToAddress = log.reply_to_override || active.creds.replyTo;
      const info = await active.transporter.sendMail({
        from: `"${fromName}" <${active.creds.fromEmail}>`,
        to: log.recipient_email,
        replyTo: replyToAddress,
        subject: log.subject,
        html: log.html_content
      });

      log.status = 'sent';
      log.sent_at = new Date().toISOString();
      log.message_id = info.messageId || `msg-${Date.now()}`;
      log.error_message = null;
      log.next_retry_at = null;
      await emailLogStore.saveLog(log);

      return { success: true, messageId: info.messageId, response: info.response };
    } catch (err: any) {
      const fullError = sanitizeText(err?.message || String(err));
      log.error_message = fullError;
      if (log.attempts >= 3) {
        log.status = 'failed';
        log.next_retry_at = null;
        await triggerAdminAlertForFailedEmail(log);
      } else {
        log.status = 'retrying';
        log.next_retry_at = Date.now() + 30 * 1000;
      }
      await emailLogStore.saveLog(log);
      return { success: false, error: fullError };
    }
  },

  /**
   * Clears all email logs.
   */
  clearEmailLogs() {
    emailLogStore.clearLogs();
    return true;
  },

  /**
   * Retrieves current email delivery analytics & health status.
   */
  getAnalytics() {
    return emailLogStore.getAnalytics();
  },

  /**
   * Exports all email logs as CSV string.
   */
  exportEmailLogsCsv(): string {
    const logs = emailLogStore.getLogs();
    const headers = ['Correlation ID', 'Recipient', 'Subject', 'Type', 'Status', 'Attempts', 'SMTP Message ID', 'Queued Time', 'Sent Time', 'Duration (ms)', 'Error'];
    
    const rows = logs.map(l => [
      `"${l.correlation_id || ''}"`,
      `"${l.recipient_email || ''}"`,
      `"${(l.subject || '').replace(/"/g, '""')}"`,
      `"${l.email_type || ''}"`,
      `"${l.status || ''}"`,
      l.attempts || 0,
      `"${l.message_id || ''}"`,
      `"${l.queued_at || l.created_at || ''}"`,
      `"${l.sent_at || ''}"`,
      l.delivery_duration_ms || '',
      `"${(l.error_message || '').replace(/"/g, '""')}"`
    ]);

    return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  },

  /**
   * Automatically purges logs older than retention period (default 90 days).
   */
  purgeOldLogs(retentionDays: number = 90) {
    return emailLogStore.purgeOldLogs(retentionDays);
  },

  /**
   * 1. Wise Payment Instructions Email (when customer initiates Pay with Wise)
   */
  async sendWisePaymentInstructionsEmail(params: {
    to: string;
    businessName: string;
    businessCode: string;
    paymentReference: string;
    wisePaymentUrl: string;
  }) {
    const esc = (v: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const subject = `Wise Payment Instructions ($19.99 USD) — Ref ${params.paymentReference}`;
    const bodyContent = `
      <h2 style="margin: 0 0 16px 0; color: #0f172a; font-size: 20px; font-weight: 700;">Pay with Wise — Subscription Instructions</h2>
      <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Hello <strong>${esc(params.businessName || params.businessCode)}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        You initiated a <strong>$19.99 USD</strong> advance payment for a <strong>30-day</strong> Business &amp; Wages software subscription.
      </p>
      <div style="margin: 20px 0; padding: 18px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 14px;">
        <p style="margin: 4px 0;"><strong>Workspace Code:</strong> ${esc(params.businessCode)}</p>
        <p style="margin: 4px 0;"><strong>Amount Due:</strong> $19.99 USD (Advance payment)</p>
        <p style="margin: 4px 0;"><strong>Billing Period:</strong> 30 days from verified payment date</p>
        <p style="margin: 4px 0;"><strong>Unique Payment Reference:</strong> <span style="font-family: monospace; font-weight: 700; color: #1d4ed8;">${esc(params.paymentReference)}</span></p>
      </div>
      <p style="margin: 0 0 16px 0; font-size: 13px; color: #475569; line-height: 1.6;">
        <strong>Important:</strong> Wise is not an automatic recurring payment provider. After completing your $19.99 USD transfer via Wise, return to your Business &amp; Wages dashboard and submit your Wise transaction reference so our billing team can verify and activate your 30-day access.
      </p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${esc(params.wisePaymentUrl)}" style="display: inline-block; padding: 12px 24px; background-color: #163300; color: #9fe870; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 14px;">Open Wise Payment Link ($19.99 USD)</a>
      </div>
    `;
    return sendEmailWithRetry(
      params.to,
      subject,
      wrapHtmlTemplate(subject, bodyContent),
      'wise-payment-instructions'
    );
  },

  /**
   * 2. Wise Payment Pending Verification Acknowledgement (customer + Super Admin alert)
   */
  async sendWisePaymentPendingEmail(params: {
    to: string;
    businessName: string;
    businessCode: string;
    paymentReference: string;
    customerSubmittedReference: string;
  }) {
    const esc = (v: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const subject = `Payment Pending Verification — Ref ${params.paymentReference}`;
    const bodyContent = `
      <h2 style="margin: 0 0 16px 0; color: #b45309; font-size: 20px; font-weight: 700;">Payment Pending Verification</h2>
      <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Hello <strong>${esc(params.businessName || params.businessCode)}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        We have received your Wise payment confirmation reference. Your payment is currently <strong>pending manual verification</strong> against our Wise account.
      </p>
      <div style="margin: 20px 0; padding: 18px; background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; font-size: 14px; color: #78350f;">
        <p style="margin: 4px 0;"><strong>System Payment Reference:</strong> <span style="font-family: monospace;">${esc(params.paymentReference)}</span></p>
        <p style="margin: 4px 0;"><strong>Your Submitted Wise Reference:</strong> <span style="font-family: monospace;">${esc(params.customerSubmittedReference)}</span></p>
        <p style="margin: 4px 0;"><strong>Amount:</strong> $19.99 USD (30-day advance subscription)</p>
        <p style="margin: 4px 0;"><strong>Status:</strong> Pending Verification</p>
      </div>
      <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.6;">
        Once verified by Business &amp; Wages billing, your 30-day subscription will be activated immediately and you will receive an approval confirmation email.
      </p>
    `;

    const customerRes = await sendEmailWithRetry(
      params.to,
      subject,
      wrapHtmlTemplate(subject, bodyContent),
      'wise-payment-pending'
    );

    // Notify Super Admin (business.wages@gmail.com) so payment can be verified in Wise account
    const adminSubject = `[Action Required] Pending Wise Payment ($19.99 USD) — ${params.businessCode}`;
    const adminBody = `
      <h2 style="margin: 0 0 16px 0; color: #0f172a; font-size: 18px;">New Wise Subscription Payment Awaiting Verification</h2>
      <div style="margin: 16px 0; padding: 16px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 14px;">
        <p style="margin: 4px 0;"><strong>Customer Email:</strong> ${esc(params.to)}</p>
        <p style="margin: 4px 0;"><strong>Workspace:</strong> ${esc(params.businessName)} (${esc(params.businessCode)})</p>
        <p style="margin: 4px 0;"><strong>Amount:</strong> $19.99 USD</p>
        <p style="margin: 4px 0;"><strong>System Reference:</strong> <span style="font-family: monospace;">${esc(params.paymentReference)}</span></p>
        <p style="margin: 4px 0;"><strong>Customer Submitted Reference:</strong> <span style="font-family: monospace;">${esc(params.customerSubmittedReference)}</span></p>
      </div>
      <p style="font-size: 13px; color: #475569;">Please check your Wise account to confirm receipt of $19.99 USD before approving in Super Admin → Wise Payments.</p>
    `;
    void sendEmailWithRetry(
      'business.wages@gmail.com',
      adminSubject,
      wrapHtmlTemplate(adminSubject, adminBody),
      'wise-payment-admin-alert'
    ).catch(() => {});

    return customerRes;
  },

  /**
   * 3. Wise Payment Approval Confirmation Email
   */
  async sendWisePaymentApprovedEmail(params: {
    to: string;
    businessName: string;
    businessCode: string;
    paymentReference: string;
    paidThroughDate: string;
    nextRenewalDate: string;
    verifiedAt: string;
  }) {
    const esc = (v: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const subject = `Payment Approved — Business & Wages Subscription Activated ($19.99 USD)`;
    const bodyContent = `
      <h2 style="margin: 0 0 16px 0; color: #047857; font-size: 20px; font-weight: 700;">Payment Approved; Subscription Activated</h2>
      <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Hello <strong>${esc(params.businessName || params.businessCode)}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Your <strong>$19.99 USD</strong> Wise payment has been verified and your Business &amp; Wages subscription is now active for <strong>30 days</strong>.
      </p>
      <div style="margin: 20px 0; padding: 18px; background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 10px; font-size: 14px; color: #065f46;">
        <p style="margin: 4px 0;"><strong>Payment Reference:</strong> <span style="font-family: monospace;">${esc(params.paymentReference)}</span></p>
        <p style="margin: 4px 0;"><strong>Amount Verified:</strong> $19.99 USD</p>
        <p style="margin: 4px 0;"><strong>Verified Date:</strong> ${esc(new Date(params.verifiedAt).toLocaleString())}</p>
        <p style="margin: 4px 0;"><strong>Paid Through:</strong> ${esc(new Date(params.paidThroughDate).toDateString())}</p>
        <p style="margin: 4px 0;"><strong>Next Renewal Date:</strong> ${esc(new Date(params.nextRenewalDate).toDateString())}</p>
      </div>
      <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.6;">
        Reminder: Wise does not auto-charge recurring renewals. We will send you reminders before your next renewal date.
      </p>
    `;
    return sendEmailWithRetry(
      params.to,
      subject,
      wrapHtmlTemplate(subject, bodyContent),
      'wise-payment-approved'
    );
  },

  /**
   * 4. Wise Payment Rejection Notification Email
   */
  async sendWisePaymentRejectedEmail(params: {
    to: string;
    businessName: string;
    businessCode: string;
    paymentReference: string;
    reviewNote?: string | null;
  }) {
    const esc = (v: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const subject = `Payment Rejected — Action Needed for Ref ${params.paymentReference}`;
    const bodyContent = `
      <h2 style="margin: 0 0 16px 0; color: #be123c; font-size: 20px; font-weight: 700;">Payment Rejected; Please Contact Support</h2>
      <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Hello <strong>${esc(params.businessName || params.businessCode)}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        We could not verify your Wise payment submission for <strong>$19.99 USD</strong>, so your subscription was not activated.
      </p>
      <div style="margin: 20px 0; padding: 18px; background-color: #fff1f2; border: 1px solid #fecdd3; border-radius: 10px; font-size: 14px; color: #881337;">
        <p style="margin: 4px 0;"><strong>Payment Reference:</strong> <span style="font-family: monospace;">${esc(params.paymentReference)}</span></p>
        <p style="margin: 4px 0;"><strong>Status:</strong> Rejected</p>
        ${params.reviewNote ? `<p style="margin: 4px 0;"><strong>Reason:</strong> ${esc(params.reviewNote)}</p>` : ''}
      </div>
      <p style="margin: 0; font-size: 13px; color: #475569; line-height: 1.6;">
        If you believe you already completed the transfer, please contact support at <a href="mailto:business.wages@gmail.com" style="color: #1d4ed8; font-weight: 600;">business.wages@gmail.com</a> with your Wise transfer receipt, or submit a new payment reference in your Subscription dashboard.
      </p>
    `;
    return sendEmailWithRetry(
      params.to,
      subject,
      wrapHtmlTemplate(subject, bodyContent),
      'wise-payment-rejected'
    );
  },

  /**
   * 5. Renewal Reminder Email before 30-day expiry
   */
  async sendSubscriptionRenewalReminderEmail(params: {
    to: string;
    businessName: string;
    businessCode: string;
    renewalDate: string;
    daysLeft: number;
    wisePaymentUrl: string;
  }) {
    const esc = (v: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const subject = `Renewal Reminder: Business & Wages Subscription Expires in ${params.daysLeft} ${
      params.daysLeft === 1 ? 'Day' : 'Days'
    }`;
    const bodyContent = `
      <h2 style="margin: 0 0 16px 0; color: #b45309; font-size: 20px; font-weight: 700;">Subscription Renewal Reminder ($19.99 USD)</h2>
      <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Hello <strong>${esc(params.businessName || params.businessCode)}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Your 30-day Business &amp; Wages subscription is scheduled to expire on <strong>${esc(
          new Date(params.renewalDate).toDateString()
        )}</strong>.
      </p>
      <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Because Wise does not automatically charge recurring payments, please submit your <strong>$19.99 USD</strong> advance payment before expiry to maintain uninterrupted access.
      </p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${esc(params.wisePaymentUrl)}" style="display: inline-block; padding: 12px 24px; background-color: #163300; color: #9fe870; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 14px;">Pay $19.99 USD with Wise</a>
      </div>
    `;
    return sendEmailWithRetry(
      params.to,
      subject,
      wrapHtmlTemplate(subject, bodyContent),
      'wise-renewal-reminder'
    );
  },

  /**
   * 6. Subscription Expired Notification Email
   */
  async sendSubscriptionExpiredEmail(params: {
    to: string;
    businessName: string;
    businessCode: string;
    expiredAt: string;
    wisePaymentUrl: string;
  }) {
    const esc = (v: string) =>
      String(v || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    const subject = `Subscription Expired — Payment Required to Restore Access ($19.99 USD)`;
    const bodyContent = `
      <h2 style="margin: 0 0 16px 0; color: #be123c; font-size: 20px; font-weight: 700;">Subscription Expired; Payment Required to Restore Access</h2>
      <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Hello <strong>${esc(params.businessName || params.businessCode)}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        Your Business &amp; Wages paid subscription expired on <strong>${esc(
          new Date(params.expiredAt).toDateString()
        )}</strong> and paid access has been suspended until your renewal payment is verified.
      </p>
      <p style="margin: 0 0 16px 0; font-size: 14px; line-height: 1.6; color: #334155;">
        All of your business, employee, attendance, and wage records remain safely preserved. To restore full access for 30 days, complete your <strong>$19.99 USD</strong> advance payment via Wise and submit your payment reference in your dashboard.
      </p>
      <div style="text-align: center; margin: 24px 0;">
        <a href="${esc(params.wisePaymentUrl)}" style="display: inline-block; padding: 12px 24px; background-color: #163300; color: #9fe870; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 14px;">Pay $19.99 USD with Wise to Restore Access</a>
      </div>
    `;
    return sendEmailWithRetry(
      params.to,
      subject,
      wrapHtmlTemplate(subject, bodyContent),
      'wise-subscription-expired'
    );
  }
};

export default gmailService;
