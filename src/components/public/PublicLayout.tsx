import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  ChevronDown,
  Menu,
  X,
  ArrowRight,
  ShieldCheck,
  Mail,
  Globe,
  Cookie,
  MessageSquare,
} from 'lucide-react';
import { OFFICIAL_CONTACT, buildOfficialWhatsAppUrl } from '../../config/businessContact';
import { useAuth } from '../../providers/AuthProvider';
import { PWAInstallButton } from '../PWAInstallButton';
import { BUSINESS_SERVICES } from '../../data/publicCatalog';
import {
  AnalyticsConsentState,
  getAnalyticsConsent,
  setAnalyticsConsent,
} from '../../utils/seoManager';

interface PublicLayoutProps {
  children: React.ReactNode;
}

const SUPPORT_SERVICES = BUSINESS_SERVICES.filter((svc) => svc.category === 'Remote Business Support');
const DIGITAL_SERVICES = BUSINESS_SERVICES.filter((svc) => svc.category === 'Digital Solutions');

const SUPPORT_SLUGS = new Set(SUPPORT_SERVICES.map((svc) => svc.slug));
const DIGITAL_SLUGS = new Set(DIGITAL_SERVICES.map((svc) => svc.slug));

type OpenDropdownKey = 'software' | 'support' | 'digital' | null;

