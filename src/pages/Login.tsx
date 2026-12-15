import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  businessService,
  workerService,
  setActiveAuthSession,
  establishServerSession,
  getAuthenticatedHeaders,
  supabase,
  isSupabaseConfigured,
  hashPin,
} from '../services/supabase';
import { PasswordResetService } from '../services/passwordReset';
import { isSuperAdminEmail } from '../services/superAdminAuthUtils';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { BiometricAuthService, EnrolledDeviceProfile } from '../services/biometricAuthService';

interface LoginProps {
  onNavigate: (route: string) => void;
  onLoginSuccess: () => void;
}

export default function Login({ onNavigate, onLoginSuccess }: LoginProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (location.state?.error) {
      setError(location.state.error);
    }
  }, [location.state]);

  // States for forcing temporary PIN changes on first login
  const [pendingWorker, setPendingWorker] = useState<any | null>(null);
  const [pendingOwner, setPendingOwner] = useState<any | null>(null);
  const [pendingSuperAdmin, setPendingSuperAdmin] = useState<any | null>(null);
  const [pendingBusiness, setPendingBusiness] = useState<any | null>(null);
  const [newPin, setNewPin] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [confirmPin, setConfirmPin] = useState('');
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [pinError, setPinError] = useState('');
  const [isUpdatingPin, setIsUpdatingPin] = useState(false);

  // States for complete profile gate (Milestone 2.1 Complete Profile Requirement)
  const [profileWorker, setProfileWorker] = useState<any | null>(null);
  const [dob, setDob] = useState('');
  const [address1, setAddress1] = useState('');
  const [address2, setAddress2] = useState('');
  const [cityVal, setCityVal] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [postalCodeVal, setPostalCodeVal] = useState('');
  const [designation, setDesignation] = useState('Technician');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [profileError, setProfileError] = useState('');
  const [isSubmittingProfile, setIsSubmittingProfile] = useState(false);

  // States for Unified Forgot PIN Workflow
  const [forgotMode, setForgotMode] = useState<boolean>(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccessMessage, setForgotSuccessMessage] = useState('');
  const [isSubmittingForgot, setIsSubmittingForgot] = useState(false);

  // Biometric Authentication (WebAuthn FaceID / Fingerprint) States
  const [isBiometricSupported, setIsBiometricSupported] = useState(false);
  const [isBiometricAvailable, setIsBiometricAvailable] = useState(false);
  const [enrolledBiometric, setEnrolledBiometric] = useState<EnrolledDeviceProfile | null>(null);
  const [isAuthenticatingBiometric, setIsAuthenticatingBiometric] = useState(false);
  const [biometricFeedback, setBiometricFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [showBiometricEnrollPrompt, setShowBiometricEnrollPrompt] = useState(false);
  const [pendingBiometricWorker, setPendingBiometricWorker] = useState<any | null>(null);
  const [isEnrollingBiometric, setIsEnrollingBiometric] = useState(false);

  // Detect biometric capabilities on mount
  useEffect(() => {
    let isMounted = true;
    const detectBiometrics = async () => {
      const supported = BiometricAuthService.isSupported();
      if (!isMounted) return;
      setIsBiometricSupported(supported);

      if (supported) {
        const available = await BiometricAuthService.isPlatformAuthenticatorAvailable();
        if (!isMounted) return;
        setIsBiometricAvailable(available);

        const enrolled = BiometricAuthService.getEnrolledDevice();
        setEnrolledBiometric(enrolled);
      }
    };
    detectBiometrics();
    return () => {
      isMounted = false;
    };
  }, []);

  // Biometric 1-Tap Login Handler
  const handleBiometricLogin = async () => {
    setError('');
    setBiometricFeedback(null);
    setIsAuthenticatingBiometric(true);

    try {
      const result = await BiometricAuthService.authenticateWithBiometrics(enrolledBiometric?.workerId);

      if (!result.success || !result.worker) {
        setIsAuthenticatingBiometric(false);
        if (result.error && !result.error.toLowerCase().includes('cancelled')) {
          setError(result.error);
        }
        return;
      }

      const worker = result.worker;
      const sessionUser = {
        id: worker.id,
        name: worker.fullName,
        email: worker.emailAddress,
        mobile: worker.mobileNumber,
        paymentType: worker.paymentType,
        salaryAmount: worker.salaryAmount,
        joiningDate: worker.joiningDate,
        avatarUrl: worker.avatarUrl || worker.profilePhoto,
        businessName: worker.businessName || 'Your Workspace',
        profileCompleted: worker.profileCompleted ?? true,
      };

      await establishServerSession(
        {
          user: sessionUser,
          role: 'worker',
          businessCode: result.businessCode || worker.businessCode,
        },
        result.token
      );

      setBiometricFeedback({
        message: `Welcome back, ${worker.fullName}! Verified with ${BiometricAuthService.getDeviceSensorName()}.`,
        type: 'success',
      });

      setTimeout(() => {
        setIsAuthenticatingBiometric(false);
        onLoginSuccess();
      }, 400);

    } catch (err: any) {
      setIsAuthenticatingBiometric(false);
      setError(err?.message || 'Biometric authentication failed. Please enter your PIN.');
    }
  };

  // Helper: Complete employee login and optionally offer biometric enrollment
  const completeWorkerLogin = async (worker: any, biz: any, serverToken?: string) => {
    const sessionUser = {
      id: worker.id,
      workerId: worker.id,
      employeeCode: worker.employeeCode,
      name: worker.fullName,
      email: worker.emailAddress,
      mobile: worker.mobileNumber,
      paymentType: worker.paymentType,
      salaryAmount: worker.salaryAmount,
      joiningDate: worker.joiningDate,
      avatarUrl: worker.avatarUrl || worker.profilePhoto,
      businessName: biz?.name || worker.businessCode || 'Your Workspace',
      businessCode: worker.businessCode,
      profileCompleted: worker.profileCompleted ?? true,
      pinStatus: worker.pinStatus || 'Permanent',
      mustChangePassword: Boolean(worker.mustChangePassword),
      requiresPinReset: Boolean(worker.mustChangePassword),
    };

    if (serverToken) {
      setActiveAuthSession(
        {
          user: sessionUser,
          role: 'worker',
          businessCode: worker.businessCode,
        },
        serverToken
      );
    } else {
      await establishServerSession({
        user: sessionUser,
        role: 'worker',
        businessCode: worker.businessCode,
      });
    }

    // Check if biometric enrollment can be offered on this device
    const shouldOfferBiometrics =
      isBiometricAvailable &&
      (!enrolledBiometric || enrolledBiometric.workerId !== worker.id) &&
      !localStorage.getItem(`bw_biometric_dismissed_${worker.id}`);

    if (shouldOfferBiometrics) {
      setPendingBiometricWorker({ ...worker, businessName: biz?.name });
      setShowBiometricEnrollPrompt(true);
      setIsAuthenticating(false);
      return;
    }

    setTimeout(() => {
      setIsAuthenticating(false);
      onLoginSuccess();
    }, 200);
  };

  // Enroll biometrics handler from post-login prompt
  const handleEnrollBiometrics = async () => {
    if (!pendingBiometricWorker) return;
    setIsEnrollingBiometric(true);
    try {
      const res = await BiometricAuthService.registerBiometric({
        id: pendingBiometricWorker.id,
        fullName: pendingBiometricWorker.fullName,
        emailAddress: pendingBiometricWorker.emailAddress,
        mobileNumber: pendingBiometricWorker.mobileNumber,
        businessCode: pendingBiometricWorker.businessCode,
      });

      if (res.success) {
        setEnrolledBiometric(BiometricAuthService.getEnrolledDevice());
        setBiometricFeedback({
          message: `${BiometricAuthService.getDeviceSensorName()} enabled! You can now log in with 1 tap.`,
          type: 'success',
        });
        setTimeout(() => {
          setIsEnrollingBiometric(false);
          setShowBiometricEnrollPrompt(false);
          onLoginSuccess();
        }, 600);
      } else {
        setIsEnrollingBiometric(false);
        // If cancelled or failed, continue to dashboard smoothly
        setShowBiometricEnrollPrompt(false);
        onLoginSuccess();
      }
    } catch {
      setIsEnrollingBiometric(false);
      setShowBiometricEnrollPrompt(false);
      onLoginSuccess();
    }
  };

  // Skip biometric prompt
  const handleSkipBiometricEnroll = () => {
    if (pendingBiometricWorker) {
      localStorage.setItem(`bw_biometric_dismissed_${pendingBiometricWorker.id}`, 'true');
    }
    setShowBiometricEnrollPrompt(false);
    onLoginSuccess();
  };

  // Handle Sign In Submission
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const targetCred = email.trim();
    if (!targetCred || !pin) {
      setError('Please fill in both Email/Mobile and Password.');
      return;
    }

    if (pin.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsAuthenticating(true);

    try {
      // 0. Super Administrator Account Login (checks authorized whitelist)
      if (isSuperAdminEmail(targetCred)) {
        try {
          const res = await fetch('/api/auth/master-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: targetCred, password: pin })
          });
          const data = await res.json();
          if (res.ok && data.success && data.user) {
            if (data.token) {
              setActiveAuthSession(
                {
                  user: data.user,
                  role: 'SUPER_ADMIN',
                  businessCode: 'SYSTEM',
                },
                data.token
              );
            }

            if (data.user.mustChangePassword || data.user.requiresPinReset) {
              setIsAuthenticating(false);
              onLoginSuccess();
              return;
            }

            setActiveAuthSession(
              {
                user: data.user,
                role: 'SUPER_ADMIN',
                businessCode: 'SYSTEM'
              },
              data.token
            );

            setTimeout(() => {
              setIsAuthenticating(false);
              onLoginSuccess();
            }, 600);
            return;
          } else {
            const errorMsg =
              data.code === 'PIN_EXPIRED'
                ? data.error || 'Your temporary PIN has expired. Please request a new temporary PIN.'
                : data.code === 'INVALID_TEMPORARY_PIN'
                  ? data.error || 'Invalid temporary PIN. Please check the latest 6-digit PIN sent to your email or request a new one.'
                  : data.error || (res.status === 401 ? 'Invalid password. Please check your credentials.' : 'Authentication failed.');
            throw new Error(errorMsg);
          }
        } catch (apiErr: any) {
          if (apiErr.message && !apiErr.message.includes('fetch') && !apiErr.message.includes('NetworkError') && !apiErr.message.includes('Failed to fetch')) {
            throw apiErr;
          }

          if (isSupabaseConfigured && supabase) {
            const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
              email: targetCred,
              password: pin
            });
            if (!authErr && authData?.user) {
              if (!isSuperAdminEmail(authData.user.email)) {
                throw new Error('Access denied: Your account is authenticated but does not possess Super Administrator privileges.');
              }
              const masterUser = {
                id: authData.user.id,
                email: targetCred,
                name: authData.user.user_metadata?.fullName || 'Super Administrator',
                fullName: authData.user.user_metadata?.fullName || 'Super Administrator',
                role: 'SUPER_ADMIN' as const,
                businessCode: 'SYSTEM',
                mustChangePassword: !!authData.user.user_metadata?.must_change_password
              };
              setActiveAuthSession(
                {
                  user: masterUser,
                  role: 'SUPER_ADMIN',
                  businessCode: 'SYSTEM'
                },
                authData.session?.access_token
              );
              if (masterUser.mustChangePassword) {
                setPendingSuperAdmin(masterUser);
                setPendingBusiness({ name: 'System Platform', code: 'SYSTEM' });
                setIsAuthenticating(false);
                return;
              }
              setTimeout(() => {
                setIsAuthenticating(false);
                onLoginSuccess();
              }, 600);
              return;
            }
          }
          throw new Error(apiErr.message || 'Invalid email or password.');
        }
      }

      if (isSupabaseConfigured && supabase) {
        let loginEmail = targetCred;
        let userRole: 'admin' | 'worker' = 'admin';
        let userBusinessCode = '';
        
        // Find business or worker
        const business = await businessService.findOwnerByCredentials(targetCred, pin, false);
        
        if (business) {
          if (business.status && business.status !== 'Approved') {
            throw new Error(`Only approved businesses may login. Status is ${business.status}.`);
          }
          loginEmail = business.ownerEmail;
          userRole = 'admin';
          userBusinessCode = business.code;

          const isTempPinActive = business.mustChangePassword || business.pinStatus === 'Temporary' || !!business.temporaryPin;
          
          if (isTempPinActive) {
            const tempCreatedAt = business.temporaryPinCreatedAt;
            if (tempCreatedAt) {
              const elapsed = Date.now() - new Date(tempCreatedAt).getTime();
              if (elapsed > 30 * 60 * 1000) {
                throw new Error('Temporary PIN expired. Please request a new password reset.');
              }
            }

            const hashedEntered = hashPin(pin);
            const tempMatches = (business.temporaryPin && business.temporaryPin === pin) ||
                                (business.temporaryPin && hashPin(business.temporaryPin) === hashedEntered) ||
                                (business.pin === hashedEntered) ||
                                (business.pin === pin);

            if (tempMatches) {
              const sessionUser = {
                id: 'admin-id',
                name: business.ownerName,
                email: business.ownerEmail,
                businessName: business.name,
                businessLocation: `${business.city}, ${business.state}`,
                requiresPinReset: true,
                mustChangePassword: true,
                pinStatus: 'Temporary',
                temporaryPinCreatedAt: tempCreatedAt || new Date().toISOString()
              };
              await establishServerSession({
                user: sessionUser,
                role: 'admin',
                businessCode: business.code
              });
              setIsAuthenticating(false);
              onLoginSuccess();
              return;
            } else {
              throw new Error('Invalid login credentials');
            }
          }
        } else {
          // Authoritative server-side employee authentication:
          // Strictly verifies salted scrypt hash / legacy hash / Supabase Auth password on server
          // and binds session JWT strictly to the worker's verified businessCode (never SYSTEM).
          const empRes = await fetch('/api/auth/employee-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: targetCred, pin }),
          });
          const empData = await empRes.json().catch(() => ({}));

          if (empRes.ok && empData.success && empData.worker && empData.token) {
            const w = empData.worker;
            const biz = empData.business || (await businessService.getByCode(w.businessCode));
            if (empData.mustChangePassword || w.mustChangePassword || w.pinStatus === 'Temporary') {
              const sessionUser = {
                ...(empData.user || {}),
                id: w.id,
                workerId: w.id,
                employeeCode: w.employeeCode,
                name: w.fullName,
                email: w.emailAddress,
                mobile: w.mobileNumber,
                paymentType: w.paymentType,
                salaryAmount: w.salaryAmount,
                joiningDate: w.joiningDate,
                avatarUrl: w.avatarUrl,
                businessName: biz?.name || w.businessCode,
                businessCode: w.businessCode,
                profileCompleted: false,
                requiresPinReset: true,
                mustChangePassword: true,
                pinStatus: 'Temporary',
              };
              setActiveAuthSession(
                {
                  user: sessionUser,
                  role: 'worker',
                  businessCode: w.businessCode,
                },
                empData.token
              );
              setIsAuthenticating(false);
              onLoginSuccess();
              return;
            }

            await completeWorkerLogin(w, biz, empData.token);
            return;
          }

          if (empRes.status === 401 || empRes.status === 403) {
            throw new Error(empData.error || 'Invalid login credentials.');
          }
          // Fall through to Supabase Auth check if employee not found
          {
            if (isSupabaseConfigured && supabase && targetCred.includes('@')) {
              try {
                const { data: authData, error: authErr } = await supabase.auth.signInWithPassword({
                  email: targetCred,
                  password: pin,
                });
                if (!authErr && authData?.user) {
                  if (isSuperAdminEmail(authData.user.email)) {
                    const masterUser = {
                      id: authData.user.id,
                      email: authData.user.email,
                      name: authData.user.user_metadata?.fullName || 'Super Administrator',
                      fullName: authData.user.user_metadata?.fullName || 'Super Administrator',
                      role: 'SUPER_ADMIN' as const,
                      businessCode: 'SYSTEM',
                      mustChangePassword: !!authData.user.user_metadata?.must_change_password,
                    };
                    setActiveAuthSession(
                      {
                        user: masterUser,
                        role: 'SUPER_ADMIN',
                        businessCode: 'SYSTEM',
                      },
                      authData.session?.access_token
                    );
                    setTimeout(() => {
                      setIsAuthenticating(false);
                      onLoginSuccess();
                    }, 600);
                    return;
                  }
                  throw new Error('Access denied: Your account is authenticated in Supabase but is not authorized as a Super Administrator or assigned to an active workspace.');
                }
              } catch (authEx: any) {
                if (authEx.message?.startsWith('Access denied:')) {
                  throw authEx;
                }
              }
            }
            throw new Error('No account found with this email/mobile and password combination.');
          }
        }

        // Permanent PIN flow: Verify PIN against DB first or Supabase Auth
        const hashedEntered = hashPin(pin);
        let pinValid = false;
        
        if (userRole === 'admin') {
          pinValid = !!(business && (business.pin === hashedEntered || business.pin === pin));
        } else {
          const w = await workerService.findWorkerByCredentials(loginEmail, pin, true);
          pinValid = !!w;
        }

        let authSuccess = false;
        let authUserId = 'user-' + Date.now();
        let supabaseAccessToken: string | undefined;

        try {
          const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
            email: loginEmail,
            password: pin
          });
          if (!authError && authData?.user) {
            authSuccess = true;
            authUserId = authData.user.id;
            supabaseAccessToken = authData.session?.access_token;
          }
        } catch (err) {
          console.warn('[Login] Supabase Auth signInWithPassword fallback check:', err);
        }

        if (!authSuccess && !pinValid) {
          throw new Error('Invalid login credentials.');
        }

        if (userRole === 'admin') {
          const biz = business || await businessService.getByCode(userBusinessCode);
          if (biz) {
            const sessionUser = {
              id: authUserId,
              name: biz.ownerName,
              email: biz.ownerEmail,
              businessName: biz.name,
              businessLocation: `${biz.city}, ${biz.state}`
            };
            await establishServerSession(
              {
                user: sessionUser,
                role: 'admin',
                businessCode: biz.code
              },
              supabaseAccessToken
            );
          }
        } else {
          const worker = await workerService.findWorkerByCredentials(loginEmail, pin, false);
          if (worker) {
            const biz = await businessService.getByCode(worker.businessCode);
            const sessionUser = {
              id: worker.id,
              name: worker.fullName,
              email: worker.emailAddress,
              mobile: worker.mobileNumber,
              paymentType: worker.paymentType,
              salaryAmount: worker.salaryAmount,
              joiningDate: worker.joiningDate,
              avatarUrl: worker.avatarUrl || worker.profilePhoto,
              businessName: biz?.name || 'Your Workspace',
              profileCompleted: worker.profileCompleted
            };
            await establishServerSession(
              {
                user: sessionUser,
                role: 'worker',
                businessCode: worker.businessCode
              },
              supabaseAccessToken
            );
          }
        }

        setTimeout(() => {
          setIsAuthenticating(false);
          onLoginSuccess();
        }, 1200);
        return;
      }

      // 1. Authoritative server-side Business Owner login check
      try {
        const ownerRes = await fetch('/api/auth/owner-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: targetCred, pin }),
        });
        const ownerData = await ownerRes.json().catch(() => ({}));
        if (ownerRes.ok && ownerData.success && ownerData.business && ownerData.token) {
          const biz = ownerData.business;
          const sessionUser = {
            id: ownerData.user?.id || biz.id,
            name: biz.ownerName,
            email: biz.ownerEmail,
            businessName: biz.name,
            businessCode: biz.code,
            businessLocation: `${biz.city || ''}`,
            requiresPinReset: Boolean(ownerData.mustChangePassword),
            mustChangePassword: Boolean(ownerData.mustChangePassword),
            pinStatus: ownerData.mustChangePassword ? 'Temporary' : 'Permanent',
          };
          setActiveAuthSession(
            {
              user: sessionUser,
              role: 'admin',
              businessCode: biz.code,
            },
            ownerData.token
          );
          setTimeout(() => {
            setIsAuthenticating(false);
            onLoginSuccess();
          }, 400);
          return;
        }
      } catch {
        // fallback to local check below
      }

      // 1b. Local Business Owner fallback (for pre-existing local browser workspaces)
      const business = await businessService.findOwnerByCredentials(targetCred, pin);
      if (business) {
        if (business.status && business.status !== 'Approved') {
          throw new Error(`Only approved businesses may login. Status is ${business.status}.`);
        }

        if (business.mustChangePassword || (business.temporaryPin && business.temporaryPin === pin) || business.pinStatus === 'Temporary') {
          const tempCreatedAt = business.temporaryPinCreatedAt;
          if (tempCreatedAt) {
            const elapsed = Date.now() - new Date(tempCreatedAt).getTime();
            if (elapsed > 30 * 60 * 1000) {
              throw new Error('Temporary PIN expired. Please request a new password reset.');
            }
          }

          const sessionUser = {
            id: business.id || 'admin-id',
            name: business.ownerName,
            email: business.ownerEmail,
            businessName: business.name,
            businessLocation: `${business.city}, ${business.state}`,
            requiresPinReset: true,
            mustChangePassword: true,
            pinStatus: 'Temporary',
            temporaryPinCreatedAt: tempCreatedAt || new Date().toISOString()
          };
          await establishServerSession({
            user: sessionUser,
            role: 'admin',
            businessCode: business.code
          });
          setIsAuthenticating(false);
          onLoginSuccess();
          return;
        }

        const sessionUser = {
          id: business.id || 'admin-id',
          name: business.ownerName,
          email: business.ownerEmail,
          businessName: business.name,
          businessLocation: `${business.city}, ${business.state}`
        };
        await establishServerSession({
          user: sessionUser,
          role: 'admin',
          businessCode: business.code
        });

        setTimeout(() => {
          setIsAuthenticating(false);
          onLoginSuccess();
        }, 600);
        return;
      }

      // 2. Authoritative server-side Employee login (strictly verified on server; never bypasses PIN check)
      const empRes = await fetch('/api/auth/employee-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: targetCred, pin }),
      });
      const empData = await empRes.json().catch(() => ({}));
      if (empRes.ok && empData.success && empData.worker && empData.token) {
        const w = empData.worker;
        const biz = empData.business || (await businessService.getByCode(w.businessCode));
        if (empData.mustChangePassword || w.mustChangePassword || w.pinStatus === 'Temporary') {
          const sessionUser = {
            ...(empData.user || {}),
            id: w.id,
            workerId: w.id,
            employeeCode: w.employeeCode,
            name: w.fullName,
            email: w.emailAddress,
            mobile: w.mobileNumber,
            paymentType: w.paymentType,
            salaryAmount: w.salaryAmount,
            joiningDate: w.joiningDate,
            avatarUrl: w.avatarUrl,
            businessName: biz?.name || w.businessCode,
            businessCode: w.businessCode,
            profileCompleted: false,
            requiresPinReset: true,
            mustChangePassword: true,
            pinStatus: 'Temporary',
          };
          setActiveAuthSession(
            {
              user: sessionUser,
              role: 'worker',
              businessCode: w.businessCode,
            },
            empData.token
          );
          setIsAuthenticating(false);
          onLoginSuccess();
          return;
        }

        await completeWorkerLogin(w, biz, empData.token);
        return;
      }

      if (empRes.status === 401 || empRes.status === 403) {
        throw new Error(empData.error || 'Invalid email/mobile or password.');
      }

      // 3. If neither matched
      throw new Error('No account found with this email/mobile and password combination.');

    } catch (err: any) {
      setIsAuthenticating(false);
      setError(err?.message || 'Authentication failed. Please verify credentials.');
    }
  };

  // Handle first-login or temporary PIN update
  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');

    if (isUpdatingPin) return;

    if (!pendingWorker && !pendingOwner && !pendingSuperAdmin) {
      setPinError('No pending account found for password setup.');
      return;
    }

    if ((pendingWorker || pendingOwner) && !pendingBusiness) {
      setPinError('No workspace business associated with account.');
      return;
    }

    if (!newPin || newPin.length !== 6 || !/^\d{6}$/.test(newPin)) {
      setPinError('New password must contain exactly 6 numeric digits.');
      return;
    }

    if (!confirmPin || confirmPin.length !== 6 || !/^\d{6}$/.test(confirmPin)) {
      setPinError('Confirm password must contain exactly 6 numeric digits.');
      return;
    }

    if (newPin !== confirmPin) {
      setPinError('Passwords do not match. Please verify both 6-digit fields.');
      return;
    }

    setIsUpdatingPin(true);

    try {
      if (pendingSuperAdmin) {
        const targetEmail = (pendingSuperAdmin.email || 'business.wages@gmail.com').trim().toLowerCase();

        // 1. Call backend endpoint to update the master administrator's credential
        const res = await fetch('/api/auth/master-change-password', {
          method: 'POST',
          headers: getAuthenticatedHeaders({ Accept: 'application/json' }),
          body: JSON.stringify({ email: targetEmail, newPassword: newPin, currentPassword: pin })
        });
        const result = await res.json();
        if (!res.ok || !result.success) {
          throw new Error(result.error || 'Failed to update master administrator password.');
        }

        // 2. Synchronize Supabase Auth session if configured
        if (isSupabaseConfigured && supabase) {
          try {
            await supabase.auth.signInWithPassword({
              email: targetEmail,
              password: newPin
            });
          } catch {
            // Server has already updated the credential
          }
        }

        // 3. Clear all temporary PIN & reset flags only AFTER credential update succeeds
        const sessionUser = {
          ...pendingSuperAdmin,
          id: pendingSuperAdmin.id || 'master-super-admin',
          email: targetEmail,
          name: pendingSuperAdmin.name || 'Master Administrator',
          fullName: pendingSuperAdmin.fullName || 'Business & Wages Master Admin',
          role: 'SUPER_ADMIN' as const,
          businessCode: 'SYSTEM',
          businessName: 'System Platform',
          mustChangePassword: false,
          requiresPinReset: false,
          must_change_password: false,
          pinStatus: 'Permanent' as const,
          temporaryPin: undefined,
          temporaryPinCreatedAt: undefined
        };

        // 4. Establish a valid authenticated session
        setActiveAuthSession(
          {
            user: sessionUser,
            role: 'SUPER_ADMIN',
            businessCode: 'SYSTEM'
          },
          result.token
        );

        setIsUpdatingPin(false);
        setPendingSuperAdmin(null);
        setPendingBusiness(null);
        setNewPin('');
        setConfirmPin('');

        // 5. Notify auth provider & redirect to /super-admin/dashboard
        await onLoginSuccess();
        navigate('/super-admin/dashboard', { replace: true });
        return;
      }

      if (pendingOwner) {
        await businessService.updateOwnerPin(pendingOwner.code, newPin);

        const sessionUser = {
          id: 'admin-id',
          name: pendingOwner.ownerName,
          email: pendingOwner.ownerEmail,
          businessName: pendingOwner.name,
          businessLocation: `${pendingOwner.city}, ${pendingOwner.state}`
        };

        await establishServerSession({
          user: sessionUser,
          role: 'admin',
          businessCode: pendingOwner.code
        });

        setIsUpdatingPin(false);
        setPendingOwner(null);
        setPendingBusiness(null);
        onLoginSuccess();
        return;
      }

      if (pendingWorker) {
        // 1. Update PIN in Supabase / Local database (deletes temporary PIN and updates statuses to Active)
        await workerService.updateWorkerPin(pendingWorker.id, newPin);

        // 2. Fetch updated worker profile to check if profile is completed
        const updatedWorker = await workerService.getWorkerById(pendingWorker.id);

        if (updatedWorker && !updatedWorker.profileCompleted) {
          setIsUpdatingPin(false);
          setProfileWorker(updatedWorker);
          setPendingWorker(null);
          return;
        }

        // 3. Establish signed in session
        const sessionUser = {
          id: pendingWorker.id,
          name: updatedWorker?.fullName || pendingWorker.fullName,
          email: updatedWorker?.emailAddress || pendingWorker.emailAddress,
          mobile: updatedWorker?.mobileNumber || pendingWorker.mobileNumber,
          paymentType: updatedWorker?.paymentType || pendingWorker.paymentType,
          salaryAmount: updatedWorker?.salaryAmount || pendingWorker.salaryAmount,
          joiningDate: updatedWorker?.joiningDate || pendingWorker.joiningDate,
          avatarUrl: updatedWorker?.avatarUrl || pendingWorker.avatarUrl,
          businessName: pendingBusiness.name
        };

        await establishServerSession({
          user: sessionUser,
          role: 'worker',
          businessCode: pendingBusiness.code
        });

        setIsUpdatingPin(false);
        onLoginSuccess();
      }

    } catch (err: any) {
      console.error('[Login] Error saving PIN:', err);
      setIsUpdatingPin(false);
      setPinError(err?.message || 'Error saving PIN. Please try again.');
    }
  };

  // Handle complete profile submission (Milestone 2.1 Complete Profile Requirement)
  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError('');

    if (!profileWorker || !pendingBusiness) return;

    if (!dob) return setProfileError('Date of Birth is required.');
    if (!address1) return setProfileError('Address Line 1 is required.');
    if (!cityVal) return setProfileError('City is required.');
    if (!stateVal) return setProfileError('State is required.');
    if (!postalCodeVal) return setProfileError('Postal Code is required.');
    if (!designation) return setProfileError('Designation is required.');

    // Age validation - minimum 15 years old
    const birthDate = new Date(dob);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    if (age < 15) {
      return setProfileError('Employee must be at least 15 years of age.');
    }

    setIsSubmittingProfile(true);

    try {
      const fullAddress = address2 ? `${address1}, ${address2}` : address1;

      // Update worker profile details
      await workerService.updateWorkerProfile(profileWorker.id, {
        dob,
        address: fullAddress,
        city: cityVal,
        state: stateVal,
        postalCode: postalCodeVal,
        designation,
        profilePhoto: profilePhoto || undefined,
        profileCompleted: true,
        status: 'Active'
      });

      // 2. Establish signed in session
      const sessionUser = {
        id: profileWorker.id,
        name: profileWorker.fullName,
        email: profileWorker.emailAddress,
        mobile: profileWorker.mobileNumber,
        paymentType: profileWorker.paymentType,
        salaryAmount: profileWorker.salaryAmount,
        joiningDate: profileWorker.joiningDate,
        avatarUrl: profilePhoto || profileWorker.avatarUrl || profileWorker.profilePhoto,
        businessName: pendingBusiness.name
      };

      await establishServerSession({
        user: sessionUser,
        role: 'worker',
        businessCode: pendingBusiness.code
      });

      setIsSubmittingProfile(false);
      onLoginSuccess();

    } catch (err: any) {
      setIsSubmittingProfile(false);
      setProfileError(err?.message || 'Error completing profile. Please try again.');
    }
  };

  // Unified Forgot PIN submission
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccessMessage('');

    const targetEmail = forgotEmail.trim().toLowerCase();
    if (!targetEmail) {
      setForgotError('Please enter your registered email address.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(targetEmail)) {
      setForgotError('Please enter a valid email format.');
      return;
    }

    setIsSubmittingForgot(true);

    try {
      const res = await PasswordResetService.requestTemporaryPinReset(targetEmail);
      if (res.success && (res.emailSent || res.code === 'ACCOUNT_GENERIC')) {
        setForgotSuccessMessage(res.message);
      } else {
        setForgotError(res.message || 'Unable to send temporary PIN email. Please try again.');
      }
    } catch (err: any) {
      setForgotError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setIsSubmittingForgot(false);
    }
  };

  // Render temporary PIN update form immediately on first login or reset
  if ((pendingWorker || pendingOwner || pendingSuperAdmin) && (pendingBusiness || pendingSuperAdmin)) {
    return (
      <motion.div 
        className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center select-none p-4 pt-safe pb-safe overflow-y-auto"
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.3 }}
        id="first_login_pin_reset"
      >
        <main className="w-full max-w-md sm:max-w-lg px-4 py-6 sm:py-8 bg-surface-container-lowest p-6 sm:p-8 rounded-3xl border border-outline-variant/30 shadow-xl flex flex-col items-center my-auto">
          <header className="mb-6 flex flex-col items-center text-center">
            <div className="w-16 h-16 mb-4 rounded-2xl bg-secondary-container flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-on-secondary-container text-[40px]">
                lock_reset
              </span>
            </div>
            <h1 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">Create New Password</h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-2 text-sm">
              Temporary PIN active for <strong>{pendingWorker?.fullName || pendingOwner?.ownerName || pendingSuperAdmin?.fullName || 'Master Administrator'}</strong>. Please set your new Password.
            </p>
          </header>

          {pinError && (
            <div className="w-full mb-4 p-4 bg-error/10 border border-error/20 rounded-xl text-error text-body-md text-center font-bold" id="pin_error">
              {pinError}
            </div>
          )}

          <form className="w-full space-y-4" onSubmit={handleUpdatePin}>
            <div className="input-group">
              <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">Create New 6-Digit Password</label>
              <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                <span className="material-symbols-outlined text-outline mr-3">lock</span>
                <input 
                  className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none tracking-widest font-mono font-bold"
                  placeholder="6-digit Password" 
                  type={showNewPin ? 'text' : 'password'}
                  maxLength={6}
                  inputMode="numeric"
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                  id="new_pin_input_first"
                />
                <button 
                  type="button"
                  className="material-symbols-outlined text-outline-variant ml-2 hover:text-primary transition-colors cursor-pointer focus:outline-none"
                  onClick={() => setShowNewPin(!showNewPin)}
                >
                  {showNewPin ? 'visibility_off' : 'visibility'}
                </button>
              </div>
            </div>

            <div className="input-group">
              <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">Confirm New 6-Digit Password</label>
              <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                <span className="material-symbols-outlined text-outline mr-3">lock</span>
                <input 
                  className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none tracking-widest font-mono font-bold"
                  placeholder="Confirm 6-digit Password" 
                  type={showConfirmPin ? 'text' : 'password'}
                  maxLength={6}
                  inputMode="numeric"
                  required
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                  id="confirm_pin_input_first"
                />
                <button 
                  type="button"
                  className="material-symbols-outlined text-outline-variant ml-2 hover:text-primary transition-colors cursor-pointer focus:outline-none"
                  onClick={() => setShowConfirmPin(!showConfirmPin)}
                >
                  {showConfirmPin ? 'visibility_off' : 'visibility'}
                </button>
              </div>
            </div>

            <div className="pt-4 flex gap-3 w-full">
              <button 
                type="button"
                onClick={() => {
                  setPendingWorker(null);
                  setPendingOwner(null);
                  setPendingSuperAdmin(null);
                  setPendingBusiness(null);
                  setNewPin('');
                  setConfirmPin('');
                  setPinError('');
                }}
                disabled={isUpdatingPin}
                className="flex-grow bg-surface-container text-on-surface font-title-medium h-[56px] rounded-full hover:bg-surface-container-high transition-colors cursor-pointer font-bold disabled:opacity-50"
                id="cancel_pin_reset"
              >
                Cancel
              </button>
              <button 
                className="flex-grow bg-primary text-on-primary font-title-lg text-title-lg h-[56px] rounded-full shadow-md active:scale-[0.98] transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer hover:bg-primary-container font-bold disabled:opacity-75"
                type="submit"
                disabled={isUpdatingPin}
                id="submit_pin_reset"
              >
                {isUpdatingPin ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-lg">progress_activity</span>
                    <span>Saving & Logging in...</span>
                  </>
                ) : (
                  <span>Save & Login</span>
                )}
              </button>
            </div>
          </form>
        </main>
      </motion.div>
    );
  }

  // Complete Profile Forced Gate (Milestone 2.1)
  if (profileWorker && pendingBusiness) {
    return (
      <motion.div 
        className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center select-none p-4"
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.3 }}
        id="complete_profile_gate"
      >
        <main className="w-full max-w-lg px-4 py-8 bg-surface-container-lowest p-8 rounded-3xl border border-outline-variant/30 shadow-xl flex flex-col items-center">
          <header className="mb-6 flex flex-col items-center text-center">
            <div className="w-16 h-16 mb-4 rounded-2xl bg-primary/10 flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-primary text-[40px]">
                badge
              </span>
            </div>
            <h1 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">Complete Your Profile</h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-2 text-sm">
              First-time login requirement for <strong>{profileWorker.fullName}</strong> at <strong>{pendingBusiness.name}</strong>.
            </p>
          </header>

          {profileError && (
            <div className="w-full mb-4 p-4 bg-error/10 border border-error/20 rounded-xl text-error text-body-md text-center font-bold" id="profile_error">
              {profileError}
            </div>
          )}

          <form className="w-full space-y-4" onSubmit={handleCompleteProfile}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="input-group">
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1 font-bold text-xs uppercase tracking-wide">Date of Birth</label>
                <div className="relative border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                  <span className="material-symbols-outlined text-outline mr-3">calendar_month</span>
                  <input 
                    className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
                    type="date"
                    required
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    id="profile_dob"
                  />
                </div>
              </div>

              <div className="input-group">
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1 font-bold text-xs uppercase tracking-wide">Designation</label>
                <div className="relative border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                  <span className="material-symbols-outlined text-outline mr-3">work</span>
                  <select 
                    className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none cursor-pointer"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    id="profile_designation"
                  >
                    <option value="Manager">Manager</option>
                    <option value="Supervisor">Supervisor</option>
                    <option value="Technician">Technician</option>
                    <option value="Cashier">Cashier</option>
                    <option value="Clerk">Clerk</option>
                    <option value="Support">Support</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="input-group">
              <label className="block font-label-md text-label-md text-on-surface-variant mb-1 font-bold text-xs uppercase tracking-wide">Address Line 1</label>
              <div className="relative border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                <span className="material-symbols-outlined text-outline mr-3">home</span>
                <input 
                  className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
                  placeholder="Street address, P.O. box"
                  type="text"
                  required
                  value={address1}
                  onChange={(e) => setAddress1(e.target.value)}
                  id="profile_address1"
                />
              </div>
            </div>

            <div className="input-group">
              <label className="block font-label-md text-label-md text-on-surface-variant mb-1 font-bold text-xs uppercase tracking-wide">Address Line 2 (Optional)</label>
              <div className="relative border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                <span className="material-symbols-outlined text-outline mr-3">apartment</span>
                <input 
                  className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
                  placeholder="Apartment, suite, unit, building (optional)"
                  type="text"
                  value={address2}
                  onChange={(e) => setAddress2(e.target.value)}
                  id="profile_address2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="input-group">
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1 font-bold text-xs uppercase tracking-wide">City</label>
                <div className="relative border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                  <input 
                    className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
                    placeholder="City"
                    type="text"
                    required
                    value={cityVal}
                    onChange={(e) => setCityVal(e.target.value)}
                    id="profile_city"
                  />
                </div>
              </div>

              <div className="input-group">
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1 font-bold text-xs uppercase tracking-wide">State</label>
                <div className="relative border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                  <input 
                    className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
                    placeholder="State"
                    type="text"
                    required
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                    id="profile_state"
                  />
                </div>
              </div>

              <div className="input-group">
                <label className="block font-label-md text-label-md text-on-surface-variant mb-1 font-bold text-xs uppercase tracking-wide">Postal Code</label>
                <div className="relative border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                  <input 
                    className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
                    placeholder="Zip/Postal Code"
                    type="text"
                    required
                    value={postalCodeVal}
                    onChange={(e) => setPostalCodeVal(e.target.value)}
                    id="profile_postal"
                  />
                </div>
              </div>
            </div>

            <div className="input-group">
              <label className="block font-label-md text-label-md text-on-surface-variant mb-1 font-bold text-xs uppercase tracking-wide">Profile Photo URL (Optional)</label>
              <div className="relative border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                <span className="material-symbols-outlined text-outline mr-3">add_a_photo</span>
                <input 
                  className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
                  placeholder="https://example.com/avatar.jpg"
                  type="url"
                  value={profilePhoto}
                  onChange={(e) => setProfilePhoto(e.target.value)}
                  id="profile_photo"
                />
              </div>
            </div>

            <div className="pt-4 flex gap-3 w-full">
              <button 
                type="button"
                onClick={() => {
                  setProfileWorker(null);
                  setPendingBusiness(null);
                  setProfileError('');
                }}
                className="flex-grow bg-surface-container text-on-surface font-title-medium h-[56px] rounded-full hover:bg-surface-container-high transition-colors cursor-pointer font-bold"
                id="cancel_profile_complete"
              >
                Sign Out
              </button>
              <button 
                className="flex-grow bg-primary text-on-primary font-title-lg text-title-lg h-[56px] rounded-full shadow-md active:scale-[0.98] transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer hover:bg-primary-container font-bold"
                type="submit"
                disabled={isSubmittingProfile}
                id="submit_profile_complete"
              >
                {isSubmittingProfile ? 'Saving...' : 'Complete & Enter'}
              </button>
            </div>
          </form>
        </main>
      </motion.div>
    );
  }

  // Biometric Enrollment Prompt Gate (Post-Login Worker Offer)
  if (showBiometricEnrollPrompt && pendingBiometricWorker) {
    const sensorName = BiometricAuthService.getDeviceSensorName();
    return (
      <motion.div 
        className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center p-4 select-none relative pt-safe pb-safe"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.96 }}
        id="biometric_enroll_prompt_screen"
      >
        <div className="w-full max-w-md bg-surface-container-lowest p-6 sm:p-8 rounded-3xl border border-outline-variant/30 shadow-2xl flex flex-col items-center text-center">
          <div className="w-20 h-20 mb-4 rounded-3xl bg-primary/10 flex items-center justify-center shadow-inner relative">
            <span className="material-symbols-outlined text-primary text-[48px] animate-pulse">
              fingerprint
            </span>
            <span className="material-symbols-outlined text-emerald-500 text-[20px] absolute -bottom-1 -right-1 bg-white rounded-full p-0.5 shadow">
              verified
            </span>
          </div>

          <h2 className="font-headline-md text-headline-md text-primary font-bold tracking-tight mb-2">
            Enable {sensorName}?
          </h2>
          <p className="font-body-md text-on-surface-variant text-sm mb-6 max-w-xs">
            Log in next time with <strong>1-tap {sensorName}</strong> on this device. Fast, secure, and no PIN entry required.
          </p>

          {biometricFeedback && (
            <div className={`w-full mb-4 p-3 rounded-xl text-xs font-semibold ${
              biometricFeedback.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' :
              biometricFeedback.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
              'bg-blue-50 text-blue-700 border border-blue-200'
            }`} id="biometric_enroll_feedback">
              {biometricFeedback.message}
            </div>
          )}

          <div className="w-full space-y-3">
            <button
              type="button"
              onClick={handleEnrollBiometrics}
              disabled={isEnrollingBiometric}
              className="w-full bg-primary text-on-primary font-title-lg h-[54px] rounded-full shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer hover:bg-primary-container font-bold disabled:opacity-75"
              id="btn_confirm_biometric_enroll"
            >
              {isEnrollingBiometric ? (
                <>
                  <span className="material-symbols-outlined animate-spin text-xl">progress_activity</span>
                  <span>Verifying Sensor...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-2xl">fingerprint</span>
                  <span>Enable {sensorName}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSkipBiometricEnroll}
              disabled={isEnrollingBiometric}
              className="w-full bg-transparent hover:bg-surface-container text-on-surface-variant font-title-medium h-12 rounded-full transition-colors cursor-pointer text-xs font-bold"
              id="btn_skip_biometric_enroll"
            >
              Skip for Now (Continue with PIN)
            </button>
          </div>

          <div className="mt-5 flex items-center gap-1.5 text-[11px] text-outline-variant">
            <span className="material-symbols-outlined text-[14px]">lock</span>
            <span>Biometric credentials never leave your secure hardware.</span>
          </div>
        </div>
      </motion.div>
    );
  }

  // Render Unified Forgot Password / PIN overlay
  if (forgotMode) {
    return (
      <motion.div 
        className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center p-4"
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -15 }}
        id="forgot_pin_overlay"
      >
        <main className="w-full max-w-md bg-surface-container-lowest p-6 md:p-8 rounded-3xl border border-outline-variant/30 shadow-xl flex flex-col items-center">
          <header className="mb-6 flex flex-col items-center text-center">
            <div className="w-16 h-16 mb-4 rounded-2xl bg-primary-container flex items-center justify-center shadow-sm">
              <span className="material-symbols-outlined text-on-primary-container text-[40px]">
                lock_reset
              </span>
            </div>
            <h1 className="font-headline-md text-headline-md text-primary font-bold tracking-tight">
              Forgot Password
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant mt-2 text-sm">
              Enter your registered Email address. We will send a temporary 6-digit PIN to log in.
            </p>
          </header>

          {forgotError && (
            <div className="w-full mb-4 p-4 bg-error/10 border border-error/20 rounded-xl text-error text-body-md text-center font-bold" id="forgot_error_msg">
              {forgotError}
            </div>
          )}

          {forgotSuccessMessage ? (
            <div className="w-full text-center space-y-4">
              <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl flex flex-col items-center">
                <span className="material-symbols-outlined text-emerald-600 text-3xl mb-1">mark_email_read</span>
                <p className="font-title-md text-emerald-800 font-bold">{forgotSuccessMessage}</p>
                <p className="text-xs text-on-surface-variant mt-2">
                  Please check your inbox (and spam folder) for further reset instructions.
                </p>
              </div>
              <button 
                onClick={() => {
                  setForgotMode(false);
                  setForgotEmail('');
                  setForgotSuccessMessage('');
                  setForgotError('');
                }}
                className="w-full bg-primary text-on-primary h-12 rounded-full font-bold cursor-pointer hover:bg-primary-container"
                id="forgot_success_back"
              >
                Back to Login
              </button>
            </div>
          ) : (
            <form className="w-full space-y-4" onSubmit={handleForgotSubmit}>
              <div className="input-group">
                <label className="block font-label-md text-label-md text-on-surface-variant mb-2 font-bold text-xs uppercase tracking-wide">Registered Email Address</label>
                <div className="relative group border border-outline-variant bg-surface-container-low rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
                  <span className="material-symbols-outlined text-outline mr-3">mail</span>
                  <input 
                    className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0"
                    placeholder="name@domain.com" 
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    id="forgot_email_input"
                  />
                </div>
              </div>

              <div className="pt-4 flex gap-3 w-full">
                <button 
                  type="button"
                  onClick={() => {
                    setForgotMode(false);
                    setForgotEmail('');
                    setForgotError('');
                  }}
                  className="flex-grow bg-surface-container text-on-surface font-title-medium h-12 rounded-full hover:bg-surface-container-high transition-colors cursor-pointer font-bold"
                  id="forgot_cancel"
                >
                  Cancel
                </button>
                <button 
                  className="flex-grow bg-primary text-on-primary font-title-lg h-12 rounded-full shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer hover:bg-primary-container font-bold"
                  type="submit"
                  disabled={isSubmittingForgot}
                  id="forgot_submit"
                >
                  {isSubmittingForgot ? 'Sending...' : 'Request Reset'}
                </button>
              </div>
            </form>
          )}
        </main>
      </motion.div>
    );
  }

  return (
    <motion.div 
      className="bg-background text-on-surface min-h-screen flex flex-col items-center justify-center select-none relative pt-safe pb-safe px-4 overflow-y-auto"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.3 }}
      id="login_page"
    >
      {/* Top Mobile App Navigation Bar */}
      <div className="w-full max-w-md flex items-center justify-between py-2 mb-2">
        <button
          type="button"
          onClick={() => {
            onNavigate('landing');
            navigate('/');
          }}
          className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-primary transition-colors py-1.5 px-2.5 rounded-xl hover:bg-surface-container cursor-pointer"
          id="login_back_home_btn"
        >
          <span className="material-symbols-outlined text-lg">arrow_back</span>
          <span>Back to Home</span>
        </button>

        <PWAInstallButton variant="header" className="!px-2.5 !py-1 !text-[11px] !font-bold" />
      </div>

      <main className="w-full max-w-md px-margin-mobile flex flex-col items-center py-4 my-auto">
        
        {/* Brand Identity Section */}
        <header className="mb-6 flex flex-col items-center text-center">
          <div className="w-14 h-14 mb-3 rounded-2xl bg-primary-container flex items-center justify-center shadow-sm">
            <span className="material-symbols-outlined text-on-primary-container text-[36px]">
              vpn_key
            </span>
          </div>
          <h1 className="font-headline-lg-mobile text-headline-lg-mobile text-primary font-bold tracking-tight">Business &amp; Wages</h1>
          <p className="font-body-md text-body-md text-on-surface-variant mt-1">Unified Sign In</p>
        </header>

        {error && (
          <div className="w-full mb-4 p-4 bg-error/10 border border-error/20 rounded-xl text-error text-body-md text-center font-bold" id="login_error">
            {error}
          </div>
        )}

        {/* Biometric Status / Feedback Banner */}
        {biometricFeedback && (
          <div className={`w-full mb-4 p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2.5 transition-all shadow-sm ${
            biometricFeedback.type === 'error' ? 'bg-red-50 text-red-700 border border-red-200' :
            biometricFeedback.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
            'bg-blue-50 text-blue-700 border border-blue-200'
          }`} id="biometric_feedback_banner">
            <span className="material-symbols-outlined text-lg flex-shrink-0">
              {biometricFeedback.type === 'error' ? 'error' : biometricFeedback.type === 'success' ? 'check_circle' : 'fingerprint'}
            </span>
            <span className="flex-1 leading-snug">{biometricFeedback.message}</span>
            <button
              type="button"
              onClick={() => setBiometricFeedback(null)}
              className="text-slate-400 hover:text-slate-600 text-xs cursor-pointer ml-1 p-0.5 rounded-full"
            >
              ✕
            </button>
          </div>
        )}

        {/* 1-Tap Biometric Quick Login Card for Enrolled Workers */}
        {enrolledBiometric && isBiometricAvailable && (
          <div className="w-full mb-5 bg-gradient-to-br from-primary/10 via-primary/5 to-surface-container-low border-2 border-primary/30 rounded-3xl p-4 shadow-sm relative overflow-hidden" id="biometric_enrolled_quick_card">
            <div className="flex items-center gap-3.5 mb-3">
              <div className="w-12 h-12 rounded-2xl bg-primary text-on-primary flex items-center justify-center shadow-md flex-shrink-0">
                <span className="material-symbols-outlined text-[28px]">
                  fingerprint
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 mb-0.5">
                  <span className="text-[10px] font-extrabold tracking-wider uppercase text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                    Fast Biometric Access
                  </span>
                </div>
                <h3 className="font-title-medium font-bold text-on-surface text-base truncate">
                  Welcome back, {enrolledBiometric.workerName}!
                </h3>
                <p className="text-[11px] text-on-surface-variant truncate">
                  {enrolledBiometric.businessName || 'Workspace Employee'} • {enrolledBiometric.deviceLabel || 'Enrolled Device'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleBiometricLogin}
              disabled={isAuthenticatingBiometric || isAuthenticating}
              className="w-full bg-primary hover:bg-primary-container text-on-primary font-bold py-3.5 px-4 rounded-2xl shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer text-sm"
              id="btn_tap_biometric_login"
            >
              {isAuthenticatingBiometric ? (
                <>
                  <span className="material-symbols-outlined animate-spin text-lg">progress_activity</span>
                  <span>Verifying {BiometricAuthService.getDeviceSensorName()}...</span>
                </>
              ) : (
                <>
                  <span className="material-symbols-outlined text-xl">fingerprint</span>
                  <span>1-Tap {BiometricAuthService.getDeviceSensorName()} Sign In</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Form Section */}
        <form className="w-full space-y-4" onSubmit={handleLogin} id="login_form">
          
          {/* Email or Mobile Field */}
          <div className="relative group border border-outline-variant bg-surface-container-lowest rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
            <span className="material-symbols-outlined text-outline mr-3">account_circle</span>
            <input 
              className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none"
              id="email" 
              placeholder="Email or Mobile Number" 
              type="text"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {/* PIN Field */}
          <div className="relative group border border-outline-variant bg-surface-container-lowest rounded-xl h-[56px] transition-all flex items-center px-4 focus-within:border-primary">
            <span className="material-symbols-outlined text-outline mr-3">lock</span>
            <input 
              className="w-full bg-transparent border-none p-0 font-body-lg text-body-lg text-on-surface outline-none focus:ring-0 focus:outline-none tracking-widest font-mono"
              id="pin" 
              placeholder="6-Digit Password" 
              type={showPin ? 'text' : 'password'}
              maxLength={6}
              inputMode="numeric"
              required
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            />
            <button 
              type="button"
              className="material-symbols-outlined text-outline-variant ml-2 hover:text-primary transition-colors cursor-pointer focus:outline-none"
              onClick={() => setShowPin(!showPin)}
            >
              {showPin ? 'visibility_off' : 'visibility'}
            </button>
          </div>

          {/* Forgot Option & Quick Employee Tip */}
          <div className="flex justify-between items-center px-1 text-xs">
            <span className="text-[11px] text-on-surface-variant font-medium flex items-center gap-1">
              <span className="material-symbols-outlined text-[14px] text-primary">badge</span>
              <span>Employees: Enter Mobile or Email + PIN</span>
            </span>
            <button 
              type="button"
              className="text-primary hover:underline font-bold transition-all cursor-pointer" 
              onClick={() => setForgotMode(true)}
              id="btn_forgot_pin"
            >
              Forgot Password?
            </button>
          </div>

          {/* Login Action */}
          <div className="pt-2 space-y-2">
            <button 
              className="w-full bg-primary text-on-primary font-title-lg text-title-lg h-[56px] rounded-full shadow-md active:scale-[0.98] active:opacity-90 transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer hover:bg-primary-container font-bold"
              type="submit"
              disabled={isAuthenticating}
              id="btn_sign_in"
            >
              {isAuthenticating ? (
                <>
                  <span className="material-symbols-outlined animate-spin">progress_activity</span>
                  Signing In...
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <span className="material-symbols-outlined">arrow_forward</span>
                </>
              )}
            </button>

            {/* Secondary Biometric Trigger if supported */}
            {isBiometricAvailable && (
              <button
                type="button"
                onClick={handleBiometricLogin}
                disabled={isAuthenticatingBiometric || isAuthenticating}
                className="w-full bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 text-primary font-bold h-[48px] rounded-full transition-all flex items-center justify-center gap-2 cursor-pointer text-xs"
                id="btn_quick_biometric_login"
              >
                <span className="material-symbols-outlined text-lg">fingerprint</span>
                <span>Sign in with {BiometricAuthService.getDeviceSensorName()} (FaceID / Fingerprint)</span>
              </button>
            )}
          </div>

        </form>

        {/* Secondary Actions Section */}
        <section className="mt-4 w-full">
          <div className="relative py-4 flex items-center">
            <div className="flex-grow border-t border-outline-variant/50"></div>
            <span className="flex-shrink mx-3 font-label-sm text-label-sm text-on-surface-variant uppercase tracking-widest text-[10px]">or</span>
            <div className="flex-grow border-t border-outline-variant/50"></div>
          </div>

          <div className="grid grid-cols-2 gap-4 mt-2">
            <button 
              onClick={() => onNavigate('register_business')}
              className="flex flex-col items-center justify-center border border-outline-variant bg-surface-container-low rounded-2xl p-4 hover:bg-surface-container-high transition-colors group cursor-pointer"
              id="nav_register_biz"
            >
              <span className="material-symbols-outlined text-primary mb-2 text-[28px] group-hover:scale-110 transition-transform">domain_add</span>
              <span className="font-label-lg text-label-lg text-on-surface-variant text-center text-xs font-bold">Register Business</span>
            </button>
            <button 
              onClick={() => onNavigate('activate_account')}
              className="flex flex-col items-center justify-center border border-outline-variant bg-surface-container-low rounded-2xl p-4 hover:bg-surface-container-high transition-colors group cursor-pointer"
              id="nav_activate_acc"
            >
              <span className="material-symbols-outlined text-tertiary mb-2 text-[28px] group-hover:scale-110 transition-transform">how_to_reg</span>
              <span className="font-label-lg text-label-lg text-on-surface-variant text-center text-xs font-bold">Activate Account</span>
            </button>
          </div>
        </section>

      </main>

      {/* Bottom Help */}
      <footer className="mt-auto py-6 text-center w-full border-t border-outline-variant/10">
        <p className="font-body-md text-body-md text-on-surface-variant text-sm">
          Need help? <button type="button" onClick={() => onNavigate('contact_support')} className="text-primary font-bold hover:underline cursor-pointer" id="login_contact_support_btn">Contact Support</button>
        </p>
        <p className="font-label-sm text-label-sm text-outline-variant mt-1 text-[10px]">v4.2.0 • Production Security Edition</p>
      </footer>
    </motion.div>
  );
}
