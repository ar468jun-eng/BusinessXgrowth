import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import PhoneInput from './PhoneInput';
import { PhoneData, validateAndBuildPhone } from '../utils/phoneUtils';

interface ContactSupportFormProps {
  className?: string;
  id?: string;
}

export default function ContactSupportForm({ className = '', id = 'contact_support_section' }: ContactSupportFormProps) {
  // Form State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneData, setPhoneData] = useState<PhoneData>(() => validateAndBuildPhone('', '+91', 'India'));
  const [businessName, setBusinessName] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [whatsappConsent, setWhatsappConsent] = useState(false);

  // Touched state for field validation triggers
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [receiptRef, setReceiptRef] = useState<string | null>(null);
  const [receiptWaUrl, setReceiptWaUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Calculate word count
  const getWordCount = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  };

  const wordCount = getWordCount(message);
  const maxWords = 250;

  // Inline Validation Checks
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const errors = {
    fullName: !fullName.trim() ? 'Name is required.' : fullName.length > 80 ? 'Name cannot exceed 80 characters.' : '',
    email: !email.trim() ? 'Enter a valid email address.' : !emailRegex.test(email) ? 'Enter a valid email address.' : '',
    phone: !phoneData.countryCode ? 'Select a country code.' : !phoneData.isValid ? (phoneData.errorMessage || 'Enter a valid phone number.') : '',
    subject: !subject ? 'Please select a subject.' : '',
    message: !message.trim() ? 'Message cannot be empty.' : wordCount > maxWords ? 'Message exceeds 250 words.' : ''
  };

  const handleBlur = (field: string) => {
    setTouched(prev => ({ ...prev, [field]: true }));
  };

  const handleMessageChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setMessage(e.target.value);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Mark all fields as touched
    setTouched({
      fullName: true,
      email: true,
      phone: true,
      subject: true,
      message: true
    });

    // Check if any errors exist
    const hasError = Object.values(errors).some(err => err !== '');
    if (hasError) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const response = await fetch('/api/support/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          countryCode: phoneData.countryCode,
          phoneNumber: phoneData.mobileNumber,
          businessName: businessName.trim(),
          subject,
          message: message.trim(),
          whatsappConsent,
        })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        setIsSuccess(true);
        setReceiptRef(data.referenceNumber || data.referenceCode || null);
        setReceiptWaUrl(data.whatsappUrl || 'https://wa.me/918977944703');
        // Clear form
        setFullName('');
        setEmail('');
        setPhoneData(validateAndBuildPhone('', phoneData.countryCode, phoneData.countryName));
        setBusinessName('');
        setSubject('');
        setMessage('');
        setWhatsappConsent(false);
        setTouched({});
      } else {
        setErrorMessage(data.error || 'Failed to submit support request. Please try again.');
      }
    } catch (err) {
      console.error('Contact form submission error:', err);
      setErrorMessage(
        'Network error while sending your request. Your message was not submitted — please check your connection and try again, or email business.wages@gmail.com directly.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 ${className}`} id={id}>
      <div className="bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">

        {/* Section Header */}
        <div className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 text-white p-8 sm:p-10 relative overflow-hidden">
          <div className="absolute top-0 right-0 transform translate-x-1/4 -translate-y-1/4 w-96 h-96 bg-white/10 rounded-full blur-2xl pointer-events-none" />
          <div className="relative z-10 space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-white text-xs font-bold uppercase tracking-wider">
              <span className="material-symbols-outlined text-base">support_agent</span>
              <span>24/7 Support Desk</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight">Contact Support</h2>
            <div className="space-y-1 pt-1">
              <p className="text-blue-100 text-lg font-bold">Need help?</p>
              <p className="text-blue-100/90 text-sm font-normal">
                Send us a message and we'll get back to you as soon as possible.
              </p>
            </div>
          </div>
        </div>

        {/* Form or Success Container */}
        <div className="p-6 sm:p-10 space-y-8">

          {isSuccess ? (
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="p-8 sm:p-12 bg-emerald-50 border border-emerald-200 rounded-3xl text-center space-y-4 shadow-sm"
              id="contact_success_card"
            >
              <div className="w-16 h-16 bg-emerald-500 text-white rounded-full flex items-center justify-center mx-auto shadow-md">
                <span className="material-symbols-outlined text-3xl">check</span>
              </div>
              <div className="space-y-2">
                <h3 className="text-2xl font-black text-emerald-950">Enquiry Received</h3>
                {receiptRef && (
                  <p className="font-mono text-sm font-bold text-emerald-900 bg-white inline-block px-3 py-1 rounded-lg border border-emerald-200 select-all">
                    Reference: {receiptRef}
                  </p>
                )}
                <p className="text-base font-bold text-emerald-900">Your enquiry has been recorded securely.</p>
                <p className="text-sm font-medium text-emerald-700">Our team will contact you soon, or you can message us on WhatsApp at +91 89779 44703.</p>
              </div>
              <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
                {receiptWaUrl && (
                  <a
                    href={receiptWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-6 py-3.5 bg-teal-700 hover:bg-teal-800 text-white rounded-2xl font-bold text-sm shadow-md transition-all inline-flex items-center gap-2"
                  >
                    <span className="material-symbols-outlined text-lg">chat</span>
                    <span>Continue on WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsSuccess(false);
                    setReceiptRef(null);
                  }}
                  className="px-8 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-bold text-sm shadow-md transition-all cursor-pointer"
                  id="btn_send_another_msg"
                >
                  Send Another Message
                </button>
              </div>
            </motion.div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6" id="contact_form" noValidate>

              {errorMessage && (
                <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs font-bold flex items-center gap-2">
                  <span className="material-symbols-outlined text-rose-600">error</span>
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Grid 1: Full Name & Email Address */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                {/* Full Name */}
                <div className="space-y-1.5">
                  <label htmlFor="contact_fullName" className="block text-xs font-bold text-slate-700">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    id="contact_fullName"
                    value={fullName}
                    maxLength={80}
                    onChange={(e) => setFullName(e.target.value)}
                    onBlur={() => handleBlur('fullName')}
                    placeholder="e.g. John Doe"
                    className={`w-full bg-slate-50 border rounded-2xl px-4 py-3 text-sm text-slate-800 font-medium outline-none transition-all ${
                      touched.fullName && errors.fullName
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                        : 'border-slate-200 focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-100'
                    }`}
                  />
                  {touched.fullName && errors.fullName && (
                    <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1 mt-1">
                      <span className="material-symbols-outlined text-xs">error</span>
                      <span>{errors.fullName}</span>
                    </p>
                  )}
                </div>

                {/* Email Address */}
                <div className="space-y-1.5">
                  <label htmlFor="contact_email" className="block text-xs font-bold text-slate-700">
                    Email Address <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="email"
                    id="contact_email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={() => handleBlur('email')}
                    placeholder="e.g. john@example.com"
                    className={`w-full bg-slate-50 border rounded-2xl px-4 py-3 text-sm text-slate-800 font-medium outline-none transition-all ${
                      touched.email && errors.email
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                        : 'border-slate-200 focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-100'
                    }`}
                  />
                  {touched.email && errors.email && (
                    <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1 mt-1">
                      <span className="material-symbols-outlined text-xs">error</span>
                      <span>{errors.email}</span>
                    </p>
                  )}
                </div>

              </div>

              {/* Grid 2: Country Code & Phone Number + Business Name */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                {/* Country Code & Phone Number */}
                <div>
                  <PhoneInput
                    id="contact_phone"
                    countryName={phoneData.countryName}
                    countryCode={phoneData.countryCode}
                    mobileNumber={phoneData.mobileNumber}
                    onChange={(data) => {
                      setPhoneData(data);
                      if (data.mobileNumber) handleBlur('phone');
                    }}
                    label="Phone Number"
                    required
                    error={touched.phone ? errors.phone : undefined}
                  />
                </div>

                {/* Business Name (Optional) */}
                <div className="space-y-1.5">
                  <label htmlFor="contact_businessName" className="block text-xs font-bold text-slate-700">
                    Business Name <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    id="contact_businessName"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Apex Enterprises"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-blue-600 focus:bg-white rounded-2xl px-4 py-3 text-sm text-slate-800 font-medium outline-none focus:ring-2 focus:ring-blue-100 transition-all"
                  />
                </div>

              </div>

              {/* Subject Dropdown */}
              <div className="space-y-1.5">
                <label htmlFor="contact_subject" className="block text-xs font-bold text-slate-700">
                  Subject <span className="text-rose-500">*</span>
                </label>
                <select
                  id="contact_subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  onBlur={() => handleBlur('subject')}
                  className={`w-full bg-slate-50 border rounded-2xl px-4 py-3 text-sm text-slate-800 font-medium outline-none transition-all cursor-pointer ${
                    touched.subject && errors.subject
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                      : 'border-slate-200 focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-100'
                  }`}
                >
                  <option value="">Select a Subject...</option>
                  <option value="General Question">General Question</option>
                  <option value="Technical Support">Technical Support</option>
                  <option value="Bug Report">Bug Report</option>
                  <option value="Feature Request">Feature Request</option>
                  <option value="Billing">Billing</option>
                  <option value="Other">Other</option>
                </select>
                {touched.subject && errors.subject && (
                  <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1 mt-1">
                    <span className="material-symbols-outlined text-xs">error</span>
                    <span>{errors.subject}</span>
                  </p>
                )}
              </div>

              {/* Message Multiline Textarea */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label htmlFor="contact_message" className="block text-xs font-bold text-slate-700">
                    Message <span className="text-rose-500">*</span>
                  </label>
                  <span className={`text-[11px] font-bold font-mono ${wordCount > maxWords ? 'text-rose-600' : 'text-slate-400'}`}>
                    {wordCount} / {maxWords} words
                  </span>
                </div>

                <textarea
                  id="contact_message"
                  rows={5}
                  value={message}
                  onChange={handleMessageChange}
                  onBlur={() => handleBlur('message')}
                  placeholder="Type your message here..."
                  className={`w-full bg-slate-50 border rounded-2xl p-4 text-sm text-slate-800 font-medium outline-none transition-all resize-none leading-relaxed ${
                    touched.message && errors.message
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                      : 'border-slate-200 focus:border-blue-600 focus:bg-white focus:ring-2 focus:ring-blue-100'
                  }`}
                />

                {touched.message && errors.message && (
                  <p className="text-[11px] font-bold text-rose-600 flex items-center gap-1 mt-1">
                    <span className="material-symbols-outlined text-xs">error</span>
                    <span>{errors.message}</span>
                  </p>
                )}
              </div>

              {/* Explicit WhatsApp Acknowledgement Consent */}
              <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={whatsappConsent}
                  onChange={(e) => setWhatsappConsent(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
                <span>
                  I consent to receive a WhatsApp acknowledgement for this enquiry from Business &amp; Wages (+91 89779 44703).
                </span>
              </label>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-4 bg-gradient-to-r from-blue-600 via-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-2xl font-black text-base shadow-lg shadow-blue-500/25 transition-all hover:shadow-xl active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
                id="btn_submit_contact_message"
              >
                {isSubmitting ? (
                  <>
                    <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-xl">send</span>
                    <span>Send Message</span>
                  </>
                )}
              </button>

            </form>
          )}

          {/* Contact Details Section */}
          <div className="border-t border-slate-200 pt-8 mt-8">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 mb-6">Contact Details</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">

              {/* Email Support */}
              <div className="flex items-start gap-3.5 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-xl">mail</span>
                </div>
                <div className="space-y-0.5 overflow-hidden">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Email Support</p>
                  <a
                    href="mailto:business.wages@gmail.com"
                    className="text-xs font-extrabold text-blue-600 hover:underline block truncate select-all"
                  >
                    business.wages@gmail.com
                  </a>
                </div>
              </div>

              {/* WhatsApp Support */}
              <div className="flex items-start gap-3.5 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-xl">chat</span>
                </div>
                <div className="space-y-0.5 overflow-hidden">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Business WhatsApp</p>
                  <a
                    href="https://wa.me/918977944703"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-extrabold text-teal-700 hover:underline block truncate"
                  >
                    +91 89779 44703
                  </a>
                </div>
              </div>

              {/* Support Hours */}
              <div className="flex items-start gap-3.5 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-xl">schedule</span>
                </div>
                <div className="space-y-0.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Support Hours</p>
                  <p className="text-xs font-extrabold text-slate-800">Monday – Saturday</p>
                  <p className="text-[11px] font-medium text-slate-500">9:00 AM – 6:00 PM</p>
                </div>
              </div>

            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
