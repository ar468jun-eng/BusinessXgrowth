import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Smartphone, ShieldCheck, Layers } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { PUBLIC_IMAGES, SOFTWARE_FEATURE_GROUPS } from '../../data/publicCatalog';
import { CANONICAL_ORIGIN, usePageSeo } from '../../utils/seoManager';

export default function SoftwarePage() {
  usePageSeo({
    title: 'Employee & Wage Management Software | Business & Wages',
    description:
      'Track employee attendance, working hours, leave requests, cash advances, and automated daily or monthly wages with Business & Wages software.',
    canonicalPath: '/software',
    keywords: [
      'employee management software',
      'wage management software',
      'attendance tracking software',
      'payroll register software',
    ],
    jsonLd: {
      '@type': 'SoftwareApplication',
      name: 'Business & Wages Workforce & Wage Management Software',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, Android, iOS (PWA)',
      url: `${CANONICAL_ORIGIN}/#/software`,
      description:
        'Employee registration, roles and PINs, attendance tracking, calendar views, leave management, daily and monthly wage calculations, advance deductions, registers, reports, and cloud backups.',
    },
  });

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
                Workforce &amp; Wage Management Software
              </p>
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight leading-tight">
                Attendance, Leave, and Wage Calculations in One Practical Application
              </h1>
              <p className="text-base text-slate-600 leading-relaxed">
                Designed for business owners and operational teams who want accurate daily attendance logs, clear advance deductions, and reliable daily or monthly wage registers without spreadsheet friction.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  to="/register-business"
                  className="min-h-[46px] px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <span>Register Your Business</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/login"
                  className="min-h-[46px] px-6 bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <span>Owner &amp; Employee Login</span>
                </Link>
              </div>
              <div className="pt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-[#0F766E]" />
                  <span>Web &amp; Installable Mobile PWA</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
                  <span>PIN &amp; WebAuthn Biometric Staff Login</span>
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={PUBLIC_IMAGES.workforce}
                  alt="Business owner managing daily workforce attendance and monthly wage sheets"
                  className="w-full aspect-[4/3] object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-16 bg-[#F8FAFC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">Workflow</p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A]">
              Structured Onboarding From Day One
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                num: '01',
                title: 'Register Your Business Workspace',
                desc: 'Create an owner account to receive your unique Business Code, configure weekly off days, and set paid or unpaid leave rules.',
              },
              {
                num: '02',
                title: 'Add Employees, Roles & PINs',
                desc: 'Register daily or monthly staff, issue temporary login PINs, and let employees activate their accounts or enable FaceID/Fingerprint sign-in.',
              },
              {
                num: '03',
                title: 'Track Attendance & Compute Wages',
                desc: 'Log daily presence, approve leave or attendance corrections, track cash advances, and export accurate monthly wage registers.',
              },
            ].map((step) => (
              <div key={step.num} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <span className="font-mono-code text-xs font-semibold text-[#1D4ED8]">{step.num}.</span>
                <h3 className="font-display font-bold text-lg text-[#0F172A]">{step.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Architecture Summary */}
      <section className="py-16 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
                Core Modules
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A]">
                Everything Required to Run Daily Workforce Operations
              </h2>
            </div>
            <Link
              to="/features"
              className="text-sm font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1.5"
            >
              <span>Inspect detailed feature matrix</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {SOFTWARE_FEATURE_GROUPS.map((group) => (
              <div key={group.id} className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-6 sm:p-7 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-code text-xs font-semibold text-[#1D4ED8]">{group.number}.</span>
                  <span className="text-xs text-slate-500">{group.items.length} capabilities</span>
                </div>
                <h3 className="font-display font-bold text-xl text-[#0F172A]">{group.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{group.summary}</p>
                <ul className="space-y-2.5 pt-2 border-t border-slate-200">
                  {group.items.map((item) => (
                    <li key={item.name} className="flex items-start gap-2.5 text-sm">
                      <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold text-[#0F172A]">{item.name}:</span>{' '}
                        <span className="text-slate-600">{item.detail}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pair with Remote Support Banner */}
      <section className="py-14 bg-[#0F172A] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-300">
              <Layers className="w-4 h-4" />
              <span>Optional Operational Expansion</span>
            </div>
            <h2 className="font-display font-bold text-2xl text-white">
              Need Back-Office Support Alongside Your Workforce Software?
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Pair Business &amp; Wages software with custom-quoted invoice processing, inventory administration, virtual assistance, or website development.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/services"
              className="min-h-[44px] px-5 bg-white hover:bg-slate-100 text-[#0F172A] text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              <span>Explore Business Services</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/pricing"
              className="min-h-[44px] px-5 bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              <span>View Software Pricing</span>
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
