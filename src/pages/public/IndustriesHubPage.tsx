import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Info } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { INDUSTRIES } from '../../data/publicCatalog';
import { usePageSeo } from '../../utils/seoManager';

export default function IndustriesHubPage() {
  usePageSeo({
    title: 'Industries Served | Workforce Software & Back-Office Support | Business & Wages',
    description:
      'Operational software and remote business support for liquor and wine retailers, convenience stores, grocery stores, restaurants, wholesale distributors, small retail, e-commerce, and professional service firms.',
    canonicalPath: '/industries',
  });

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
            Industries Served
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight max-w-3xl">
            Workforce Control &amp; Back-Office Support Across Eight Core Sectors
          </h1>
          <p className="text-base text-slate-600 max-w-2xl leading-relaxed">
            Explore how Business &amp; Wages combines shift attendance and wage software with invoice processing, inventory administration, and digital services for your industry.
          </p>
        </div>
      </section>

      <section className="py-14 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {INDUSTRIES.map((industry) => (
              <Link
                key={industry.slug}
                to={`/industries/${industry.slug}`}
                className="group bg-white border border-slate-200 hover:border-[#1D4ED8]/50 rounded-2xl p-6 flex flex-col justify-between space-y-5 transition-colors"
              >
                <div className="space-y-3">
                  <span className="font-mono-code text-xs font-semibold text-[#1D4ED8]">
                    {industry.number}.
                  </span>
                  <h2 className="font-display font-bold text-lg text-[#0F172A] group-hover:text-[#1D4ED8] transition-colors">
                    {industry.name}
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">{industry.shortSummary}</p>
                </div>
                <span className="pt-4 border-t border-slate-100 inline-flex items-center justify-between text-xs font-semibold text-[#0F172A] group-hover:text-[#1D4ED8]">
                  <span>View sector workflows</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </Link>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3 text-xs text-slate-600 leading-relaxed">
            <Info className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            <p>
              <strong>Regulatory Independence Notice:</strong> Listing an industry reflects our workforce software and administrative back-office experience and does not imply regulatory licensing, government endorsement, or legal compliance representation in regulated sectors.
            </p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
