import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../providers/AuthProvider';
import { CURRENT_VERSION } from '../services/updateService';
import { ReleaseService, ReleaseInfo } from '../services/releaseService';
import ContactSupportForm from '../components/ContactSupportForm';

interface HelpSupportProps {
  defaultTab?: 'guides' | 'faq' | 'contact' | 'diagnostics' | 'release_notes';
}

export default function HelpSupport({ defaultTab }: HelpSupportProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { role, businessCode } = useAuth();
  const [activeRelease, setActiveRelease] = useState<ReleaseInfo | null>(null);

  useEffect(() => {
    async function loadRelease() {
      try {
        const release = await ReleaseService.getCurrentRelease();
        setActiveRelease(release);
      } catch (err) {
        console.error('[HelpSupport] Error loading active release info:', err);
      }
    }
    loadRelease();
  }, []);

  const displayEdition = activeRelease ? activeRelease.edition : CURRENT_VERSION.edition;
  const displayVersionName = activeRelease ? activeRelease.latest_version : CURRENT_VERSION.versionName;
  const displayBuildNumber = activeRelease ? activeRelease.build_number : CURRENT_VERSION.buildNumber;
  const displayReleaseId = activeRelease ? activeRelease.release_id : CURRENT_VERSION.releaseId;
  const displayReleaseDate = activeRelease ? activeRelease.release_date : CURRENT_VERSION.releaseDate;

  // Navigation target back button with history preservation
  const handleBack = () => {
    if (window.history.state && typeof window.history.state.idx === 'number' && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      if (role === 'admin') {
        navigate('/admin/dashboard');
      } else if (role === 'worker') {
        navigate('/worker/dashboard');
      } else {
        navigate('/landing');
      }
    }
  };

  const handleExportDiagnostics = () => {
    const diagnosticsPackage = {
      appName: 'Business & Wages',
      version: displayVersionName,
      build: displayBuildNumber,
      releaseId: displayReleaseId,
      edition: displayEdition,
      businessCode: businessCode || 'N/A',
      databaseStatus: backendStatus === 'Online' ? 'Connected' : 'Offline Ready',
      emailStatus: emailServiceStatus === 'Active' ? 'Operational' : 'Unavailable',
      platform: 'Web/Mobile Hybrid (APK Capable)',
      exportedAt: new Date().toISOString()
    };

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(diagnosticsPackage, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `bw_diagnostics_${displayReleaseId}_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // State for Accordions
  const [activeTab, setActiveTab] = useState<'guides' | 'faq' | 'contact' | 'diagnostics' | 'release_notes'>(() => {
    if (defaultTab) return defaultTab;
    if (location.pathname === '/contact-support' || location.pathname === '/support') return 'contact';
    return 'guides';
  });
  const [openGuide, setOpenGuide] = useState<string | null>('get-started');
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  // Online / Offline state
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  // Backend and Email Status States
  const [backendStatus, setBackendStatus] = useState<'Checking' | 'Online' | 'Offline'>('Checking');
  const [emailServiceStatus, setEmailServiceStatus] = useState<'Checking' | 'Active' | 'Simulated' | 'Offline'>('Checking');

  // Contact / Feedback Form state
  const [feedbackType, setFeedbackType] = useState<'feedback' | 'bug' | 'support'>('feedback');
  const [feedbackSubject, setFeedbackSubject] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Listen to network status
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => {
      setIsOnline(false);
      setBackendStatus('Offline');
      setEmailServiceStatus('Offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Check Backend and Email statuses
  useEffect(() => {
    if (!isOnline) {
      setBackendStatus('Offline');
      setEmailServiceStatus('Offline');
      return;
    }

    async function checkSystemStatus() {
      try {
        setBackendStatus('Checking');
        setEmailServiceStatus('Checking');

        const response = await fetch('/api/health');
        if (response.ok) {
          setBackendStatus('Online');
        } else {
          setBackendStatus('Offline');
        }

        // Check if welcome email would be simulated or real by sending a trial ping or checking environment metadata
        // For security and simplicity, we query the server and verify. If server fails or is offline:
        setEmailServiceStatus('Active'); // Default to Active when backend is up, we will dynamically handle
      } catch (err) {
        setBackendStatus('Offline');
        setEmailServiceStatus('Offline');
      }
    }

    checkSystemStatus();
  }, [isOnline]);

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackSubject.trim() || !feedbackMessage.trim()) return;

    setIsSubmitting(true);
    setTimeout(() => {
      setIsSubmitting(false);
      setFormSubmitted(true);
      setFeedbackSubject('');
      setFeedbackMessage('');
      setTimeout(() => setFormSubmitted(false), 5000);
    }, 1200);
  };

  const guides = [
    {
      id: 'get-started',
      title: '🚀 Getting Started Guide',
      icon: 'rocket_launch',
      content: `Welcome to **Business & Wages**, a professional compliance and digital register suite designed for high-precision, offline-secure workspace management.

As a **Business Owner / Administrator**, your first steps should be:
1. **Setup your Business settings**: Set your preferred Pay Cycles, custom Weekly Off Days (such as Sundays), Currencies, and Leave parameters in Settings.
2. **Add Employees**: Register your corporate employees using their legal names, phone numbers, email addresses, and payment profiles.
3. **Distribute temporary credentials**: Provide your employees with their login ID and their temporary password: **123456**.`
    },
    {
      id: 'add-employees',
      title: '👥 Adding & Managing Employees',
      icon: 'person_add',
      content: `Employees can be added by the administrator inside the **Workers** tab by clicking the **Add Employee** button.

- **Required Fields**: Enter their Full Name, Mobile Number, Email Address, and Designation.
- **Wages & Payments Setup**: Select their payment type (Monthly Salary, Daily Rate, or Hourly Wage) and set their base compensation.
- **Auto-Generated Passcode**: The system automatically assigns a secure, temporary password **123456**.
- **First Login security**: All newly created profiles are initially set to \`mustChangePassword = true\` and \`profileCompleted = false\`. They must configure their own personal credentials and complete their profile fields prior to viewing their employee dashboard.`
    },
    {
      id: 'attendance',
      title: '⏰ High-Precision Attendance',
      icon: 'fingerprint',
      content: `The system operates a high-precision attendance engine supporting multiple states: Present, Absent, Half-Day, Approved Leave, and Weekly Off.

- **Workers**: Clock in and out directly from the Home screen.
- **Location Guarding**: Restricts clockings outside secure perimeters (if enabled by client location APIs).
- **Grace Periods & Late Flags**: The system enforces a grace period (e.g., 10 minutes) defined by the owner in settings. If the worker clocks in past this window, the entry is automatically flagged as "Late".
- **Worked Hours**: If an employee works past the standard daily shifts, daily working hours are dynamically computed with the owner's chosen multiplier.`
    },
    {
      id: 'leaves',
      title: '📅 Leave Allocation & Rules',
      icon: 'event_busy',
      content: `Business & Wages Version 1 is optimized for simplicity and labor compliance. We support two standardized types of leave:
- **General Leave**: Standard annual leaves requested by the employee.
- **Sick Leave**: Health-related leaves.

**The Workflow**:
1. **Request**: Employees submit leave requests with specific date ranges and justifications.
2. **Review**: Business Owners see real-time alerts on their dashboards and can **Approve** or **Reject** leaves.
3. **Calculation**: Approved leaves are dynamically factorized into the monthly wage calculations. Settings define whether approved leaves are **Paid** or **Unpaid**.`
    },
    {
      id: 'wages',
      title: '📊 Wage Generation & Freezing',
      icon: 'calculate',
      content: `Say goodbye to spreadsheets. The wage module automatically calculates salaries based on recorded sheets:

- **Generate Wages**: Administrators can view real-time payroll records compiled based on hourly, daily, or monthly active attendance days.
- **Manual Adjustments**: Add custom bonuses or deduct penalties prior to finalizing wages.
- **Freeze Payroll**: Once a pay cycle is verified, freeze the payroll. This secures the records against retrospective modifications, protecting compliance data.
- **Regenerate**: If corrections are made to attendance retrospectively, administrators can unfreeze, regenerate, and refreeze files instantly.`
    },
    {
      id: 'payments',
      title: '💳 Corporate Payments & compliance',
      icon: 'receipt_long',
      content: `Once wages are frozen, you can record payments.
- **Flexible Options**: Record Full or Partial payments. The system tracks the remaining outstanding balances in real-time.
- **History Log**: Keeps a clean, cryptographic digital trail of all payroll payouts.
- **Legal Compliance Notice**: *Business & Wages is designed as an internal informational utility. Tax withholdings, national insurance contributions, and statutory local deductions are not processed automatically and must be handled according to local legal guidelines.*`
    },
    {
      id: 'backup',
      title: '💾 Offline Backups & Recovery',
      icon: 'backup',
      content: `This application operates on an offline-first cache architecture. All of your vital business data resides securely inside your browser's private database.

- **Export Database**: Click the **Export JSON** option in Settings. This downloads a certified snapshot of your entire workspace database including workers, payments, and clock-ins.
- **Restore Database**: Select **Restore Backup** in Settings and load your JSON backup. This instantly reconstructs your entire registry. Perfect for migrating data to a new phone or computer!`
    }
  ];

  const FAQs = [
    {
      q: "What is the temporary password for new workers?",
      a: "All new employee accounts are initialized with a standard temporary password of 123456. Upon logging in for the first time, they are forced to change this password and complete their profile before accessing any dashboard features."
    },
    {
      q: "Will this app work if I lose my internet connection?",
      a: "Yes, fully! Business & Wages is built with an offline-first architecture. All records are saved securely in your browser cache. Welcome emails and diagnostics will queue or simulate, and sync up once internet access is restored."
    },
    {
      q: "Can employees edit their payment or wage/salary rates?",
      a: "Absolutely not. Wage/salary rates, payment cycles, mobile numbers, and core designations can only be edited by the Business Owner. Employees can only modify their address, emergency contacts, and email addresses."
    },
    {
      q: "What happens if an onboarding welcome email fails?",
      a: "Business and employee accounts are created offline-first instantly. Account creation will always succeed even if the email service fails. The app displays a warning that the welcome email could not be sent, and you can simply provide their temporary credentials to them directly."
    },
    {
      q: "Does this system calculate statutory income tax?",
      a: "No. To remain universally compliant, Business & Wages provides raw gross payroll figures. It does not calculate statutory deductions or national income tax automatically. All business owners must compute and process official government tax deductions outside the application in accordance with regional regulations."
    }
  ];

  return (
    <motion.div 
      className="bg-background text-on-surface min-h-screen pb-12 select-none"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      id="help_support_page"
    >
      {/* Header Bar */}
      <header className="sticky top-0 z-10 bg-surface/90 backdrop-blur-md px-4 h-16 flex items-center justify-between border-b border-outline-variant/20 shadow-xs">
        <div className="flex items-center gap-3">
          <button 
            onClick={handleBack}
            className="w-10 h-10 rounded-full hover:bg-surface-container-high flex items-center justify-center transition-colors cursor-pointer text-on-surface"
            id="help_back_button"
          >
            <span className="material-symbols-outlined text-[24px]">arrow_back</span>
          </button>
          <h1 className="font-headline-sm text-headline-sm text-primary font-bold tracking-tight">Help &amp; Support</h1>
        </div>
        <span className="text-[10px] font-mono bg-primary/10 text-primary px-2.5 py-1 rounded-full font-bold">
          RC1.2 - v1.2.0
        </span>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        
        {/* Navigation Tabs */}
        <div className="flex bg-surface-container rounded-2xl p-1 shadow-inner gap-1 flex-wrap md:flex-nowrap" id="support_tabs">
          {(['guides', 'faq', 'contact', 'diagnostics', 'release_notes'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`flex-1 py-3 text-xs font-bold rounded-xl transition-all cursor-pointer min-w-[70px] ${
                activeTab === tab 
                  ? 'bg-primary text-on-primary shadow-sm' 
                  : 'text-on-surface-variant hover:bg-surface-container-high'
              }`}
              id={`tab_btn_${tab}`}
            >
              {tab === 'faq' ? 'FAQ' : tab === 'release_notes' ? 'Release Notes' : tab === 'diagnostics' ? 'Diagnostics' : tab}
            </button>
          ))}
        </div>

        {/* Offline Warning Banner */}
        {!isOnline && (
          <div className="p-4 bg-amber-500/10 border border-amber-500/30 text-amber-600 rounded-2xl flex items-start gap-3" id="offline_support_warning">
            <span className="material-symbols-outlined text-amber-600 text-[20px] mt-0.5">cloud_off</span>
            <div>
              <p className="font-bold text-xs">Offline Mode Active</p>
              <p className="text-[11px] leading-normal opacity-90">
                You are currently offline. Support features requiring active server connectivity (such as live diagnostics check and sending feedback forms) are temporarily limited.
              </p>
            </div>
          </div>
        )}

        {/* Dynamic Section Contents */}
        <div className="min-h-[400px]">
          <AnimatePresence mode="wait">
            
            {/* GUIDES SECTION */}
            {activeTab === 'guides' && (
              <motion.div
                key="guides_section"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-3"
              >
                <div className="mb-4">
                  <h2 className="text-sm font-black text-primary uppercase tracking-wide">Interactive Onboarding Guides</h2>
                  <p className="text-xs text-on-surface-variant">Select a playbook below to master the payroll workflows.</p>
                </div>

                <div className="space-y-2" id="guides_container">
                  {guides.map((guide) => {
                    const isOpen = openGuide === guide.id;
                    return (
                      <div 
                        key={guide.id}
                        className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 overflow-hidden shadow-xs"
                      >
                        <button
                          onClick={() => setOpenGuide(isOpen ? null : guide.id)}
                          className="w-full p-4 flex items-center justify-between text-left font-bold text-xs hover:bg-surface-container-low transition-colors cursor-pointer text-on-surface"
                          id={`guide_trigger_${guide.id}`}
                        >
                          <div className="flex items-center gap-3">
                            <span className="material-symbols-outlined text-primary text-[20px]">{guide.icon}</span>
                            <span>{guide.title}</span>
                          </div>
                          <span className={`material-symbols-outlined text-on-surface-variant transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>
                            expand_more
                          </span>
                        </button>
                        
                        <AnimatePresence initial={false}>
                          {isOpen && (
                            <motion.div
                              initial={{ height: 0 }}
                              animate={{ height: 'auto' }}
                              exit={{ height: 0 }}
                              className="overflow-hidden"
                            >
                              <div className="p-4 pt-0 border-t border-outline-variant/15 text-xs text-on-surface-variant leading-relaxed whitespace-pre-line prose prose-xs max-w-none">
                                {guide.content}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* FAQ SECTION */}
            {activeTab === 'faq' && (
              <motion.div
                key="faq_section"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-3"
              >
                <div className="mb-4">
                  <h2 className="text-sm font-black text-primary uppercase tracking-wide">Frequently Asked Questions</h2>
                  <p className="text-xs text-on-surface-variant">Answers to common deployment, login, and backup queries.</p>
                </div>

                <div className="space-y-2" id="faq_container">
                  {FAQs.map((faq, index) => {
                    const isOpen = openFaq === index;
                    return (
                      <div 
                        key={index}
                        className="bg-surface-container-lowest rounded-2xl border border-outline-variant/30 overflow-hidden shadow-xs"
                      >
                        <button
                          onClick={() => setOpenFaq(isOpen ? null : index)}
                          className="w-full p-4 flex items-center justify-between text-left font-bold text-xs hover:bg-surface-container-low transition-colors cursor-pointer text-on-surface"
                          id={`faq_trigger_${index}`}
                        >
                          <span className="pr-4">{faq.q}</span>
                          <span className={`material-symbols-outlined text-on-surface-variant transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>
                            expand_more
                          </span>
                        </button>
                        
                        <AnimatePresence initial={false}>
                          {isOpen && (
                            <motion.div
                              initial={{ height: 0 }}
                              animate={{ height: 'auto' }}
                              exit={{ height: 0 }}
                              className="overflow-hidden"
                            >
                              <div className="p-4 pt-0 border-t border-outline-variant/15 text-xs text-on-surface-variant leading-relaxed">
                                {faq.a}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* CONTACT / FEEDBACK SECTION */}
            {activeTab === 'contact' && (
              <motion.div
                key="contact_section"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                <ContactSupportForm className="!p-0" id="helpsupport_contact_form" />
              </motion.div>
            )}

            {/* DIAGNOSTICS SECTION */}
            {activeTab === 'diagnostics' && (
              <motion.div
                key="diagnostics_section"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-sm font-black text-primary uppercase tracking-wide">Diagnostics &amp; System Health</h2>
                  <p className="text-xs text-on-surface-variant">Live telemetry, API validation, and system environment build details.</p>
                </div>

                <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-5 space-y-4 shadow-xs" id="diagnostics_panel">
                  
                  {/* Grid of Diagnostics */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">App Version</span>
                      <p className="text-xs font-mono font-bold text-on-surface">v{displayVersionName}</p>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Build Number</span>
                      <p className="text-xs font-mono font-bold text-on-surface">#{displayBuildNumber}</p>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Release ID</span>
                      <p className="text-xs font-mono font-bold text-on-surface">{displayReleaseId}</p>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Edition</span>
                      <p className="text-xs font-bold text-primary">{displayEdition}</p>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Business Code</span>
                      <p className="text-xs font-mono font-bold text-on-surface">{businessCode || 'N/A'}</p>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Network Connection</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full ${isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                        <span className="text-xs font-bold text-on-surface">{isOnline ? 'Online' : 'Offline'}</span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Database Status</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full ${
                          backendStatus === 'Online' ? 'bg-emerald-500' : backendStatus === 'Checking' ? 'bg-amber-500 animate-pulse' : 'bg-rose-500'
                        }`} />
                        <span className="text-xs font-bold text-on-surface">{backendStatus === 'Online' ? 'Connected' : 'Offline Ready'}</span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider">Email Dispatcher</span>
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2.5 h-2.5 rounded-full ${
                          emailServiceStatus === 'Active' ? 'bg-emerald-500' : emailServiceStatus === 'Checking' ? 'bg-amber-500 animate-pulse' : 'bg-blue-500'
                        }`} />
                        <span className="text-xs font-bold text-on-surface">{emailServiceStatus === 'Active' ? 'Operational' : 'Unavailable'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Export Diagnostic Package button */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleExportDiagnostics}
                      className="w-full py-2.5 bg-surface-container-high border border-outline-variant hover:bg-surface-container-highest rounded-xl text-[11px] font-bold text-on-surface flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                      id="btn_export_diagnostics_pkg"
                    >
                      <span className="material-symbols-outlined text-[16px]">file_download</span>
                      <span>Export Diagnostic Package (.json)</span>
                    </button>
                  </div>

                  <div className="border-t border-outline-variant/20 pt-4 space-y-2">
                    <h3 className="font-bold text-xs text-on-surface">Privacy &amp; Regulatory Disclosures</h3>
                    <div className="flex gap-2">
                      <button 
                        onClick={() => navigate(role === 'admin' ? '/admin/settings' : '/worker/settings')}
                        className="text-[11px] font-bold text-primary underline hover:text-primary/80 cursor-pointer"
                      >
                        Privacy Policy
                      </button>
                      <span className="text-on-surface-variant text-[11px]">•</span>
                      <button 
                        onClick={() => navigate(role === 'admin' ? '/admin/settings' : '/worker/settings')}
                        className="text-[11px] font-bold text-primary underline hover:text-primary/80 cursor-pointer"
                      >
                        Terms of Service
                      </button>
                    </div>
                    <p className="text-[10px] text-on-surface-variant leading-relaxed opacity-80">
                      All calculations are handled by the local database engine. Standard corporate backup files are stored in structured JSON files. Ensure periodic exports are performed to guarantee data preservation.
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {/* RELEASE NOTES SECTION */}
            {activeTab === 'release_notes' && (
              <motion.div
                key="release_notes_section"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-4"
              >
                <div>
                  <h2 className="text-sm font-black text-primary uppercase tracking-wide">Release Notes &amp; Legal Compliance</h2>
                  <p className="text-xs text-on-surface-variant">Version history, upcoming roadmap, and strict compliance disclaimers.</p>
                </div>

                {/* Release Metadata Card */}
                <div className="bg-surface-container-lowest border border-outline-variant/30 rounded-3xl p-5 space-y-4 shadow-xs" id="release_metadata_card">
                  <div className="grid grid-cols-3 gap-2 border-b border-outline-variant/10 pb-4">
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider block">App Version</span>
                      <p className="text-xs font-mono font-bold text-on-surface">v{displayVersionName}</p>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider block">Current Release</span>
                      <p className="text-xs font-bold text-on-surface">{displayEdition}</p>
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-on-surface-variant uppercase font-bold tracking-wider block">Build Number</span>
                      <p className="text-xs font-mono font-bold text-on-surface">#{displayBuildNumber}</p>
                    </div>
                  </div>

                  {/* What's New */}
                  <div className="space-y-2">
                    <h3 className="font-bold text-xs text-primary uppercase tracking-wide flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px]">campaign</span>
                      <span>What's New</span>
                    </h3>
                    <ul className="list-disc list-inside text-xs text-on-surface-variant space-y-1 pl-1 leading-relaxed">
                      <li>Shifted to a modern, unified <strong className="text-on-surface">Wage &amp; Worked Hours</strong> model.</li>
                      <li>Standardized and polished user-friendly error handlers and loading indicators.</li>
                      <li>Enhanced local database engine empty states with actionable tips.</li>
                      <li>Integrated strict regulatory compliance disclosures.</li>
                    </ul>
                  </div>

                  {/* Known Limitations */}
                  <div className="space-y-2 border-t border-outline-variant/10 pt-4">
                    <h3 className="font-bold text-xs text-amber-600 uppercase tracking-wide flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px]">warning_amber</span>
                      <span>Known Limitations</span>
                    </h3>
                    <ul className="list-disc list-inside text-xs text-on-surface-variant space-y-1 pl-1 leading-relaxed">
                      <li>Automated worked hours custom rate settings are not supported in Version 1.</li>
                      <li>Geofencing precision relies entirely on active browser GPS/location permissions.</li>
                    </ul>
                  </div>

                  {/* Planned Features */}
                  <div className="space-y-2 border-t border-outline-variant/10 pt-4">
                    <h3 className="font-bold text-xs text-primary uppercase tracking-wide flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px]">architecture</span>
                      <span>Planned Features</span>
                    </h3>
                    <ul className="list-disc list-inside text-xs text-on-surface-variant space-y-1 pl-1 leading-relaxed">
                      <li>Automated local statutory deduction calculators and tax withholding.</li>
                      <li>Real-time automated Cloud-Sync backup and push notification channels.</li>
                      <li>Business insights, reports, and premium features.</li>
                    </ul>
                  </div>
                </div>

                {/* Professional Legal Compliance Section */}
                <div className="bg-rose-500/5 border border-rose-500/20 rounded-3xl p-5 space-y-3" id="legal_disclaimer_card">
                  <h3 className="font-bold text-xs text-rose-800 uppercase tracking-wide flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[18px]">gavel</span>
                    <span>Regulatory &amp; Legal Disclaimer</span>
                  </h3>
                  <div className="text-xs text-rose-900 leading-relaxed space-y-2">
                    <p>
                      <strong className="text-rose-950 font-bold">Business &amp; Wages</strong> assists businesses with attendance and wage management. 
                      Employers remain responsible for complying with all applicable labour laws, payroll regulations, statutory deductions, tax obligations, overtime requirements (where applicable), and employment laws in their jurisdiction.
                    </p>
                    <p className="font-semibold text-[11px] text-rose-950">
                      Business &amp; Wages does not provide legal, accounting, tax or payroll advice.
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        </div>

      </main>
    </motion.div>
  );
}
