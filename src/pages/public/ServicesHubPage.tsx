import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, Info } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { BUSINESS_SERVICES, BusinessServiceItem } from '../../data/publicCatalog';
import { CANONICAL_ORIGIN, usePageSeo } from '../../utils/seoManager';

function resolveCategoryParam(param: string | null): 'All' | BusinessServiceItem['category'] {
  if (param === 'support') return 'Remote Business Support';
  if (param === 'digital') return 'Digital Solutions';
  return 'All';
}

export default function ServicesHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filter, setFilter] = useState<'All' | BusinessServiceItem['category']>(() =>
    resolveCategoryParam(searchParams.get('category'))
  );

  useEffect(() => {
    setFilter(resolveCategoryParam(searchParams.get('category')));
  }, [searchParams]);

  const handleSelectFilter = (tab: 'All' | BusinessServiceItem['category']) => {
    setFilter(tab);
    if (tab === 'Remote Business Support') {
      setSearchParams({ category: 'support' }, { replace: true });
    } else if (tab === 'Digital Solutions') {
      setSearchParams({ category: 'digital' }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  usePageSeo({
    title: 'Business Services | Remote Back-Office Support & Digital Solutions | Business & Wages',
    description:
      'Explore all seven Business & Wages services: invoice processing, inventory management, virtual assistant back-office support, data reporting, website development, digital marketing & SEO, and e-commerce order support.',
    canonicalPath: '/services',
    keywords: [
      'remote business support',
      'back office support',
      'invoice processing services',
      'inventory management support',
      'website development for small business',
      'digital marketing and SEO',
    ],
    jsonLd: {
      '@type': 'ItemList',
      name: 'Business & Wages Outsourced Services & Digital Solutions',
      url: `${CANONICAL_ORIGIN}/#/services`,
      itemListElement: BUSINESS_SERVICES.map((svc, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: svc.name,
        url: `${CANONICAL_ORIGIN}/#/services/${svc.slug}`,
      })),
    },
  });

  const filtered =
    filter === 'All'
      ? BUSINESS_SERVICES
      : BUSINESS_SERVICES.filter((svc) => svc.category === filter);

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 space-y-5">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
            Business Services &amp; Digital Solutions
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight max-w-3xl">
            Structured Remote Operations &amp; Digital Execution Tailored to Your Workload
          </h1>
          <p className="text-base text-slate-600 max-w-2xl leading-relaxed">
            Delegate recurring back-office administration—from supplier invoice entry and SKU inventory maintenance to management reporting—or build your online presence with custom websites, SEO, and e-commerce order support.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Link
              to="/request-quote"
              className="min-h-[44px] px-5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              <span>Request a Custom Quote</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/book-consultation"
              className="min-h-[44px] px-5 bg-white hover:bg-slate-50 text-[#0F172A] border border-slate-300 text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
            >
              <span>Book a Consultation</span>
            </Link>
          </div>
        </div>
      </section>

      <section className="py-14 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Category Filter */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap gap-2">
              {(['All', 'Remote Business Support', 'Digital Solutions'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => handleSelectFilter(tab)}
                  className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    filter === tab
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <span className="text-xs font-mono-code text-slate-500">
              Showing {filtered.length} of {BUSINESS_SERVICES.length} service lines
            </span>
          </div>

          {/* Service Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {filtered.map((svc) => (
              <article
                key={svc.slug}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#1D4ED8]/50 transition-colors"
              >
                <div className="p-6 sm:p-7 space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono-code font-semibold text-[#1D4ED8]">{svc.number}.</span>
                    <span className="text-slate-500 font-medium">{svc.category}</span>
                  </div>
                  <div className="space-y-2">
                    <h2 className="font-display font-bold text-xl text-[#0F172A]">
                      <Link to={`/services/${svc.slug}`} className="hover:text-[#1D4ED8] transition-colors">
                        {svc.name}
                      </Link>
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">{svc.summary}</p>
                  </div>

                  <ul className="space-y-1.5 pt-3 border-t border-slate-100 text-xs sm:text-sm text-slate-700">
                    {svc.deliverables.slice(0, 4).map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="px-6 sm:px-7 py-4 bg-[#F8FAFC] border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <Link
                    to={`/services/${svc.slug}`}
                    className="text-sm font-semibold text-[#0F172A] hover:text-[#1D4ED8] inline-flex items-center gap-1.5"
                  >
                    <span>Full scope &amp; deliverables</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to={`/request-quote?service=${encodeURIComponent(svc.code)}`}
                    className="min-h-[38px] px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>Request Quote</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>

          {/* Honest Scope Disclosure */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3 text-xs text-slate-600 leading-relaxed">
            <Info className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            <p>
              <strong>Administrative Scope Clarity:</strong> Invoice processing and accounts administration services provide structured back-office record entry and organization only—not licensed public accounting, statutory auditing, legal advice, or tax advisory services.{' '}
              <Link to="/service-limitations" className="text-[#1D4ED8] font-semibold hover:underline">
                Read full Service Limitations
              </Link>
              .
            </p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
