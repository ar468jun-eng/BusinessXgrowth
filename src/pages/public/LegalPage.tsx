import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowRight } from 'lucide-react';
import PublicLayout from '../../components/public/PublicLayout';
import { usePageSeo } from '../../utils/seoManager';

export type LegalDocType = 'privacy' | 'terms' | 'data-protection' | 'service-limitations';

interface LegalPageProps {
  docType: LegalDocType;
}

const LEGAL_CONTENT: Record<
  LegalDocType,
  {
    seoTitle: string;
    seoDescription: string;
    canonicalPath: string;
    eyebrow: string;
    heading: string;
    updated: string;
    intro: string;
    sections: { title: string; body: string[] }[];
  }
> = {
  privacy: {
    seoTitle: 'Privacy Policy | Business & Wages',
    seoDescription: 'How Business & Wages collects, uses, protects, and retains business workspace data and service enquiry information.',
    canonicalPath: '/privacy-policy',
    eyebrow: 'Trust & Compliance',
    heading: 'Privacy Policy',
    updated: 'Last reviewed: December 2026',
    intro:
      'Business & Wages respects the privacy of business owners, employees, and prospective B2B clients. This policy explains what information we collect across our workforce software and public enquiry forms, how it is used, and how you can request updates or deletion.',
    sections: [
      {
        title: '1. Information We Collect',
        body: [
          'Workforce Software Accounts: Business name, Business Code, owner contact email and phone number, employee names, roles, wage structures, attendance logs, leave requests, cash advance entries, and internal workspace messages entered by authorized account users.',
          'Quote & Consultation Enquiries: Business name, contact person, business email, country, optional website URL, selected services, estimated monthly workload, preferred contact method, and enquiry message submitted via our public forms.',
          'Technical & Consent-Gated Analytics: Essential session and security tokens required for authentication. Optional usage analytics are activated only if you explicitly grant consent via the Privacy & Analytics banner.',
        ],
      },
      {
        title: '2. How Information Is Used',
        body: [
          'To operate the Business & Wages employee management software, calculate attendance and wages, synchronize records across authorized devices, and deliver transactional account emails.',
          'To review and respond to quote requests, consultation bookings, and support enquiries.',
          'We do not sell, rent, or publicly publish customer employee records or lead enquiry details.',
        ],
      },
      {
        title: '3. Access Controls & Storage',
        body: [
          'Workspace records are isolated by Business Code and verified role authentication (Business Owner vs. Employee).',
          'Public quote and consultation submissions are stored in restricted administrative tables inaccessible to public visitors or unrelated business workspaces.',
        ],
      },
      {
        title: '4. Your Rights & Contact',
        body: [
          'Authorized business owners may export their employee registers at any time or contact business.wages@gmail.com to request data correction, export assistance, or account deletion.',
        ],
      },
    ],
  },
  terms: {
    seoTitle: 'Terms of Service | Business & Wages',
    seoDescription: 'Terms governing use of Business & Wages employee management software, remote business support services, and digital solutions.',
    canonicalPath: '/terms-of-service',
    eyebrow: 'Legal Agreement',
    heading: 'Terms of Service',
    updated: 'Last reviewed: December 2026',
    intro:
      'These Terms of Service govern your use of the Business & Wages website, employee attendance and wage management software, and any separately quoted remote business support or digital solution engagements.',
    sections: [
      {
        title: '1. Workforce Management Software',
        body: [
          'Business owners are responsible for the accuracy of employee records, wage rates, attendance rules, and local labor law compliance configured within their workspace.',
          'Access credentials, PINs, and biometric enrollment must be kept confidential by authorized owners and employees.',
          'Software plans are billed according to the applicable regional plan displayed at checkout with manual renewal unless otherwise explicitly agreed in writing.',
        ],
      },
      {
        title: '2. Remote Business Support & Digital Solutions',
        body: [
          'All remote business support services (invoice administration, inventory management, virtual assistance, reporting) and digital solutions (websites, custom software, SEO, e-commerce support) are governed by a separate written quotation and scope of work approved by the client prior to commencement.',
          'Submitting a quote request or consultation enquiry does not create a binding paid contract or recurring subscription.',
        ],
      },
      {
        title: '3. Scope Boundaries & No Licensed Advisory',
        body: [
          'Business & Wages provides software tools and administrative operational support only. We do not provide licensed public accounting, statutory auditing, legal advice, tax filing representation, or regulated compliance certification.',
          'Digital marketing and SEO services do not include artificial ranking guarantees or fixed revenue commitments.',
        ],
      },
      {
        title: '4. Acceptable Use',
        body: [
          'Users must not attempt to bypass authentication, probe other tenants’ Business Codes, submit automated spam through public enquiry endpoints, or upload unlawful material.',
        ],
      },
    ],
  },
  'data-protection': {
    seoTitle: 'Data Protection & Security Practices | Business & Wages',
    seoDescription: 'Overview of workspace isolation, role-based access, authentication controls, and confidential handling of client business records.',
    canonicalPath: '/data-protection',
    eyebrow: 'Security & Confidentiality',
    heading: 'Data Protection Information',
    updated: 'Last reviewed: December 2026',
    intro:
      'Protecting employee records, wage histories, and confidential B2B client documents is foundational to Business & Wages. Below is an accurate summary of the technical and operational safeguards in place.',
    sections: [
      {
        title: '1. Multi-Tenant Workspace Isolation',
        body: [
          'Every business registered in our workforce software receives a distinct Business Code. Backend access middleware validates session tokens and workspace ownership before serving or mutating business data.',
        ],
      },
      {
        title: '2. Authentication & Credential Safeguards',
        body: [
          'Owner and administrator sessions rely on verified server-side authentication. Employee logins support simple PIN authentication with mandatory temporary-PIN replacement upon onboarding and optional device-bound WebAuthn biometrics (FaceID / Fingerprint).',
          'Payment gateways, email SMTP credentials, and API keys remain strictly server-side and are never embedded in client bundles.',
        ],
      },
      {
        title: '3. Enquiry & Lead Confidentiality',
        body: [
          'Data submitted through Request a Quote, Book a Consultation, and Contact forms is validated server-side, protected by rate limiting, and restricted exclusively to verified platform administrators—never readable via public endpoints.',
        ],
      },
      {
        title: '4. Remote Service Document Handling',
        body: [
          'For clients engaging remote back-office support, document exchange workflows and access boundaries are agreed in writing before work begins. Access is restricted to the agreed operational task scope and revoked promptly upon engagement completion.',
        ],
      },
    ],
  },
  'service-limitations': {
    seoTitle: 'Service Scope & Limitations | Business & Wages',
    seoDescription: 'Clear boundaries explaining what Business & Wages administrative services cover and which regulated advisory functions remain with licensed professionals.',
    canonicalPath: '/service-limitations',
    eyebrow: 'Transparency & Compliance',
    heading: 'Service Limitations & Scope Disclosure',
    updated: 'Last reviewed: December 2026',
    intro:
      'We believe long-term international B2B partnerships depend on complete clarity about service boundaries from the very first conversation.',
    sections: [
      {
        title: '1. Invoice Processing & Accounts Administration',
        body: [
          'Our Invoice Processing service covers administrative support only: supplier bill entry, purchase order matching, expense categorization using your chart of accounts, payable/receivable tracking, supplier statement checks, and summary spreadsheets.',
          'Business & Wages is NOT a licensed CPA firm, chartered accountancy practice, statutory auditor, or tax advisory firm. We do not sign off statutory financial statements, represent clients before tax authorities, or provide formal tax or legal advice.',
        ],
      },
      {
        title: '2. Industry & Regulatory Compliance',
        body: [
          'While we support businesses in regulated sectors such as liquor and wine retail, convenience stores, grocery stores, and restaurants, our role is strictly limited to workforce software and administrative data support.',
          'Industry licenses, excise or sales tax compliance, age verification, labor law classification, and health/safety permits remain solely under the responsibility of the client business.',
        ],
      },
      {
        title: '3. Digital Marketing & SEO',
        body: [
          'Search engines and advertising platforms operate under third-party algorithms and auction dynamics beyond any agency’s direct control. Business & Wages focuses on disciplined technical execution and transparent progress reporting—we never make misleading ranking or revenue guarantees.',
        ],
      },
      {
        title: '4. Third-Party Systems & Integrations',
        body: [
          'External channels (such as email delivery via SMTP or optional WhatsApp messaging) operate only when explicitly configured with valid business credentials. Where an integration is not configured, our platform states this honestly rather than displaying simulated success.',
        ],
      },
    ],
  },
};

