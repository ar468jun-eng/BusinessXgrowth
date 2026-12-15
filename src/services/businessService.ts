import { supabase, getLocalData, setLocalData, INITIAL_BUSINESSES, hashPin } from './supabaseClient';
import { Business } from '../types';
import { syncService } from './syncService';

export const businessService = {
  // Check if email already exists
  async checkEmailExists(email: string): Promise<boolean> {
    const cleanEmail = email.toLowerCase().trim();
    if (supabase) {
      const { data, error } = await supabase
        .from('businesses')
        .select('id')
        .or(`email.ilike.${cleanEmail},owner_email.ilike.${cleanEmail}`)
        .limit(1);
      if (error) {
        console.error('Error checking email existence:', error);
      }
      return !!data && data.length > 0;
    } else {
      const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
      return list.some(
        b =>
          b.email.toLowerCase() === cleanEmail ||
          b.ownerEmail.toLowerCase() === cleanEmail
      );
    }
  },

  // Check if mobile number already exists
  async checkMobileExists(mobile: string): Promise<boolean> {
    const cleanMobile = mobile.trim();
    if (supabase) {
      const { data, error } = await supabase
        .from('businesses')
        .select('id')
        .eq('mobile', cleanMobile)
        .limit(1);
      if (error) {
        console.error('Error checking mobile existence:', error);
      }
      return !!data && data.length > 0;
    } else {
      const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
      return list.some(b => b.mobile === cleanMobile);
    }
  },

  // Generate a standardized sequential business code like "BIZ000001"
  async generateNextBusinessCode(): Promise<string> {
    try {
      const response = await fetch('/api/business/next-code');
      if (response.ok) {
        const data = await response.json();
        if (data && data.code) {
          return data.code;
        }
      }
    } catch (err) {
      console.warn('[businessService] Backend next-code API not available or errored, falling back to local generation:', err);
    }

    let allCodes: string[] = [];
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('businesses')
          .select('code');
        if (data && !error) {
          allCodes = data.map(b => b.code);
        }
      } catch (err) {
        console.error('Error fetching businesses for code generation:', err);
      }
    }
    
    const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
    const localCodes = list.map(b => b.code);
    allCodes = [...new Set([...allCodes, ...localCodes])];

    let maxNum = 0;
    const bizPattern = /^BIZ(\d+)$/i;
    for (const code of allCodes) {
      if (code) {
        const match = code.trim().match(bizPattern);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) {
            maxNum = num;
          }
        }
      }
    }

    const nextNum = maxNum + 1;
    return `BIZ${String(nextNum).padStart(6, '0')}`;
  },

  // Register a Business (strictly authenticated INSERT matching RLS bw_business_owner_insert_own)
  async register(biz: Omit<Business, 'id'> & { id?: string; authUserId?: string; pin?: string }): Promise<Business> {
    const todayStr = new Date().toISOString().split('T')[0];
    const hashedPin = biz.pin ? hashPin(biz.pin) : undefined;
    let activeCode = (biz.code || '').toUpperCase().trim();
    let resolvedAuthUserId = biz.authUserId;
    let resolvedOwnerEmail = (biz.ownerEmail || biz.email || '').toLowerCase().trim();

    if (supabase) {
      // 1. Verify an active Supabase Auth session is established before inserting (required by RLS auth.uid() IS NOT NULL)
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      const sessionUser = sessionData?.session?.user;
      if (sessionError || !sessionUser?.id || !sessionUser.email) {
        const err = new Error(
          'Authenticated Supabase session is not active yet. Email confirmation may be required before inserting the business record.'
        ) as Error & { code?: string };
        err.code = 'RLS_SESSION_REQUIRED';
        throw err;
      }

      // 2. Enforce exact alignment with RLS policy bw_business_owner_insert_own:
      //    - auth.uid() IS NOT NULL
      //    - businesses.auth_user_id = auth.uid()
      //    - businesses.owner_email matches authenticated JWT email
      resolvedAuthUserId = sessionUser.id;
      resolvedOwnerEmail = sessionUser.email.toLowerCase().trim();

      const buildDbData = (codeValue: string): Record<string, any> => ({
        id: resolvedAuthUserId,
        auth_user_id: resolvedAuthUserId,
        code: codeValue,
        name: biz.name.trim(),
        type: biz.type || null,
        email: (biz.email || resolvedOwnerEmail).toLowerCase().trim(),
        mobile: biz.mobile || null,
        address: biz.address || '',
        city: biz.city || '',
        state: biz.state || '',
        country: biz.country || biz.countryName || 'India',
        postal_code: biz.postalCode || '',
        default_payment_type: biz.defaultPaymentType || 'Daily Wage',
        owner_name: biz.ownerName || null,
        owner_email: resolvedOwnerEmail,
        logo_url: biz.logoUrl || null,
        status: biz.status || 'Approved',
        pin: hashedPin || null,
        timezone: biz.timezone || 'Asia/Kolkata',
        created_at: new Date().toISOString(),
      });

      const protectedCols = new Set(['id', 'auth_user_id', 'code', 'name', 'owner_email']);
      let insertedRow: any = null;
      let lastInsertError: any = null;

      // Retry up to 3 times if a generated business code collides with an existing row (23505)
      for (let codeAttempt = 0; codeAttempt < 3; codeAttempt++) {
        const workingPayload = buildDbData(activeCode);
        let attemptSuccess = false;

        for (let schemaAttempt = 0; schemaAttempt < 12; schemaAttempt++) {
          // Use INSERT (never UPSERT) so PostgreSQL evaluates only bw_business_owner_insert_own & bw_business_owner_select_own
          const { data: insertData, error: insertError } = await supabase
            .from('businesses')
            .insert([workingPayload])
            .select('code, id, name, auth_user_id, owner_email')
            .single();

          if (!insertError && insertData) {
            insertedRow = insertData;
            attemptSuccess = true;
            break;
          }

          lastInsertError = insertError;
          const errMsg = String(insertError?.message || '');

          // If an optional non-RLS column does not exist in remote schema cache, strip only that optional column and retry
          const missingColMatch = errMsg.match(/Could not find the '([^']+)' column of 'businesses' in the schema cache/i);
          if (missingColMatch?.[1] && !protectedCols.has(missingColMatch[1]) && missingColMatch[1] in workingPayload) {
            delete workingPayload[missingColMatch[1]];
            continue;
          }

          // Handle unique constraint collision on code (23505) by generating a fresh non-colliding code
          if (insertError?.code === '23505' && errMsg.toLowerCase().includes('code') && codeAttempt < 2) {
            const randSuffix = String(Math.floor(100000 + Math.random() * 900000));
            activeCode = `BIZ${randSuffix}`;
            break;
          }

          // Any RLS violation or non-recoverable error surfaces immediately
          console.error('Failed to insert business record into Supabase:', insertError);
          throw insertError;
        }

        if (attemptSuccess) break;
      }

      if (!insertedRow) {
        console.error('Failed to insert business record into Supabase:', lastInsertError);
        throw lastInsertError || new Error('Failed to insert business record into Supabase.');
      }

      // Verify the newly inserted record is readable under bw_business_owner_select_own
      const { data: verifiedBiz, error: verifyError } = await supabase
        .from('businesses')
        .select('code, id, name, auth_user_id, owner_email')
        .eq('code', activeCode)
        .maybeSingle();

      if (verifyError || !verifiedBiz) {
        const errMsg =
          verifyError?.message ||
          `Verification failed: Business with code ${activeCode} not readable after insert under RLS.`;
        console.error(errMsg);
        throw new Error(errMsg);
      }
    }

    const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
    const newBiz: Business = {
      ...biz,
      id: resolvedAuthUserId || biz.id || (activeCode ? `b-${activeCode.toLowerCase()}` : `b-${Date.now()}`),
      authUserId: resolvedAuthUserId,
      code: activeCode,
      email: (biz.email || resolvedOwnerEmail).toLowerCase().trim(),
      ownerEmail: resolvedOwnerEmail,
      status: biz.status || 'Approved',
      countryName: biz.countryName || 'India',
      countryCode: biz.countryCode || '+91',
      mobileNumber: biz.mobileNumber || biz.mobile,
      fullPhoneNumber: biz.fullPhoneNumber || `${biz.countryCode || '+91'}${biz.mobileNumber || biz.mobile}`,
      currency: biz.currency || 'INR',
      currencyCode: biz.currencyCode || 'INR',
      currencySymbol: biz.currencySymbol || '₹',
      defaultPaymentType: biz.defaultPaymentType || 'Daily Wage',
      createdAt: todayStr,
      updatedAt: todayStr,
      pin: hashedPin,
    };
    list.push(newBiz);
    setLocalData('businesses', list);

    if (!supabase) {
      syncService.queueChange('businesses', 'upsert', newBiz);
    }
    return newBiz;
  },

  // Get All Businesses (Super Admin)
  async getAllBusinesses(): Promise<Business[]> {
    if (supabase) {
      const { data, error } = await supabase
        .from('businesses')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) {
        console.error('Error fetching all businesses:', error);
        return getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
      }
      if (!data || data.length === 0) {
        return getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
      }
      return data.map((matched: any) => ({
        id: matched.id,
        code: matched.code,
        name: matched.name,
        type: matched.type,
        email: matched.email,
        mobile: matched.mobile,
        countryName: matched.country_name || matched.country || 'India',
        countryCode: matched.country_code || '+91',
        mobileNumber: matched.mobile_number || matched.mobile,
        fullPhoneNumber: matched.full_phone_number || `${matched.country_code || '+91'}${matched.mobile_number || matched.mobile}`,
        address: matched.address,
        city: matched.city,
        state: matched.state,
        country: matched.country || 'India',
        postalCode: matched.postal_code,
        defaultPaymentType: matched.default_payment_type || matched.defaultPaymentType || 'Daily Wage',
        ownerName: matched.owner_name,
        ownerEmail: matched.owner_email,
        createdAt: matched.created_at,
        pinStatus: matched.pin_status,
      }));
    } else {
      return getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
    }
  },

  // Get Business by Code
  async getByCode(code: string): Promise<Business | null> {
    if (supabase) {
      const { data, error } = await supabase
        .from('businesses')
        .select('*')
        .eq('code', code.toUpperCase().trim());
      if (error) throw error;
      if (!data || data.length === 0) return null;
      const matched = data[0];
      return {
        id: matched.id,
        code: matched.code,
        name: matched.name,
        type: matched.type,
        email: matched.email,
        mobile: matched.mobile,
        countryName: matched.country_name || matched.country || 'India',
        countryCode: matched.country_code || '+91',
        mobileNumber: matched.mobile_number || matched.mobile,
        fullPhoneNumber: matched.full_phone_number || `${matched.country_code || '+91'}${matched.mobile_number || matched.mobile}`,
        address: matched.address,
        city: matched.city,
        state: matched.state,
        country: matched.country || 'India',
        postalCode: matched.postal_code,
        currency: matched.currency || 'INR',
        currencyCode: matched.currency_code || 'INR',
        currencySymbol: matched.currency_symbol || '₹',
        defaultPaymentType: matched.default_payment_type || 'Daily',
        ownerName: matched.owner_name,
        ownerEmail: matched.owner_email,
        logoUrl: matched.logo_url,
        status: matched.status,
        createdAt: matched.created_at,
        pin: matched.pin,
        timezone: matched.timezone
      };
    } else {
      const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
      const matched = list.find(b => b.code.toUpperCase().trim() === code.toUpperCase().trim());
      if (!matched) return null;
      return {
        ...matched,
        countryName: matched.countryName || 'India',
        countryCode: matched.countryCode || '+91',
        mobileNumber: matched.mobileNumber || matched.mobile,
        fullPhoneNumber: matched.fullPhoneNumber || `${matched.countryCode || '+91'}${matched.mobileNumber || matched.mobile}`,
        currency: matched.currency || 'INR',
        currencyCode: matched.currencyCode || 'INR',
        currencySymbol: matched.currencySymbol || '₹',
        defaultPaymentType: matched.defaultPaymentType || 'Daily'
      };
    }
  },

  // Find Business Owner by Email or Mobile or Full Phone Number
  async findOwnerByCredentials(emailOrMobile: string, pin: string, verifyPinInDb: boolean = true): Promise<Business | null> {
    const hashed = hashPin(pin);
    const target = emailOrMobile.toLowerCase().trim();
    const isEmail = target.includes('@');
    const digitsOnly = target.replace(/[^\d]/g, '');
    const cleanTarget = target.replace(/["'()]/g, '');

    if (supabase) {
      let matchedList: any[] = [];

      if (isEmail) {
        // Query businesses table using PostgREST ilike on email fields ONLY
        const { data, error } = await supabase
          .from('businesses')
          .select('*')
          .or(`owner_email.ilike.${cleanTarget},email.ilike.${cleanTarget}`);

        if (!error && data && data.length > 0) {
          matchedList = data;
        } else {
          // Direct fallback check if .or failed or returned zero
          const { data: ownerData } = await supabase.from('businesses').select('*').ilike('owner_email', cleanTarget);
          if (ownerData && ownerData.length > 0) {
            matchedList = ownerData;
          } else {
            const { data: emailData } = await supabase.from('businesses').select('*').ilike('email', cleanTarget);
            if (emailData && emailData.length > 0) matchedList = emailData;
          }
        }
      } else {
        // Query businesses table on mobile/phone fields ONLY
        const { data, error } = await supabase
          .from('businesses')
          .select('*')
          .or(`mobile.eq.${cleanTarget},mobile_number.eq.${cleanTarget},full_phone_number.eq.${cleanTarget}`);

        if (!error && data && data.length > 0) {
          matchedList = data;
        } else if (digitsOnly.length >= 7) {
          const { data: allBiz } = await supabase.from('businesses').select('*');
          if (allBiz) {
            matchedList = allBiz.filter(b => {
              const bMobile = (b.mobile || '').replace(/[^\d]/g, '');
              const bMobileNum = (b.mobile_number || '').replace(/[^\d]/g, '');
              const bFullPhone = (b.full_phone_number || '').replace(/[^\d]/g, '');
              return (
                (bMobile.length >= 7 && bMobile.endsWith(digitsOnly)) ||
                (bMobileNum.length >= 7 && bMobileNum.endsWith(digitsOnly)) ||
                (bFullPhone.length >= 7 && bFullPhone.endsWith(digitsOnly))
              );
            });
          }
        }
      }

      if (matchedList.length > 0) {
        const matched = matchedList.find(b => 
          !verifyPinInDb || 
          b.pin === hashed || 
          b.pin === pin || 
          b.temporary_pin === pin || 
          b.temporary_pin === hashed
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
            code: matched.code,
            name: matched.name,
            type: matched.type,
            email: matched.email,
            mobile: matched.mobile,
            countryName: matched.country_name || matched.country || 'India',
            countryCode: matched.country_code || '+91',
            mobileNumber: matched.mobile_number || matched.mobile,
            fullPhoneNumber: matched.full_phone_number || `${matched.country_code || '+91'}${matched.mobile_number || matched.mobile}`,
            address: matched.address,
            city: matched.city,
            state: matched.state,
            country: matched.country || 'India',
            postalCode: matched.postal_code,
            currency: matched.currency || 'INR',
            currencyCode: matched.currency_code || 'INR',
            currencySymbol: matched.currency_symbol || '₹',
            defaultPaymentType: matched.default_payment_type || 'Daily',
            ownerName: matched.owner_name,
            ownerEmail: matched.owner_email,
            logoUrl: matched.logo_url,
            status: matched.status,
            createdAt: matched.created_at,
            pin: matched.pin,
            timezone: matched.timezone,
            temporaryPin: matched.temporary_pin,
            pinStatus: matched.pin_status || (matched.must_change_password ? 'Temporary' : 'Permanent'),
            mustChangePassword: matched.must_change_password ?? false,
            temporaryPinCreatedAt: matched.temporary_pin_created_at
          };
        }
      }
    }

    const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
    const matched = list.find(b => {
      const matchPin = !verifyPinInDb || b.pin === hashed || b.pin === pin || b.temporaryPin === pin || b.temporaryPin === hashed;
      if (!matchPin) return false;

      if (isEmail) {
        const bOwnerEmail = (b.ownerEmail || '').toLowerCase().trim();
        const bEmail = (b.email || '').toLowerCase().trim();
        return (bOwnerEmail && bOwnerEmail === target) || (bEmail && bEmail === target);
      } else {
        const bMobile = (b.mobile || '').trim();
        const bMobileNumber = (b.mobileNumber || '').trim();
        const bFullPhone = (b.fullPhoneNumber || '').replace(/[^\d+]/g, '');
        const bMobileDigits = (b.mobileNumber || b.mobile || '').replace(/[^\d]/g, '');
        const bFullDigits = (b.fullPhoneNumber || '').replace(/[^\d]/g, '');

        return (
          bMobile === target ||
          bMobileNumber === target ||
          bFullPhone === target ||
          (digitsOnly.length >= 7 && (bMobileDigits.endsWith(digitsOnly) || bFullDigits.endsWith(digitsOnly)))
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
      mobileNumber: matched.mobileNumber || matched.mobile,
      fullPhoneNumber: matched.fullPhoneNumber || `${matched.countryCode || '+91'}${matched.mobileNumber || matched.mobile}`,
      currency: matched.currency || 'INR',
      currencyCode: matched.currencyCode || 'INR',
      currencySymbol: matched.currencySymbol || '₹',
      defaultPaymentType: matched.defaultPaymentType || 'Daily',
      mustChangePassword: matched.mustChangePassword ?? (matched.pinStatus === 'Temporary')
    };
  },

  // Update Business Profile
  async updateBusiness(code: string, updates: Partial<Business>): Promise<Business> {
    const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
    const idx = list.findIndex(b => b.code.toUpperCase().trim() === code.toUpperCase().trim());
    if (idx === -1) throw new Error('Business not found');
    const todayStr = new Date().toISOString().split('T')[0];
    const updated = { ...list[idx], ...updates, updatedAt: todayStr };
    list[idx] = updated;
    setLocalData('businesses', list);

    syncService.queueChange('businesses', 'upsert', updated);
    return updated;
  },

  // Set Temporary PIN for Business Owner
  async setTemporaryPin(code: string, tempPin: string, hashedTempPin: string): Promise<void> {
    const todayIso = new Date().toISOString();
    if (supabase) {
      try {
        const { error } = await supabase
          .from('businesses')
          .update({
            pin: hashedTempPin
          })
          .eq('code', code);
        if (error) {
          console.warn('[businessService] Supabase update pin error:', error);
        }
      } catch (err) {
        console.warn('[businessService] Failed updating temporary pin in Supabase:', err);
      }
    }

    const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
    const idx = list.findIndex(b => b.code.toUpperCase().trim() === code.toUpperCase().trim());
    if (idx >= 0) {
      list[idx].pin = hashedTempPin;
      list[idx].temporaryPin = tempPin;
      list[idx].pinStatus = 'Temporary';
      list[idx].mustChangePassword = true;
      list[idx].temporaryPinCreatedAt = todayIso;
      setLocalData('businesses', list);
      syncService.queueChange('businesses', 'upsert', list[idx]);
    }
  },

  // Clear Temporary PIN for Business Owner
  async clearTemporaryPin(code: string): Promise<void> {
    const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
    const idx = list.findIndex(b => b.code.toUpperCase().trim() === code.toUpperCase().trim());
    if (idx >= 0) {
      list[idx].temporaryPin = undefined;
      list[idx].pinStatus = 'Permanent';
      list[idx].mustChangePassword = false;
      list[idx].temporaryPinCreatedAt = undefined;
      setLocalData('businesses', list);
      syncService.queueChange('businesses', 'upsert', list[idx]);
    }
  },

  // Update Owner Security PIN
  async updateOwnerPin(code: string, newPin: string): Promise<void> {
    const hashed = hashPin(newPin);

    if (supabase) {
      try {
        const { error } = await supabase
          .from('businesses')
          .update({
            pin: hashed
          })
          .eq('code', code);
        if (error) {
          console.warn('[businessService] Supabase update pin error:', error);
        }
      } catch (err) {
        console.warn('[businessService] Failed updating owner pin in Supabase:', err);
      }
    }

    const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
    const idx = list.findIndex(b => b.code.toUpperCase().trim() === code.toUpperCase().trim());
    if (idx === -1) throw new Error('Business not found');
    list[idx].pin = hashed;
    list[idx].temporaryPin = undefined;
    list[idx].pinStatus = 'Permanent';
    list[idx].mustChangePassword = false;
    list[idx].temporaryPinCreatedAt = undefined;
    setLocalData('businesses', list);

    syncService.queueChange('businesses', 'upsert', list[idx]);
  },

  // Get Business by Owner Email (for PIN recovery)
  async getBusinessByEmail(email: string): Promise<Business | null> {
    const target = email.toLowerCase().trim();
    if (supabase) {
      const { data, error } = await supabase
        .from('businesses')
        .select('*')
        .or(`owner_email.ilike.${target},email.ilike.${target}`)
        .limit(1);
      if (error || !data || data.length === 0) return null;
      const matched = data[0];
      return {
        id: matched.id,
        code: matched.code,
        name: matched.name,
        type: matched.type,
        email: matched.email,
        mobile: matched.mobile,
        address: matched.address,
        city: matched.city,
        state: matched.state,
        country: matched.country,
        postalCode: matched.postal_code,
        defaultPaymentType: matched.default_payment_type,
        ownerName: matched.owner_name,
        ownerEmail: matched.owner_email || matched.email,
        logoUrl: matched.logo_url,
        status: matched.status,
        createdAt: matched.created_at,
        pin: matched.pin,
        timezone: matched.timezone,
        temporaryPin: matched.temporary_pin,
        pinStatus: matched.pin_status,
        mustChangePassword: matched.must_change_password
      };
    } else {
      const list = getLocalData<Business[]>('businesses', INITIAL_BUSINESSES);
      const matched = list.find(b => (b.ownerEmail || '').toLowerCase().trim() === target || (b.email || '').toLowerCase().trim() === target);
      if (!matched) return null;
      return {
        ...matched,
        ownerEmail: matched.ownerEmail || matched.email
      };
    }
  }
};

export default businessService;
