-- ============================================================================
-- Migration: 20261212_wise_payment_records_compat.sql
-- Purpose:   Strictly additive compatibility migration for the EXISTING
--            production Supabase database (`public.wise_payment_records`,
--            `public.wise_payment_audit`, `public.business_subscriptions`,
--            `public.businesses`).
--
-- Preservation Guarantees:
--   - Does NOT DROP, recreate, rename, or replace any existing tables,
--     columns, records, foreign keys, or existing RLS policies.
--   - Preserves `user_id UUID`, `admin_verified_by UUID`, `subscription_id UUID`
--     (and its existing FK), `admin_rejection_reason TEXT`,
--     `service_period_start TIMESTAMPTZ`, and `service_period_end TIMESTAMPTZ`.
--   - Preserves `public.wise_payment_audit` in full.
--   - Preserves existing RLS policies:
--       * wise_customer_select_own
--       * wise_customer_submit_own
--       * wise_customer_view_own_audit
--   - Updates ONLY real existing columns on `public.business_subscriptions`:
--       status, current_period_start, current_period_end,
--       next_charge_at, last_payment_id, updated_at.
--   - Preserves all existing Razorpay tables, Edge Functions, and 7-day trial logic.
--
-- REVIEW CAREFULLY BEFORE APPLYING TO PRODUCTION SUPABASE.
-- ============================================================================

-- 1. Idempotent updated_at trigger helper (only if missing)
CREATE OR REPLACE FUNCTION public.bw_wise_compat_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. ADDITIVE COLUMNS ON EXISTING public.wise_payment_records
--    Uses ALTER TABLE ... ADD COLUMN IF NOT EXISTS only.
--    Keeps user_id UUID, admin_verified_by UUID, subscription_id UUID (with FK),
--    admin_rejection_reason, service_period_start, service_period_end intact.
-- ============================================================================
ALTER TABLE public.wise_payment_records
  ADD COLUMN IF NOT EXISTS customer_email TEXT,
  ADD COLUMN IF NOT EXISTS business_code TEXT,
  ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'wise_payment_link',
  ADD COLUMN IF NOT EXISTS wise_payment_url TEXT DEFAULT 'https://wise.com/pay/r/ATCotBV4tLzGhek',
  ADD COLUMN IF NOT EXISTS customer_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS customer_note TEXT,
  ADD COLUMN IF NOT EXISTS admin_review_note TEXT;

-- Add foreign key business_code -> public.businesses(code) safely if missing
-- Nullable column ensures any existing rows remain valid; ON DELETE CASCADE matches core schema
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_wise_payment_records_business_code'
      AND conrelid = 'public.wise_payment_records'::regclass
  ) THEN
    ALTER TABLE public.wise_payment_records
      ADD CONSTRAINT fk_wise_payment_records_business_code
      FOREIGN KEY (business_code)
      REFERENCES public.businesses(code)
      ON DELETE CASCADE
      NOT VALID;
    ALTER TABLE public.wise_payment_records
      VALIDATE CONSTRAINT fk_wise_payment_records_business_code;
  END IF;
END
$$;

-- Helpful additive indexes (IF NOT EXISTS)
CREATE INDEX IF NOT EXISTS idx_wise_payment_records_business_code
  ON public.wise_payment_records(business_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wise_payment_records_status
  ON public.wise_payment_records(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wise_payment_records_customer_email
  ON public.wise_payment_records(LOWER(customer_email));
CREATE INDEX IF NOT EXISTS idx_wise_payment_records_subscription_id
  ON public.wise_payment_records(subscription_id);

-- Ensure updated_at trigger exists without replacing unrelated triggers
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'trg_wise_payment_records_compat_updated_at'
      AND tgrelid = 'public.wise_payment_records'::regclass
  ) THEN
    CREATE TRIGGER trg_wise_payment_records_compat_updated_at
      BEFORE UPDATE ON public.wise_payment_records
      FOR EACH ROW EXECUTE FUNCTION public.bw_wise_compat_set_updated_at();
  END IF;
END
$$;

-- ============================================================================
-- 3. ADDITIVE RLS POLICIES (PRESERVES ALL EXISTING CUSTOMER POLICIES!)
--    Existing preserved policies (NEVER dropped or altered):
--      - wise_customer_select_own
--      - wise_customer_submit_own
--      - wise_customer_view_own_audit
-- ============================================================================
ALTER TABLE public.wise_payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wise_payment_audit ENABLE ROW LEVEL SECURITY;

-- Service role full access on wise_payment_records (for server-side payment creation)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'wise_payment_records'
      AND policyname = 'wise_service_role_all'
  ) THEN
    CREATE POLICY wise_service_role_all
      ON public.wise_payment_records
      FOR ALL
      TO service_role
      USING (TRUE)
      WITH CHECK (TRUE);
  END IF;
END
$$;

