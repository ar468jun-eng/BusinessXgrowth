import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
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
  Sparkles,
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
  eyebrow: string;
  title: string;
  description: string;
  highlights: string[];
  ctaLabel: string;
  to: string;
  image: string;
  imageAlt: string;
  icon: React.ComponentType<{ className?: string }>;
}

const DIVISIONS: DivisionCardItem[] = [
  {
    id: 'workforce-software',
    number: '01',
    eyebrow: 'Workforce & wage management',
    title: 'Bring your team into sync.',
    description:
      'Manage attendance, leave, wages, advances and employee records in one organized workspace.',
    highlights: [
      'Employee and role management',
      'Daily attendance and leave tracking',
      'Daily and monthly wage calculations',
      'Owner and employee dashboards',
    ],
    ctaLabel: 'Explore workforce software',
    to: '/software',
    image: PUBLIC_IMAGES.workforce,
    imageAlt: 'Workforce management software and employee records displayed on a modern desk',
    icon: Users,
  },
  {
    id: 'business-support',
    number: '02',
    eyebrow: 'Remote business support',
    title: 'Get the everyday work handled.',
    description:
      'Reliable remote help for the operational tasks that keep your business moving, from invoices to inventory.',
    highlights: [
      'Supplier invoice processing',
      'Inventory and product updates',
      'Virtual assistant support',
      'Data management and reporting',
    ],
    ctaLabel: 'Explore business support',
    to: '/services?category=support',
    image: PUBLIC_IMAGES.backoffice,
    imageAlt: 'Organized invoice processing and business administration workspace',
    icon: FileSpreadsheet,
  },
  {
    id: 'digital-solutions',
    number: '03',
    eyebrow: 'Websites & digital solutions',
    title: 'Make your business easier to find.',
    description:
      'Build a stronger digital presence with professional websites, e-commerce, SEO and practical software.',
    highlights: [
      'Business and e-commerce websites',
      'Digital marketing and SEO',
      'Social and platform management',
      'Custom software and workflows',
    ],
    ctaLabel: 'Explore digital solutions',
    to: '/services?category=digital',
    image: PUBLIC_IMAGES.digital,
    imageAlt: 'Digital design and software development workstation',
    icon: Globe,
  },
];

const VALUE_PROPOSITIONS = [
  {
    number: '01',
    title: 'Connected capabilities',
    description: 'Software, operational support and digital services that work together.',
    icon: Layers,
  },
  {
    number: '02',
    title: 'Flexible engagement',
    description: 'Choose a single service or combine capabilities around your priorities.',
    icon: SlidersHorizontal,
  },
  {
    number: '03',
    title: 'Practical execution',
    description: 'Clear workflows, defined deliverables and useful reporting.',
    icon: ClipboardCheck,
  },
  {
    number: '04',
    title: 'Digital expertise',
    description: 'Websites, search visibility and custom tools for everyday business.',
    icon: Code2,
  },
  {
    number: '05',
    title: 'Clear communication',
    description: 'Know what is included, what is in progress and what comes next.',
    icon: MessageSquareText,
  },
];

const HOW_WE_WORK_STEPS = [
  {
    number: '01',
    title: 'Tell us what needs attention.',
    description:
      'Share your team structure, daily operational challenges or digital goals. We start by understanding how your business works.',
  },
  {
    number: '02',
    title: 'Shape the right solution.',
    description:
      'Choose workforce software, remote business support, digital solutions or a combination that fits your requirements.',
  },
  {
    number: '03',
    title: 'Agree the scope and begin.',
    description:
      'Review the deliverables and next steps. Then start with a clear plan and a straightforward point of contact.',
  },
];

