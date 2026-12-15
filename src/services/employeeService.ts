import { supabase, getLocalData, setLocalData, INITIAL_WORKERS, hashPin, CONFIG, getActiveAuthSession, getAuthenticatedHeaders } from './supabaseClient';
import { Worker } from '../types';
import { syncService } from './syncService';

function isProfileCompleted(profileCompletedVal: any, mustChangePassword?: boolean, pinStatus?: string, tempPin?: string): boolean {
  if (typeof profileCompletedVal === 'boolean') {
    return profileCompletedVal;
  }
  if (typeof profileCompletedVal === 'string') {
    if (profileCompletedVal.toLowerCase() === 'true') return true;
    if (profileCompletedVal.toLowerCase() === 'false') return false;
  }
  if (typeof profileCompletedVal === 'number') {
    return profileCompletedVal === 1;
  }
  if (mustChangePassword || pinStatus === 'Temporary' || !!tempPin) {
    return false;
  }
  return true;
}

export const employeeService = {
  // Check if mobile number is duplicate in the same business
  async checkMobileExists(businessCode: string, mobileNumber: string): Promise<boolean> {
    if (supabase) {
      const { data, error } = await supabase
        .from('workers')
        .select('id')
        .eq('business_code', businessCode)
        .eq('mobile_number', mobileNumber);
      if (error) console.error(error);
      return !!data && data.length > 0;
    } else {
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      return list.some(w => w.businessCode === businessCode && w.mobileNumber === mobileNumber);
    }
  },

  // Check if email address is duplicate in the same business
  async checkEmailExists(businessCode: string, emailAddress: string): Promise<boolean> {
    if (!emailAddress) return false;
    if (supabase) {
      const { data, error } = await supabase
        .from('workers')
        .select('id')
        .eq('business_code', businessCode)
        .eq('email_address', emailAddress);
      if (error) console.error(error);
      return !!data && data.length > 0;
    } else {
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      return list.some(w => w.businessCode === businessCode && w.emailAddress?.toLowerCase() === emailAddress.toLowerCase());
    }
  },

  // Check if email exists globally (across any business)
  async checkEmailExistsGlobal(email: string): Promise<boolean> {
    if (!email) return false;
    if (supabase) {
      const { data, error } = await supabase
        .from('workers')
        .select('id')
        .eq('email_address', email.toLowerCase().trim())
        .limit(1);
      if (error) console.error(error);
      return !!data && data.length > 0;
    } else {
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      return list.some(w => w.emailAddress?.toLowerCase() === email.toLowerCase().trim());
    }
  },

  // Add a Worker/Employee
  async addWorker(worker: Worker): Promise<Worker> {
    if (supabase) {
      const { data: { session } } = await supabase.auth.getSession();
      let authBizCode = '';
      if (session?.user) {
        // Query official business record by authenticated user's ID
        const { data: bizData, error: bizError } = await supabase
          .from('businesses')
          .select('code')
          .eq('id', session.user.id)
          .limit(1);

        if (!bizError && bizData && bizData.length > 0) {
          authBizCode = bizData[0].code;
        } else if (session.user.email) {
          // Fallback query using owner_email/email in businesses
          const { data: bizDataEmail, error: bizErrorEmail } = await supabase
            .from('businesses')
            .select('code')
            .eq('owner_email', session.user.email)
            .limit(1);
          if (!bizErrorEmail && bizDataEmail && bizDataEmail.length > 0) {
            authBizCode = bizDataEmail[0].code;
          }
        }
      }
      
      // Fallback check on active authenticated session
      if (!authBizCode) {
        const activeSession = getActiveAuthSession();
        if (activeSession?.businessCode) {
          authBizCode = activeSession.businessCode;
        }
      }

      if (!authBizCode) {
        throw new Error('No active authenticated business session found.');
      }

      // Override input business code to match the official one in the database
      worker.businessCode = authBizCode.toUpperCase();
    }

    const bizCode = worker.businessCode ? worker.businessCode.trim().toUpperCase() : '';
    if (!bizCode) {
      throw new Error('Business code is missing or invalid.');
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const newWorker: Worker = { 
       ...worker, 
      businessCode: bizCode,
      status: worker.status || 'Active',
      pinStatus: worker.pinStatus || 'Temporary',
      invitationStatus: worker.invitationStatus || 'Active',
      createdAt: todayStr,
      mustChangePassword: worker.mustChangePassword ?? true,
      profileCompleted: worker.profileCompleted ?? false
    };

    if (CONFIG.CLOUD_ONLY_MODE && supabase) {
      // 1. Create Supabase Auth user for employee (synchronous/mandatory in cloud-only mode)
      if (newWorker.emailAddress) {
        const { createClient } = await import('@supabase/supabase-js');
        const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
        const supabaseAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';
        
        if (supabaseUrl && supabaseAnonKey) {
          const tempSupabase = createClient(supabaseUrl, supabaseAnonKey, {
            auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false
            }
          });
          
          if (!worker.temporaryPin) {
            throw new Error('A temporary PIN is required to provision employee credentials.');
          }
          console.log(`[employeeService] CLOUD_ONLY_MODE: Registering employee auth for: ${newWorker.emailAddress}`);
          const { data: signUpData, error: signUpError } = await tempSupabase.auth.signUp({
            email: newWorker.emailAddress.toLowerCase().trim(),
            password: worker.temporaryPin,
            options: {
              data: {
                fullName: newWorker.fullName,
                role: 'worker',
                businessCode: newWorker.businessCode
              }
            }
          });
          
          if (signUpError) {
            console.error('Failed to create employee Supabase Auth user:', signUpError);
            const isRateLimit = 
              signUpError.status === 429 || 
              (signUpError.message && signUpError.message.toLowerCase().includes('rate limit'));
            
            if (isRateLimit) {
              throw new Error('Employee invitation rate limit exceeded. Supabase has temporarily restricted registration attempts for this email address to prevent spam. Please wait a few minutes before trying again, or use a different email address.');
            }
            throw new Error(signUpError.message || 'Failed to create credentials in Supabase Auth.');
          } else {
            console.log('Employee Supabase Auth user created successfully:', signUpData.user?.id);
          }
        }
      }

      // 2. Insert Employee Record
      const dbData = {
        id: newWorker.id,
        business_code: newWorker.businessCode,
        full_name: newWorker.fullName,
        mobile_number: newWorker.mobileNumber,
        email_address: newWorker.emailAddress,
        payment_type: newWorker.paymentType,
        salary_amount: newWorker.salaryAmount,
        joining_date: newWorker.joiningDate,
        status: newWorker.status,
        avatar_url: newWorker.avatarUrl,
        temporary_pin: newWorker.temporaryPin,
        pin_status: newWorker.pinStatus,
        pin: newWorker.pin,
        invitation_token: newWorker.invitationToken,
        invitation_status: newWorker.invitationStatus,
        last_login_at: newWorker.lastLoginAt,
        created_at: newWorker.createdAt,
        must_change_password: newWorker.mustChangePassword,
        profile_completed: newWorker.profileCompleted,
        dob: newWorker.dob,
        city: newWorker.city,
        state: newWorker.state,
        postal_code: newWorker.postalCode,
        profile_photo: newWorker.profilePhoto,
        designation: newWorker.designation,
        department: newWorker.department
      };

      const { error } = await supabase.from('workers').upsert([dbData]);
      if (error) {
        console.error('Failed to insert employee database record:', error);
        throw error;
      }

      // Sync to in-memory/local storage on success
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      list.push(newWorker);
      setLocalData('workers', list);

      return newWorker;
    }

    const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
    list.push(newWorker);
    setLocalData('workers', list);

    if (supabase) {
      try {
        // Create Supabase Auth user for employee using a temporary client to avoid signing out the current admin
        if (newWorker.emailAddress && worker.temporaryPin) {
          try {
            const { createClient } = await import('@supabase/supabase-js');
            const supabaseUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
            const supabaseAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';
            
            if (supabaseUrl && supabaseAnonKey) {
              const tempSupabase = createClient(supabaseUrl, supabaseAnonKey, {
                auth: {
                  persistSession: false,
                  autoRefreshToken: false,
                  detectSessionInUrl: false
                }
              });
              
              console.log(`[employeeService] Registering employee auth for: ${newWorker.emailAddress}`);
              const { data: signUpData, error: signUpError } = await tempSupabase.auth.signUp({
                email: newWorker.emailAddress.toLowerCase().trim(),
                password: worker.temporaryPin,
                options: {
                  data: {
                    fullName: newWorker.fullName,
                    role: 'worker',
                    businessCode: newWorker.businessCode
                  }
                }
              });
              
              if (signUpError) {
                console.warn('Failed to create employee Supabase Auth user:', signUpError);
              } else {
                console.log('Employee Supabase Auth user created successfully:', signUpData.user?.id);
              }
            }
          } catch (signUpErr) {
            console.error('Error during employee auth creation:', signUpErr);
          }
        }

        const dbData = {
          id: newWorker.id,
          business_code: newWorker.businessCode,
          full_name: newWorker.fullName,
          mobile_number: newWorker.mobileNumber,
          country_name: newWorker.countryName || 'India',
          country_code: newWorker.countryCode || '+91',
          full_phone_number: newWorker.fullPhoneNumber || `${newWorker.countryCode || '+91'}${newWorker.mobileNumber}`,
          email_address: newWorker.emailAddress,
          payment_type: newWorker.paymentType,
          salary_amount: newWorker.salaryAmount,
          joining_date: newWorker.joiningDate,
          status: newWorker.status,
          avatar_url: newWorker.avatarUrl,
          temporary_pin: newWorker.temporaryPin,
          pin_status: newWorker.pinStatus,
          pin: newWorker.pin,
          invitation_token: newWorker.invitationToken,
          invitation_status: newWorker.invitationStatus,
          last_login_at: newWorker.lastLoginAt,
          created_at: newWorker.createdAt,
          must_change_password: newWorker.mustChangePassword,
          profile_completed: newWorker.profileCompleted,
          dob: newWorker.dob,
          city: newWorker.city,
          state: newWorker.state,
          postal_code: newWorker.postalCode,
          profile_photo: newWorker.profilePhoto,
          designation: newWorker.designation,
          department: newWorker.department
        };
        const { error } = await supabase.from('workers').upsert([dbData]);
        if (error) {
          console.warn('Direct Supabase addWorker failed, queuing for sync:', error);
          syncService.queueChange('workers', 'upsert', newWorker);
        }
      } catch (err) {
        console.warn('Direct Supabase addWorker errored, queuing for sync:', err);
        syncService.queueChange('workers', 'upsert', newWorker);
      }
    } else {
      syncService.queueChange('workers', 'upsert', newWorker);
    }
    return newWorker;
  },

  // Alias for addWorker
  async addEmployee(employee: Worker): Promise<Worker> {
    return this.addWorker(employee);
  },

  // Get Workers/Employees by Business Code (strictly tenant-isolated)
  async getByBusiness(businessCode: string): Promise<Worker[]> {
    const cleanCode = (businessCode || '').toUpperCase().trim();
    if (!cleanCode || cleanCode === 'SYSTEM') return [];

    // 1. Primary path: authoritative server-side tenant-scoped employee directory
    if (typeof window !== 'undefined') {
      try {
        const res = await fetch(`/api/workspace/employees?businessCode=${encodeURIComponent(cleanCode)}`, {
          headers: getAuthenticatedHeaders(),
        });
        if (res.ok) {
          const payload = await res.json();
          if (payload?.success && Array.isArray(payload.employees)) {
            return payload.employees;
          }
        }
      } catch {
        // fall through to Supabase/local fallback
      }
    }

    if (supabase) {
      const { data, error } = await supabase
        .from('workers')
        .select('*')
        .eq('business_code', cleanCode);
      if (error) throw error;
      return data.map(d => ({
        id: d.id,
        businessCode: d.business_code,
        fullName: d.full_name,
        mobileNumber: d.mobile_number,
        countryName: d.country_name || 'India',
        countryCode: d.country_code || '+91',
        fullPhoneNumber: d.full_phone_number || `${d.country_code || '+91'}${d.mobile_number}`,
        emailAddress: d.email_address,
        paymentType: d.payment_type || 'Daily',
        salaryAmount: d.salary_amount,
        joiningDate: d.joining_date,
        status: d.status,
        avatarUrl: d.avatar_url,
        temporaryPin: d.temporary_pin,
        pinStatus: d.pin_status,
        pin: d.pin,
        invitationToken: d.invitation_token,
        invitationStatus: d.invitation_status,
        lastLoginAt: d.last_login_at,
        createdAt: d.created_at,
        address: d.address,
        emergencyContact: d.emergency_contact,
        personalNotes: d.personal_notes,
        mustChangePassword: d.must_change_password ?? false,
        profileCompleted: isProfileCompleted(d.profile_completed, d.must_change_password, d.pin_status, d.temporary_pin),
        dob: d.dob,
        city: d.city,
        state: d.state,
        postalCode: d.postal_code,
        profilePhoto: d.profile_photo,
        designation: d.designation,
        department: d.department
      }));
    } else {
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      return list.filter(w => w.businessCode.toUpperCase() === businessCode.toUpperCase()).map(w => ({
        ...w,
        countryName: w.countryName || 'India',
        countryCode: w.countryCode || '+91',
        fullPhoneNumber: w.fullPhoneNumber || `${w.countryCode || '+91'}${w.mobileNumber}`,
        paymentType: w.paymentType || 'Daily',
        pinStatus: w.pinStatus || (w.temporaryPin ? 'Temporary' : 'Active'),
        invitationStatus: w.invitationStatus || (w.pinStatus === 'Active' ? 'Active' : 'Invitation Sent'),
        mustChangePassword: w.mustChangePassword ?? false,
        profileCompleted: isProfileCompleted(w.profileCompleted, w.mustChangePassword, w.pinStatus, w.temporaryPin)
      }));
    }
  },

  // Alias for getByBusiness
  async getEmployeesByBusiness(businessCode: string): Promise<Worker[]> {
    return this.getByBusiness(businessCode);
  },

  // Get Worker by ID or Credentials (Legacy backup/unused)
  async findByCredentials(businessCode: string, loginId: string, pin: string): Promise<Worker | null> {
    const hashed = hashPin(pin);
    if (supabase) {
      const { data, error } = await supabase
        .from('workers')
        .select('*')
        .eq('business_code', businessCode)
        .or(`id.eq."${loginId}",mobile_number.eq."${loginId}",email_address.eq."${loginId}"`);
      if (error) throw error;
      if (!data || data.length === 0) return null;

      const matched = data.find(w => w.temporary_pin === pin || w.pin === hashed);
      if (!matched) return null;

      return {
        id: matched.id,
        businessCode: matched.business_code,
        fullName: matched.full_name,
        mobileNumber: matched.mobile_number,
        emailAddress: matched.email_address,
        paymentType: matched.payment_type,
        salaryAmount: matched.salary_amount,
        joiningDate: matched.joining_date,
        status: matched.status,
        avatarUrl: matched.avatar_url,
        temporaryPin: matched.temporary_pin,
        pinStatus: matched.pin_status,
        pin: matched.pin,
        invitationToken: matched.invitation_token,
        invitationStatus: matched.invitation_status,
        lastLoginAt: matched.last_login_at,
        createdAt: matched.created_at,
        address: matched.address,
        emergencyContact: matched.emergency_contact,
        personalNotes: matched.personal_notes
      };
    } else {
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      const matched = list.find(
        w =>
          w.businessCode.toUpperCase() === businessCode.toUpperCase() &&
          (w.id.toUpperCase() === loginId.toUpperCase() ||
            w.mobileNumber === loginId ||
            w.emailAddress?.toLowerCase() === loginId.toLowerCase()) &&
          (w.temporaryPin === pin || w.pin === hashed)
      );
      if (!matched) return null;
      return {
        ...matched,
        pinStatus: matched.pinStatus || (matched.temporaryPin ? 'Temporary' : 'Active'),
        invitationStatus: matched.invitationStatus || (matched.pinStatus === 'Active' ? 'Active' : 'Invitation Sent')
      };
    }
  },

  // Find Worker by Email/Mobile and Password
  async findWorkerByCredentials(emailOrMobile: string, pin: string, verifyPinInDb: boolean = true): Promise<Worker | null> {
    const hashed = hashPin(pin);
    const target = emailOrMobile.toLowerCase().trim();
    const isEmail = target.includes('@');
    const digitsOnly = target.replace(/[^\d]/g, '');
    const cleanTarget = target.replace(/["'()]/g, '');

    if (supabase) {
      let matchedList: any[] = [];

      if (isEmail) {
        // Query workers table strictly using real column email_address
        const { data, error } = await supabase
          .from('workers')
          .select('*')
          .ilike('email_address', cleanTarget);

        if (!error && data && data.length > 0) {
          matchedList = data;
        }
      } else {
        // Query workers table strictly using real column mobile_number (never full-table scan)
        const { data, error } = await supabase
          .from('workers')
          .select('*')
          .eq('mobile_number', cleanTarget);

        if (!error && data && data.length > 0) {
          matchedList = data;
        }
      }

      if (matchedList.length > 0) {
        const matched = matchedList.find(w => 
          !verifyPinInDb || 
          w.pin === hashed || 
          w.temporary_pin === pin || 
          w.temporary_pin === hashed || 
          w.pin === pin
        );
        if (matched) {
          const tempCreatedAt = matched.temporary_pin_created_at;
          if (tempCreatedAt && (matched.pin_status === 'Temporary' || matched.must_change_password)) {
            const elapsed = Date.now() - new Date(tempCreatedAt).getTime();
            if (elapsed > 30 * 60 * 1000) {
              throw new Error('Temporary PIN has expired. Please request a new temporary PIN.');
            }
          }

          return {
            id: matched.id,
            businessCode: matched.business_code,
            fullName: matched.full_name,
            mobileNumber: matched.mobile_number,
            countryName: matched.country_name || 'India',
            countryCode: matched.country_code || '+91',
            fullPhoneNumber: matched.full_phone_number || `${matched.country_code || '+91'}${matched.mobile_number}`,
            emailAddress: matched.email_address,
            paymentType: matched.payment_type || 'Daily',
            salaryAmount: matched.salary_amount,
            joiningDate: matched.joining_date,
            status: matched.status,
            avatarUrl: matched.avatar_url,
            temporaryPin: matched.temporary_pin,
            pinStatus: matched.pin_status,
            pin: matched.pin,
            invitationToken: matched.invitation_token,
            invitationStatus: matched.invitation_status,
            lastLoginAt: matched.last_login_at,
            createdAt: matched.created_at,
            address: matched.address,
            emergencyContact: matched.emergency_contact,
            personalNotes: matched.personal_notes,
            mustChangePassword: matched.must_change_password ?? false,
            temporaryPinCreatedAt: matched.temporary_pin_created_at,
            profileCompleted: isProfileCompleted(matched.profile_completed, matched.must_change_password, matched.pin_status, matched.temporary_pin),
            dob: matched.dob,
            city: matched.city,
            state: matched.state,
            postalCode: matched.postal_code,
            profilePhoto: matched.profile_photo,
            designation: matched.designation,
            department: matched.department
          };
        }
      }
    }

    const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
    const matched = list.find(w => {
      const matchPin = !verifyPinInDb || w.pin === hashed || w.pin === pin || w.temporaryPin === pin || w.temporaryPin === hashed;
      if (!matchPin) return false;

      if (isEmail) {
        const wEmail = (w.emailAddress || '').toLowerCase().trim();
        const wEmailAlt = ((w as any).email || '').toLowerCase().trim();
        return (wEmail && wEmail === target) || (wEmailAlt && wEmailAlt === target);
      } else {
        const wMobileNumber = (w.mobileNumber || '').trim();
        const wFullPhone = (w.fullPhoneNumber || '').replace(/[^\d+]/g, '');
        const wMobileDigits = (w.mobileNumber || '').replace(/[^\d]/g, '');
        const wFullDigits = (w.fullPhoneNumber || '').replace(/[^\d]/g, '');

        return (
          wMobileNumber === target ||
          wFullPhone === target ||
          (digitsOnly.length >= 7 && (wMobileDigits.endsWith(digitsOnly) || wFullDigits.endsWith(digitsOnly)))
        );
      }
    });

    if (!matched) return null;

    if (matched.temporaryPinCreatedAt && (matched.pinStatus === 'Temporary' || matched.mustChangePassword)) {
      const elapsed = Date.now() - new Date(matched.temporaryPinCreatedAt).getTime();
      if (elapsed > 30 * 60 * 1000) {
        throw new Error('Temporary PIN has expired. Please request a new temporary PIN.');
      }
    }
    return {
      ...matched,
      countryName: matched.countryName || 'India',
      countryCode: matched.countryCode || '+91',
      fullPhoneNumber: matched.fullPhoneNumber || `${matched.countryCode || '+91'}${matched.mobileNumber}`,
      paymentType: matched.paymentType || 'Daily',
      mustChangePassword: matched.mustChangePassword ?? false,
      profileCompleted: isProfileCompleted(matched.profileCompleted, matched.mustChangePassword, matched.pinStatus, matched.temporaryPin)
    };
  },

  // Alias for findWorkerByCredentials
  async findEmployeeByCredentials(email: string, pin: string): Promise<Worker | null> {
    return this.findWorkerByCredentials(email, pin);
  },

  // Find Worker for Activation (Email Address, Temporary PIN)
  async findWorkerForActivation(emailAddress: string, temporaryPin: string): Promise<Worker | null> {
    if (supabase) {
      const { data, error } = await supabase
        .from('workers')
        .select('*')
        .eq('email_address', emailAddress.toLowerCase().trim())
        .eq('temporary_pin', temporaryPin);
      if (error) throw error;
      if (!data || data.length === 0) return null;
      const matched = data[0];
      return {
        id: matched.id,
        businessCode: matched.business_code,
        fullName: matched.full_name,
        mobileNumber: matched.mobile_number,
        emailAddress: matched.email_address,
        paymentType: matched.payment_type,
        salaryAmount: matched.salary_amount,
        joiningDate: matched.joining_date,
        status: matched.status,
        avatarUrl: matched.avatar_url,
        temporaryPin: matched.temporary_pin,
        pinStatus: matched.pin_status,
        pin: matched.pin,
        invitationToken: matched.invitation_token,
        invitationStatus: matched.invitation_status,
        lastLoginAt: matched.last_login_at,
        createdAt: matched.created_at,
        address: matched.address,
        emergencyContact: matched.emergency_contact,
        personalNotes: matched.personal_notes
      };
    } else {
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      const matched = list.find(w => 
        w.emailAddress?.toLowerCase().trim() === emailAddress.toLowerCase().trim() &&
        w.temporaryPin === temporaryPin
      );
      return matched || null;
    }
  },

  // Alias for findWorkerForActivation
  async findEmployeeForActivation(emailAddress: string, temporaryPin: string): Promise<Worker | null> {
    return this.findWorkerForActivation(emailAddress, temporaryPin);
  },

  // Update Worker's PIN (e.g. after first login / activation)
  async updateWorkerPin(workerId: string, newPin: string): Promise<void> {
    const todayStr = new Date().toISOString();
    const hashed = hashPin(newPin);

    if (supabase) {
      try {
        const { error } = await supabase
          .from('workers')
          .update({
            pin: hashed,
            temporary_pin: null,
            pin_status: 'Permanent',
            status: 'Active',
            invitation_status: 'Accepted',
            last_login_at: todayStr,
            must_change_password: false
          })
          .eq('id', workerId);

        if (error) {
          console.error('[employeeService] Error updating worker PIN in Supabase:', error);
        }
      } catch (err) {
        console.error('[employeeService] Exception in Supabase updateWorkerPin:', err);
      }
    }

    const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
    const idx = list.findIndex(w => w.id === workerId);
    if (idx >= 0) {
      list[idx].pin = hashed;
      list[idx].temporaryPin = undefined;
      list[idx].pinStatus = 'Permanent';
      list[idx].status = 'Active';
      list[idx].invitationStatus = 'Accepted';
      list[idx].lastLoginAt = todayStr;
      list[idx].mustChangePassword = false;
      setLocalData('workers', list);
      syncService.queueChange('workers', 'upsert', list[idx]);
    }
  },

  // Alias for updateWorkerPin
  async updateEmployeePin(employeeId: string, newPin: string): Promise<void> {
    return this.updateWorkerPin(employeeId, newPin);
  },

  // Set Temporary PIN for Employee
  async setTemporaryPin(workerId: string, tempPin: string, hashedTempPin: string): Promise<void> {
    const todayIso = new Date().toISOString();
    if (supabase) {
      try {
        await supabase
          .from('workers')
          .update({
            pin: null,
            temporary_pin: tempPin,
            pin_status: 'Temporary',
            must_change_password: true,
            temporary_pin_created_at: todayIso
          })
          .eq('id', workerId);
      } catch (err) {
        console.warn('[employeeService] Failed setting temporary pin in Supabase:', err);
      }
    }

    const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
    const idx = list.findIndex(w => w.id === workerId);
    if (idx >= 0) {
      list[idx].pin = undefined;
      list[idx].temporaryPin = tempPin;
      list[idx].pinStatus = 'Temporary';
      list[idx].mustChangePassword = true;
      list[idx].temporaryPinCreatedAt = todayIso;
      setLocalData('workers', list);
      syncService.queueChange('workers', 'upsert', list[idx]);
    }
  },

  // Reset PIN (Admin reset)
  async resetWorkerPin(workerId: string, tempPin: string): Promise<void> {
    if (supabase) {
      try {
        const { error } = await supabase
          .from('workers')
          .update({
            pin: null,
            temporary_pin: tempPin,
            pin_status: 'Temporary',
            invitation_status: 'Invitation Sent',
            must_change_password: true
          })
          .eq('id', workerId);

        if (error) {
          console.error('[employeeService] Error resetting worker PIN in Supabase:', error);
        }
      } catch (err) {
        console.error('[employeeService] Exception in Supabase resetWorkerPin:', err);
      }
    }

    const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
    const idx = list.findIndex(w => w.id === workerId);
    if (idx >= 0) {
      list[idx].pin = undefined;
      list[idx].temporaryPin = tempPin;
      list[idx].pinStatus = 'Temporary';
      list[idx].invitationStatus = 'Invitation Sent';
      list[idx].mustChangePassword = true;
      setLocalData('workers', list);
      syncService.queueChange('workers', 'upsert', list[idx]);
    }
  },

  // Alias for resetWorkerPin
  async resetEmployeePin(employeeId: string, tempPin: string): Promise<void> {
    return this.resetWorkerPin(employeeId, tempPin);
  },

  // Update Worker Profile
  async updateWorkerProfile(workerId: string, updates: Partial<Worker>): Promise<void> {
    if (supabase) {
      try {
        const payload: any = {};
        if (updates.fullName !== undefined) payload.full_name = updates.fullName;
        if (updates.mobileNumber !== undefined) payload.mobile_number = updates.mobileNumber;
        if (updates.emailAddress !== undefined) payload.email_address = updates.emailAddress;
        if (updates.dob !== undefined) payload.dob = updates.dob;
        if (updates.address !== undefined) payload.address = updates.address;
        if (updates.city !== undefined) payload.city = updates.city;
        if (updates.state !== undefined) payload.state = updates.state;
        if (updates.postalCode !== undefined) payload.postal_code = updates.postalCode;
        if (updates.designation !== undefined) payload.designation = updates.designation;
        if (updates.department !== undefined) payload.department = updates.department;
        if (updates.profilePhoto !== undefined) payload.profile_photo = updates.profilePhoto;
        if (updates.avatarUrl !== undefined) payload.avatar_url = updates.avatarUrl;
        if (updates.emergencyContact !== undefined) payload.emergency_contact = updates.emergencyContact;
        if (updates.personalNotes !== undefined) payload.personal_notes = updates.personalNotes;
        if (updates.profileCompleted !== undefined) payload.profile_completed = updates.profileCompleted;
        if (updates.status !== undefined) payload.status = updates.status;
        if (updates.pin !== undefined) payload.pin = hashPin(updates.pin);

        if (Object.keys(payload).length > 0) {
          const { data, error } = await supabase.from('workers').update(payload).eq('id', workerId).select();
          if (error) {
            console.error('[employeeService] Error updating worker profile in Supabase:', error);
          }
          if (!error && (!data || data.length === 0)) {
            const localList = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
            const targetW = localList.find(w => w.id === workerId || w.id.toLowerCase() === workerId.toLowerCase());
            if (targetW?.emailAddress) {
              await supabase.from('workers').update(payload).ilike('email_address', targetW.emailAddress.trim());
            } else if (targetW?.mobileNumber) {
              await supabase.from('workers').update(payload).eq('mobile_number', targetW.mobileNumber.trim());
            }
          }
        }
      } catch (err) {
        console.error('[employeeService] Exception in Supabase updateWorkerProfile:', err);
      }
    }

    const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
    const idx = list.findIndex(w => w.id === workerId || w.id.toLowerCase() === workerId.toLowerCase());
    if (idx >= 0) {
      const u = { ...updates };
      if (updates.pin !== undefined) u.pin = hashPin(updates.pin);
      list[idx] = { ...list[idx], ...u };
      setLocalData('workers', list);
      syncService.queueChange('workers', 'upsert', list[idx]);
    }
  },

  // Alias for updateWorkerProfile
  async updateEmployeeProfile(employeeId: string, updates: Partial<Worker>): Promise<void> {
    return this.updateWorkerProfile(employeeId, updates);
  },

  // Get Worker by ID
  async getWorkerById(workerId: string): Promise<Worker | null> {
    if (supabase) {
      const { data, error } = await supabase
        .from('workers')
        .select('*')
        .eq('id', workerId);
      if (error) throw error;
      if (!data || data.length === 0) return null;
      const matched = data[0];
      return {
        id: matched.id,
        businessCode: matched.business_code,
        fullName: matched.full_name,
        mobileNumber: matched.mobile_number,
        emailAddress: matched.email_address,
        paymentType: matched.payment_type,
        salaryAmount: matched.salary_amount,
        joiningDate: matched.joining_date,
        status: matched.status,
        avatarUrl: matched.avatar_url,
        address: matched.address,
        emergencyContact: matched.emergency_contact,
        personalNotes: matched.personal_notes,
        pin: matched.pin,
        temporaryPin: matched.temporary_pin,
        pinStatus: matched.pin_status,
        mustChangePassword: matched.must_change_password ?? false,
        profileCompleted: isProfileCompleted(matched.profile_completed, matched.must_change_password, matched.pin_status, matched.temporary_pin),
        dob: matched.dob,
        city: matched.city,
        state: matched.state,
        postalCode: matched.postal_code,
        profilePhoto: matched.profile_photo,
        designation: matched.designation,
        department: matched.department
      };
    } else {
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      const matched = list.find(w => w.id === workerId);
      if (!matched) return null;
      return {
        ...matched,
        mustChangePassword: matched.mustChangePassword ?? false,
        profileCompleted: isProfileCompleted(matched.profileCompleted, matched.mustChangePassword, matched.pinStatus, matched.temporaryPin)
      };
    }
  },

  // Alias for getWorkerById
  async getEmployeeById(employeeId: string): Promise<Worker | null> {
    return this.getWorkerById(employeeId);
  },

  // Get Worker by Email
  async getWorkerByEmail(email: string): Promise<Worker | null> {
    const target = email.toLowerCase().trim();
    if (supabase) {
      const { data, error } = await supabase
        .from('workers')
        .select('*')
        .ilike('email_address', target)
        .limit(1);
      if (error || !data || data.length === 0) return null;
      const matched = data[0];
      return {
        id: matched.id,
        businessCode: matched.business_code,
        fullName: matched.full_name,
        mobileNumber: matched.mobile_number,
        emailAddress: matched.email_address,
        paymentType: matched.payment_type,
        salaryAmount: matched.salary_amount,
        joiningDate: matched.joining_date,
        status: matched.status,
        avatarUrl: matched.avatar_url,
        address: matched.address,
        emergencyContact: matched.emergency_contact,
        personalNotes: matched.personal_notes,
        pin: matched.pin,
        temporaryPin: matched.temporary_pin,
        pinStatus: matched.pin_status,
        mustChangePassword: matched.must_change_password ?? false,
        profileCompleted: isProfileCompleted(matched.profile_completed, matched.must_change_password, matched.pin_status, matched.temporary_pin),
        dob: matched.dob,
        city: matched.city,
        state: matched.state,
        postalCode: matched.postal_code,
        profilePhoto: matched.profile_photo,
        designation: matched.designation,
        department: matched.department
      };
    } else {
      const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
      const matched = list.find(w => (w.emailAddress || '').toLowerCase().trim() === target || ((w as any).email || '').toLowerCase().trim() === target);
      if (!matched) return null;
      return {
        ...matched,
        mustChangePassword: matched.mustChangePassword ?? false,
        profileCompleted: isProfileCompleted(matched.profileCompleted, matched.mustChangePassword, matched.pinStatus, matched.temporaryPin)
      };
    }
  },

  // Delete Worker
  async deleteWorker(workerId: string): Promise<void> {
    if (supabase) {
      try {
        await supabase.from('workers').delete().eq('id', workerId);
      } catch (err) {
        console.error('[employeeService] Error deleting worker in Supabase:', err);
      }
    }
    const list = getLocalData<Worker[]>('workers', INITIAL_WORKERS);
    const updated = list.filter(w => w.id !== workerId);
    setLocalData('workers', updated);
    syncService.queueChange('workers', 'delete', { id: workerId } as any);
  },

  async deleteEmployee(employeeId: string): Promise<void> {
    return this.deleteWorker(employeeId);
  }
};

export const workerService = employeeService;
export default employeeService;