export default function PublicLayout({ children }: PublicLayoutProps) {
  const { user, role } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<OpenDropdownKey>(null);
  const [consentState, setConsentState] = useState<AnalyticsConsentState>(() => getAnalyticsConsent());
  const [showConsentModal, setShowConsentModal] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // Scroll to top and close menus on route or category query change
  useEffect(() => {
    setMobileMenuOpen(false);
    setOpenDropdown(null);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname, location.search]);

  // Close menus on outside click or Escape key
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenDropdown(null);
        setMobileMenuOpen(false);
        setShowConsentModal(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const dashboardPath =
    role === 'SUPER_ADMIN'
      ? '/super-admin/dashboard'
      : role === 'admin'
        ? '/admin/dashboard'
        : '/worker/dashboard';

  const searchParams = new URLSearchParams(location.search);
  const serviceCategoryParam = searchParams.get('category');

  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/' || location.pathname === '/landing';
    return location.pathname === path || location.pathname.startsWith(`${path}/`);
  };

  const isSoftwareActive = isActive('/software') || isActive('/features');

  const isSupportActive =
    (location.pathname === '/services' && serviceCategoryParam === 'support') ||
    (location.pathname.startsWith('/services/') &&
      SUPPORT_SLUGS.has(location.pathname.replace('/services/', '')));

  const isDigitalActive =
    (location.pathname === '/services' && serviceCategoryParam === 'digital') ||
    (location.pathname.startsWith('/services/') &&
      DIGITAL_SLUGS.has(location.pathname.replace('/services/', '')));

  const handleConsentChoice = (choice: 'granted' | 'denied') => {
    setAnalyticsConsent(choice);
    setConsentState(choice);
    setShowConsentModal(false);
  };

  const currentYear = new Date().getFullYear();

  const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] font-body flex flex-col selection:bg-[#1D4ED8] selection:text-white antialiased">
      {/* Skip to Main Content */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2.5 focus:bg-[#1D4ED8] focus:text-white focus:font-semibold focus:rounded-lg focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Sticky 3-Zone Header (Compact height 64px to respect mobile sticky budget) */}
      <header
        ref={headerRef}
        className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Clean Single-Line Brand Identity */}
          <Link
            to="/"
            className={`flex items-center gap-2.5 shrink-0 group rounded-lg ${focusRing}`}
            aria-label="Business & Wages Home"
          >
            <div className="w-9 h-9 rounded-lg bg-[#0F172A] text-white flex items-center justify-center group-hover:bg-[#1D4ED8] transition-colors shrink-0">
              <Briefcase className="w-4.5 h-4.5" strokeWidth={2.2} />
            </div>
            <span className="font-display font-bold text-base sm:text-[17px] tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">
              Business &amp; Wages
            </span>
          </Link>

          {/* Zone 2: Primary Desktop Navigation — All 3 Divisions Equally Discoverable */}
          <nav
            className="hidden xl:flex items-center gap-0.5 text-[13px] font-medium text-slate-600"
            aria-label="Main Navigation"
          >
            <Link
              to="/"
              className={`px-2.5 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 ${focusRing} ${
                isActive('/')
                  ? 'text-[#1D4ED8] font-semibold bg-blue-50/70'
                  : 'hover:text-[#0F172A] hover:bg-slate-100/70'
              }`}
            >
              Home
            </Link>

            {/* Division 1: Workforce Software Dropdown (includes Features) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === 'software' ? null : 'software')}
                aria-expanded={openDropdown === 'software'}
                className={`px-2.5 py-2 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${focusRing} ${
                  isSoftwareActive
                    ? 'text-[#1D4ED8] font-semibold bg-blue-50/70'
                    : 'hover:text-[#0F172A] hover:bg-slate-100/70'
                }`}
              >
                <span>Workforce Software</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    openDropdown === 'software' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openDropdown === 'software' && (
                <div className="absolute left-0 mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-50">
                  <Link
                    to="/software"
                    className={`block p-3 rounded-lg hover:bg-slate-50 transition-colors ${focusRing}`}
                  >
                    <span className="font-display font-semibold text-sm text-[#0F172A] block">
                      Workforce &amp; Wage Software
                    </span>
                    <span className="text-xs text-slate-500 mt-0.5 block">
                      Employee attendance, leave tracking, wage calculations, and dashboards.
                    </span>
                  </Link>
                  <Link
                    to="/features"
                    className={`block p-3 rounded-lg hover:bg-slate-50 transition-colors ${focusRing}`}
                  >
                    <span className="font-display font-semibold text-sm text-[#0F172A] block">
                      All Software Features
                    </span>
                    <span className="text-xs text-slate-500 mt-0.5 block">
                      Explore owner and employee portal capabilities, reports, and exports.
                    </span>
                  </Link>
                </div>
              )}
            </div>

            {/* Division 2: Business Support Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === 'support' ? null : 'support')}
                aria-expanded={openDropdown === 'support'}
                className={`px-2.5 py-2 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${focusRing} ${
                  isSupportActive
                    ? 'text-[#1D4ED8] font-semibold bg-blue-50/70'
                    : 'hover:text-[#0F172A] hover:bg-slate-100/70'
                }`}
              >
                <span>Business Support</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    openDropdown === 'support' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openDropdown === 'support' && (
                <div className="absolute left-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 z-50">
                  <div className="flex items-center justify-between px-2.5 pb-2 mb-1.5 border-b border-slate-100">
                    <span className="text-xs font-semibold text-slate-500">
                      Remote Business Support
                    </span>
                    <Link
                      to="/services?category=support"
                      className={`text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1 ${focusRing}`}
                    >
                      <span>View All</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                  <div className="space-y-0.5">
                    {SUPPORT_SERVICES.map((svc) => (
                      <Link
                        key={svc.slug}
                        to={`/services/${svc.slug}`}
                        className={`block p-2.5 rounded-lg hover:bg-slate-50 transition-colors ${focusRing}`}
                      >
                        <span className="font-display font-semibold text-xs text-[#0F172A] block">
                          {svc.name}
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {svc.tagline}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Division 3: Digital Solutions Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenDropdown(openDropdown === 'digital' ? null : 'digital')}
                aria-expanded={openDropdown === 'digital'}
                className={`px-2.5 py-2 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${focusRing} ${
                  isDigitalActive
                    ? 'text-[#1D4ED8] font-semibold bg-blue-50/70'
                    : 'hover:text-[#0F172A] hover:bg-slate-100/70'
                }`}
              >
                <span>Digital Solutions</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    openDropdown === 'digital' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {openDropdown === 'digital' && (
                <div className="absolute left-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 z-50">
                  <div className="flex items-center justify-between px-2.5 pb-2 mb-1.5 border-b border-slate-100">
                    <span className="text-xs font-semibold text-slate-500">
                      Websites, SEO &amp; Software
                    </span>
                    <Link
                      to="/services?category=digital"
                      className={`text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1 ${focusRing}`}
                    >
                      <span>View All</span>
                      <ArrowRight className="w-3 h-3" />
                    </Link>
                  </div>
                  <div className="space-y-0.5">
                    {DIGITAL_SERVICES.map((svc) => (
                      <Link
                        key={svc.slug}
                        to={`/services/${svc.slug}`}
                        className={`block p-2.5 rounded-lg hover:bg-slate-50 transition-colors ${focusRing}`}
                      >
                        <span className="font-display font-semibold text-xs text-[#0F172A] block">
                          {svc.name}
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {svc.tagline}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/industries"
              className={`px-2.5 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 ${focusRing} ${
                isActive('/industries')
                  ? 'text-[#1D4ED8] font-semibold bg-blue-50/70'
                  : 'hover:text-[#0F172A] hover:bg-slate-100/70'
              }`}
            >
              Industries
            </Link>

            <Link
              to="/pricing"
              className={`px-2.5 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 ${focusRing} ${
                isActive('/pricing')
                  ? 'text-[#1D4ED8] font-semibold bg-blue-50/70'
                  : 'hover:text-[#0F172A] hover:bg-slate-100/70'
              }`}
            >
              Pricing
            </Link>

            <Link
              to="/about"
              className={`px-2.5 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 ${focusRing} ${
                isActive('/about')
                  ? 'text-[#1D4ED8] font-semibold bg-blue-50/70'
                  : 'hover:text-[#0F172A] hover:bg-slate-100/70'
              }`}
            >
              About Us
            </Link>

            <Link
              to="/contact"
              className={`px-2.5 py-2 rounded-lg transition-colors whitespace-nowrap shrink-0 ${focusRing} ${
                isActive('/contact')
                  ? 'text-[#1D4ED8] font-semibold bg-blue-50/70'
                  : 'hover:text-[#0F172A] hover:bg-slate-100/70'
              }`}
            >
              Contact
            </Link>
          </nav>

          {/* Zone 3: Account Actions & PWA Install (Desktop) */}
          <div className="hidden xl:flex items-center gap-2 shrink-0">
            <PWAInstallButton
              variant="header"
              label="App"
              className="!rounded-lg !px-2.5 !py-1.5 whitespace-nowrap shrink-0"
            />
            {user ? (
              <button
                type="button"
                onClick={() => navigate(dashboardPath)}
                className={`min-h-[40px] px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${focusRing}`}
              >
                <span>Dashboard</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <>
                <Link
                  to="/login"
                  className={`min-h-[40px] px-3 text-[13px] font-semibold text-slate-700 hover:text-[#0F172A] hover:bg-slate-100 rounded-lg inline-flex items-center transition-colors whitespace-nowrap shrink-0 ${focusRing}`}
                >
                  Login
                </Link>
                <Link
                  to="/register-business"
                  className={`min-h-[40px] px-3.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-[13px] font-semibold rounded-lg inline-flex items-center transition-colors whitespace-nowrap shrink-0 ${focusRing}`}
                >
                  Register
                </Link>
              </>
            )}
          </div>

          {/* Tablet / Mobile Menu Trigger */}
          <div className="flex xl:hidden items-center gap-2 shrink-0">
            <PWAInstallButton
              variant="header"
              label="Install App"
              className="!rounded-lg !px-2.5 !py-1.5 !text-[11px] !font-semibold whitespace-nowrap shrink-0"
            />
            {!user && (
              <Link
                to="/login"
                className={`hidden sm:inline-flex min-h-[40px] px-3 items-center text-sm font-semibold text-slate-700 hover:text-[#0F172A] rounded-lg whitespace-nowrap shrink-0 ${focusRing}`}
              >
                Login
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className={`min-w-[44px] min-h-[44px] rounded-lg text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer ${focusRing}`}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden bg-white border-t border-slate-200 shadow-xl max-h-[calc(100vh-4rem)] overflow-y-auto">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
              {/* Primary Divisions Section */}
              <div className="space-y-1.5">
                <p className="px-3 text-xs font-semibold text-slate-500">
                  Our Three Divisions
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  <Link
                    to="/software"
                    className={`min-h-[44px] px-3 py-2.5 rounded-lg flex items-center justify-between text-sm font-semibold transition-colors ${focusRing} ${
                      isSoftwareActive
                        ? 'bg-blue-50 text-[#1D4ED8]'
                        : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0F172A]'
                    }`}
                  >
                    <span>Workforce Software</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </Link>
                  <Link
                    to="/services?category=support"
                    className={`min-h-[44px] px-3 py-2.5 rounded-lg flex items-center justify-between text-sm font-semibold transition-colors ${focusRing} ${
                      isSupportActive
                        ? 'bg-blue-50 text-[#1D4ED8]'
                        : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0F172A]'
                    }`}
                  >
                    <span>Business Support</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </Link>
                  <Link
                    to="/services?category=digital"
                    className={`min-h-[44px] px-3 py-2.5 rounded-lg flex items-center justify-between text-sm font-semibold transition-colors ${focusRing} ${
                      isDigitalActive
                        ? 'bg-blue-50 text-[#1D4ED8]'
                        : 'bg-[#F8FAFC] hover:bg-slate-100 text-[#0F172A]'
                    }`}
                  >
                    <span>Digital Solutions</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </Link>
                </div>
              </div>

              {/* Site Pages Navigation */}
              <nav
                className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-sm font-medium text-slate-800 pt-3 border-t border-slate-100"
                aria-label="Mobile Navigation"
              >
                {[
                  { label: 'Home', to: '/' },
                  { label: 'Software Features', to: '/features' },
                  { label: 'All Business Services', to: '/services' },
                  { label: 'Industries', to: '/industries' },
                  { label: 'Pricing', to: '/pricing' },
                  { label: 'About Us', to: '/about' },
                  { label: 'Contact', to: '/contact' },
                  { label: 'FAQ', to: '/faq' },
                  { label: 'Request a Quote', to: '/request-quote' },
                  { label: 'Request a Consultation', to: '/book-consultation' },
                ].map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`min-h-[44px] px-3 rounded-lg flex items-center justify-between transition-colors ${focusRing} ${
                      isActive(item.to)
                        ? 'bg-blue-50 text-[#1D4ED8] font-semibold'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </Link>
                ))}
              </nav>

              <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row gap-2.5">
                {user ? (
                  <button
                    type="button"
                    onClick={() => navigate(dashboardPath)}
                    className={`min-h-[44px] flex-1 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold text-sm rounded-lg flex items-center justify-center gap-2 cursor-pointer ${focusRing}`}
                  >
                    <span>Go to Dashboard</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <>
                    <Link
                      to="/register-business"
                      className={`min-h-[44px] flex-1 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold text-sm rounded-lg flex items-center justify-center ${focusRing}`}
                    >
                      Register Business
                    </Link>
                    <Link
                      to="/login"
                      className={`min-h-[44px] flex-1 bg-slate-100 hover:bg-slate-200 text-[#0F172A] font-semibold text-sm rounded-lg flex items-center justify-center ${focusRing}`}
                    >
                      Login
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Structured International B2B Footer */}
      <footer className="bg-[#0F172A] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-slate-800">
            {/* Brand Column */}
            <div className="lg:col-span-4 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#1D4ED8] text-white flex items-center justify-center shrink-0">
                  <Briefcase className="w-4.5 h-4.5" strokeWidth={2.2} />
                </div>
                <div>
                  <span className="font-display font-bold text-base text-white block leading-tight">
                    Business &amp; Wages
                  </span>
                  <span className="text-[11px] text-slate-400 block">
                    Your Business Operations. Simplified.
                  </span>
                </div>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
                Business &amp; Wages brings workforce management software, remote business support, and digital solutions together to help businesses simplify daily operations and grow efficiently.
              </p>
              <div className="space-y-2 text-xs text-slate-300 pt-1">
                <div>
                  <a
                    href={`mailto:${OFFICIAL_CONTACT.email}`}
                    className={`inline-flex items-center gap-2 hover:text-white transition-colors rounded ${focusRing}`}
                  >
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{OFFICIAL_CONTACT.email}</span>
                  </a>
                </div>
                <div>
                  <a
                    href={buildOfficialWhatsAppUrl(
                      'Hello Business & Wages, I would like to inquire about your workforce software, remote business support, or digital solutions.'
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-2 hover:text-white transition-colors rounded ${focusRing}`}
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                    <span>WhatsApp: {OFFICIAL_CONTACT.whatsappDisplay}</span>
                  </a>
                </div>
                <div className="flex items-center gap-2 text-slate-400">
                  <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>business-wages.ai.studio</span>
                </div>
              </div>
            </div>

            {/* Software Column */}
            <div className="lg:col-span-2 space-y-3">
              <h3 className="font-display text-xs font-semibold tracking-wider text-white uppercase">
                Workforce Software
              </h3>
              <ul className="space-y-2 text-sm text-slate-400">
                <li>
                  <Link to="/software" className="hover:text-white transition-colors">
                    Software Overview
                  </Link>
                </li>
                <li>
                  <Link to="/features" className="hover:text-white transition-colors">
                    All Features
                  </Link>
                </li>
                <li>
                  <Link to="/pricing" className="hover:text-white transition-colors">
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link to="/register-business" className="hover:text-white transition-colors">
                    Register Business
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-white transition-colors">
                    Owner &amp; Staff Login
                  </Link>
                </li>
              </ul>
            </div>

            {/* Services Column */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="font-display text-xs font-semibold tracking-wider text-white uppercase">
                Support &amp; Digital
              </h3>
              <ul className="space-y-2 text-sm text-slate-400">
                {BUSINESS_SERVICES.map((svc) => (
                  <li key={svc.slug}>
                    <Link
                      to={`/services/${svc.slug}`}
                      className="hover:text-white transition-colors"
                    >
                      {svc.shortTitle}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Company & Trust Column */}
            <div className="lg:col-span-3 space-y-3">
              <h3 className="font-display text-xs font-semibold tracking-wider text-white uppercase">
                Company &amp; Inquiries
              </h3>
              <ul className="space-y-2 text-sm text-slate-400">
                <li>
                  <Link to="/industries" className="hover:text-white transition-colors">
                    Industries Served
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="hover:text-white transition-colors">
                    About Us
                  </Link>
                </li>
                <li>
                  <Link to="/request-quote" className="hover:text-white transition-colors">
                    Request a Quote
                  </Link>
                </li>
                <li>
                  <Link to="/book-consultation" className="hover:text-white transition-colors">
                    Request a Consultation
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-white transition-colors">
                    Contact Us
                  </Link>
                </li>
                <li>
                  <Link to="/faq" className="hover:text-white transition-colors">
                    FAQ
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Legal & Consent Bar */}
          <div className="pt-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-slate-400">
            <div className="space-y-1">
              <p>&copy; {currentYear} Business &amp; Wages. All rights reserved.</p>
              <p className="text-slate-500">
                Remote administrative support services do not constitute licensed public accounting, legal, or tax advisory services.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link to="/privacy-policy" className="hover:text-white transition-colors">
                Privacy Policy
              </Link>
              <Link to="/terms-of-service" className="hover:text-white transition-colors">
                Terms of Service
              </Link>
              <Link to="/data-protection" className="hover:text-white transition-colors">
                Data Protection
              </Link>
              <Link to="/service-limitations" className="hover:text-white transition-colors">
                Service Limitations
              </Link>
              <button
                type="button"
                onClick={() => setShowConsentModal(true)}
                className={`inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer rounded ${focusRing}`}
              >
                <Cookie className="w-3.5 h-3.5" />
                <span>Cookie Preferences</span>
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Consent-Gated Analytics Banner */}
      {(consentState === 'unset' || showConsentModal) && (
        <div
          role="dialog"
          aria-label="Privacy and Analytics Preferences"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-4 sm:p-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-[#0F172A] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4 text-[#0F766E]" />
            </div>
            <div className="space-y-2.5 flex-1">
              <div>
                <h4 className="font-display font-semibold text-sm text-[#0F172A]">
                  Privacy &amp; Analytics Preferences
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed mt-1">
                  We use essential storage for login security and site preferences. Optional usage analytics are only activated with your consent.{' '}
                  <Link to="/privacy-policy" className="text-[#1D4ED8] hover:underline font-medium">
                    Read Privacy Policy
                  </Link>
                  .
                </p>
              </div>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleConsentChoice('granted')}
                  className={`min-h-[36px] px-3.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer ${focusRing}`}
                >
                  Accept Analytics
                </button>
                <button
                  type="button"
                  onClick={() => handleConsentChoice('denied')}
                  className={`min-h-[36px] px-3.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${focusRing}`}
                >
                  Essential Only
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