export default function LegalPage({ docType }: LegalPageProps) {
  const doc = LEGAL_CONTENT[docType];

  usePageSeo({
    title: doc.seoTitle,
    description: doc.seoDescription,
    canonicalPath: doc.canonicalPath,
  });

  return (
    <PublicLayout>
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16 space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#0F766E]">
            <ShieldCheck className="w-4 h-4" />
            <span>{doc.eyebrow}</span>
          </div>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-[#0F172A] tracking-tight">
            {doc.heading}
          </h1>
          <p className="text-xs font-mono-code text-slate-500">{doc.updated}</p>
          <p className="text-base text-slate-600 leading-relaxed pt-2">{doc.intro}</p>
        </div>
      </section>

      <section className="py-12 sm:py-16 bg-[#F8FAFC]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Quick cross-links between compliance docs */}
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            {[
              { key: 'privacy', label: 'Privacy Policy', to: '/privacy-policy' },
              { key: 'terms', label: 'Terms of Service', to: '/terms-of-service' },
              { key: 'data-protection', label: 'Data Protection', to: '/data-protection' },
              { key: 'service-limitations', label: 'Service Limitations', to: '/service-limitations' },
            ].map((tab) => (
              <Link
                key={tab.key}
                to={tab.to}
                className={`min-h-[36px] px-3.5 rounded-lg inline-flex items-center transition-colors ${
                  docType === tab.key
                    ? 'bg-[#0F172A] text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                }`}
              >
                {tab.label}
              </Link>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 space-y-8">
            {doc.sections.map((section) => (
              <div key={section.title} className="space-y-2.5">
                <h2 className="font-display font-bold text-lg text-[#0F172A]">{section.title}</h2>
                <div className="space-y-2.5 text-sm text-slate-600 leading-relaxed">
                  {section.body.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </div>
              </div>
            ))}

            <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm">
              <p className="text-slate-600">
                Questions about privacy, data handling, or service scope? Contact{' '}
                <a href="mailto:business.wages@gmail.com" className="text-[#1D4ED8] font-semibold hover:underline">
                  business.wages@gmail.com
                </a>
                .
              </p>
              <Link
                to="/contact"
                className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>Contact Page</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
