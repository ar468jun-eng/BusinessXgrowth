import React from 'react';
import { Link, useParams, Navigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, AlertCircle } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { BUSINESS_SERVICES } from '../../data/publicCatalog';
import { CANONICAL_ORIGIN, usePageSeo } from '../../utils/seoManager';

export default function ServiceDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const service = BUSINESS_SERVICES.find((item) => item.slug === slug);

  usePageSeo({
    title: service ? service.seoTitle : 'Business Services | Business & Wages',
    description: service ? service.seoDescription : 'Remote business support and digital solutions.',
    canonicalPath: service ? `/services/${service.slug}` : '/services',
    keywords: service?.seoKeywords,
    jsonLd: service
      ? {
          '@type': 'Service',
          name: service.name,
          serviceType: service.category,
          provider: {
            '@type': 'Organization',
            name: 'Business & Wages',
            url: `${CANONICAL_ORIGIN}/`,
          },
          description: service.summary,
          url: `${CANONICAL_ORIGIN}/#/services/${service.slug}`,
        }
      : undefined,
  });

  if (!service) {
    return <Navigate to="/services" replace />;
  }

  const otherServices = BUSINESS_SERVICES.filter((item) => item.slug !== service.slug).slice(0, 3);

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <Link
            to="/services"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#1D4ED8] mb-6"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Business Services</span>
          </Link>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
                <span className="font-mono-code">{service.number}.</span>
                <span>{service.category}</span>
              </div>
              <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight leading-tight">
                {service.name}
              </h1>
              <p className="text-base text-slate-600 leading-relaxed">{service.summary}</p>
              <div className="pt-2 flex flex-wrap gap-3">
                <Link
                  to={`/request-quote?service=${encodeURIComponent(service.code)}`}
                  className="min-h-[46px] px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <span>Request a Quote</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to={`/book-consultation?service=${encodeURIComponent(service.code)}`}
                  className="min-h-[46px] px-6 bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
                >
                  <span>Book a Consultation</span>
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <img
                  src={service.image}
                  alt={service.imageAlt}
                  className="w-full aspect-[4/3] object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Deliverables & Workflow */}
      <section className="py-16 bg-[#F8FAFC] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Deliverables */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8]">
                Included Operational Scope
              </p>
              <h2 className="font-display font-bold text-2xl text-[#0F172A]">
                Key Deliverables
              </h2>
            </div>
            <ul className="space-y-3 text-sm text-slate-700">
              {service.deliverables.map((item) => (
                <li key={item} className="flex items-start gap-3">
                  <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-1" />
                  <span className="leading-relaxed">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Workflow */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                  Delivery Process
                </p>
                <h2 className="font-display font-bold text-xl text-[#0F172A]">
                  How Engagement Works
                </h2>
              </div>

              <div className="space-y-4">
                {service.workflowSteps.map((wf, index) => (
                  <div key={wf.step} className="flex items-start gap-3">
                    <span className="font-mono-code text-xs font-semibold text-[#1D4ED8] bg-blue-50 w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5">
                      0{index + 1}
                    </span>
                    <div className="space-y-1">
                      <h3 className="font-display font-semibold text-sm text-[#0F172A]">
                        {wf.step}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{wf.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Pricing Clarification */}
            <div className="bg-[#0F172A] text-white rounded-2xl p-6 space-y-3">
              <span className="font-mono-code text-xs text-blue-300 uppercase">Custom Quotation</span>
              <h3 className="font-display font-bold text-lg text-white">
                Scoped to Your Actual Monthly Volume
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                We prepare a clear written quotation based on your workload and deliverables before any engagement starts.
              </p>
              <Link
                to={`/request-quote?service=${encodeURIComponent(service.code)}`}
                className="min-h-[42px] px-4 bg-[#1D4ED8] hover:bg-blue-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
              >
                <span>Get a Quote for {service.shortTitle}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Scope Limitations Disclosure */}
      <section className="py-10 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 sm:p-6 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs sm:text-sm text-amber-950 leading-relaxed">
              <p className="font-semibold">Scope &amp; Compliance Boundary</p>
              <p>{service.limitationsNote}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Related Services */}
      <section className="py-14 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-xl text-[#0F172A]">Other Business Services</h2>
            <Link to="/services" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              View all 7 services
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {otherServices.map((rel) => (
              <Link
                key={rel.slug}
                to={`/services/${rel.slug}`}
                className="bg-white border border-slate-200 hover:border-[#1D4ED8]/50 rounded-xl p-5 space-y-2 transition-colors"
              >
                <span className="font-mono-code text-xs text-slate-400">{rel.number}.</span>
                <h3 className="font-display font-semibold text-base text-[#0F172A]">{rel.name}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{rel.tagline}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
