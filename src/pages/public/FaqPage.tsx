import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ArrowRight } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { FAQ_ENTRIES, FaqEntry } from '../../data/publicCatalog';
import { usePageSeo } from '../../utils/seoManager';

const CATEGORIES: Array<'All' | FaqEntry['category']> = [
  'All',
  'Software',
  'Business Services',
  'Pricing & Billing',
  'Security & Compliance',
];

export default function FaqPage() {
  const [selectedCategory, setSelectedCategory] = useState<'All' | FaqEntry['category']>('All');
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  usePageSeo({
    title: 'Frequently Asked Questions | Business & Wages',
    description:
      'Answers to common questions about Business & Wages employee management software, outsourced back-office services, custom quotations, and data protection.',
    canonicalPath: '/faq',
    jsonLd: {
      '@type': 'FAQPage',
      mainEntity: FAQ_ENTRIES.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    },
  });

  const filteredFaqs =
    selectedCategory === 'All'
      ? FAQ_ENTRIES
      : FAQ_ENTRIES.filter((entry) => entry.category === selectedCategory);

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-18 space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#1D4ED8]">
            Support &amp; Clarity
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight">
            Frequently Asked Questions
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Clear answers about our employee attendance and wage software, remote business support services, pricing structure, and data security practices.
          </p>
        </div>
      </section>

      <section className="py-14 bg-[#F8FAFC]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Category Filters */}
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => {
                  setSelectedCategory(category);
                  setOpenIndex(0);
                }}
                className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  selectedCategory === category
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                }`}
              >
                {category}
              </button>
            ))}
          </div>

          {/* Accordion */}
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 px-6">
            {filteredFaqs.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div key={item.question}>
                  <button
                    type="button"
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <div className="space-y-1">
                      <span className="text-[11px] font-medium text-slate-500 uppercase tracking-wider block">
                        {item.category}
                      </span>
                      <span className="font-display font-semibold text-sm sm:text-base text-[#0F172A] block">
                        {item.question}
                      </span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="pb-5 pr-6 text-sm text-slate-600 leading-relaxed">
                      {item.answer}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* CTA */}
          <div className="bg-[#0F172A] text-white rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display font-bold text-lg text-white">Have a specific operational question?</h2>
              <p className="text-sm text-slate-300">Reach out directly or request a custom quotation for your business.</p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link
                to="/request-quote"
                className="min-h-[42px] px-4 bg-[#1D4ED8] hover:bg-blue-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <span>Request a Quote</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/contact"
                className="min-h-[42px] px-4 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg inline-flex items-center"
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
