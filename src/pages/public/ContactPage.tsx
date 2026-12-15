import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Clock, ArrowRight, MessageSquare } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import ContactSupportForm from '../../components/ContactSupportForm';
import { OFFICIAL_CONTACT, buildOfficialWhatsAppUrl } from '../../config/businessContact';
import { usePageSeo } from '../../utils/seoManager';

export default function ContactPage() {
  usePageSeo({
    title: 'Contact Us | Business & Wages',
    description:
      'Contact Business & Wages by email (business.wages@gmail.com), WhatsApp (+91 89779 44703), or online enquiry form for workforce software support, remote business services, and consultations.',
    canonicalPath: '/contact',
  });

  const officialWhatsAppHref = buildOfficialWhatsAppUrl(
    'Hello Business & Wages, I would like to connect with your team regarding software or business services.'
  );

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
            Contact {OFFICIAL_CONTACT.businessName}
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight max-w-2xl">
            Get in Touch With Our Software &amp; Operations Team
          </h1>
          <p className="text-base text-slate-600 max-w-2xl leading-relaxed">
            Reach out for workforce software support, general enquiries, or tailored service quotations. Every online submission receives a unique reference number and is tracked directly by our team.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
            <div className="p-5 bg-[#F8FAFC] border border-slate-200 rounded-xl space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                <Mail className="w-4 h-4 text-[#1D4ED8]" />
                <span>Business Email</span>
              </div>
              <a
                href={`mailto:${OFFICIAL_CONTACT.email}`}
                className="text-sm font-semibold text-[#0F172A] hover:text-[#1D4ED8] block break-all"
              >
                {OFFICIAL_CONTACT.email}
              </a>
            </div>

            <div className="p-5 bg-[#F8FAFC] border border-slate-200 rounded-xl space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                <MessageSquare className="w-4 h-4 text-[#0F766E]" />
                <span>Business WhatsApp</span>
              </div>
              <a
                href={officialWhatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-semibold text-[#0F766E] hover:underline block font-mono-code"
              >
                {OFFICIAL_CONTACT.whatsappDisplay}
              </a>
              <a
                href={officialWhatsAppHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
              >
                <span>Open WhatsApp Chat</span>
                <ArrowRight className="w-3 h-3" />
              </a>
            </div>

            <div className="p-5 bg-[#F8FAFC] border border-slate-200 rounded-xl space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase">
                <Clock className="w-4 h-4 text-[#1D4ED8]" />
                <span>Support Window</span>
              </div>
              <p className="text-sm font-semibold text-[#0F172A]">Monday – Saturday</p>
              <p className="text-xs text-slate-500">9:00 AM – 6:00 PM</p>
            </div>

            <div className="p-5 bg-[#0F172A] text-white rounded-xl space-y-2 flex flex-col justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                Service Quotations
              </span>
              <div className="space-y-1.5">
                <Link
                  to="/request-quote"
                  className="text-sm font-semibold text-white hover:text-blue-200 inline-flex items-center gap-1"
                >
                  <span>Request a Quote</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/book-consultation"
                  className="text-xs text-slate-300 hover:text-white flex items-center gap-1"
                >
                  <span>Book a Consultation</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-8 bg-[#F8FAFC]">
        <ContactSupportForm className="!py-4" />
      </section>
    </PublicLayout>
  );
}
