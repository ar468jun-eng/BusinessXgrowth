import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ShieldCheck } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { PUBLIC_IMAGES } from '../../data/publicCatalog';
import { usePageSeo } from '../../utils/seoManager';

export default function AboutPage() {
  usePageSeo({
    title: 'About Us | Business & Wages',
    description:
      'Learn how Business & Wages combines practical employee attendance and wage software with structured remote business support and digital solutions.',
    canonicalPath: '/about',
  });

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
                About Business &amp; Wages
              </p>
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight leading-tight">
                Practical Software and Structured Operational Support for Everyday Business
              </h1>
              <p className="text-base text-slate-600 leading-relaxed">
                Business &amp; Wages started with a straightforward goal: remove the daily friction of paper attendance sheets and manual wage calculations for operating businesses. Today, we combine our workforce management software with remote administrative support and digital solutions so business owners can run calmer, better-organized operations.
              </p>
              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  to="/request-quote"
                  className="min-h-[44px] px-5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <span>Request a Quote</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/contact"
                  className="min-h-[44px] px-5 bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <span>Contact Our Team</span>
                </Link>
              </div>
            </div>
            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={PUBLIC_IMAGES.hero}
                  alt="Business & Wages operational workspace"
                  className="w-full aspect-[16/10] object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 bg-[#F8FAFC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
              Operating Principles
            </p>
            <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A]">
              How We Work With International Clients
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                num: '01',
                title: 'Operational Clarity Over Complexity',
                desc: 'Whether deploying attendance software for a retail shop or reconciling weekly supplier bills, we prioritize clean, repeatable workflows over unnecessary software bloat.',
              },
              {
                num: '02',
                title: 'Honest Scope & Professional Boundaries',
                desc: 'We state plainly what our software and administrative support teams handle—and where licensed accountants, auditors, tax advisors, or legal counsel must remain in charge.',
              },
              {
                num: '03',
                title: 'Confidentiality & Data Isolation',
                desc: 'Business workspaces are strictly separated by Business Code and verified roles, and every client service enquiry is stored privately with restricted administrative access.',
              },
            ].map((item) => (
              <div key={item.num} className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                <span className="font-mono-code text-xs font-semibold text-[#1D4ED8]">{item.num}.</span>
                <h3 className="font-display font-bold text-lg text-[#0F172A]">{item.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-7 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                <ShieldCheck className="w-4 h-4" />
                <span>What We Offer</span>
              </div>
              <h2 className="font-display font-bold text-2xl text-[#0F172A]">
                One Partner Across Workforce, Back Office, and Digital Operations
              </h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-sm text-slate-700">
                {[
                  'Employee attendance & wage management software',
                  'Invoice processing & accounts administration',
                  'Inventory & product catalog management',
                  'Virtual assistant & back-office support',
                  'Data management & operational reporting',
                  'Website development, SEO & e-commerce support',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="lg:col-span-4 flex flex-col gap-3">
              <Link
                to="/software"
                className="min-h-[44px] px-5 bg-[#0F172A] hover:bg-slate-800 text-white text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
              >
                <span>Explore Software</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/services"
                className="min-h-[44px] px-5 bg-white hover:bg-slate-100 border border-slate-300 text-[#0F172A] text-sm font-semibold rounded-lg flex items-center justify-center gap-2 transition-colors"
              >
                <span>Explore Business Services</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
