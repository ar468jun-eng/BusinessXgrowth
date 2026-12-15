/**
 * Official WhatsApp Business Cloud API Server Service
 *
 * Security & Truthfulness Rules:
 * - Reads credentials EXCLUSIVELY from server-side environment variables
 *   (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_BUSINESS_PHONE).
 * - Never exposes credentials to the browser.
 * - Never simulates or fabricates delivery: only returns status='sent' when
 *   the Meta Graph API responds HTTP 2xx with a confirmed messages[0].id.
 */

export interface WhatsAppConfigStatus {
  configured: boolean;
  hasAccessToken: boolean;
  hasPhoneNumberId: boolean;
  businessNumberDisplay: string;
  businessNumberDigits: string;
  apiVersion: string;
  missingVariables: string[];
}

export interface WhatsAppSendResult {
  success: boolean;
  status: 'sent' | 'failed' | 'unconfigured' | 'skipped_no_consent';
  providerMessageId: string | null;
  errorMessage: string | null;
  recipient: string;
  body: string;
}

const DEFAULT_BUSINESS_DIGITS = '918977944703';
const DEFAULT_BUSINESS_DISPLAY = '+91 89779 44703';

function sanitizeDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

export function getWhatsAppConfigStatus(): WhatsAppConfigStatus {
  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const businessDigits = sanitizeDigits(process.env.WHATSAPP_BUSINESS_PHONE) || DEFAULT_BUSINESS_DIGITS;
  const apiVersion = (process.env.WHATSAPP_API_VERSION || 'v21.0').trim() || 'v21.0';

  const missingVariables: string[] = [];
  if (!accessToken) missingVariables.push('WHATSAPP_ACCESS_TOKEN');
  if (!phoneNumberId) missingVariables.push('WHATSAPP_PHONE_NUMBER_ID');

  return {
    configured: Boolean(accessToken && phoneNumberId),
    hasAccessToken: Boolean(accessToken),
    hasPhoneNumberId: Boolean(phoneNumberId),
    businessNumberDisplay: DEFAULT_BUSINESS_DISPLAY,
    businessNumberDigits: businessDigits,
    apiVersion,
    missingVariables,
  };
}

export async function sendWhatsAppTextMessage(
  toRaw: string,
  messageBody: string
): Promise<WhatsAppSendResult> {
  const recipientDigits = sanitizeDigits(toRaw);
  const trimmedBody = messageBody.trim().slice(0, 4000);

  if (!recipientDigits) {
    return {
      success: false,
      status: 'failed',
      providerMessageId: null,
      errorMessage: 'Recipient phone number must contain 7 to 15 digits with country code.',
      recipient: toRaw || '',
      body: trimmedBody,
    };
  }

  const cfg = getWhatsAppConfigStatus();
  if (!cfg.configured) {
    return {
      success: false,
      status: 'unconfigured',
      providerMessageId: null,
      errorMessage: `WhatsApp Business Cloud API not configured on server (missing: ${cfg.missingVariables.join(', ')}).`,
      recipient: recipientDigits,
      body: trimmedBody,
    };
  }

  const accessToken = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const endpoint = `https://graph.facebook.com/${encodeURIComponent(cfg.apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipientDigits,
        type: 'text',
        text: {
          preview_url: false,
          body: trimmedBody,
        },
      }),
    });

    const payload: any = await response.json().catch(() => null);

    if (!response.ok) {
      const apiErr =
        payload?.error?.message ||
        `WhatsApp Cloud API rejected request with HTTP ${response.status}.`;
      return {
        success: false,
        status: 'failed',
        providerMessageId: null,
        errorMessage: apiErr,
        recipient: recipientDigits,
        body: trimmedBody,
      };
    }

    const messageId = payload?.messages?.[0]?.id || null;
    if (!messageId) {
      return {
        success: false,
        status: 'failed',
        providerMessageId: null,
        errorMessage: 'WhatsApp Cloud API did not return a confirmed provider message ID.',
        recipient: recipientDigits,
        body: trimmedBody,
      };
    }

    return {
      success: true,
      status: 'sent',
      providerMessageId: String(messageId),
      errorMessage: null,
      recipient: recipientDigits,
      body: trimmedBody,
    };
  } catch (err: any) {
    return {
      success: false,
      status: 'failed',
      providerMessageId: null,
      errorMessage: err?.message || 'Network error while calling WhatsApp Business Cloud API.',
      recipient: recipientDigits,
      body: trimmedBody,
    };
  }
}

export const whatsappService = {
  getConfigStatus: getWhatsAppConfigStatus,
  sendTextMessage: sendWhatsAppTextMessage,

  /**
   * Sends a Business WhatsApp alert to Business & Wages (+91 89779 44703) via official Cloud API.
   */
  async sendBusinessLeadAlert(lead: {
    referenceNumber: string;
    enquiryType: string;
    businessName: string;
    contactPerson: string;
    email: string;
    phone?: string | null;
    country: string;
    requestedServices: string[];
    message: string;
  }): Promise<WhatsAppSendResult> {
    const cfg = getWhatsAppConfigStatus();
    const servicesText = (lead.requestedServices || [])
      .map((s) => s.replace(/_/g, ' '))
      .join(', ');
    const snippet = lead.message.trim().slice(0, 320);

    const body = [
      `New ${lead.enquiryType.toUpperCase()} Enquiry — Business & Wages`,
      `Ref: ${lead.referenceNumber}`,
      `Business: ${lead.businessName}`,
      `Contact: ${lead.contactPerson}`,
      `Email: ${lead.email}`,
      `Phone: ${lead.phone || 'Not provided'}`,
      `Country: ${lead.country}`,
      `Services: ${servicesText || 'General'}`,
      `Message: ${snippet}${lead.message.length > 320 ? '…' : ''}`,
    ].join('\n');

    return sendWhatsAppTextMessage(cfg.businessNumberDigits, body);
  },

  /**
   * Sends a Customer WhatsApp acknowledgement ONLY when the customer provided a valid phone
   * number AND explicitly granted WhatsApp consent.
   */
  async sendCustomerAcknowledgement(lead: {
    referenceNumber: string;
    enquiryType: string;
    businessName: string;
    contactPerson: string;
    phone?: string | null;
    whatsappConsent: boolean;
  }): Promise<WhatsAppSendResult> {
    const recipientDigits = sanitizeDigits(lead.phone);
    const body = [
      `Hello ${lead.contactPerson},`,
      `Thank you for contacting Business & Wages regarding ${lead.businessName}.`,
      `Your ${lead.enquiryType} enquiry has been received. Reference Number: ${lead.referenceNumber}.`,
      `Our team will review your request and respond shortly.`,
      `Official Email: business.wages@gmail.com | WhatsApp: +91 89779 44703`,
    ].join('\n');

    if (!lead.whatsappConsent) {
      return {
        success: false,
        status: 'skipped_no_consent',
        providerMessageId: null,
        errorMessage: 'Customer did not opt in to automated WhatsApp acknowledgement.',
        recipient: recipientDigits || lead.phone || '',
        body,
      };
    }

    if (!recipientDigits) {
      return {
        success: false,
        status: 'failed',
        providerMessageId: null,
        errorMessage: 'No valid customer phone/WhatsApp number supplied.',
        recipient: lead.phone || '',
        body,
      };
    }

    return sendWhatsAppTextMessage(recipientDigits, body);
  },
};

export default whatsappService;
