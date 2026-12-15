/**
 * Official Business & Wages Contact & Communication Constants
 * Used consistently across public pages, confirmation screens, and outbound notifications.
 */
export const OFFICIAL_CONTACT = {
  businessName: 'Business & Wages',
  email: 'business.wages@gmail.com',
  whatsappDisplay: '+91 89779 44703',
  whatsappDigits: '918977944703',
  whatsappUrl: 'https://wa.me/918977944703',
  websiteUrl: 'https://business-wages.ai.studio/',
  supportHours: 'Monday – Saturday, 9:00 AM – 6:00 PM',
} as const;

/**
 * Builds a pre-filled WhatsApp enquiry URL targeting Business & Wages official WhatsApp.
 */
export function buildOfficialWhatsAppUrl(prefillMessage?: string): string {
  const baseUrl = OFFICIAL_CONTACT.whatsappUrl;
  if (!prefillMessage || !prefillMessage.trim()) {
    return baseUrl;
  }
  return `${baseUrl}?text=${encodeURIComponent(prefillMessage.trim())}`;
}

/**
 * Builds a safe WhatsApp chat URL for a customer-supplied phone number (digits only, 7-15 digits).
 * Returns null if the input does not contain a plausible international phone number.
 */
export function buildCustomerWhatsAppUrl(rawPhone?: string | null, prefillMessage?: string): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/[^\d]/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  const base = `https://wa.me/${digits}`;
  if (!prefillMessage || !prefillMessage.trim()) {
    return base;
  }
  return `${base}?text=${encodeURIComponent(prefillMessage.trim())}`;
}
