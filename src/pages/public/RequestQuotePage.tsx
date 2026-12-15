import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  AlertCircle,
  Mail,
  MessageSquare,
  Calendar,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import {
  BUSINESS_SERVICES,
  CONTACT_METHOD_OPTIONS,
  MONTHLY_WORKLOAD_OPTIONS,
  QUOTE_COUNTRIES,
} from '../../data/publicCatalog';
import { OFFICIAL_CONTACT, buildOfficialWhatsAppUrl } from '../../config/businessContact';
import { usePageSeo } from '../../utils/seoManager';

interface RequestQuotePageProps {
  defaultMode?: 'quote' | 'consultation' | 'service';
}

const SERVICE_OPTIONS = [
  { code: 'workforce_software', label: 'Employee & Wage Management Software' },
  ...BUSINESS_SERVICES.map((svc) => ({ code: svc.code, label: svc.name })),
];

function isValidOptionalUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidOptionalPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (!/^[+\d\s().-]{7,32}$/.test(trimmed)) return false;
  const digits = trimmed.replace(/[^\d]/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export default function RequestQuotePage({ defaultMode = 'quote' }: RequestQuotePageProps) {
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'quote' | 'consultation' | 'service'>(defaultMode);

  // All required enquiry fields + optional Customer Phone/WhatsApp + Consultation Preference + Honeypot
  const [businessName, setBusinessName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [country, setCountry] = useState('');
  const [website, setWebsite] = useState('');
  const [requiredServices, setRequiredServices] = useState<string[]>([]);
  const [monthlyWorkload, setMonthlyWorkload] = useState('');
  const [preferredContactMethod, setPreferredContactMethod] = useState('email');
  const [consultationWindow, setConsultationWindow] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [message, setMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submissionReceipt, setSubmissionReceipt] = useState<{
    referenceCode: string;
    acknowledgementSent: boolean;
    acknowledgementNotice: string;
    whatsappUrl: string;
  } | null>(null);

  useEffect(() => {
    setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    const preselected = searchParams.get('service');
    if (preselected && SERVICE_OPTIONS.some((opt) => opt.code === preselected)) {
      setRequiredServices((prev) => (prev.includes(preselected) ? prev : [...prev, preselected]));
      if (defaultMode === 'quote') {
        setMode('service');
      }
    }
  }, [searchParams, defaultMode]);

  usePageSeo({
    title:
      mode === 'consultation'
        ? 'Book a Consultation | Business & Wages'
        : mode === 'service'
          ? 'Service Enquiry & Quotation | Business & Wages'
          : 'Request a Quote | Remote Business Support & Digital Solutions | Business & Wages',
    description:
      'Submit your business requirements to receive a tailored written quotation or schedule an operational consultation with Business & Wages.',
    canonicalPath: mode === 'consultation' ? '/book-consultation' : '/request-quote',
  });

  const toggleService = (code: string) => {
    setRequiredServices((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
    setFieldErrors((prev) => ({ ...prev, requiredServices: '' }));
  };

  const validateForm = () => {
    const errors: Record<string, string> = {};
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!businessName.trim()) errors.businessName = 'Business name is required.';
    if (!contactPerson.trim()) errors.contactPerson = 'Contact person name is required.';
    if (!businessEmail.trim() || !emailPattern.test(businessEmail.trim())) {
      errors.businessEmail = 'Enter a valid business email address.';
    }
    if (contactPhone.trim() && !isValidOptionalPhone(contactPhone)) {
      errors.contactPhone = 'Enter a valid phone or WhatsApp number with country code (7–15 digits).';
    }
    if ((preferredContactMethod === 'whatsapp' || preferredContactMethod === 'phone') && !contactPhone.trim()) {
      errors.contactPhone = 'Please provide your phone / WhatsApp number for your chosen contact method.';
    }
    if (!country) errors.country = 'Please select your country.';
    if (website.trim() && !isValidOptionalUrl(website)) {
      errors.website = 'Enter a valid http:// or https:// website URL.';
    }
    if (requiredServices.length === 0) {
      errors.requiredServices = 'Select at least one service or software track.';
    }
    if (!monthlyWorkload) {
      errors.monthlyWorkload = 'Select an estimated monthly workload or project scope.';
    }
    if (!message.trim() || message.trim().length < 10) {
      errors.message = 'Please share a brief description of your requirements (at least 10 characters).';
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const response = await fetch('/api/leads/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enquiryType: mode,
          businessName: businessName.trim(),
          contactPerson: contactPerson.trim(),
          businessEmail: businessEmail.trim(),
          contactPhone: contactPhone.trim() || undefined,
          country,
          website: website.trim() || undefined,
          requiredServices,
          monthlyWorkload,
          preferredContactMethod,
          consultationWindow: consultationWindow.trim() || undefined,
          whatsappConsent: Boolean(whatsappConsent && contactPhone.trim()),
          message: message.trim(),
          companyWebsiteFax: honeypot,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.success) {
        setServerError(
          payload?.error ||
            `Unable to submit your enquiry right now. Please email ${OFFICIAL_CONTACT.email} or message us on WhatsApp at ${OFFICIAL_CONTACT.whatsappDisplay}.`
        );
        return;
      }

      const fallbackWa = buildOfficialWhatsAppUrl(
        `Hello Business & Wages, I submitted enquiry ${payload.referenceCode} for ${businessName.trim()}.`
      );

      setSubmissionReceipt({
        referenceCode: payload.referenceCode,
        acknowledgementSent: Boolean(payload.acknowledgementSent),
        acknowledgementNotice:
          payload.acknowledgementNotice ||
          (payload.acknowledgementSent
            ? 'An automated confirmation email has been sent to your business email address.'
            : 'Your enquiry has been securely recorded. Retain your reference code or continue on WhatsApp for faster follow-up.'),
        whatsappUrl: payload.whatsappUrl || fallbackWa,
      });

      // Reset form fields
      setBusinessName('');
      setContactPerson('');
      setBusinessEmail('');
      setContactPhone('');
      setCountry('');
      setWebsite('');
      setRequiredServices([]);
      setMonthlyWorkload('');
      setPreferredContactMethod('email');
      setConsultationWindow('');
      setWhatsappConsent(false);
      setMessage('');
      setFieldErrors({});
    } catch {
      setServerError(
        `Network error while submitting your request. Your enquiry was NOT submitted — please check your connection and try again, or contact ${OFFICIAL_CONTACT.email} / WhatsApp ${OFFICIAL_CONTACT.whatsappDisplay}.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const officialWhatsAppHref = buildOfficialWhatsAppUrl(
    'Hello Business & Wages, I would like to request a quote or book a consultation for my business.'
  );

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-5">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'quote', label: 'Request a Quote' },
                { id: 'consultation', label: 'Book a Consultation' },
                { id: 'service', label: 'Service Enquiry' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  mode === tab.id
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight">
              {mode === 'consultation'
                ? 'Schedule an Operational Consultation'
                : mode === 'service'
                  ? 'Submit a Service Enquiry'
                  : 'Request a Custom Business Quotation'}
            </h1>
            <p className="text-base text-slate-600 leading-relaxed">
              {mode === 'consultation'
                ? 'Share your operational goals and preferred time window. Our team will review your requirements and confirm a structured consultation.'
                : 'Tell us about your business, required services, and monthly workload. We respond with a clear, written scope and quotation.'}
            </p>
          </div>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Form Column */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
            {submissionReceipt ? (
              <div className="space-y-6 py-4" id="quote_submission_confirmation">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-7 h-7 text-[#0F766E] shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <h2 className="font-display font-bold text-2xl text-[#0F172A]">
                      Enquiry Received Securely
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Thank you for contacting {OFFICIAL_CONTACT.businessName}. Your submission has been saved in our private administrative system for review.
                    </p>
                  </div>
                </div>

                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-5 space-y-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 block">
                    Unique Reference Number
                  </span>
                  <p className="font-mono-code text-xl font-bold text-[#0F172A] select-all">
                    {submissionReceipt.referenceCode}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed pt-1">
                    {submissionReceipt.acknowledgementNotice}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <a
                    href={submissionReceipt.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-5 bg-[#0F766E] hover:bg-teal-800 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Send Reference on WhatsApp ({OFFICIAL_CONTACT.whatsappDisplay})</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setSubmissionReceipt(null)}
                    className="min-h-[44px] px-5 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
                  >
                    Submit Another Enquiry
                  </button>
                  <Link
                    to="/services"
                    className="min-h-[44px] px-5 bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-sm font-semibold rounded-lg inline-flex items-center gap-1.5"
                  >
                    <span>Browse Services</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6" noValidate>
                {/* Honeypot anti-spam field */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="quote_fax">Company Fax</label>
                  <input
                    id="quote_fax"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                  />
                </div>

                {serverError && (
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-sm text-rose-800">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                    <span>{serverError}</span>
                  </div>
                )}

                {/* Row 1: Business Name & Contact Person */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-1.5">
                    <label htmlFor="q_businessName" className="block text-xs font-semibold text-slate-700">
                      Business Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="q_businessName"
                      type="text"
                      maxLength={120}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Harbor Wine & Spirits LLC"
                      className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                    />
                    {fieldErrors.businessName && (
                      <p className="text-xs text-rose-600">{fieldErrors.businessName}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="q_contactPerson" className="block text-xs font-semibold text-slate-700">
                      Contact Person <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="q_contactPerson"
                      type="text"
                      maxLength={100}
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                      placeholder="Full name & role"
                      className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                    />
                    {fieldErrors.contactPerson && (
                      <p className="text-xs text-rose-600">{fieldErrors.contactPerson}</p>
                    )}
                  </div>
                </div>

                {/* Row 2: Business Email & Customer Phone / WhatsApp */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-1.5">
                    <label htmlFor="q_businessEmail" className="block text-xs font-semibold text-slate-700">
                      Business Email <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="q_businessEmail"
                      type="email"
                      maxLength={150}
                      value={businessEmail}
                      onChange={(e) => setBusinessEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                    />
                    {fieldErrors.businessEmail && (
                      <p className="text-xs text-rose-600">{fieldErrors.businessEmail}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="q_contactPhone" className="block text-xs font-semibold text-slate-700">
                      Phone / WhatsApp Number{' '}
                      <span className="text-slate-400 font-normal">
                        ({preferredContactMethod === 'whatsapp' || preferredContactMethod === 'phone' ? 'Required' : 'Optional'})
                      </span>
                    </label>
                    <input
                      id="q_contactPhone"
                      type="tel"
                      maxLength={32}
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="e.g. +1 555 234 5678 or +91 98765 43210"
                      className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                    />
                    {fieldErrors.contactPhone && (
                      <p className="text-xs text-rose-600">{fieldErrors.contactPhone}</p>
                    )}
                    {contactPhone.trim().length > 0 && (
                      <label className="flex items-start gap-2 pt-1 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={whatsappConsent}
                          onChange={(e) => setWhatsappConsent(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                        />
                        <span>
                          I consent to receive a WhatsApp acknowledgement for this enquiry from Business &amp; Wages ({OFFICIAL_CONTACT.whatsappDisplay}).
                        </span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Row 3: Country & Website */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-1.5">
                    <label htmlFor="q_country" className="block text-xs font-semibold text-slate-700">
                      Country <span className="text-rose-600">*</span>
                    </label>
                    <select
                      id="q_country"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                    >
                      <option value="">Select country…</option>
                      {QUOTE_COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.country && (
                      <p className="text-xs text-rose-600">{fieldErrors.country}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="q_website" className="block text-xs font-semibold text-slate-700">
                      Company Website <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <input
                      id="q_website"
                      type="url"
                      maxLength={200}
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://yourcompany.com"
                      className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                    />
                    {fieldErrors.website && (
                      <p className="text-xs text-rose-600">{fieldErrors.website}</p>
                    )}
                  </div>
                </div>

                {/* Required Services Multi-Select */}
                <fieldset className="space-y-2.5">
                  <legend className="text-xs font-semibold text-slate-700">
                    Required Services <span className="text-rose-600">*</span>
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {SERVICE_OPTIONS.map((opt) => {
                      const checked = requiredServices.includes(opt.code);
                      return (
                        <label
                          key={opt.code}
                          className={`min-h-[44px] px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm flex items-center gap-2.5 cursor-pointer transition-colors ${
                            checked
                              ? 'bg-blue-50/80 border-[#1D4ED8] text-[#0F172A] font-medium'
                              : 'bg-[#F8FAFC] border-slate-200 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleService(opt.code)}
                            className="w-4 h-4 accent-[#1D4ED8] shrink-0"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                  {fieldErrors.requiredServices && (
                    <p className="text-xs text-rose-600">{fieldErrors.requiredServices}</p>
                  )}
                </fieldset>

                {/* Row 4: Monthly Workload & Preferred Contact Method */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-1.5">
                    <label htmlFor="q_workload" className="block text-xs font-semibold text-slate-700">
                      Estimated Monthly Workload <span className="text-rose-600">*</span>
                    </label>
                    <select
                      id="q_workload"
                      value={monthlyWorkload}
                      onChange={(e) => setMonthlyWorkload(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                    >
                      <option value="">Select estimated workload…</option>
                      {MONTHLY_WORKLOAD_OPTIONS.map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.monthlyWorkload && (
                      <p className="text-xs text-rose-600">{fieldErrors.monthlyWorkload}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="q_contactMethod" className="block text-xs font-semibold text-slate-700">
                      Preferred Contact Method <span className="text-rose-600">*</span>
                    </label>
                    <select
                      id="q_contactMethod"
                      value={preferredContactMethod}
                      onChange={(e) => setPreferredContactMethod(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                    >
                      {CONTACT_METHOD_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Consultation Preference */}
                <div className="space-y-1.5">
                  <label htmlFor="q_window" className="block text-xs font-semibold text-slate-700">
                    Consultation Preference / Time Window{' '}
                    <span className="text-slate-400 font-normal">
                      ({mode === 'consultation' ? 'Recommended' : 'Optional'})
                    </span>
                  </label>
                  <input
                    id="q_window"
                    type="text"
                    maxLength={120}
                    value={consultationWindow}
                    onChange={(e) => setConsultationWindow(e.target.value)}
                    placeholder="e.g. Weekdays 10am–2pm EST / GMT / IST via Zoom or WhatsApp"
                    className="w-full min-h-[44px] px-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors"
                  />
                </div>

                {/* Message */}
                <div className="space-y-1.5">
                  <label htmlFor="q_message" className="block text-xs font-semibold text-slate-700">
                    Project Scope &amp; Message <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    id="q_message"
                    rows={5}
                    maxLength={2500}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Briefly describe your operational requirements, approximate monthly invoice/SKU counts, software needs, or project goals…"
                    className="w-full p-3.5 bg-[#F8FAFC] border border-slate-300 focus:border-[#1D4ED8] focus:bg-white rounded-lg text-sm outline-none transition-colors resize-y"
                  />
                  {fieldErrors.message && (
                    <p className="text-xs text-rose-600">{fieldErrors.message}</p>
                  )}
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <p className="text-xs text-slate-500">
                    Protected under our{' '}
                    <Link to="/privacy-policy" className="text-[#1D4ED8] hover:underline">
                      Privacy Policy
                    </Link>
                    . Never exposed publicly.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[46px] px-7 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-50 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Submitting…</span>
                      </>
                    ) : (
                      <span>
                        {mode === 'consultation'
                          ? 'Submit Consultation Request'
                          : mode === 'service'
                            ? 'Submit Service Enquiry'
                            : 'Submit Quote Request'}
                      </span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Sidebar Official Contact Column */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                <ShieldCheck className="w-4 h-4" />
                <span>Official Direct Channels</span>
              </div>
              <div className="space-y-3 text-sm">
                <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                    <Mail className="w-3.5 h-3.5 text-[#1D4ED8]" />
                    <span>Business Email</span>
                  </div>
                  <a
                    href={`mailto:${OFFICIAL_CONTACT.email}`}
                    className="font-semibold text-[#0F172A] hover:text-[#1D4ED8] block break-all"
                  >
                    {OFFICIAL_CONTACT.email}
                  </a>
                </div>

                <div className="p-3.5 bg-[#F8FAFC] border border-slate-200 rounded-xl space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                    <MessageSquare className="w-3.5 h-3.5 text-[#0F766E]" />
                    <span>Official Business WhatsApp</span>
                  </div>
                  <p className="font-mono-code font-semibold text-[#0F172A]">
                    {OFFICIAL_CONTACT.whatsappDisplay}
                  </p>
                  <a
                    href={officialWhatsAppHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 bg-[#0F766E] hover:bg-teal-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>Chat on WhatsApp</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>

            <div className="bg-[#0F172A] text-white rounded-2xl p-6 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-300">
                <Calendar className="w-4 h-4" />
                <span>What Happens Next</span>
              </div>
              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-300 list-decimal list-inside">
                <li>Your enquiry is stored securely with a unique reference number.</li>
                <li>Our team reviews your requested services and monthly workload.</li>
                <li>We follow up by email or WhatsApp ({OFFICIAL_CONTACT.whatsappDisplay}) with a clear scope and quotation.</li>
              </ol>
            </div>
          </aside>
        </div>
      </section>
    </PublicLayout>
  );
}
