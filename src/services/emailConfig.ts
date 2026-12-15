import dotenv from 'dotenv';
dotenv.config({ override: true });

export interface EmailConfigType {
  senderName: string;
  senderEmail: string;
  smtpHost: string;
  smtpPort: number;
  replyTo: string;
  timeout: number;
}

/**
 * Resolves SMTP configuration dynamically from server environment variables.
 * Supports SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM_EMAIL, SMTP_FROM_NAME,
 * and maintains full backward compatibility with GMAIL_SMTP_HOST/PORT/USER/PASSWORD.
 */
export function getDynamicEmailConfig(): EmailConfigType {
  const smtpHost = (process.env.SMTP_HOST || process.env.GMAIL_SMTP_HOST || 'smtp.gmail.com').trim();
  const parsedPort = parseInt(process.env.SMTP_PORT || process.env.GMAIL_SMTP_PORT || '587', 10);
  const smtpPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  const envUser = (process.env.SMTP_USER || process.env.GMAIL_SMTP_USER || '').trim();
  const smtpFromEmail = (process.env.SMTP_FROM_EMAIL || envUser || 'business.wages@gmail.com').trim();
  const smtpFromName = (process.env.SMTP_FROM_NAME || 'Business & Wages').trim();
  const smtpReplyTo = (process.env.SMTP_REPLY_TO || smtpFromEmail).trim();

  return {
    senderName: smtpFromName,
    senderEmail: smtpFromEmail,
    smtpHost,
    smtpPort,
    replyTo: smtpReplyTo,
    timeout: 15000, // 15 seconds timeout for SMTP requests
  };
}

export const EmailConfig: EmailConfigType = getDynamicEmailConfig();

export default EmailConfig;
