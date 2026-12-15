import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { SOFTWARE_FEATURE_GROUPS } from '../../data/publicCatalog';
import { usePageSeo } from '../../utils/seoManager';

const PORTAL_COMPARISON = [
  {
    portal: 'Business Owner Portal',
    audience: 'Owners, store managers, and payroll administrators',
    capabilities: [
      'Register business and manage unique Business Code settings',
      'Add, update, and deactivate employees with daily or monthly wage types',
      'Issue temporary PINs and reset employee access credentials',
      'Review daily attendance logs, calendar views, and weekly working-hours charts',
      'Configure optional workplace geofence boundaries for check-ins',
      'Approve or decline employee leave and attendance correction requests',
      'Record cash advances, bonuses, and generate monthly wage snapshots',
      'Export attendance and payroll sheets to Excel and sync encrypted cloud backups',
      'Participate in and monitor internal team messaging channels',
    ],
  },
  {
    portal: 'Employee Self-Service Portal',
    audience: 'Staff members across retail, hospitality, warehouse, and office shifts',
    capabilities: [
      'Simple login with Business Code and personal PIN',
      'Optional FaceID / Fingerprint biometric sign-in via WebAuthn',
      'Guided first-time account activation and secure PIN update flow',
      'Daily attendance check-in/out and personal attendance calendar history',
      'Submit structured leave requests and attendance correction requests',
      'View transparent monthly wage summaries and advance deduction records',
      'Communicate directly with teammates and the business owner via built-in chat',
      'Receive real-time shift, leave, and payment notifications on mobile PWA',
    ],
  },
];

export default function FeaturesPage() {
  usePageSeo({
    title: 'Software Features | Attendance, Leave & Wage Management | Business & Wages',
    description:
      'Detailed breakdown of Business & Wages features: employee registration, roles and PINs, attendance tracking, calendar views, leave management, daily and monthly wage calculations, advance deductions, reports, and cloud backups.',
    canonicalPath: '/features',
    keywords: [
      'attendance tracking software',
      'employee management software',
      'wage management software',
      'employee roles and PINs',
      'leave management',
    ],
  });

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
            Software Capabilities
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight max-w-3xl">
            Every Feature Built for Reliable Workforce &amp; Wage Administration
          </h1>
          <p className="text-base text-slate-600 max-w-2xl leading-relaxed">
            Explore the complete production feature set across our Business Owner and Employee portals—designed to work smoothly on mobile browsers, installable PWAs, and desktop computers.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              to="/register-business"
              className="min-h-[44px] px-5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              <span>Register Business</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/pricing"
              className="min-h-[44px] px-5 bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              <span>See Pricing</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Detailed Feature Sections */}
      <section className="py-16 bg-[#F8FAFC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {SOFTWARE_FEATURE_GROUPS.map((group) => (
            <div key={group.id} className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
              <div className="lg:col-span-4 space-y-2">
                <span className="font-mono-code text-xs font-semibold text-[#1D4ED8]">{group.number}.</span>
                <h2 className="font-display font-bold text-xl sm:text-2xl text-[#0F172A]">
                  {group.title}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">{group.summary}</p>
              </div>
              <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {group.items.map((item) => (
                  <div key={item.name} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                    <h3 className="font-display font-semibold text-base text-[#0F172A]">
                      {item.name}
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Owner vs Employee Portal Matrix */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
              Role-Isolated Portals
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A]">
              Clear Separation Between Business Administration and Staff Self-Service
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {PORTAL_COMPARISON.map((col) => (
              <div key={col.portal} className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
                <div className="space-y-1 border-b border-slate-200 pb-4">
                  <h3 className="font-display font-bold text-xl text-[#0F172A]">{col.portal}</h3>
                  <p className="text-xs text-slate-500">{col.audience}</p>
                </div>
                <ul className="space-y-2.5 text-sm text-slate-700">
                  {col.capabilities.map((cap) => (
                    <li key={cap} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