export default function Landing(_props: LandingProps) {
  usePageSeo({
    title: 'Business & Wages | Workforce Software, Business Support & Digital Solutions',
    description:
      'Business & Wages brings workforce management software, remote business support and digital solutions together to help businesses simplify daily operations and grow efficiently.',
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
          'Business platform providing workforce management software, remote business support services and digital solutions.',
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${CANONICAL_ORIGIN}/#software`,
        name: 'Business & Wages Workforce & Wage Management Software',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web, Android, iOS (PWA)',
        url: `${CANONICAL_ORIGIN}/#/software`,
        description:
          'Employee management, attendance tracking, leave management, wage calculations, advance deductions and owner and employee dashboards.',
      },
    ],
  });

  const scrollToSolutions = () => {
    document.getElementById('our-solutions')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2563EB]';

  return (
    <PublicLayout>
      {/* HERO */}
      <section className="relative isolate overflow-hidden bg-[#081426] text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              'linear-gradient(rgba(148,163,184,.10) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,.10) 1px, transparent 1px)',
            backgroundSize: '52px 52px',
            maskImage: 'linear-gradient(to bottom, black, transparent 88%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-40 -top-48 h-[34rem] w-[34rem] rounded-full bg-blue-600/20 blur-3xl"
        />
        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-24">
          <div className="lg:col-span-6">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-blue-300/20 bg-blue-400/10 px-3.5 py-2 text-xs font-semibold tracking-wide text-blue-200">
              <Sparkles className="h-3.5 w-3.5" />
              ONE PARTNER. THREE CONNECTED CAPABILITIES.
            </div>

            <h1 className="max-w-2xl font-display text-4xl font-extrabold leading-[1.06] tracking-[-0.045em] text-white sm:text-5xl lg:text-[3.65rem]">
              Less time managing the work.
              <span className="mt-2 block bg-gradient-to-r from-blue-300 via-sky-200 to-teal-200 bg-clip-text text-transparent">
                More time moving business forward.
              </span>
            </h1>

            <p className="mt-7 max-w-xl text-base leading-8 text-slate-300 sm:text-lg">
              Workforce management software, dependable remote business support and digital solutions — brought together to make everyday operations simpler.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={scrollToSolutions}
                className={`group inline-flex min-h-[52px] items-center justify-center gap-3 rounded-xl bg-blue-600 px-6 text-sm font-bold text-white shadow-lg shadow-blue-950/30 transition-all hover:-translate-y-0.5 hover:bg-blue-500 ${focusRing}`}
              >
                Explore what we do
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>
              <Link
                to="/book-consultation"
                className={`inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-6 text-sm font-semibold text-white transition-colors hover:border-white/40 hover:bg-white/10 ${focusRing}`}
              >
                Talk to our team
                <ArrowUpRight className="h-4 w-4 text-blue-200" />
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-white/10 pt-6 text-xs font-medium text-slate-300 sm:text-sm">
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 text-teal-300" />
                Clear scope and deliverables
              </span>
              <span className="inline-flex items-center gap-2">
                <Check className="h-4 w-4 text-teal-300" />
                Flexible service options
              </span>
            </div>
          </div>

          <div className="relative lg:col-span-6">
            <div className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-blue-500/20 via-transparent to-teal-400/10 blur-2xl" />
            <div className="relative overflow-hidden rounded-[1.6rem] border border-white/15 bg-slate-900 shadow-2xl shadow-black/30">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 rounded-full bg-teal-300 shadow-[0_0_12px_rgba(94,234,212,.8)]" />
                  <span className="text-xs font-semibold tracking-wide text-slate-200">BUSINESS OPERATIONS HUB</span>
                </div>
                <span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">One connected view</span>
              </div>
              <div className="relative aspect-[5/4] overflow-hidden sm:aspect-[4/3]">
                <img
                  src={PUBLIC_IMAGES.hero}
                  alt="Modern business operations workspace representing connected workforce, administrative and digital workflows"
                  className="h-full w-full object-cover"
                  loading="eager"
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#081426]/90 via-[#081426]/10 to-transparent" />
                <div className="absolute bottom-0 left-0 right-0 p-5 sm:p-7">
                  <p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-200">A clearer way to operate</p>
                  <p className="mt-2 max-w-sm font-display text-2xl font-bold leading-tight text-white sm:text-3xl">
                    Keep your people, processes and digital presence moving.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 divide-x divide-white/10 bg-[#0D1D33]">
                {[
                  { label: 'WORKFORCE', detail: 'People & wages', icon: Users },
                  { label: 'OPERATIONS', detail: 'Support & admin', icon: ClipboardCheck },
                  { label: 'DIGITAL', detail: 'Web & growth', icon: Globe },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="min-w-0 px-3 py-4 sm:px-5 sm:py-5">
                      <Icon className="mb-2 h-4 w-4 text-blue-300" />
                      <p className="text-[9px] font-bold tracking-[.14em] text-slate-400 sm:text-[10px]">{item.label}</p>
                      <p className="mt-1 truncate text-[11px] font-semibold text-white sm:text-xs">{item.detail}</p>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="absolute -bottom-5 -left-3 hidden rounded-xl border border-slate-200/80 bg-white p-4 text-slate-900 shadow-xl sm:block lg:-left-7">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                Built around your workflows
              </div>
              <p className="mt-2 text-sm font-bold">Practical. Structured. Clear.</p>
            </div>
          </div>
        </div>

        <div className="relative border-t border-white/10 bg-white/[0.035]">
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-0 px-4 sm:grid-cols-3 sm:px-6 lg:px-8">
            {[
              { title: 'Manage your workforce', detail: 'Attendance, leave and wages' },
              { title: 'Strengthen daily operations', detail: 'Invoices, inventory and admin' },
              { title: 'Build your digital presence', detail: 'Websites, e-commerce and SEO' },
            ].map((item, index) => (
              <div key={item.title} className={`flex items-center gap-4 py-4 sm:px-5 sm:py-5 ${index > 0 ? 'sm:border-l sm:border-white/10' : ''}`}>
                <span className="font-mono-code text-xs text-blue-300">0{index + 1}</span>
                <div>
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 text-xs text-slate-400">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* THREE DIVISIONS */}
      <section id="our-solutions" className="scroll-mt-20 bg-[#F7F9FC] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-11 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-700">What we bring together</p>
              <h2 className="mt-4 font-display text-3xl font-bold tracking-[-.035em] text-[#0F172A] sm:text-4xl">
                The right support for the work behind your business.
              </h2>
              <p className="mt-4 text-base leading-7 text-slate-600">
                Start with what you need today. Add more capabilities as your business evolves.
              </p>
            </div>
            <Link to="/services" className={`inline-flex items-center gap-2 text-sm font-bold text-blue-700 transition-colors hover:text-blue-900 ${focusRing}`}>
              View all services <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {DIVISIONS.map((division) => {
              const Icon = division.icon;
              return (
                <article key={division.id} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_4px_22px_rgba(15,23,42,.035)] transition-all duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-[0_18px_45px_rgba(15,23,42,.10)]">
                  <div className="relative aspect-[16/10] overflow-hidden bg-slate-100">
                    <img
                      src={division.image}
                      alt={division.imageAlt}
                      className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/55 to-transparent" />
                    <span className="absolute bottom-4 left-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-slate-950/35 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.14em] text-white backdrop-blur-md">
                      <Icon className="h-3.5 w-3.5" />
                      {division.eyebrow}
                    </span>
                    <span className="absolute right-5 top-5 font-mono-code text-xs font-semibold text-white/80">{division.number}</span>
                  </div>
                  <div className="flex flex-1 flex-col p-6 sm:p-7">
                    <h3 className="font-display text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl">{division.title}</h3>
                    <p className="mt-3 text-sm leading-6 text-slate-600">{division.description}</p>
                    <ul className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-sm text-slate-700">
                      {division.highlights.map((highlight) => (
                        <li key={highlight} className="flex items-start gap-2.5">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                          <span>{highlight}</span>
                        </li>
                      ))}
                    </ul>
                    <Link to={division.to} className={`mt-7 inline-flex min-h-[48px] items-center justify-between rounded-xl bg-[#0F1D33] px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 ${focusRing}`}>
                      {division.ctaLabel}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* INDUSTRIES */}
      <section className="bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="text-xs font-bold uppercase tracking-[.2em] text-teal-700">Who we work with</p>
              <h2 className="mt-4 max-w-2xl font-display text-3xl font-bold tracking-[-.035em] text-[#0F172A] sm:text-4xl">
                Built for the realities of running a growing business.
              </h2>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600">
                From independent retailers and hospitality teams to distributors and service companies, we shape our support around the work that needs doing.
              </p>
            </div>
            <div className="lg:col-span-5 lg:flex lg:justify-end">
              <Link to="/industries" className={`inline-flex items-center gap-2 text-sm font-bold text-blue-700 hover:text-blue-900 ${focusRing}`}>
                Explore all industries <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {INDUSTRIES.map((industry) => (
              <Link
                key={industry.slug}
                to={`/industries/${industry.slug}`}
                className={`group rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 transition-all hover:-translate-y-0.5 hover:border-blue-200 hover:bg-white hover:shadow-lg ${focusRing}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-code text-[11px] font-semibold text-slate-400">{industry.number}</span>
                  <ArrowUpRight className="h-4 w-4 text-slate-400 transition-colors group-hover:text-blue-700" />
                </div>
                <h3 className="mt-5 font-display text-base font-bold text-[#0F172A] transition-colors group-hover:text-blue-700">{industry.name}</h3>
                <p className="mt-2 text-xs leading-5 text-slate-600">{industry.shortSummary}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* WHY US */}
      <section className="overflow-hidden bg-[#0B1729] py-20 text-white sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-start">
            <div className="lg:sticky lg:top-28 lg:col-span-5">
              <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-300">Why Business &amp; Wages</p>
              <h2 className="mt-4 font-display text-3xl font-bold leading-tight tracking-[-.035em] sm:text-4xl">
                More than a collection of services. A connected way to get things done.
              </h2>
              <p className="mt-5 max-w-md text-sm leading-7 text-slate-300 sm:text-base">
                Bring the tools, support and digital capabilities you need into a clearer operating picture — with defined responsibilities and practical delivery.
              </p>
              <Link to="/about" className={`mt-8 inline-flex items-center gap-2 text-sm font-bold text-blue-300 transition-colors hover:text-white ${focusRing}`}>
                Get to know us <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
              {VALUE_PROPOSITIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.number} className="rounded-2xl border border-white/10 bg-white/[.045] p-6 transition-colors hover:border-blue-300/30 hover:bg-white/[.075]">
                    <div className="flex items-center justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-400/10 text-blue-300">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="font-mono-code text-xs text-slate-500">{item.number}</span>
                    </div>
                    <h3 className="mt-6 font-display text-lg font-bold text-white">{item.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-400">{item.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-14 flex flex-col gap-4 border-t border-white/10 pt-7 md:flex-row md:items-center md:justify-between">
            <div className="flex max-w-3xl items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-300" />
              <p className="text-xs leading-6 text-slate-400 sm:text-sm">
                Workforce workspaces are designed around business-level separation and role-based access. Remote administrative support is delivered under a written scope and does not replace licensed accounting, legal or tax advice.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link to="/data-protection" className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 ${focusRing}`}>
                <Lock className="h-3.5 w-3.5 text-teal-300" /> Data protection
              </Link>
              <Link to="/service-limitations" className={`inline-flex min-h-[40px] items-center rounded-lg border border-white/15 px-3.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 ${focusRing}`}>
                Service limitations
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* HOW WE WORK */}
      <section className="bg-[#F7F9FC] py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-700">A straightforward start</p>
            <h2 className="mt-4 font-display text-3xl font-bold tracking-[-.035em] text-[#0F172A] sm:text-4xl">From first conversation to forward motion.</h2>
            <p className="mt-4 text-sm leading-7 text-slate-600 sm:text-base">A clear process helps us focus on the right work, agree expectations and get moving.</p>
          </div>

          <div className="relative mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div aria-hidden="true" className="absolute left-[16%] right-[16%] top-7 hidden border-t border-dashed border-blue-200 md:block" />
            {HOW_WE_WORK_STEPS.map((step) => (
              <article key={step.number} className="relative rounded-2xl border border-slate-200 bg-white p-7 shadow-[0_4px_20px_rgba(15,23,42,.035)]">
                <span className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-blue-100 bg-blue-50 font-mono-code text-sm font-bold text-blue-700">{step.number}</span>
                <h3 className="mt-7 font-display text-xl font-bold text-[#0F172A]">{step.title}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-600">{step.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="bg-white px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#12366B] via-[#0F2A50] to-[#081426] px-6 py-12 text-white shadow-xl shadow-blue-950/10 sm:px-12 sm:py-16">
          <div aria-hidden="true" className="absolute -right-20 -top-28 h-80 w-80 rounded-full border-[40px] border-white/[.045]" />
          <div aria-hidden="true" className="absolute -bottom-40 right-1/3 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl" />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[.2em] text-blue-200">Let's make work simpler</p>
              <h2 className="mt-4 font-display text-3xl font-bold tracking-[-.035em] sm:text-4xl">What could your business do with the right support?</h2>
              <p className="mt-4 max-w-xl text-sm leading-7 text-blue-100/80 sm:text-base">
                Tell us what is taking up your time. We will help you identify a practical next step.
              </p>
            </div>
            <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
              <Link to="/request-quote" className={`inline-flex min-h-[50px] items-center justify-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-[#102B50] transition-colors hover:bg-blue-50 ${focusRing}`}>
                Request a quote <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/contact" className={`inline-flex min-h-[50px] items-center justify-center rounded-xl border border-white/25 px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10 ${focusRing}`}>
                Contact us
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