-- Authorized Super Admin (strictly business.wages@gmail.com) SELECT all Wise payment records
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'wise_payment_records'
      AND policyname = 'wise_superadmin_select_all'
  ) THEN
    CREATE POLICY wise_superadmin_select_all
      ON public.wise_payment_records
      FOR SELECT
      TO authenticated
      USING (
        LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'business.wages@gmail.com'
      );
  END IF;
END
$$;

-- Authorized Super Admin (strictly business.wages@gmail.com) UPDATE Wise payment records
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'wise_payment_records'
      AND policyname = 'wise_superadmin_update_all'
  ) THEN
    CREATE POLICY wise_superadmin_update_all
      ON public.wise_payment_records
      FOR UPDATE
      TO authenticated
      USING (
        LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'business.wages@gmail.com'
      )
      WITH CHECK (
        LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'business.wages@gmail.com'
      );
  END IF;
END
$$;

-- Authorized Super Admin (strictly business.wages@gmail.com) SELECT all Wise audit records
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'wise_payment_audit'
      AND policyname = 'wise_superadmin_view_all_audit'
  ) THEN
    CREATE POLICY wise_superadmin_view_all_audit
      ON public.wise_payment_audit
      FOR SELECT
      TO authenticated
      USING (
        LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'business.wages@gmail.com'
      );
  END IF;
END
$$;

-- Service role full access on wise_payment_audit
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'wise_payment_audit'
      AND policyname = 'wise_service_role_all_audit'
  ) THEN
    CREATE POLICY wise_service_role_all_audit
      ON public.wise_payment_audit
      FOR ALL
      TO service_role
      USING (TRUE)
      WITH CHECK (TRUE);
  END IF;
END
$$;

