import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Users,
  FileSpreadsheet,
  Globe,
  Layers,
  SlidersHorizontal,
  ClipboardCheck,
  Code2,
  MessageSquareText,
  ShieldCheck,
  Lock,
} from 'lucide-react';
import PublicLayout from '../components/public/PublicLayout';
import { INDUSTRIES, PUBLIC_IMAGES } from '../data/publicCatalog';
import { CANONICAL_ORIGIN, usePageSeo } from '../utils/seoManager';

interface LandingProps {
  onNavigate?: (route: string) => void;
}

interface DivisionCardItem {
  id: string;
  number: string;
  divisionLabel: string;
  title: string;
  description: string;
  highlights: string[];
  ctaLabel: string;
  to: string;
  image: string;
  imageAlt: string;
  icon: React.ComponentType<{ className?: string }>;
}

const THREE_DIVISIONS: DivisionCardItem[] = [
  {
    id: 'workforce-software',
    number: '01',
    divisionLabel: 'Workforce & Wage Management Software',
    title: 'Manage Your Workforce',
    description:
      'Manage employee attendance, leaves, wages, advances and workforce records through a centralized business management platform.',
    highlights: [
      'Employee management.',
      'Attendance tracking.',
      'Leave management.',
      'Daily and monthly wage calculations.',
      'Advance deductions.',
      'Owner and employee dashboards.',
    ],
    ctaLabel: 'Explore Workforce Software',
    to: '/software',
    image: PUBLIC_IMAGES.workforce,
    imageAlt: 'Business manager tracking daily attendance and workforce wage records',
    icon: Users,
  },
  {
    id: 'business-support',
    number: '02',
    divisionLabel: 'Remote Business Support Services',
    title: 'Get Reliable Business Support',
    description:
      'Get remote operational assistance for routine business administration, invoice processing, inventory maintenance and reporting.',
    highlights: [
      'Supplier invoice processing.',
      'Inventory and SKU management.',
      'Product and vendor price updates.',
      'Administrative support.',
      'Data entry and reporting.',
      'E-commerce administration.',
    ],
    ctaLabel: 'Explore Business Support',
    to: '/services?category=support',
    image: PUBLIC_IMAGES.backoffice,
    imageAlt: 'Remote operations specialist managing supplier invoices and inventory spreadsheets',
    icon: FileSpreadsheet,
  },
  {
    id: 'digital-solutions',
    number: '03',
    divisionLabel: 'Digital Solutions',
    title: 'Build Your Digital Presence',
    description:
      'Develop your online presence and improve business operations through professional websites, SEO and custom digital solutions.',
    highlights: [
      'Business website development.',
      'E-commerce websites.',
      'Search engine optimization.',
      'Digital marketing.',
      'Custom software.',
      'Workflow solutions.',
    ],
    ctaLabel: 'Explore Digital Solutions',
    to: '/services?category=digital',
    image: PUBLIC_IMAGES.digital,
    imageAlt: 'Digital engineering workstation building responsive business websites and workflow tools',
    icon: Globe,
  },
];

const VALUE_PROPOSITIONS = [
  {
    number: '01',
    title: 'Integrated Solutions',
    description: 'Software and operational support under one platform.',
    icon: Layers,
  },
  {
    number: '02',
    title: 'Flexible Engagement',
    description: 'Software subscriptions and individually scoped services.',
    icon: SlidersHorizontal,
  },
  {
    number: '03',
    title: 'Practical Business Support',
    description: 'Focus on routine business workflows.',
    icon: ClipboardCheck,
  },
  {
    number: '04',
    title: 'Digital Capabilities',
    description: 'Websites, SEO and custom software solutions.',
    icon: Code2,
  },
  {
    number: '05',
    title: 'Clear Communication',
    description: 'Defined service scope and reporting.',
    icon: MessageSquareText,
  },
];

const HOW_WE_WORK_STEPS = [
  {
    number: '01',
    title: 'Tell Us About Your Business.',
    description:
      'Share your daily operational needs, team structure, recurring back-office tasks, or digital project goals.',
  },
  {
    number: '02',
    title: 'Choose the Solution You Need.',
    description:
      'Start with our workforce management software, request remote business support, commission digital solutions, or combine all three.',
  },
  {
    number: '03',
    title: 'Discuss Scope and Get Started.',
    description:
      'Review a clear written scope for services or register your software workspace to begin structured daily execution.',
  },
];

