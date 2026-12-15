import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Info } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { usePricing } from '../../hooks/usePricing';
import { BUSINESS_SERVICES } from '../../data/publicCatalog';
import { usePageSeo } from '../../utils/seoManager';

export default function PricingPage() {
  const { pricing, loading: pricingLoading, error: pricingError, retry: retryPricing } = usePricing();

  usePageSeo({
    title: 'Pricing | Workforce Software, Remote Support & Digital Solutions | Business & Wages',
    description:
      'Transparent pricing across three separate tracks: Employee Management Software regional plans, Custom-Quoted Remote Business Support Services, and Custom-Quoted Digital Solutions.',
    canonicalPath: '/pricing',
    keywords: [
      'employee management software pricing',
      'wage management software',
      'remote business support quotation',
      'back office support services',
    ],
  });

  const supportServices = BUSINESS_SERVICES.filter((s) => s.category === 'Remote Business Support');
  const digitalServices = BUSINESS_SERVICES.filter((s) => s.category === 'Digital Solutions');

  return (
    <PublicLayout>
      {/* Header */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
            Pricing Structure
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight max-w-3xl">
            Clear Pricing Separated by Software, Business Support, and Digital Projects
          </h1>
          <p className="text-base text-slate-600 max-w-2xl leading-relaxed">
            Our workforce software is billed at a flat $19.99 USD per business per month after a 7-day free trial — no payment details required to start. On-demand remote business support and digital services are completely separate and always custom-quoted in writing.
          </p>
        </div>
      </section>

      {/* SECTION 1: EMPLOYEE MANAGEMENT SOFTWARE */}
      <section className="py-16 bg-[#F8FAFC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="space-y-1.5">
            <span className="font-mono-code text-xs font-semibold text-[#1D4ED8]">SECTION 01 · SOFTWARE SUBSCRIPTION (USD ONLY)</span>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A]">
              Workforce &amp; Wage Management Software
            </h2>
            <p className="text-sm text-slate-600 max-w-2xl">
              One transparent business workspace subscription covering unlimited employee profiles, attendance tracking, leave management, automated wage calculations, and cloud sync. Employees never require separate subscriptions.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 bg-white border-2 border-[#1D4ED8] rounded-2xl p-7 space-y-6">
              <div className="space-y-3 border-b border-slate-200 pb-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
                    Business &amp; Wages Monthly
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                    7-Day Free Trial
                  </span>
                </div>
                {pricingLoading ? (
                  <div className="py-4 flex items-center gap-3 text-sm text-slate-500">
                    <span className="w-5 h-5 border-2 border-[#1D4ED8] border-t-transparent rounded-full animate-spin" />
                    <span>Loading subscription plan…</span>
                  </div>
                ) : pricingError || !pricing ? (
                  <div className="space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono-code font-bold text-4xl text-[#0F172A]">$19.99</span>
                      <span className="text-sm font-medium text-slate-500">USD / business / month</span>
                    </div>
                    <p className="text-xs font-semibold text-[#0F766E]">
                      7-day free trial for new businesses · No payment details required to start
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono-code font-bold text-4xl text-[#0F172A]">
                        {pricing.formattedPrice}
                      </span>
                      <span className="text-sm font-medium text-slate-500">USD / business / month</span>
                    </div>
                    <p className="text-xs font-semibold text-[#0F766E]">
                      7-day free trial for new businesses · No payment details required to start
                    </p>
                  </div>
                )}
              </div>

              <ul className="space-y-2.5 text-sm text-slate-700">
                {[
                  'One 7-day free trial per new business account',
                  'Unlimited employees — no per-employee subscription fees',
                  'WebAuthn biometric employee login & PIN security',
                  'Daily attendance tracking, calendar views & geofencing',
                  'Leave management & attendance correction approvals',
                  'Automated daily, hourly & monthly wage calculations (your local payroll currency)',
                  'Cash advance tracking, deductions & Excel register exports',
                  'Wise USD bank transfer billing with transparent invoice verification',
                ].map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>

              <Link
                to="/register-business"
                className="min-h-[46px] w-full bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
              >
                <span>Start 7-Day Free Trial</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-7 space-y-5">
              <h3 className="font-display font-bold text-lg text-[#0F172A]">
                How Software Billing &amp; Trial Verification Work
              </h3>
              <div className="space-y-4 text-sm text-slate-600 leading-relaxed">
                <p>
                  <strong>1. 7-Day Free Trial (No Card Required):</strong> Your 7-day free trial starts immediately when business registration completes. We send automated trial reminders on Days 5, 6, and 7 so there are never any surprises.
                </p>
                <p>
                  <strong>2. Flat $19.99 USD / 30 Days via Pay with Wise (Advance Payment):</strong> After your 7-day trial, click <strong>Pay with Wise</strong> inside your authenticated dashboard to pay $19.99 USD in advance for each 30-day billing period and submit your Wise confirmation reference for verification. Wise is not an automatic recurring payment provider — you are never auto-charged.
                </p>
                <p>
                  <strong>3. Zero Data Loss &amp; Strict Service Separation:</strong> If a software subscription expires, your business and employee records are never deleted. Software subscriptions do not include on-demand services, and on-demand services are always quoted and invoiced separately.
                </p>
              </div>
              <div className="pt-4 border-t border-slate-200 flex flex-wrap gap-3">
                <Link
                  to="/software"
                  className="min-h-[42px] px-4 bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#0F172A] rounded-lg inline-flex items-center gap-1.5"
                >
                  <span>Review Software Overview</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/login"
                  className="min-h-[42px] px-4 bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-[#0F172A] rounded-lg inline-flex items-center gap-1.5"
                >
                  <span>Existing Customer Login</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: REMOTE BUSINESS SUPPORT SERVICES */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <span className="font-mono-code text-xs font-semibold text-[#0F766E]">SECTION 02 · CUSTOM QUOTATION</span>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A]">
                Remote Business Support Services
              </h2>
              <p className="text-sm text-slate-600">
                Because monthly invoice counts, SKU catalog sizes, and back-office administrative hours vary widely between businesses, all remote support services are custom-quoted after reviewing your workload.
              </p>
            </div>
            <Link
              to="/request-quote"
              className="min-h-[44px] px-5 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 shrink-0 transition-colors"
            >
              <span>Request Support Quotation</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {supportServices.map((svc) => (
              <div key={svc.slug} className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-2.5">
                  <span className="font-mono-code text-xs text-slate-500">{svc.number}.</span>
                  <h3 className="font-display font-bold text-base text-[#0F172A]">{svc.name}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{svc.tagline}</p>
                </div>
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <span className="text-xs font-semibold text-[#0F172A] block">Pricing: Custom Quotation</span>
                  <Link
                    to={`/request-quote?service=${encodeURIComponent(svc.code)}`}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Quote this service</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 3: DIGITAL SOLUTIONS */}
      <section className="py-16 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <span className="font-mono-code text-xs font-semibold text-[#1D4ED8]">SECTION 03 · CUSTOM QUOTATION</span>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A]">
                Digital Solutions
              </h2>
              <p className="text-sm text-slate-600">
                Websites, custom web applications, technical SEO, and e-commerce order support are scoped transparently per project or agreed monthly support plan prior to engagement.
              </p>
            </div>
            <Link
              to="/book-consultation"
              className="min-h-[44px] px-5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 shrink-0 transition-colors"
            >
              <span>Book a Consultation</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {digitalServices.map((svc) => (
              <div key={svc.slug} className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
                <div className="space-y-2.5">
                  <span className="font-mono-code text-xs text-slate-500">{svc.number}.</span>
                  <h3 className="font-display font-bold text-lg text-[#0F172A]">{svc.name}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{svc.tagline}</p>
                </div>
                <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0F172A]">Custom Quotation</span>
                  <Link
                    to={`/request-quote?service=${encodeURIComponent(svc.code)}`}
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Request Quote</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3 text-xs text-slate-600 leading-relaxed">
            <Info className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
            <p>
              <strong>Quotation Policy:</strong> Business &amp; Wages does not activate paid remote support or digital service retainers without a written scope agreement approved by the client. Third-party ad spend, domain/hosting fees, or licensed accounting/legal services remain separate from our quotations.
            </p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