-- ============================================================================
-- 4. HARDENED ATOMIC APPROVAL / REJECTION FUNCTION (SECURITY DEFINER)
--    - Independently validates authenticated JWT identity (NEVER trusts a
--      caller-supplied email string argument!).
--    - Verifies auth.uid() against auth.users for business.wages@gmail.com.
--    - Locks BOTH public.wise_payment_records AND public.business_subscriptions
--      rows with FOR UPDATE.
--    - Rejects approval if the matching business_subscriptions row is not found.
--    - Prevents duplicate approvals and duplicate 30-day extensions.
--    - Updates ONLY real existing columns on public.business_subscriptions:
--        status, current_period_start, current_period_end,
--        next_charge_at, last_payment_id, updated_at.
--    - Sets last_payment_id = verified Wise payment_reference.
--    - Reuses service_period_start & service_period_end and keeps admin_verified_by UUID.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.review_wise_payment_record(
  p_record_id UUID,
  p_decision TEXT,
  p_review_note TEXT DEFAULT NULL,
  p_service_role_admin_uid UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_jwt_role TEXT;
  v_jwt_email TEXT;
  v_jwt_uid UUID;
  v_verified_admin_uid UUID;
  v_rec public.wise_payment_records%ROWTYPE;
  v_sub public.business_subscriptions%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_period_start TIMESTAMPTZ;
  v_period_end TIMESTAMPTZ;
  v_clean_note TEXT;
BEGIN
  -- 1. Independent JWT & Super Admin identity validation
  v_jwt_role := LOWER(TRIM(COALESCE(
    auth.jwt() ->> 'role',
    current_setting('request.jwt.claim.role', TRUE),
    ''
  )));
  v_jwt_email := LOWER(TRIM(COALESCE(
    auth.jwt() ->> 'email',
    current_setting('request.jwt.claim.email', TRUE),
    ''
  )));
  v_jwt_uid := auth.uid();

  IF v_jwt_role = 'service_role' THEN
    -- Server-side service_role call: still verify admin UUID belongs to business.wages@gmail.com in auth.users
    IF p_service_role_admin_uid IS NOT NULL THEN
      SELECT u.id INTO v_verified_admin_uid
      FROM auth.users u
      WHERE u.id = p_service_role_admin_uid
        AND LOWER(u.email) = 'business.wages@gmail.com'
      LIMIT 1;
    ELSE
      SELECT u.id INTO v_verified_admin_uid
      FROM auth.users u
      WHERE LOWER(u.email) = 'business.wages@gmail.com'
      LIMIT 1;
    END IF;

    IF v_verified_admin_uid IS NULL THEN
      RAISE EXCEPTION 'Unauthorized: Verified auth.users UUID for business.wages@gmail.com not found.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    -- Authenticated JWT context: independently verify BOTH JWT email claim AND auth.users record
    IF v_jwt_uid IS NULL OR v_jwt_email <> 'business.wages@gmail.com' THEN
      RAISE EXCEPTION 'Unauthorized: Only authenticated Super Admin business.wages@gmail.com may approve or reject Wise payments.'
        USING ERRCODE = '42501';
    END IF;

    SELECT u.id INTO v_verified_admin_uid
    FROM auth.users u
    WHERE u.id = v_jwt_uid
      AND LOWER(u.email) = 'business.wages@gmail.com'
    LIMIT 1;

    IF v_verified_admin_uid IS NULL THEN
      RAISE EXCEPTION 'Unauthorized: Authenticated JWT user does not match business.wages@gmail.com.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Invalid decision: must be approve or reject.'
      USING ERRCODE = '22023';
  END IF;

  v_clean_note := NULLIF(TRIM(COALESCE(p_review_note, '')), '');

  -- 2. Lock the Wise payment record row atomically to prevent duplicate processing
  SELECT * INTO v_rec
  FROM public.wise_payment_records
  WHERE id = p_record_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wise payment record not found.'
      USING ERRCODE = 'P0002';
  END IF;

  IF LOWER(COALESCE(v_rec.payment_status, '')) <> 'pending' THEN
    RAISE EXCEPTION 'Duplicate processing prevented: Wise payment % is already %.',
      v_rec.payment_reference, v_rec.payment_status
      USING ERRCODE = '23505';
  END IF;

  -- Server-side amount & currency invariant check
  IF v_rec.amount IS NULL OR v_rec.amount <> 19.99 OR UPPER(COALESCE(v_rec.currency, '')) <> 'USD' THEN
    RAISE EXCEPTION 'Invalid Wise payment amount or currency. Expected 19.99 USD.'
      USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'approve' THEN
    -- 3. Lock the matching business_subscriptions row; REJECT approval if not found!
    IF v_rec.subscription_id IS NOT NULL THEN
      SELECT * INTO v_sub
      FROM public.business_subscriptions
      WHERE id = v_rec.subscription_id
      FOR UPDATE;
    END IF;

    IF NOT FOUND AND v_rec.business_code IS NOT NULL THEN
      SELECT * INTO v_sub
      FROM public.business_subscriptions
      WHERE business_code = v_rec.business_code
      FOR UPDATE;
    END IF;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Approval rejected: Matching business_subscriptions record not found for payment %.',
        v_rec.payment_reference
        USING ERRCODE = 'P0002';
    END IF;

    -- 4. Calculate 30-day period strictly from verified timestamp (or extend active future period by +30d)
    IF LOWER(COALESCE(v_sub.status, '')) = 'active'
       AND v_sub.current_period_end IS NOT NULL
       AND v_sub.current_period_end > v_now THEN
      v_period_start := v_sub.current_period_end;
    ELSE
      v_period_start := v_now;
    END IF;

    v_period_end := v_period_start + INTERVAL '30 days';

    -- 5. Update public.wise_payment_records using existing UUID & service_period_* columns
    UPDATE public.wise_payment_records
    SET
      payment_status = 'approved',
      subscription_id = v_sub.id,
      admin_verified_by = v_verified_admin_uid,
      admin_verified_at = v_now,
      admin_review_note = v_clean_note,
      service_period_start = v_period_start,
      service_period_end = v_period_end,
      updated_at = v_now
    WHERE id = p_record_id;

    -- 6. Update ONLY real existing columns on public.business_subscriptions
    UPDATE public.business_subscriptions
    SET
      status = 'active',
      current_period_start = v_period_start,
      current_period_end = v_period_end,
      next_charge_at = v_period_end,
      last_payment_id = v_rec.payment_reference,
      updated_at = v_now
    WHERE id = v_sub.id;

    RETURN jsonb_build_object(
      'success', TRUE,
      'payment_status', 'approved',
      'payment_reference', v_rec.payment_reference,
      'subscription_id', v_sub.id,
      'admin_verified_by', v_verified_admin_uid,
      'admin_verified_at', v_now,
      'service_period_start', v_period_start,
      'service_period_end', v_period_end,
      'next_charge_at', v_period_end,
      'last_payment_id', v_rec.payment_reference
    );
  ELSE
    -- Reject: NEVER activate or modify public.business_subscriptions
    UPDATE public.wise_payment_records
    SET
      payment_status = 'rejected',
      admin_verified_by = v_verified_admin_uid,
      admin_verified_at = v_now,
      admin_rejection_reason = COALESCE(v_clean_note, 'Payment could not be verified in Wise account'),
      admin_review_note = v_clean_note,
      updated_at = v_now
    WHERE id = p_record_id;

    RETURN jsonb_build_object(
      'success', TRUE,
      'payment_status', 'rejected',
      'payment_reference', v_rec.payment_reference,
      'admin_verified_by', v_verified_admin_uid,
      'admin_verified_at', v_now,
      'admin_rejection_reason', COALESCE(v_clean_note, 'Payment could not be verified in Wise account')
    );
  END IF;
END;
$$;

-- Restrict EXECUTE permissions strictly (NEVER allow anon or PUBLIC)
REVOKE ALL ON FUNCTION public.review_wise_payment_record(UUID, TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_wise_payment_record(UUID, TEXT, TEXT, UUID) TO authenticated, service_role;
