import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { businessService, establishServerSession, setActiveAuthSession, emailService, getLocalData, setLocalData, hashPin, INITIAL_BUSINESSES, supabase, wageService, isSupabaseConfigured } from '../services/supabase';
import { Business } from '../types';
import { EmailFeatureManager } from '../services/emailFeatureManager';
import PhoneInput from '../components/PhoneInput';
import { validateAndBuildPhone } from '../utils/phoneUtils';
import { subscriptionService } from '../services/subscriptionService';

interface RegisterBusinessProps {
  onBack: () => void;
  onNavigate: (route: string) => void;
  onBusinessRegistered?: (businessCode: string) => void;
}

// Business Types List with MD3 Icons in commonly-used order
const businessTypesList = [
  { label: 'Restaurant', icon: 'restaurant' },
  { label: 'Cafe', icon: 'local_cafe' },
  { label: 'Grocery Store', icon: 'local_grocery_store' },
  { label: 'Retail Shop', icon: 'storefront' },
  { label: 'Office', icon: 'corporate_fare' },
  { label: 'Salon / Spa', icon: 'spa' },
  { label: 'Tea Stall', icon: 'emoji_food_beverage' },
  { label: 'Bakery', icon: 'bakery_dining' },
  { label: 'Liquor Store', icon: 'liquor' },
  { label: 'Convenience Store', icon: 'local_convenience_store' },
  { label: 'Clothing Store', icon: 'apparel' },
  { label: 'Electronics Store', icon: 'devices' },
  { label: 'Medical Store / Pharmacy', icon: 'medical_services' },
  { label: 'Clinic', icon: 'local_hospital' },
  { label: 'Gym / Fitness', icon: 'fitness_center' },
  { label: 'Hotel / Lodge', icon: 'hotel' },
  { label: 'Warehouse', icon: 'warehouse' },
  { label: 'Manufacturing', icon: 'precision_manufacturing' },
  { label: 'Construction', icon: 'construction' },
  { label: 'Education', icon: 'school' },
  { label: 'Other', icon: 'business_center' }
];

