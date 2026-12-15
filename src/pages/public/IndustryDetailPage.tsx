import React from 'react';
import { Link, useParams, Navigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, AlertCircle } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { BUSINESS_SERVICES, INDUSTRIES } from '../../data/publicCatalog';
import { usePageSeo } from '../../utils/seoManager';

export default function IndustryDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const industry = INDUSTRIES.find((item) => item.slug === slug);

  usePageSeo({
    title: industry ? industry.seoTitle : 'Industries | Business & Wages',
    description: industry ? industry.seoDescription : 'Industries served by Business & Wages.',
    canonicalPath: industry ? `/industries/${industry.slug}` : '/industries',
  });

  if (!industry) {
    return <Navigate to="/industries" replace />;
  }

  const recommendedServices = BUSINESS_SERVICES.filter((svc) =>
    industry.recommendedServiceSlugs.includes(svc.slug)
  );

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <Link
            to="/industries"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#1D4ED8] mb-6"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Industries</span>
          </Link>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
                Industry Solutions · Sector {industry.number}
              </p>
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight leading-tight">
                {industry.name}
              </h1>
              <p className="text-base text-slate-600 leading-relaxed">{industry.overview}</p>
              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  to="/request-quote"
                  className="min-h-[46px] px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <span>Request a Tailored Quote</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/register-business"
                  className="min-h-[46px] px-6 bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <span>Start Workforce Software</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={industry.image}
                  alt={`Operational workflow illustration for ${industry.name}`}
                  className="w-full aspect-[4/3] object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Challenges + Software + Services */}
      <section className="py-16 bg-[#F8FAFC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <span className="font-mono-code text-xs text-slate-500">01 · Operational Friction</span>
            <h2 className="font-display font-bold text-lg text-[#0F172A]">Common Sector Challenges</h2>
            <ul className="space-y-2.5 text-sm text-slate-600">
              {industry.challenges.map((ch) => (
                <li key={ch} className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0 mt-2" />
                  <span>{ch}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <span className="font-mono-code text-xs text-[#1D4ED8]">02 · Workforce Software</span>
            <h2 className="font-display font-bold text-lg text-[#0F172A]">How Our Software Helps</h2>
            <ul className="space-y-2.5 text-sm text-slate-700">
              {industry.softwareSupport.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <span className="font-mono-code text-xs text-[#0F766E]">03 · Remote Support</span>
            <h2 className="font-display font-bold text-lg text-[#0F172A]">How Our Services Help</h2>
            <ul className="space-y-2.5 text-sm text-slate-700">
              {industry.serviceSupport.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Recommended Services */}
      <section className="py-14 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <h2 className="font-display font-bold text-2xl text-[#0F172A]">
            Recommended Service Modules for {industry.name}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {recommendedServices.map((svc) => (
              <Link
                key={svc.slug}
                to={`/services/${svc.slug}`}
                className="bg-[#F8FAFC] hover:bg-white border border-slate-200 hover:border-[#1D4ED8]/50 rounded-xl p-5 flex flex-col justify-between space-y-3 transition-colors"
              >
                <div className="space-y-2">
                  <span className="font-mono-code text-xs text-[#1D4ED8]">{svc.number}.</span>
                  <h3 className="font-display font-semibold text-base text-[#0F172A]">{svc.name}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{svc.tagline}</p>
                </div>
                <span className="text-xs font-semibold text-[#1D4ED8] inline-flex items-center gap-1">
                  <span>Explore service</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Regulatory Scope Note */}
      <section className="py-10 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <p>{industry.scopeNote}</p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
