import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { workerService, businessService, notificationService, getAuthenticatedHeaders } from '../services/supabase';
import { InvitationService, InvitationDetails } from '../services/invitationService';
import { useAuth } from '../providers/AuthProvider';
import { EmailFeatureManager } from '../services/emailFeatureManager';
import PhoneInput from '../components/PhoneInput';
import { validateAndBuildPhone } from '../utils/phoneUtils';

interface AddWorkerProps {
  onBack: () => void;
  onWorkerAdded?: () => void;
}

export default function AddWorker({ onBack, onWorkerAdded }: AddWorkerProps) {
  const { businessCode: authBusinessCode, user } = useAuth();
  
  // Wizard steps: 1 = Basic Info, 2 = Employment, 3 = Review
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Step 1: Basic Information
  const [fullName, setFullName] = useState('');
  const [countryName, setCountryName] = useState('India');
  const [countryCode, setCountryCode] = useState('+91');
  const [mobileNumber, setMobileNumber] = useState('');
  const [fullPhoneNumber, setFullPhoneNumber] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');

  // Step 2: Employment
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [paymentType, setPaymentType] = useState<'Monthly' | 'Daily' | 'Hourly'>('Daily');
  const [salary, setSalary] = useState('');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().split('T')[0]);

  // Loading, Errors & Notifications
  const [isValidating, setIsValidating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [successToast, setSuccessToast] = useState('');
  const [emailStatus, setEmailStatus] = useState('');

  // Success Screen States
  const [savedWorker, setSavedWorker] = useState<any | null>(null);
  const [createdTempPin, setCreatedTempPin] = useState<string>('');
  const [businessName, setBusinessName] = useState('');
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [copiedInv, setCopiedInv] = useState(false);
  const [copiedPass, setCopiedPass] = useState(false);
  const [invitationDetails, setInvitationDetails] = useState<InvitationDetails | null>(null);

  // Fetch Business Default Payment Type on Mount
  useEffect(() => {
    async function loadBusinessData() {
      if (authBusinessCode) {
        try {
          const biz = await businessService.getByCode(authBusinessCode);
          if (biz) {
            setBusinessName(biz.name || 'Your Workspace');
            if (biz.defaultPaymentType) {
              setPaymentType(biz.defaultPaymentType);
            }
          }
        } catch (err) {
          console.error('Failed to load business info:', err);
        }
      }
    }
    loadBusinessData();
  }, [authBusinessCode]);

  // Dynamic label for salary field based on payment type
  const getPayFieldDetails = () => {
    switch (paymentType) {
      case 'Monthly':
        return { label: 'Salary Field', placeholder: 'Enter Monthly Salary (e.g. 3500)' };
      case 'Daily':
        return { label: 'Daily Rate', placeholder: 'Enter Daily Wage (e.g. 150)' };
      case 'Hourly':
        return { label: 'Hourly Rate', placeholder: 'Enter Hourly Rate (e.g. 25)' };
      default:
        return { label: 'Salary Field', placeholder: 'Salary / Wage Amount' };
    }
  };

  const payDetails = getPayFieldDetails();

  // Validate Step 1 and check duplicates
  const handleNextStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessToast('');

    if (!fullName.trim()) return setError('Employee Name is required.');
    if (!email.trim()) return setError('Email Address is required.');

    // Email format check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      return setError('Please enter a valid email address (e.g., name@domain.com).');
    }

    // Phone validation
    const phoneVal = validateAndBuildPhone(mobileNumber, countryCode, countryName);
    if (!phoneVal.isValid) {
      return setError(phoneVal.error || 'Please enter a valid mobile number.');
    }

    setMobile(phoneVal.mobileNumber);
    setFullPhoneNumber(phoneVal.fullPhoneNumber);

    if (!authBusinessCode) {
      return setError('No active business session found.');
    }

    setIsValidating(true);
    try {
      // Prevent duplicate mobile numbers
      const mobileExists = await workerService.checkMobileExists(authBusinessCode, phoneVal.mobileNumber);
      if (mobileExists) {
        setError('An employee with this mobile number already exists in your business.');
        setIsValidating(false);
        return;
      }

      // Prevent duplicate email addresses
      const emailExists = await workerService.checkEmailExists(authBusinessCode, email.trim().toLowerCase());
      if (emailExists) {
        setError('An employee with this email address already exists in your business.');
        setIsValidating(false);
        return;
      }

      setCurrentStep(2);
    } catch (err: any) {
      setError(err?.message || 'Validation failed. Please try again.');
    } finally {
      setIsValidating(false);
    }
  };

  // Validate Step 2
  const handleNextStep2 = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!designation.trim()) return setError('Job Title is required.');
    if (!salary.trim()) return setError(`${payDetails.label} amount is required.`);
    if (!joiningDate.trim()) return setError('Joining Date is required.');

    const parsedSalary = parseFloat(salary);
    if (isNaN(parsedSalary) || parsedSalary <= 0) {
      return setError('Wage/Salary must be a valid positive number.');
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(joiningDate)) {
      return setError('Please select a valid joining date.');
    }

    setCurrentStep(3);
  };

  // Save employee (called in Step 3)
  const handleCreateEmployee = async (addAnother: boolean = false) => {
    setError('');
    setIsSaving(true);

    if (!authBusinessCode) {
      setError('No active business session found.');
      setIsSaving(false);
      return;
    }

    try {
      const businessCode = authBusinessCode;
      if (!businessCode || businessCode.toUpperCase() === 'SYSTEM') {
        setError('Unable to verify your business workspace. Please sign in again as Business Owner.');
        setIsSaving(false);
        return;
      }

      const employeeEmailAddress = email.trim().toLowerCase();
      const invitationToken = InvitationService.generateToken();

      // Authoritative Server-Side Employee Creation:
      // - Verifies owner's workspace ownership on the server
      // - Prevents global ID collision (UUID id + per-business employeeCode)
      // - Generates a cryptographically random 6-digit temporary PIN (never hardcoded)
      // - Stores salted scrypt hash only and syncs Supabase Auth
      const response = await fetch('/api/workspace/employees', {
        method: 'POST',
        headers: getAuthenticatedHeaders(),
        body: JSON.stringify({
          businessCode,
          fullName: fullName.trim(),
          mobileNumber: mobile.trim() || mobileNumber,
          countryName,
          countryCode,
          fullPhoneNumber: fullPhoneNumber || `${countryCode}${mobile.trim() || mobileNumber}`,
          emailAddress: employeeEmailAddress,
          paymentType,
          salaryAmount: parseFloat(salary),
          joiningDate,
          workRole: designation.trim() || 'Employee',
          department: department.trim() || 'General',
          sendInvitationEmail: EmailFeatureManager.isEmailEnabled(),
        }),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || !result.worker) {
        throw new Error(result.error || 'Error creating employee account. Please try again.');
      }

      const saved = result.worker;
      const generatedPin: string = result.temporaryPin || '';
      const displayEmpCode: string = saved.employeeCode || saved.id;

      // Trigger workspace notification/activity log
      try {
        await notificationService.triggerEvent({
          businessCode: saved.businessCode || businessCode,
          workerId: saved.id,
          workerName: saved.fullName,
          type: 'WorkerAdded',
          title: 'Employee Added',
          message: `New employee ${saved.fullName} has been added to ${businessName}.`,
        });
      } catch (notifErr) {
        console.warn('[AddWorker] Non-blocking notification error:', notifErr);
      }

      // Honest email delivery status reported strictly from backend SMTP confirmation
      if (!EmailFeatureManager.isEmailEnabled()) {
        setEmailStatus('Employee created successfully. Email notifications are currently disabled.');
      } else if (result.emailSent) {
        setEmailStatus(`Employee onboarding email sent to: ${employeeEmailAddress}`);
      } else {
        setEmailStatus(
          result.emailError
            ? `Employee created successfully, but the invitation email could not be sent (${result.emailError}). Please share the temporary password shown above securely.`
            : 'Employee created successfully, but the invitation email could not be sent. Please share the temporary password shown above securely.'
        );
      }

      // Handle flow depending on addAnother flag
      if (addAnother) {
        if (onWorkerAdded) {
          onWorkerAdded();
        }
        const statusSummary = result.emailSent
          ? `Onboarding email sent to ${employeeEmailAddress}.`
          : `Temporary PIN: ${generatedPin} (email not delivered).`;
        setSuccessToast(`Employee ${saved.fullName} (${displayEmpCode}) created in ${saved.businessCode}. ${statusSummary}`);

        setFullName('');
        setMobile('');
        setEmail('');
        setDesignation('');
        setDepartment('');
        setSalary('');
        setJoiningDate(new Date().toISOString().split('T')[0]);
        const biz = await businessService.getByCode(businessCode);
        if (biz?.defaultPaymentType) {
          setPaymentType(biz.defaultPaymentType);
        }
        setCurrentStep(1);
        setIsSaving(false);
      } else {
        const preparedDetails = InvitationService.prepareInvitation(
          businessName,
          saved.businessCode || businessCode,
          saved.fullName,
          displayEmpCode,
          saved.emailAddress || '',
          generatedPin,
          invitationToken
        );
        setCreatedTempPin(generatedPin);
        setInvitationDetails(preparedDetails);
        setSavedWorker(saved);
        setIsSaving(false);
      }
    } catch (err: any) {
      setError(err?.message || 'Error creating employee account. Please try again.');
      setIsSaving(false);
    }
  };

  // Rendering the success screen
  if (savedWorker && invitationDetails) {
    const businessCode = savedWorker.businessCode || authBusinessCode;
    const displayEmployeeCode = savedWorker.employeeCode || savedWorker.id;
    const credentialsText = `🏢 Business Code: ${businessCode}\n👤 Employee ID: ${displayEmployeeCode}\n📧 Login Email: ${savedWorker.emailAddress}\n🔑 Temporary Password: ${createdTempPin}\nName: ${savedWorker.fullName}`;

    return (
      <motion.div 
        className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center p-4 md:p-6 select-none"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
      >
        <div className="max-w-md w-full bg-surface-container-lowest p-6 md:p-8 rounded-3xl border border-outline-variant/30 shadow-xl flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center mb-4 animate-bounce">
            <span className="material-symbols-outlined text-emerald-700 text-[32px]">check_circle</span>
          </div>

          <h2 className="font-headline-md text-headline-md font-bold text-on-surface mb-1">Employee Created Successfully</h2>
          <p className="font-body-md text-body-md text-primary font-bold mb-4">{businessName} ({businessCode})</p>

          <div className="w-full bg-surface-container-low p-5 rounded-2xl border border-outline-variant text-left space-y-3 mb-6">
            <div className="flex justify-between border-b border-outline-variant/50 pb-2">
              <span className="font-label-sm text-label-sm text-on-surface-variant font-bold">Employee Name</span>
              <span className="font-body-md text-body-md font-semibold text-on-surface">{savedWorker.fullName}</span>
            </div>
            <div className="flex justify-between border-b border-outline-variant/50 pb-2">
              <span className="font-label-sm text-label-sm text-on-surface-variant font-bold">Employee ID</span>
              <span className="font-body-md text-body-md font-bold text-primary font-mono">{displayEmployeeCode}</span>
            </div>
            <div className="flex justify-between border-b border-outline-variant/50 pb-2 bg-amber-50/50 p-2 rounded-lg border border-amber-200">
              <span className="font-label-sm text-label-sm text-amber-800 font-bold flex items-center gap-1">
                <span className="material-symbols-outlined text-sm">vpn_key</span>
                Temporary Password
              </span>
              <span className="font-body-md text-body-md font-extrabold text-amber-900 font-mono tracking-widest">{createdTempPin}</span>
            </div>
            <div className="flex justify-between border-b border-outline-variant/50 pb-2">
              <span className="font-label-sm text-label-sm text-on-surface-variant font-bold">Email Address</span>
              <span className="font-body-md text-body-md text-on-surface truncate max-w-[180px] font-semibold">{savedWorker.emailAddress}</span>
            </div>
            {savedWorker.department && (
              <div className="flex justify-between border-b border-outline-variant/50 pb-2">
                <span className="font-label-sm text-label-sm text-on-surface-variant font-bold">Department</span>
                <span className="font-body-md text-body-md text-on-surface font-semibold">{savedWorker.department}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="font-label-sm text-label-sm text-on-surface-variant font-bold">First Login</span>
              <span className="font-body-md text-body-md text-amber-800 font-bold text-xs bg-amber-100 px-2 py-0.5 rounded-full">
                Password Change Required
              </span>
            </div>
          </div>

          {emailStatus && (
            <div className={`w-full p-4 mb-6 rounded-2xl text-xs font-medium text-left flex items-start gap-2.5 border ${
              emailStatus.includes('could not be sent') || emailStatus.includes('disabled')
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-700'
                : 'bg-blue-500/10 border-blue-500/30 text-blue-600'
            }`}>
              <span className="material-symbols-outlined text-sm mt-0.5">
                {emailStatus.includes('could not be sent') || emailStatus.includes('disabled') ? 'warning' : 'info'}
              </span>
              <div className="flex flex-col gap-1.5">
                {emailStatus.includes('could not be sent') || emailStatus.includes('disabled') ? (
                  <span>{emailStatus}</span>
                ) : (
                  <>
                    <span className="font-bold text-[13px]">{emailStatus}</span>
                    <span className="opacity-90 leading-normal">
                      The employee can sign in right away with their email and temporary password, then set a permanent 6-digit PIN.
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 w-full">
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(createdTempPin);
                  setCopiedPass(true);
                  setTimeout(() => setCopiedPass(false), 2000);
                }}
                className="h-12 bg-secondary-container text-on-secondary-container font-title-sm text-xs md:text-sm rounded-full shadow-sm hover:opacity-95 transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer font-bold"
              >
                <span className="material-symbols-outlined text-sm">{copiedPass ? 'done' : 'key'}</span>
                <span>{copiedPass ? 'Copied!' : 'Copy Password'}</span>
              </button>

              <button
                onClick={() => {
                  navigator.clipboard.writeText(credentialsText);
                  setCopiedCreds(true);
                  setTimeout(() => setCopiedCreds(false), 2000);
                }}
                className="h-12 bg-secondary-container text-on-secondary-container font-title-sm text-xs md:text-sm rounded-full shadow-sm hover:opacity-95 transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer font-bold"
              >
                <span className="material-symbols-outlined text-sm">{copiedCreds ? 'done' : 'content_copy'}</span>
                <span>{copiedCreds ? 'Copied ID!' : 'Copy Credentials'}</span>
              </button>
            </div>

            <button
              onClick={() => {
                navigator.clipboard.writeText(invitationDetails.formattedMessage);
                setCopiedInv(true);
                setTimeout(() => setCopiedInv(false), 2000);
              }}
              className="w-full h-12 border border-outline bg-surface text-on-surface font-title-sm text-title-sm rounded-full hover:bg-surface-container transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer font-bold"
            >
              <span className="material-symbols-outlined">{copiedInv ? 'done' : 'drafts'}</span>
              <span>{copiedInv ? 'Invitation Copied!' : 'Copy Invitation Message'}</span>
            </button>

            <button
              onClick={() => {
                setFullName('');
                setMobile('');
                setEmail('');
                setDesignation('');
                setDepartment('');
                setSalary('');
                setSavedWorker(null);
                setInvitationDetails(null);
                setError('');
                setCurrentStep(1);
                if (onWorkerAdded) {
                  onWorkerAdded();
                }
              }}
              className="w-full h-12 bg-primary text-on-primary font-title-md text-title-md rounded-full shadow-md hover:bg-primary-container hover:text-on-primary-container transition-all active:scale-95 flex items-center justify-center gap-2 mt-2 cursor-pointer font-bold"
            >
              <span className="material-symbols-outlined">person_add_alt</span>
              <span>Add Another Employee</span>
            </button>

            <button
              onClick={() => {
                if (onWorkerAdded) {
                  onWorkerAdded();
                }
                onBack();
              }}
              className="w-full h-12 bg-surface hover:bg-surface-container text-primary font-title-md text-title-md rounded-full border border-outline transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer font-bold"
            >
              <span className="material-symbols-outlined">arrow_back</span>
              <span>Back to Employee Directory</span>
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div 
      className="bg-surface text-on-surface min-h-screen flex flex-col select-none"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.3 }}
    >
      {/* Top App Bar */}
      <header className="flex justify-between items-center w-full px-margin-mobile h-16 bg-surface shadow-sm sticky top-0 z-30 border-b border-outline-variant/30">
        <div className="flex items-center gap-4">
          <button 
            type="button"
            onClick={onBack}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-on-surface">arrow_back</span>
          </button>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Onboard Employee</h1>
        </div>
        <div className="flex items-center">
          <div className="w-8 h-8 rounded-full bg-secondary-container flex items-center justify-center overflow-hidden">
            <span className="material-symbols-outlined text-on-secondary-container text-sm">person_add</span>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow px-margin-mobile py-lg pb-32">
        <div className="max-w-md mx-auto space-y-lg">
          
          {/* Friendly Success Toast */}
          {successToast && (
            <div className="p-md bg-emerald-100 border border-emerald-300 rounded-xl text-emerald-800 text-body-md text-center font-bold flex items-center justify-center gap-2">
              <span className="material-symbols-outlined text-emerald-700">check_circle</span>
              <span>{successToast}</span>
            </div>
          )}

          {/* Friendly Validation Errors */}
          {error && (
            <div className="p-md bg-error/10 border border-error/20 rounded-xl text-error text-body-md text-center font-bold">
              {error}
            </div>
          )}

          {/* 3-Step Indicator Bar */}
          <div className="flex items-center justify-between bg-surface-container-low p-4 rounded-2xl border border-outline-variant/20 shadow-sm">
            <div className="flex flex-col items-center flex-1">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all duration-300 ${
                currentStep >= 1 ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-on-surface-variant'
              }`}>
                {currentStep > 1 ? (
                  <span className="material-symbols-outlined text-sm">done</span>
                ) : '1'}
              </div>
              <span className="text-[10px] font-bold mt-1 text-on-surface">Basic Info</span>
            </div>
            <div className={`flex-grow h-0.5 mx-1 transition-all duration-300 ${currentStep >= 2 ? 'bg-primary' : 'bg-surface-container-high'}`} />
            
            <div className="flex flex-col items-center flex-1">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all duration-300 ${
                currentStep >= 2 ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-on-surface-variant'
              }`}>
                {currentStep > 2 ? (
                  <span className="material-symbols-outlined text-sm">done</span>
                ) : '2'}
              </div>
              <span className="text-[10px] font-bold mt-1 text-on-surface">Employment</span>
            </div>
            <div className={`flex-grow h-0.5 mx-1 transition-all duration-300 ${currentStep >= 3 ? 'bg-primary' : 'bg-surface-container-high'}`} />
            
            <div className="flex flex-col items-center flex-1">
              <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs transition-all duration-300 ${
                currentStep >= 3 ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-on-surface-variant'
              }`}>
                3
              </div>
              <span className="text-[10px] font-bold mt-1 text-on-surface">Review</span>
            </div>
          </div>

          {/* Form Wizard Pages */}
          <AnimatePresence mode="wait">
            
            {/* STEP 1: Basic Information */}
            {currentStep === 1 && (
              <motion.form 
                key="step1"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                onSubmit={handleNextStep1}
                className="space-y-gutter"
              >
                <div className="bg-surface-container-low p-4 rounded-xl border border-outline-variant/20 text-center mb-2">
                  <h3 className="font-title-md text-on-surface font-bold">Step 1: Personal Details</h3>
                  <p className="text-xs text-on-surface-variant mt-1">Enter the employee's basic contact information.</p>
                </div>

                {/* Name */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="fullName" className="text-xs font-bold text-primary ml-1">Employee Name *</label>
                  <input 
                    className="w-full h-14 px-md bg-transparent border border-outline rounded-lg focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg"
                    id="fullName" 
                    placeholder="Full Name (e.g. John Doe)" 
                    required 
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                </div>

                {/* International Phone Input */}
                <PhoneInput
                  label="Mobile Number *"
                  value={mobileNumber}
                  countryCode={countryCode}
                  countryName={countryName}
                  onChange={(data) => {
                    setCountryName(data.countryName);
                    setCountryCode(data.countryCode);
                    setMobileNumber(data.mobileNumber);
                    setFullPhoneNumber(data.fullPhoneNumber);
                    setMobile(data.mobileNumber);
                    if (error) setError('');
                  }}
                />

                {/* Email Address */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="email" className="text-xs font-bold text-primary ml-1">Email Address *</label>
                  <input 
                    className="w-full h-14 px-md bg-transparent border border-outline rounded-lg focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg"
                    id="email" 
                    placeholder="Email Address (e.g. john@domain.com)" 
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                {/* Action Buttons for Step 1 */}
                <div className="pt-4 flex gap-3">
                  <button
                    type="button"
                    onClick={onBack}
                    className="flex-1 h-12 border border-outline bg-surface text-primary font-bold text-sm rounded-full hover:bg-surface-container transition-all active:scale-95 flex items-center justify-center gap-1"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isValidating}
                    className="flex-1 h-12 bg-primary text-on-primary font-bold text-sm rounded-full shadow-md hover:bg-primary-container hover:text-on-primary-container transition-all active:scale-95 flex items-center justify-center gap-1"
                  >
                    {isValidating ? 'Validating...' : 'Next'}
                    <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </button>
                </div>
              </motion.form>
            )}

            {/* STEP 2: Employment Details */}
            {currentStep === 2 && (
              <motion.form 
                key="step2"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                onSubmit={handleNextStep2}
                className="space-y-gutter"
              >
                <div className="bg-surface-container-low p-4 rounded-xl border border-outline-variant/20 text-center mb-2">
                  <h3 className="font-title-md text-on-surface font-bold">Step 2: Employment & Pay</h3>
                  <p className="text-xs text-on-surface-variant mt-1">Configure job role, payment default, and joining date.</p>
                </div>

                {/* Job Title */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="designation" className="text-xs font-bold text-primary ml-1">Job Title *</label>
                  <input 
                    className="w-full h-14 px-md bg-transparent border border-outline rounded-lg focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg"
                    id="designation" 
                    placeholder="Job Title (e.g. Senior Technician)" 
                    required 
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                  />
                </div>

                {/* Department (Optional) */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="department" className="text-xs font-bold text-primary ml-1">Department (Optional)</label>
                  <input 
                    className="w-full h-14 px-md bg-transparent border border-outline rounded-lg focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg"
                    id="department" 
                    placeholder="Department (e.g. Operations)" 
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                  />
                </div>

                {/* Payment Type */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="paymentType" className="text-xs font-bold text-primary ml-1">Payment Type *</label>
                  <div className="relative">
                    <select 
                      className="w-full h-14 px-md bg-transparent border border-outline rounded-lg focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg appearance-none cursor-pointer"
                      id="paymentType" 
                      required
                      value={paymentType}
                      onChange={(e) => {
                        setPaymentType(e.target.value as any);
                      }}
                    >
                      <option value="Monthly">Monthly Salary</option>
                      <option value="Daily">Daily Wage</option>
                      <option value="Hourly">Hourly Rate</option>
                    </select>
                    <span className="material-symbols-outlined absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-on-surface-variant">arrow_drop_down</span>
                  </div>
                </div>

                {/* Salary / Daily Wage / Hourly Rate */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="salary" className="text-xs font-bold text-primary ml-1">{payDetails.label} *</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-title-md text-on-surface-variant">$</span>
                    <input 
                      className="w-full h-14 pl-10 pr-4 bg-transparent border border-outline rounded-lg focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg"
                      id="salary" 
                      placeholder={payDetails.placeholder} 
                      required 
                      type="number"
                      step="0.01"
                      value={salary}
                      onChange={(e) => setSalary(e.target.value)}
                    />
                  </div>
                </div>

                {/* Joining Date */}
                <div className="flex flex-col gap-1">
                  <label htmlFor="joiningDate" className="text-xs font-bold text-primary ml-1">Joining Date *</label>
                  <input 
                    className="w-full h-14 px-md bg-transparent border border-outline rounded-lg focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg cursor-pointer"
                    id="joiningDate" 
                    required 
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                  />
                </div>

                {/* Action Buttons for Step 2 */}
                <div className="pt-4 flex gap-3">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(1)}
                    className="flex-1 h-12 border border-outline bg-surface text-primary font-bold text-sm rounded-full hover:bg-surface-container transition-all active:scale-95 flex items-center justify-center gap-1"
                  >
                    <span className="material-symbols-outlined text-sm">arrow_back</span>
                    Back
                  </button>
                  <button
                    type="submit"
                    className="flex-1 h-12 bg-primary text-on-primary font-bold text-sm rounded-full shadow-md hover:bg-primary-container hover:text-on-primary-container transition-all active:scale-95 flex items-center justify-center gap-1"
                  >
                    Next
                    <span className="material-symbols-outlined text-sm">arrow_forward</span>
                  </button>
                </div>
              </motion.form>
            )}

            {/* STEP 3: Review Details */}
            {currentStep === 3 && (
              <motion.div 
                key="step3"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-gutter"
              >
                <div className="bg-surface-container-low p-4 rounded-xl border border-outline-variant/20 text-center mb-2">
                  <h3 className="font-title-md text-on-surface font-bold">Step 3: Review Summary</h3>
                  <p className="text-xs text-on-surface-variant mt-1">Please review details before creating the account.</p>
                </div>

                {/* Display summary card */}
                <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/50 space-y-4 shadow-sm">
                  
                  {/* Basic Info Summary */}
                  <div>
                    <h4 className="text-xs font-bold text-primary border-b border-outline-variant pb-1 mb-2">BASIC INFO</h4>
                    <div className="grid grid-cols-2 gap-y-2 text-sm">
                      <span className="text-on-surface-variant font-medium">Name:</span>
                      <span className="font-bold text-on-surface text-right truncate">{fullName}</span>

                      <span className="text-on-surface-variant font-medium">Mobile:</span>
                      <span className="font-bold text-on-surface text-right">{mobile}</span>

                      <span className="text-on-surface-variant font-medium">Email:</span>
                      <span className="font-bold text-on-surface text-right truncate">{email}</span>
                    </div>
                  </div>

                  {/* Employment Summary */}
                  <div>
                    <h4 className="text-xs font-bold text-primary border-b border-outline-variant pb-1 mb-2">EMPLOYMENT & PAY</h4>
                    <div className="grid grid-cols-2 gap-y-2 text-sm">
                      <span className="text-on-surface-variant font-medium">Job Title:</span>
                      <span className="font-bold text-on-surface text-right">{designation}</span>

                      <span className="text-on-surface-variant font-medium">Department:</span>
                      <span className="font-bold text-on-surface text-right">{department || 'Not Specified'}</span>

                      <span className="text-on-surface-variant font-medium">Payment Type:</span>
                      <span className="font-bold text-on-surface text-right">{paymentType}</span>

                      <span className="text-on-surface-variant font-medium">{payDetails.label}:</span>
                      <span className="font-extrabold text-primary text-right">${parseFloat(salary).toFixed(2)}</span>

                      <span className="text-on-surface-variant font-medium">Joining Date:</span>
                      <span className="font-bold text-on-surface text-right">{joiningDate}</span>
                    </div>
                  </div>

                  {/* Temporary Password Highlight */}
                  <div className="bg-amber-50 p-4 rounded-xl border border-amber-200/60 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-amber-700">security</span>
                      <div className="flex flex-col">
                        <span className="text-[10px] font-bold text-amber-800">TEMPORARY PASSWORD</span>
                        <span className="text-xs text-amber-900/80">Require password change on first login</span>
                      </div>
                    </div>
                    <span className="font-mono font-extrabold text-amber-950 text-lg tracking-wider bg-white px-3 py-1 rounded-md border border-amber-300">
                      123456
                    </span>
                  </div>
                </div>

                {/* Actions for Step 3 */}
                <div className="pt-4 flex flex-col gap-3">
                  <div className="flex gap-3">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => setCurrentStep(2)}
                      className="flex-1 h-12 border border-outline bg-surface text-primary font-bold text-sm rounded-full hover:bg-surface-container transition-all active:scale-95 flex items-center justify-center gap-1"
                    >
                      <span className="material-symbols-outlined text-sm">arrow_back</span>
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleCreateEmployee(false)}
                      className="flex-1 h-12 bg-primary text-on-primary font-bold text-sm rounded-full shadow-md hover:bg-primary-container hover:text-on-primary-container transition-all active:scale-95 flex items-center justify-center gap-1"
                    >
                      {isSaving ? 'Creating...' : 'Create Employee'}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleCreateEmployee(true)}
                    className="w-full h-12 bg-secondary-container text-on-secondary-container font-bold text-sm rounded-full hover:opacity-95 transition-all active:scale-95 flex items-center justify-center gap-1.5"
                  >
                    <span className="material-symbols-outlined text-sm">person_add</span>
                    Create & Add Another
                  </button>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={onBack}
                    className="w-full h-12 border border-outline bg-transparent text-error font-bold text-sm rounded-full hover:bg-error/5 transition-all active:scale-95 flex items-center justify-center gap-1.5"
                  >
                    Cancel
                  </button>
                </div>
              </motion.div>
            )}

          </AnimatePresence>

        </div>
      </main>
    </motion.div>
  );
}