export default function RegisterBusiness({ onBack, onNavigate, onBusinessRegistered }: RegisterBusinessProps) {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    name: '',
    type: 'Restaurant',
    email: '',
    mobile: '',
    countryName: 'India',
    countryCode: '+91',
    mobileNumber: '',
    fullPhoneNumber: '',
    address: '',
    city: '',
    state: '',
    country: 'India',
    postalCode: '',
    currency: 'INR',
    currencyCode: 'INR',
    currencySymbol: '₹',
    defaultPaymentType: 'Daily' as 'Monthly' | 'Daily' | 'Hourly',
    ownerName: '',
    ownerEmail: '',
    pin: '',
    confirmPin: ''
  });

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [emailStatusMessage, setEmailStatusMessage] = useState('');
  const [registeredCode, setRegisteredCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Inline errors for high-fidelity Material Design 3 validation feedback
  const [inlineErrors, setInlineErrors] = useState({
    name: '',
    ownerName: '',
    email: '',
    mobile: '',
    pin: '',
    confirmPin: '',
    country: ''
  });

  const confirmPinRef = useRef<HTMLInputElement>(null);

  // Auto-redirect effect after successful registration
  useEffect(() => {
    if (registeredCode) {
      const timer = setTimeout(() => {
        if (onBusinessRegistered) {
          onBusinessRegistered(registeredCode);
        }
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [registeredCode, onBusinessRegistered]);

  const handleCopy = () => {
    if (registeredCode) {
      navigator.clipboard.writeText(registeredCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShare = () => {
    if (registeredCode) {
      if (navigator.share) {
        navigator.share({
          title: 'Business Registered Successfully',
          text: `My Business Code is: ${registeredCode}. Use this code to join.`,
          url: window.location.origin
        }).catch(() => {
          handleCopy();
        });
      } else {
        handleCopy();
      }
    }
  };

  // Capitalizes the start of each word
  const capitalizeWords = (str: string) => {
    return str.replace(/(^\w|\s\w)/g, m => m.toUpperCase());
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    
    let finalValue = value;
    if (name === 'name' || name === 'ownerName') {
      finalValue = capitalizeWords(value);
    }

    setFormData(prev => {
      const next = { ...prev, [name]: finalValue };
      if (name === 'email') {
        next.ownerEmail = finalValue;
      }
      return next;
    });

    // Clear specific inline error upon correction
    setInlineErrors(prev => ({ ...prev, [name]: '' }));
    setError('');
  };

  const handlePhoneInputChange = (data: { countryName: string; countryCode: string; mobileNumber: string; fullPhoneNumber: string }) => {
    setFormData(prev => ({
      ...prev,
      countryName: data.countryName,
      countryCode: data.countryCode,
      mobileNumber: data.mobileNumber,
      fullPhoneNumber: data.fullPhoneNumber,
      mobile: data.mobileNumber,
      country: data.countryName
    }));
    setInlineErrors(prev => ({ ...prev, mobile: '' }));
    setError('');
  };

  const handleMobileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 10);
    setFormData(prev => ({ ...prev, mobile: val }));
    setInlineErrors(prev => ({ ...prev, mobile: '' }));
    setError('');
  };

  const handlePinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
    setFormData(prev => ({ ...prev, pin: val }));
    setInlineErrors(prev => ({ ...prev, pin: '' }));
    setError('');
    if (val.length === 6) {
      confirmPinRef.current?.focus();
    }
  };

  const handleConfirmPinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
    setFormData(prev => ({ ...prev, confirmPin: val }));
    setInlineErrors(prev => ({ ...prev, confirmPin: '' }));
    setError('');
  };

  const validateEmail = (email: string) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  };

  const checkBusinessNameExists = async (name: string): Promise<boolean> => {
    const cleanName = name.trim().toLowerCase();
    if (supabase) {
      const { data, error } = await supabase
        .from('businesses')
        .select('id')
        .ilike('name', cleanName)
        .limit(1);
      if (error) {
        console.error('Error checking business name existence:', error);
      }
      return !!data && data.length > 0;
    } else {
      const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
      return list.some(b => b.name.toLowerCase() === cleanName);
    }
  };

  // Validates current step before allowing step progression
  const handleNextStep = async () => {
    setError('');
    const newErrors = { name: '', ownerName: '', email: '', mobile: '', pin: '', confirmPin: '', country: '' };
    setInlineErrors(newErrors);

    if (step === 1) {
      let valid = true;
      if (!formData.name.trim()) {
        newErrors.name = 'Business Name is required.';
        valid = false;
      }
      if (!formData.ownerName.trim()) {
        newErrors.ownerName = 'Owner Name is required.';
        valid = false;
      }
      if (!valid) {
        setInlineErrors(newErrors);
        return;
      }

      setIsSubmitting(true);
      try {
        const nameTaken = await checkBusinessNameExists(formData.name);
        if (nameTaken) {
          newErrors.name = 'A business with this name already exists.';
          setInlineErrors(newErrors);
          setIsSubmitting(false);
          return;
        }
      } catch (err) {
        console.error(err);
      }
      setIsSubmitting(false);
      setStep(2);
    } else if (step === 2) {
      let valid = true;

      if (!formData.email.trim()) {
        newErrors.email = 'Business Email is required.';
        valid = false;
      } else if (!validateEmail(formData.email)) {
        newErrors.email = 'Please provide a valid email address.';
        valid = false;
      }

      const phoneVal = validateAndBuildPhone(formData.mobileNumber, formData.countryCode, formData.countryName);
      if (!phoneVal.isValid) {
        newErrors.mobile = phoneVal.error || 'Please enter a valid mobile number.';
        valid = false;
      }

      if (!valid) {
        setInlineErrors(newErrors);
        return;
      }

      setIsSubmitting(true);
      try {
        const emailClean = formData.email.trim().toLowerCase();
        const emailTaken = await businessService.checkEmailExists(emailClean);
        if (emailTaken) {
          newErrors.email = 'This email address is already registered.';
          valid = false;
        }

        const mobileTaken = await businessService.checkMobileExists(phoneVal.mobileNumber);
        if (mobileTaken) {
          newErrors.mobile = 'This mobile number is already registered.';
          valid = false;
        }

        if (!valid) {
          setInlineErrors(newErrors);
          setIsSubmitting(false);
          return;
        }
      } catch (err) {
        console.error(err);
      }
      setIsSubmitting(false);
      setStep(3);
    }
  };

  const handlePrevStep = () => {
    setError('');
    setStep(prev => Math.max(1, prev - 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setError('');
    const newErrors = { name: '', ownerName: '', email: '', mobile: '', pin: '', confirmPin: '', country: '' };
    setInlineErrors(newErrors);

    // Final security step validation
    let valid = true;
    if (formData.pin.length !== 6 || !/^\d+$/.test(formData.pin)) {
      newErrors.pin = 'Password must contain exactly 6 digits.';
      valid = false;
    }
    if (formData.pin !== formData.confirmPin) {
      newErrors.confirmPin = 'Passwords do not match.';
      valid = false;
    }

    if (!valid) {
      setInlineErrors(newErrors);
      return;
    }

    setIsSubmitting(true);

    try {
      const emailClean = formData.email.trim().toLowerCase();
      const ownerEmailClean = emailClean;

      // Final double-checks for duplicates to ensure bulletproof registration
      const nameTaken = await checkBusinessNameExists(formData.name);
      if (nameTaken) {
        newErrors.name = 'A business with this name already exists.';
        setInlineErrors(newErrors);
        setIsSubmitting(false);
        setStep(1);
        return;
      }

      const emailTaken = await businessService.checkEmailExists(emailClean);
      if (emailTaken) {
        newErrors.email = 'This email address is already registered.';
        setInlineErrors(newErrors);
        setIsSubmitting(false);
        setStep(2);
        return;
      }

      const mobileTaken = await businessService.checkMobileExists(formData.mobile);
      if (mobileTaken) {
        newErrors.mobile = 'This mobile number is already registered.';
        setInlineErrors(newErrors);
        setIsSubmitting(false);
        setStep(2);
        return;
      }

      // Generate a unique business code using the centralized service
      const generatedCode = await businessService.generateNextBusinessCode();

      let authUserId = 'admin-id';
      let verifiedOwnerEmail = ownerEmailClean;
      let finalBusinessCode = generatedCode;
      let activeSupabaseAccessToken: string | null = null;
      let serverRegistrationCompleted = false;
      let createdBusinessInSupabase = false;
      let createdSettingsInSupabase = false;

      const defaultWageSettingsPayload = {
        approvedLeavePaid: false,
        weeklyOffDays: ['Sunday'],
        currency: 'INR',
        defaultPaymentType: 'Daily Wage',
        dateFormat: 'YYYY-MM-DD',
        timezone: 'Asia/Kolkata',
        notificationPreferences: { email: true, push: true },
        futurePayrollRules: {},
        futureTaxRules: {},
        futureRegionalPreferences: {}
      };

      try {
        let shouldInsertDirectlyFromBrowser = !isSupabaseConfigured || !supabase;

        if (isSupabaseConfigured && supabase) {
          // Step 1: Create Supabase Auth user (never log plaintext password/PIN)
          const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
            email: ownerEmailClean,
            password: formData.pin, // password must be at least 6 characters. PIN is exactly 6 digits.
            options: {
              data: {
                fullName: formData.ownerName.trim(),
                role: 'admin',
                businessCode: generatedCode,
                businessName: formData.name.trim()
              }
            }
          });

          if (signUpError) {
            console.error('Supabase Auth signUp error:', signUpError.message);
            const isRateLimit =
              signUpError.status === 429 ||
              (signUpError.message && signUpError.message.toLowerCase().includes('rate limit'));

            if (isRateLimit) {
              throw new Error('Email verification rate limit exceeded. Supabase has temporarily restricted registration attempts for this email address to prevent spam. Please wait a few minutes before trying again, or use a different email address.');
            }
            throw new Error(signUpError.message || 'Failed to create owner credentials in Supabase.');
          }

          if (!signUpData.user) {
            throw new Error('Failed to retrieve created authenticated user.');
          }

          // Supabase returns an empty identities array when email confirmation is enabled and the email is already registered
          if (Array.isArray(signUpData.user.identities) && signUpData.user.identities.length === 0) {
            throw new Error('An account with this email address is already registered. Please sign in instead.');
          }

          authUserId = signUpData.user.id;

          // Step 2: Verify whether an active authenticated session exists before inserting into public.businesses
          if (signUpData.session?.access_token) {
            let currentSession = (await supabase.auth.getSession()).data?.session;
            if (!currentSession?.access_token && signUpData.session.refresh_token) {
              const { data: setSessionData } = await supabase.auth.setSession({
                access_token: signUpData.session.access_token,
                refresh_token: signUpData.session.refresh_token,
              });
              currentSession = setSessionData?.session ?? currentSession;
            }

            if (currentSession?.user?.id && currentSession.access_token) {
              authUserId = currentSession.user.id;
              verifiedOwnerEmail = (currentSession.user.email || ownerEmailClean).toLowerCase().trim();
              activeSupabaseAccessToken = currentSession.access_token;
              shouldInsertDirectlyFromBrowser = true;
            }
          }

          if (!shouldInsertDirectlyFromBrowser) {
            // Confirm Email is enabled in Supabase Auth, so signUp returned session === null.
            // Do NOT attempt an anonymous browser insert into businesses (RLS requires auth.uid() IS NOT NULL).
            // Delegate verified persistence to the server route, which uses service_role if configured or returns a clear 409.
            const regRes = await fetch('/api/auth/owner-register', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                id: authUserId,
                authUserId,
                code: generatedCode,
                name: formData.name.trim(),
                type: formData.type,
                ownerName: formData.ownerName.trim(),
                ownerEmail: ownerEmailClean,
                email: emailClean,
                mobile: formData.mobileNumber || formData.mobile.trim(),
                pin: formData.pin,
                country: formData.countryName || 'India',
                city: formData.city.trim(),
                state: formData.state || '',
                postalCode: formData.postalCode.trim(),
                address: formData.address || '',
                defaultPaymentType: formData.defaultPaymentType || 'Daily',
                persistToSupabase: true,
              }),
            });
            const regData = await regRes.json().catch(() => ({}));

            if (!regRes.ok || !regData.success) {
              throw new Error(
                regData.error ||
                  'Please confirm your email address using the verification link sent to your inbox before completing business setup.'
              );
            }

            finalBusinessCode = (regData.business?.code || generatedCode).toUpperCase();
            serverRegistrationCompleted = true;

            // Update local cache only after authoritative server persistence succeeded
            const localList = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
            const todayStr = new Date().toISOString().split('T')[0];
            const cachedBiz: Business = {
              id: authUserId,
              authUserId,
              code: finalBusinessCode,
              name: formData.name.trim(),
              type: formData.type,
              email: emailClean,
              mobile: formData.mobileNumber || formData.mobile.trim(),
              countryName: formData.countryName || 'India',
              countryCode: formData.countryCode || '+91',
              mobileNumber: formData.mobileNumber || formData.mobile.trim(),
              fullPhoneNumber: formData.fullPhoneNumber || `${formData.countryCode || '+91'}${formData.mobileNumber || formData.mobile.trim()}`,
              address: formData.address || '',
              city: formData.city.trim(),
              state: formData.state || '',
              country: formData.countryName || 'India',
              postalCode: formData.postalCode.trim(),
              currency: 'INR',
              currencyCode: 'INR',
              currencySymbol: '₹',
              defaultPaymentType: 'Daily Wage',
              ownerName: formData.ownerName.trim(),
              ownerEmail: verifiedOwnerEmail,
              logoUrl: undefined,
              status: 'Approved',
              createdAt: todayStr,
              updatedAt: todayStr,
              pin: hashPin(formData.pin),
            };
            if (!localList.some(b => b.code.toUpperCase() === finalBusinessCode)) {
              localList.push(cachedBiz);
              setLocalData('businesses', localList);
            }

            if (regData.token) {
              setActiveAuthSession(
                {
                  user: {
                    id: authUserId,
                    name: formData.ownerName.trim(),
                    email: verifiedOwnerEmail,
                    mobile: formData.mobile.trim(),
                    businessName: formData.name.trim(),
                    businessCode: finalBusinessCode,
                    businessLocation: formData.city.trim() ? `${formData.city.trim()}` : 'Default Location',
                  },
                  role: 'admin',
                  businessCode: finalBusinessCode,
                },
                regData.token
              );
            }
          }
        }

        if (shouldInsertDirectlyFromBrowser) {
          // Step 3: Insert Business into businesses table using the verified authenticated session
          const registeredBiz = await businessService.register({
            id: authUserId,
            authUserId: authUserId !== 'admin-id' ? authUserId : undefined,
            code: generatedCode,
            name: formData.name.trim(),
            type: formData.type,
            email: emailClean,
            mobile: formData.mobileNumber || formData.mobile.trim(),
            countryName: formData.countryName || 'India',
            countryCode: formData.countryCode || '+91',
            mobileNumber: formData.mobileNumber || formData.mobile.trim(),
            fullPhoneNumber: formData.fullPhoneNumber || `${formData.countryCode || '+91'}${formData.mobileNumber || formData.mobile.trim()}`,
            address: formData.address || '',
            city: formData.city.trim(),
            state: formData.state || '',
            country: formData.countryName || 'India',
            postalCode: formData.postalCode.trim(),
            currency: 'INR',
            currencyCode: 'INR',
            currencySymbol: '₹',
            defaultPaymentType: 'Daily Wage',
            ownerName: formData.ownerName.trim(),
            ownerEmail: verifiedOwnerEmail,
            logoUrl: undefined,
            status: 'Approved',
            pin: formData.pin
          });
          finalBusinessCode = registeredBiz.code;
          createdBusinessInSupabase = true;

          // Step 4: Initialize default wage_settings (non-fatal so a wage_settings RLS restriction never rolls back a valid business insert)
          try {
            await wageService.saveSettings(finalBusinessCode, defaultWageSettingsPayload);
            createdSettingsInSupabase = true;
          } catch (wageErr) {
            console.warn('[RegisterBusiness] Default wage_settings initialization skipped/deferred:', wageErr);
          }
        }
      } catch (registrationError: any) {
        console.error('Registration transaction failed:', registrationError);

        if (isSupabaseConfigured && supabase) {
          if (createdSettingsInSupabase) {
            await supabase.from('wage_settings').delete().eq('business_code', finalBusinessCode);
          }
          if (createdBusinessInSupabase) {
            await supabase.from('businesses').delete().eq('code', finalBusinessCode);
          }
        }
        throw registrationError;
      }

      // Welcome Email dispatch simulation
      try {
        const emailResult = await emailService.sendOwnerWelcomeEmail(
          formData.ownerName.trim(),
          formData.name.trim(),
          verifiedOwnerEmail,
          formData.mobile.trim()
        );
        if (emailResult.success) {
          setEmailStatusMessage('Welcome email has been queued for delivery.');
        } else {
          setEmailStatusMessage('Business created successfully. Welcome email could not be sent. You can resend it later.');
        }
      } catch (err) {
        console.error('Welcome email dispatch failed:', err);
        setEmailStatusMessage('Business created successfully. Welcome email could not be sent. You can resend it later.');
      }

      // Auto login: Register workspace with authoritative server & establish signed JWT session
      const sessionUser = {
        id: authUserId,
        name: formData.ownerName.trim(),
        email: verifiedOwnerEmail,
        mobile: formData.mobile.trim(),
        businessName: formData.name.trim(),
        businessCode: finalBusinessCode,
        businessLocation: formData.city.trim() ? `${formData.city.trim()}` : 'Default Location'
      };
      if (!serverRegistrationCompleted) {
        try {
          const authHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
          if (activeSupabaseAccessToken) {
            authHeaders['Authorization'] = `Bearer ${activeSupabaseAccessToken}`;
          }
          const regRes = await fetch('/api/auth/owner-register', {
            method: 'POST',
            headers: authHeaders,
            body: JSON.stringify({
              id: authUserId,
              authUserId: authUserId !== 'admin-id' ? authUserId : undefined,
              code: finalBusinessCode,
              name: formData.name.trim(),
              type: formData.type,
              ownerName: formData.ownerName.trim(),
              ownerEmail: verifiedOwnerEmail,
              email: emailClean,
              mobile: formData.mobileNumber || formData.mobile.trim(),
              pin: formData.pin,
              country: formData.countryName || 'India',
              city: formData.city.trim(),
              state: formData.state || '',
              postalCode: formData.postalCode.trim(),
              address: formData.address || '',
              defaultPaymentType: formData.defaultPaymentType || 'Daily',
              alreadyInsertedInSupabase: createdBusinessInSupabase,
            }),
          });
          const regData = await regRes.json().catch(() => ({}));
          if (regRes.ok && regData.success && regData.token) {
            setActiveAuthSession(
              {
                user: sessionUser,
                role: 'admin',
                businessCode: finalBusinessCode,
              },
              regData.token
            );
          } else {
            await establishServerSession({
              user: sessionUser,
              role: 'admin',
              businessCode: finalBusinessCode
            });
          }
        } catch {
          await establishServerSession({
            user: sessionUser,
            role: 'admin',
            businessCode: finalBusinessCode
          });
        }
      }

      // Start one-time 7-day free trial automatically upon successful registration (no payment details required)
      await subscriptionService
        .startTrialForNewBusiness(finalBusinessCode, formData.name.trim(), verifiedOwnerEmail)
        .catch(() => {});

      setIsSubmitting(false);
      setRegisteredCode(finalBusinessCode);

    } catch (err: any) {
      setIsSubmitting(false);
      const errMsg = err?.message || '';
      if (errMsg.toLowerCase().includes('rate limit')) {
        setError('Email verification rate limit exceeded. Supabase has temporarily restricted registration attempts for this email address to prevent spam. Please wait a few minutes before trying again, or use a different email address.');
      } else {
        setError(err?.message || 'Error creating business. Please try again.');
      }
    }
  };

  const stepsList = [
    { number: 1, label: 'Business', icon: 'storefront' },
    { number: 2, label: 'Contact', icon: 'contact_mail' },
    { number: 3, label: 'Security', icon: 'shield' }
  ];

  const currentBusinessType = businessTypesList.find(b => b.label === formData.type) || businessTypesList[0];

  const paymentTypesList = [
    { label: 'Monthly Salary', value: 'Monthly' as const, icon: 'calendar_month' },
    { label: 'Daily Wage', value: 'Daily' as const, icon: 'today' },
    { label: 'Hourly Wage', value: 'Hourly' as const, icon: 'schedule' }
  ];
  const currentPaymentType = paymentTypesList.find(p => p.value === formData.defaultPaymentType) || paymentTypesList[0];

  const getSmartHelperText = () => {
    switch (formData.country) {
      case 'India':
        return 'Monthly Salary is the most commonly used payment model in India.';
      case 'United States':
        return 'Hourly Wage is commonly used for many businesses in the United States.';
      case 'United Kingdom':
        return 'Hourly Wage is commonly used for many businesses in the United Kingdom.';
      case 'Australia':
        return 'Hourly Wage is commonly used for many businesses in Australia.';
      default:
        return null;
    }
  };

  if (registeredCode) {
    const isEmailError = emailStatusMessage.includes('could not be sent');

    return (
      <motion.div 
        className="bg-background text-on-surface flex flex-col min-h-screen select-none items-center justify-center p-6 text-center"
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={{ duration: 0.3 }}
      >
        <div className="max-w-md w-full bg-surface-container-lowest p-8 rounded-3xl border border-outline-variant/30 shadow-xl flex flex-col items-center">
          {/* Success Check Animation */}
          <motion.div 
            className="w-20 h-20 rounded-full bg-emerald-500/10 flex items-center justify-center mb-6"
            initial={{ scale: 0, rotate: -45 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 200, damping: 15, delay: 0.1 }}
          >
            <motion.span 
              className="material-symbols-outlined text-emerald-500 text-[48px]" 
              style={{ fontVariationSettings: "'FILL' 1" }}
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.3 }}
            >
              check_circle
            </motion.span>
          </motion.div>

          <h2 className="font-headline-md text-headline-md font-bold text-on-surface mb-2">Business Created Successfully</h2>
          <p className="font-body-md text-body-md text-on-surface-variant mb-6">
            Welcome to Business & Wages.<br />
            Your workspace is being prepared.
          </p>

          <div className="w-full bg-surface-container-low p-5 rounded-2xl border border-outline-variant mb-4">
            <span className="font-label-sm text-label-sm uppercase tracking-wider text-on-surface-variant block mb-1">Your Official Business Code</span>
            <span className="font-headline-lg text-headline-lg font-bold tracking-widest text-primary font-mono select-all block py-1">
              {registeredCode}
            </span>
            <p className="text-xs text-on-surface-variant/80 mt-2">
              Share this code with employees so they can join your workspace.
            </p>
          </div>

          <div className="w-full bg-emerald-50 border border-emerald-200 p-4 rounded-2xl mb-6 text-left">
            <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs mb-1">
              <span className="material-symbols-outlined text-base">verified</span>
              <span>7-Day Free Trial Activated — No Payment Details Required</span>
            </div>
            <p className="text-xs text-emerald-900/80 leading-relaxed">
              Your business workspace includes a full 7-day free trial with unlimited employees. After your trial ends, continue for <strong>$19.99 USD/month</strong> via Wise USD bank transfer.
            </p>
          </div>

          {emailStatusMessage && (
            <div className={`w-full p-4 mb-6 rounded-2xl text-xs font-medium text-left flex items-start gap-2.5 border ${
              isEmailError 
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-600' 
                : 'bg-blue-500/10 border-blue-500/30 text-blue-600'
            }`}>
              <span className="material-symbols-outlined text-sm mt-0.5">
                {isEmailError ? 'warning' : 'info'}
              </span>
              <div className="flex flex-col gap-1.5">
                {isEmailError ? (
                  <span>
                    Business created successfully. Welcome email could not be sent. You can resend it later.
                  </span>
                ) : (
                  <>
                    <span className="font-bold text-[13px]">Welcome email has been queued for delivery.</span>
                    <span className="opacity-90 leading-normal">
                      You can continue using the application immediately. All logins, registrations, and business operations are fully functional even if email delivery is still pending.
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Dynamic redirection progress loader */}
          <div className="w-full bg-surface-container-high h-1.5 rounded-full overflow-hidden mb-6">
            <motion.div 
              className="bg-primary h-full rounded-full"
              initial={{ width: "0%" }}
              animate={{ width: "100%" }}
              transition={{ duration: 2.2, ease: "linear" }}
            />
          </div>

          <div className="flex flex-col gap-3 w-full">
            <div className="flex gap-2.5 w-full">
              <button
                onClick={handleCopy}
                className="flex-1 h-12 bg-secondary-container text-on-secondary-container font-title-sm text-title-sm rounded-full shadow-sm hover:opacity-95 transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">{copied ? 'done' : 'content_copy'}</span>
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                onClick={handleShare}
                className="flex-1 h-12 border border-outline bg-surface text-on-surface font-title-sm text-title-sm rounded-full hover:bg-surface-container transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">share</span>
                <span>Share</span>
              </button>
            </div>

            <button
              onClick={() => {
                if (onBusinessRegistered) {
                  onBusinessRegistered(registeredCode);
                }
              }}
              className="w-full h-12 bg-primary text-on-primary font-title-md text-title-md rounded-full shadow-md hover:bg-primary-container hover:text-on-primary-container transition-all active:scale-95 flex items-center justify-center gap-2 mt-2 cursor-pointer"
            >
              <span>Enter Dashboard Now</span>
              <span className="material-symbols-outlined">arrow_forward</span>
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div 
      className="bg-surface text-on-surface flex flex-col min-h-screen select-none"
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      transition={{ duration: 0.3 }}
    >
      {/* TopAppBar */}
      <header className="bg-surface border-b border-outline-variant/10 flex justify-between items-center w-full px-margin-mobile h-16 sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <button 
            type="button"
            onClick={onBack}
            className="w-10 h-10 flex items-center justify-center rounded-full hover:bg-surface-container-high transition-all active:scale-95 cursor-pointer"
          >
            <span className="material-symbols-outlined text-on-surface-variant">arrow_back</span>
          </button>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile font-bold text-primary">Business &amp; Wages</h1>
        </div>
        <button 
          type="button"
          onClick={() => onNavigate('contact_support')}
          className="flex items-center cursor-pointer p-1 rounded-full hover:bg-surface-container"
          title="Contact Support"
          id="register_support_btn"
        >
          <span className="material-symbols-outlined text-primary">help_outline</span>
        </button>
      </header>

      <main className="flex-grow w-full max-w-3xl mx-auto px-margin-mobile py-lg">
        {/* Header Section */}
        <div className="mb-lg">
          <h2 className="font-headline-md text-headline-md text-on-surface font-bold">Create Your Business</h2>
          <p className="font-body-md text-body-md text-on-surface-variant mt-xs">
            Create your business in under one minute.<br />
            You can complete additional settings later from the Settings page.
          </p>
        </div>

        {error && (
          <div className="mb-md p-md bg-error/10 border border-error/20 rounded-xl text-error text-body-md text-center font-medium">
            {error}
          </div>
        )}

        {/* Wizard Stepper Progress Bar */}
        <div className="mb-8 bg-surface-container-low p-4 rounded-2xl border border-outline-variant/30 flex items-center justify-between">
          {stepsList.map((s, idx) => {
            const isActive = step === s.number;
            const isCompleted = step > s.number;
            return (
              <React.Fragment key={s.number}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 ${
                    isActive 
                      ? 'bg-primary text-on-primary ring-4 ring-primary/20 scale-110 font-bold' 
                      : isCompleted 
                        ? 'bg-emerald-500 text-white font-bold' 
                        : 'bg-surface-container-high text-on-surface-variant'
                  }`}>
                    {isCompleted ? (
                      <span className="material-symbols-outlined text-[20px] font-bold">check</span>
                    ) : (
                      <span className="font-title-sm text-title-sm">{s.number}</span>
                    )}
                  </div>
                  <div className="hidden sm:block text-left">
                    <span className={`block font-label-xs text-[10px] uppercase tracking-wider ${isActive ? 'text-primary font-bold' : 'text-on-surface-variant/70'}`}>
                      Step {s.number} of 3
                    </span>
                    <span className={`block font-title-sm text-title-sm ${isActive ? 'text-primary font-bold' : 'text-on-surface'}`}>
                      {s.label}
                    </span>
                  </div>
                </div>
                {idx < stepsList.length - 1 && (
                  <div className={`flex-grow h-[2px] mx-1 sm:mx-4 rounded transition-all duration-300 ${
                    step > s.number ? 'bg-emerald-500' : 'bg-outline-variant/30'
                  }`} />
                )}
              </React.Fragment>
            );
          })}
        </div>

        <form className="space-y-lg" onSubmit={handleSubmit}>
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.section 
                key="step1"
                className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/20 space-y-6"
                initial={{ opacity: 0, x: -15 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 15 }}
                transition={{ duration: 0.2 }}
              >
                <div className="border-b border-outline-variant/20 pb-3 flex items-center justify-between">
                  <h3 className="font-title-lg text-title-lg text-primary font-bold">Business Information</h3>
                  <span className="text-xs text-on-surface-variant bg-surface-container px-3 py-1 rounded-full font-medium">Step 1 of 3</span>
                </div>
                
                <div className="space-y-5">
                  {/* Business Name */}
                  <div className="input-group flex flex-col relative">
                    <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">Business Name</label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-4 text-on-surface-variant">domain</span>
                      <input 
                        name="name"
                        required
                        value={formData.name}
                        onChange={handleChange}
                        className={`w-full h-14 pl-12 pr-4 bg-surface-container-low border rounded-xl focus:ring-1 outline-none transition-all text-on-surface font-body-lg text-body-lg ${
                          inlineErrors.name 
                            ? 'border-error focus:border-error focus:ring-error' 
                            : 'border-outline focus:border-primary focus:ring-primary'
                        }`}
                        placeholder="e.g. Acme Corp" 
                        type="text"
                        disabled={isSubmitting}
                      />
                    </div>
                    {inlineErrors.name && (
                      <span className="text-xs text-error mt-1.5 flex items-center gap-1 font-medium animate-fade-in">
                        <span className="material-symbols-outlined text-[14px]">error</span>
                        {inlineErrors.name}
                      </span>
                    )}
                  </div>

                  {/* Business Type */}
                  <div className="input-group flex flex-col relative">
                    <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">Business Type</label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-4 text-primary">
                        {currentBusinessType.icon}
                      </span>
                      <select 
                        name="type"
                        value={formData.type}
                        onChange={handleChange}
                        className="w-full h-14 pl-12 pr-10 bg-surface-container-low border border-outline rounded-xl focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg appearance-none cursor-pointer"
                        disabled={isSubmitting}
                      >
                        {businessTypesList.map(item => (
                          <option key={item.label} value={item.label}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <span className="material-symbols-outlined absolute right-4 top-4 text-on-surface-variant pointer-events-none">
                        arrow_drop_down
                      </span>
                    </div>
                  </div>

                  {/* Owner Name */}
                  <div className="input-group flex flex-col relative">
                    <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">Owner Name</label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-4 text-on-surface-variant">person</span>
                      <input 
                        name="ownerName"
                        required
                        value={formData.ownerName}
                        onChange={handleChange}
                        className={`w-full h-14 pl-12 pr-4 bg-surface-container-low border rounded-xl focus:ring-1 outline-none transition-all text-on-surface font-body-lg text-body-lg ${
                          inlineErrors.ownerName 
                            ? 'border-error focus:border-error focus:ring-error' 
                            : 'border-outline focus:border-primary focus:ring-primary'
                        }`}
                        placeholder="Full Legal Name" 
                        type="text"
                        disabled={isSubmitting}
                      />
                    </div>
                    {inlineErrors.ownerName && (
                      <span className="text-xs text-error mt-1.5 flex items-center gap-1 font-medium animate-fade-in">
                        <span className="material-symbols-outlined text-[14px]">error</span>
                        {inlineErrors.ownerName}
                      </span>
                    )}
                  </div>
                </div>
              </motion.section>
            )}

            {step === 2 && (
              <motion.section 
                key="step2"
                className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/20 space-y-6"
                initial={{ opacity: 0, x: -15 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 15 }}
                transition={{ duration: 0.2 }}
              >
                <div className="border-b border-outline-variant/20 pb-3 flex items-center justify-between">
                  <h3 className="font-title-lg text-title-lg text-primary font-bold">Contact Information</h3>
                  <span className="text-xs text-on-surface-variant bg-surface-container px-3 py-1 rounded-full font-medium">Step 2 of 3</span>
                </div>
                
                <div className="space-y-5">
                  {/* Business Email */}
                  <div className="input-group flex flex-col relative">
                    <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">Business Email (Required)</label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-4 text-on-surface-variant">mail</span>
                      <input 
                        name="email"
                        required
                        value={formData.email}
                        onChange={handleChange}
                        className={`w-full h-14 pl-12 pr-4 bg-surface-container-low border rounded-xl focus:ring-1 outline-none transition-all text-on-surface font-body-lg text-body-lg ${
                          inlineErrors.email 
                            ? 'border-error focus:border-error focus:ring-error' 
                            : 'border-outline focus:border-primary focus:ring-primary'
                        }`}
                        placeholder="contact@business.com" 
                        type="email"
                        disabled={isSubmitting}
                      />
                    </div>
                    <span className="text-xs text-on-surface-variant/70 mt-1">We'll send your welcome email here.</span>
                    {inlineErrors.email && (
                      <span className="text-xs text-error mt-1.5 flex items-center gap-1 font-medium animate-fade-in">
                        <span className="material-symbols-outlined text-[14px]">error</span>
                        {inlineErrors.email}
                      </span>
                    )}
                  </div>

                  {/* International Phone Input */}
                  <PhoneInput
                    label="Business Mobile Number (Required)"
                    value={formData.mobileNumber}
                    countryCode={formData.countryCode}
                    countryName={formData.countryName}
                    disabled={isSubmitting}
                    error={inlineErrors.mobile}
                    onChange={handlePhoneInputChange}
                  />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* City (Optional) */}
                    <div className="input-group flex flex-col relative">
                      <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">City (Optional)</label>
                      <div className="relative">
                        <span className="material-symbols-outlined absolute left-4 top-4 text-on-surface-variant">location_city</span>
                        <input 
                          name="city"
                          value={formData.city}
                          onChange={handleChange}
                          className="w-full h-14 pl-12 pr-4 bg-surface-container-low border border-outline rounded-xl focus:border-primary focus:ring-1 focus:ring-primary outline-none text-on-surface font-body-lg text-body-lg" 
                          placeholder="e.g. Hyderabad" 
                          type="text"
                          disabled={isSubmitting}
                        />
                      </div>
                    </div>

                    {/* ZIP / Postal Code (Optional) */}
                    <div className="input-group flex flex-col relative">
                      <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">ZIP / Postal Code (Optional)</label>
                      <div className="relative">
                        <span className="material-symbols-outlined absolute left-4 top-4 text-on-surface-variant">pin_drop</span>
                        <input 
                          name="postalCode"
                          value={formData.postalCode}
                          onChange={handleChange}
                          className="w-full h-14 pl-12 pr-4 bg-surface-container-low border border-outline rounded-xl focus:border-primary focus:ring-1 focus:ring-primary outline-none text-on-surface font-body-lg text-body-lg" 
                          placeholder="e.g. 500001" 
                          type="text"
                          disabled={isSubmitting}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </motion.section>
            )}

            {step === 3 && (
              <motion.section 
                key="step3"
                className="bg-surface-container-lowest p-6 md:p-8 rounded-3xl shadow-sm border border-outline-variant/20 space-y-6"
                initial={{ opacity: 0, x: -15 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 15 }}
                transition={{ duration: 0.2 }}
              >
                <div className="border-b border-outline-variant/20 pb-3 flex items-center justify-between">
                  <h3 className="font-title-lg text-title-lg text-primary font-bold">Security</h3>
                  <span className="text-xs text-on-surface-variant bg-surface-container px-3 py-1 rounded-full font-medium">Step 3 of 3</span>
                </div>
                
                <div className="space-y-5">
                  {/* Default Payment Type */}
                  <div className="input-group flex flex-col relative">
                    <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">Default Payment Type</label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-4 text-primary">
                        {currentPaymentType.icon}
                      </span>
                      <select 
                        name="defaultPaymentType"
                        value={formData.defaultPaymentType}
                        onChange={handleChange}
                        className="w-full h-14 pl-12 pr-10 bg-surface-container-low border border-outline rounded-xl focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all text-on-surface font-body-lg text-body-lg appearance-none cursor-pointer"
                        disabled={isSubmitting}
                      >
                        {paymentTypesList.map(item => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <span className="material-symbols-outlined absolute right-4 top-4 text-on-surface-variant pointer-events-none">
                        arrow_drop_down
                      </span>
                    </div>
                    {getSmartHelperText() && (
                      <span className="text-xs text-primary/80 mt-1.5 flex items-center gap-1 font-medium animate-fade-in">
                        <span className="material-symbols-outlined text-[14px]">info</span>
                        {getSmartHelperText()}
                      </span>
                    )}
                  </div>

                  {/* Password */}
                  <div className="input-group flex flex-col relative">
                    <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">Password (6 Digits)</label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-4 text-on-surface-variant">lock</span>
                      <input 
                        name="pin"
                        required
                        value={formData.pin}
                        onChange={handlePinChange}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="new-password"
                        maxLength={6}
                        className={`w-full h-14 pl-12 pr-12 bg-surface-container-low border rounded-xl focus:ring-1 outline-none text-on-surface tracking-widest font-mono text-body-lg ${
                          inlineErrors.pin 
                            ? 'border-error focus:border-error focus:ring-error' 
                            : 'border-outline focus:border-primary focus:ring-primary'
                        }`}
                        placeholder="6-digit PIN" 
                        type={showPassword ? "text" : "password"}
                        disabled={isSubmitting}
                      />
                      <button 
                        type="button"
                        className="absolute right-3.5 top-3.5 w-7 h-7 flex items-center justify-center text-on-surface-variant hover:bg-surface-container rounded-full transition-colors cursor-pointer select-none"
                        onClick={() => setShowPassword(!showPassword)}
                        disabled={isSubmitting}
                      >
                        <span className="material-symbols-outlined text-[20px]">{showPassword ? "visibility_off" : "visibility"}</span>
                      </button>
                    </div>
                    <span className="text-xs text-on-surface-variant/70 mt-1">Password must be exactly 6 numeric digits.</span>
                    <div className="flex gap-2.5 mt-2 justify-center">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <motion.div 
                          key={i} 
                          className={`w-3.5 h-3.5 rounded-full border transition-all duration-200 ${
                            i < formData.pin.length 
                              ? 'bg-primary border-primary scale-110 shadow-sm' 
                              : 'bg-surface-container border-outline/30'
                          }`}
                          animate={i < formData.pin.length ? { scale: [1, 1.2, 1.1] } : { scale: 1 }}
                          transition={{ duration: 0.15 }}
                        />
                      ))}
                    </div>
                    {inlineErrors.pin && (
                      <span className="text-xs text-error mt-1.5 flex items-center gap-1 font-medium animate-fade-in">
                        <span className="material-symbols-outlined text-[14px]">error</span>
                        {inlineErrors.pin}
                      </span>
                    )}
                  </div>

                  {/* Confirm Password */}
                  <div className="input-group flex flex-col relative">
                    <label className="block font-label-lg text-label-lg text-on-surface-variant mb-1.5 font-medium">Confirm Password (6 Digits)</label>
                    <div className="relative">
                      <span className="material-symbols-outlined absolute left-4 top-4 text-on-surface-variant">enhanced_encryption</span>
                      <input 
                        ref={confirmPinRef}
                        name="confirmPin"
                        required
                        value={formData.confirmPin}
                        onChange={handleConfirmPinChange}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="new-password"
                        maxLength={6}
                        className={`w-full h-14 pl-12 pr-12 bg-surface-container-low border rounded-xl focus:ring-1 outline-none text-on-surface tracking-widest font-mono text-body-lg ${
                          inlineErrors.confirmPin 
                            ? 'border-error focus:border-error focus:ring-error' 
                            : 'border-outline focus:border-primary focus:ring-primary'
                        }`}
                        placeholder="Re-enter 6-digit PIN" 
                        type={showConfirmPassword ? "text" : "password"}
                        disabled={isSubmitting}
                      />
                      <button 
                        type="button"
                        className="absolute right-3.5 top-3.5 w-7 h-7 flex items-center justify-center text-on-surface-variant hover:bg-surface-container rounded-full transition-colors cursor-pointer select-none"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        disabled={isSubmitting}
                      >
                        <span className="material-symbols-outlined text-[20px]">{showConfirmPassword ? "visibility_off" : "visibility"}</span>
                      </button>
                    </div>
                    <span className="text-xs text-on-surface-variant/70 mt-1">Re-enter your 6-digit password.</span>
                    <div className="flex gap-2.5 mt-2 justify-center">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <motion.div 
                          key={i} 
                          className={`w-3.5 h-3.5 rounded-full border transition-all duration-200 ${
                            i < formData.confirmPin.length 
                              ? 'bg-primary border-primary scale-110 shadow-sm' 
                              : 'bg-surface-container border-outline/30'
                          }`}
                          animate={i < formData.confirmPin.length ? { scale: [1, 1.2, 1.1] } : { scale: 1 }}
                          transition={{ duration: 0.15 }}
                        />
                      ))}
                    </div>
                    {inlineErrors.confirmPin && (
                      <span className="text-xs text-error mt-1.5 flex items-center gap-1 font-medium animate-fade-in">
                        <span className="material-symbols-outlined text-[14px]">error</span>
                        {inlineErrors.confirmPin}
                      </span>
                    )}
                  </div>
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* Wizard Actions Section */}
          <div className="pt-lg pb-xl flex flex-col gap-4">
            <div className="flex gap-4">
              {step > 1 && (
                <button
                  type="button"
                  onClick={handlePrevStep}
                  className="flex-1 h-14 border border-outline bg-surface text-on-surface font-title-lg text-title-lg rounded-full hover:bg-surface-container transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                  disabled={isSubmitting}
                >
                  <span className="material-symbols-outlined">arrow_back</span>
                  <span>Back</span>
                </button>
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="flex-grow h-14 bg-primary text-on-primary font-title-lg text-title-lg rounded-full shadow-lg hover:opacity-95 transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <span className="material-symbols-outlined animate-spin text-[22px]">progress_activity</span>
                      <span>Validating...</span>
                    </>
                  ) : (
                    <>
                      <span>Next</span>
                      <span className="material-symbols-outlined">arrow_forward</span>
                    </>
                  )}
                </button>
              ) : (
                <button 
                  className="flex-grow h-14 bg-primary text-on-primary font-title-lg text-title-lg rounded-full shadow-lg hover:bg-primary-container hover:text-on-primary-container transition-all active:scale-95 flex items-center justify-center gap-sm cursor-pointer" 
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <span className="material-symbols-outlined animate-spin text-[22px]">progress_activity</span>
                      <span>Creating Business...</span>
                    </>
                  ) : (
                    <>
                      <span>Create Business</span>
                      <span className="material-symbols-outlined">verified</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <p className="text-center font-label-sm text-label-sm text-on-surface-variant mt-2">
              By clicking "Create Business", you agree to our{' '}
              <a className="text-primary underline hover:text-primary/85" href="#terms">Terms of Service</a> and{' '}
              <a className="text-primary underline hover:text-primary/85" href="#privacy">Privacy Policy</a>.
            </p>
          </div>
        </form>
      </main>

      {/* Footer Decoration */}
      <footer className="h-24 bg-surface-container border-t border-outline-variant/10 flex items-center justify-center">
        <div className="flex items-center gap-sm opacity-40">
          <span className="material-symbols-outlined text-on-surface-variant">verified_user</span>
          <span className="font-label-sm text-label-sm uppercase tracking-widest text-on-surface-variant">Secure Registration Portal</span>
        </div>
      </footer>
    </motion.div>
  );
}