export default function Landing(_props: LandingProps) {
  usePageSeo({
    title:
      'Business & Wages | Workforce Software, Remote Business Support & Digital Solutions',
    description:
      'Business & Wages brings workforce management software, remote business support and digital solutions together to help businesses across the United States simplify daily operations and grow efficiently.',
    canonicalPath: '/',
    keywords: [
      'workforce management software',
      'wage management software',
      'attendance tracking software',
      'remote business support services',
      'supplier invoice processing',
      'inventory and SKU management',
      'business website development',
      'digital solutions for small business',
    ],
    jsonLd: [
      {
        '@type': 'Organization',
        '@id': `${CANONICAL_ORIGIN}/#organization`,
        name: 'Business & Wages',
        url: `${CANONICAL_ORIGIN}/`,
        logo: `${CANONICAL_ORIGIN}/favicon.svg`,
        email: 'business.wages@gmail.com',
        description:
          'International B2B platform providing workforce management software, remote business support services, and digital solutions for businesses across the United States.',
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${CANONICAL_ORIGIN}/#software`,
        name: 'Business & Wages Workforce & Wage Management Software',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web, Android, iOS (PWA)',
        url: `${CANONICAL_ORIGIN}/#/software`,
        description:
          'Employee management, attendance tracking, leave management, daily and monthly wage calculations, advance deductions, and owner and employee dashboards.',
      },
    ],
  });

  const scrollToSolutions = () => {
    const el = document.getElementById('our-solutions');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]';

  return (
    <PublicLayout>
      {/* SECTION A — HERO */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <p className="text-sm font-semibold text-[#1D4ED8] tracking-tight">
                Your Business Operations. Simplified.
              </p>

              <h1 className="font-display font-bold text-3xl sm:text-4xl lg:text-[48px] text-[#0F172A] tracking-tight leading-[1.1] max-w-xl">
                Run Your Business. We&apos;ll Help With The Operations.
              </h1>

              <div className="space-y-3 max-w-xl">
                <p className="text-base sm:text-[17px] font-medium text-[#0F172A] leading-relaxed">
                  Workforce management software, remote business support and digital solutions for businesses across the United States.
                </p>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  Business &amp; Wages brings workforce management software, remote business support and digital solutions together to help businesses simplify daily operations and grow efficiently.
                </p>
              </div>

              <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={scrollToSolutions}
                  className={`min-h-[48px] px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold text-sm rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${focusRing}`}
                >
                  <span>Explore Our Solutions</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                <Link
                  to="/book-consultation"
                  className={`min-h-[48px] px-6 bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 font-semibold text-sm rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 ${focusRing}`}
                >
                  <span>Request a Consultation</span>
                </Link>
              </div>

              <ul className="pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs sm:text-[13px] text-slate-600">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                  <span>Workforce and wage management.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                  <span>Remote administrative support.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                  <span>Websites, software and digital solutions.</span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 flex flex-col justify-between">
                <div className="relative flex-1 min-h-[240px] sm:min-h-[320px] bg-slate-200">
                  <img
                    src={PUBLIC_IMAGES.hero}
                    alt="Modern business operations desk coordinating workforce management, remote support, and digital workflows"
                    className="w-full h-full object-cover block"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="bg-[#0F172A] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <span className="text-slate-300">
                    International B2B platform supporting daily operations and digital growth.
                  </span>
                  <Link
                    to="/request-quote"
                    className={`text-blue-300 hover:text-white font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap rounded ${focusRing}`}
                  >
                    <span>Request a Quote</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION B — THREE EQUAL BUSINESS DIVISIONS */}
      <section
        id="our-solutions"
        className="py-16 sm:py-20 bg-[#F8FAFC] border-b border-slate-200 scroll-mt-16"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-3xl space-y-3">
            <p className="text-sm font-semibold text-[#1D4ED8]">
              Three Core Business Divisions
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl lg:text-[34px] text-[#0F172A] tracking-tight">
              Workforce Software, Remote Support, and Digital Solutions Under One Roof
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Every division operates with clear deliverables and practical execution. Engage a single division or combine software, back-office support, and digital capabilities as your business grows.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
            {THREE_DIVISIONS.map((division) => {
              const IconComponent = division.icon;
              return (
                <article
                  key={division.id}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors hover:border-[#1D4ED8]/50"
                >
                  <div className="flex flex-col flex-1">
                    {/* Consistent Image Header */}
                    <div className="aspect-[16/10] bg-slate-100 border-b border-slate-200 overflow-hidden">
                      <img
                        src={division.image}
                        alt={division.imageAlt}
                        className="w-full h-full object-cover block"
                        referrerPolicy="no-referrer"
                      />
                    </div>

                    {/* Consistent Card Body */}
                    <div className="p-6 sm:p-7 flex flex-col flex-1 space-y-5">
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                          <IconComponent className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                          <span className="font-mono-code text-[#1D4ED8] font-semibold">
                            {division.number}
                          </span>
                          <span aria-hidden="true">&middot;</span>
                          <span>{division.divisionLabel}</span>
                        </div>
                        <h3 className="font-display font-bold text-xl sm:text-[22px] text-[#0F172A] tracking-tight">
                          {division.title}
                        </h3>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {division.description}
                        </p>
                      </div>

                      <ul className="space-y-2.5 pt-4 border-t border-slate-100 text-sm text-slate-700 flex-1">
                        {division.highlights.map((item) => (
                          <li key={item} className="flex items-start gap-2.5">
                            <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Equal Prominence Full-Width CTA */}
                  <div className="px-6 sm:px-7 pb-6 sm:pb-7 pt-2">
                    <Link
                      to={division.to}
                      className={`min-h-[46px] w-full px-5 bg-[#0F172A] hover:bg-[#1D4ED8] text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${focusRing}`}
                    >
                      <span>{division.ctaLabel}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION C — WHO WE SERVE */}
      <section className="py-16 sm:py-20 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2.5">
              <p className="text-sm font-semibold text-[#1D4ED8]">
                Who We Serve
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                Solutions for Growing Businesses
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Structured workforce tools, back-office assistance, and digital services built around the day-to-day workflows of independent retailers, hospitality teams, distributors, and service companies.
              </p>
            </div>
            <Link
              to="/industries"
              className={`text-sm font-semibold text-[#1D4ED8] hover:text-[#1E40AF] inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap rounded ${focusRing}`}
            >
              <span>Explore All 8 Industries</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {INDUSTRIES.map((industry) => (
              <Link
                key={industry.slug}
                to={`/industries/${industry.slug}`}
                className={`group bg-[#F8FAFC] hover:bg-white border border-slate-200 hover:border-[#1D4ED8]/50 rounded-xl p-5 flex flex-col justify-between transition-colors ${focusRing}`}
              >
                <div className="space-y-2">
                  <span className="font-mono-code text-xs text-slate-400">
                    {industry.number}.
                  </span>
                  <h3 className="font-display font-semibold text-base text-[#0F172A] group-hover:text-[#1D4ED8] transition-colors">
                    {industry.name}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                    {industry.shortSummary}
                  </p>
                </div>
                <span className="mt-4 pt-3 border-t border-slate-200/70 inline-flex items-center justify-between text-xs font-semibold text-[#1D4ED8]">
                  <span>View Industry Solutions</span>
                  <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION D — WHY BUSINESS & WAGES */}
      <section className="py-16 sm:py-20 bg-[#0F172A] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-sm font-semibold text-blue-300">
              Why Business &amp; Wages
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl lg:text-[34px] text-white tracking-tight">
              Technology and Support for Everyday Business Operations
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Practical systems and defined administrative workflows designed for clarity, accountability, and sustainable day-to-day execution.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-5">
            {VALUE_PROPOSITIONS.map((item, idx) => {
              const IconComponent = item.icon;
              // Top row: 3 cards (lg:col-span-2 each); bottom row: 2 wider balanced cards (lg:col-span-3 each)
              const spanClass = idx < 3 ? 'lg:col-span-2' : 'lg:col-span-3';
              return (
                <div
                  key={item.number}
                  className={`${spanClass} bg-slate-900/90 border border-slate-800 rounded-xl p-6 space-y-3.5`}
                >
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-lg bg-slate-800 text-blue-300 flex items-center justify-center">
                      <IconComponent className="w-4.5 h-4.5" />
                    </div>
                    <span className="font-mono-code text-xs text-slate-400">
                      {item.number}.
                    </span>
                  </div>
                  <h3 className="font-display font-semibold text-lg text-white">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Transparent Scope & Governance Strip */}
          <div className="pt-8 border-t border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start gap-3 max-w-2xl">
              <ShieldCheck className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Workforce workspaces remain isolated by Business Code with role-based access, and all remote administrative services operate under clear written scopes separate from licensed accounting, legal, or tax advisory work.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <Link
                to="/data-protection"
                className={`min-h-[40px] px-4 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${focusRing}`}
              >
                <Lock className="w-3.5 h-3.5 text-teal-400" />
                <span>Data Protection</span>
              </Link>
              <Link
                to="/service-limitations"
                className={`min-h-[40px] px-4 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${focusRing}`}
              >
                <span>Service Limitations</span>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION E — HOW WE WORK */}
      <section className="py-16 sm:py-20 bg-[#F8FAFC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <p className="text-sm font-semibold text-[#0F766E]">
                How We Work
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                Three Clear Steps to Get Started
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Whether you need immediate workforce software or custom-scoped remote support and digital delivery, our process stays clear from first inquiry to daily operations.
              </p>
            </div>
            <Link
              to="/book-consultation"
              className={`min-h-[46px] px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto ${focusRing}`}
            >
              <span>Talk to Our Team</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {HOW_WE_WORK_STEPS.map((step) => (
              <div
                key={step.number}
                className="bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-3"
              >
                <span className="font-mono-code text-sm font-bold text-[#1D4ED8] block">
                  {step.number}.
                </span>
                <h3 className="font-display font-bold text-lg text-[#0F172A]">
                  {step.title}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION F — FINAL CTA */}
      <section className="py-16 sm:py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl px-6 py-12 sm:px-12 sm:py-16 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-2xl space-y-3">
              <p className="text-sm font-semibold text-[#1D4ED8]">
                Start the Conversation
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl lg:text-[34px] text-[#0F172A] tracking-tight">
                Let&apos;s Simplify Your Business Operations.
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Tell us what your business needs. We&apos;ll help you identify the right software, support or digital solution.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <Link
                to="/request-quote"
                className={`min-h-[48px] px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${focusRing}`}
              >
                <span>Request a Quote</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
              <Link
                to="/contact"
                className={`min-h-[48px] px-6 bg-white hover:bg-slate-100 text-[#0F172A] border border-slate-300 text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${focusRing}`}
              >
                <span>Contact Us</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
