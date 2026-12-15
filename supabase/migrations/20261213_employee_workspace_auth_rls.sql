-- ==============================================================================
-- Business & Wages — Multi-Tenant Employee Workspace Assignment, Auth & RLS Fix
-- ==============================================================================
-- STRICTLY ADDITIVE MIGRATION
-- - Preserves ALL existing tables, columns, rows, Wise & Razorpay integrations,
--   subscriptions, 7-day free trial data, and Super Admin access.
-- - Does NOT DROP, rename, recreate, or truncate any table.
-- - Does NOT delete any business or employee records.
-- ==============================================================================

-- 1. ADDITIVE SCHEMA COLUMNS (Safe IF NOT EXISTS)
-- Link businesses and workers to Supabase Auth UUIDs, store salted scrypt
-- password hashes (never plaintext), and separate human-friendly employee_code
-- from the globally unique primary key workers.id.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS auth_user_id UUID,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS temporary_pin TEXT,
  ADD COLUMN IF NOT EXISTS temporary_pin_created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pin_status TEXT DEFAULT 'Permanent',
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

ALTER TABLE public.workers
  ADD COLUMN IF NOT EXISTS auth_user_id UUID,
  ADD COLUMN IF NOT EXISTS employee_code TEXT,
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS temporary_password_hash TEXT,
  ADD COLUMN IF NOT EXISTS temporary_password_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS temporary_pin_created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS pin_status TEXT DEFAULT 'Temporary',
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN DEFAULT true,
  ADD COLUMN IF NOT EXISTS invitation_status TEXT DEFAULT 'Invited',
  ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS daily_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_salary NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS country_name TEXT,
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS full_phone_number TEXT,
  ADD COLUMN IF NOT EXISTS work_role TEXT,
  ADD COLUMN IF NOT EXISTS work_type TEXT,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact TEXT,
  ADD COLUMN IF NOT EXISTS personal_notes TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- Non-destructive backfill of employee_code for existing rows
UPDATE public.workers
SET employee_code = id
WHERE employee_code IS NULL;

-- 2. LOOKUP & TENANT ISOLATION INDEXES
CREATE INDEX IF NOT EXISTS idx_businesses_auth_user_id
  ON public.businesses (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_businesses_owner_email_lower
  ON public.businesses (LOWER(owner_email))
  WHERE owner_email IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_workers_auth_user_id
  ON public.workers (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_workers_business_code_upper
  ON public.workers (UPPER(TRIM(business_code)));

CREATE INDEX IF NOT EXISTS idx_workers_email_lower
  ON public.workers (LOWER(email_address))
  WHERE email_address IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_workers_business_employee_code
  ON public.workers (UPPER(TRIM(business_code)), employee_code)
  WHERE employee_code IS NOT NULL;

-- 3. NON-RECURSIVE SECURITY DEFINER TENANT HELPER FUNCTIONS
-- Executed with fixed search_path to safely resolve tenant ownership & worker
-- workspace assignment inside RLS policies without infinite recursion.

CREATE OR REPLACE FUNCTION public.bw_current_user_email()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', '')));
$$;

CREATE OR REPLACE FUNCTION public.bw_is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.bw_current_user_email() = 'business.wages@gmail.com';
$$;

CREATE OR REPLACE FUNCTION public.bw_owned_business_codes()
RETURNS SETOF TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT DISTINCT UPPER(TRIM(b.code))
  FROM public.businesses b
  WHERE UPPER(TRIM(b.code)) <> 'SYSTEM'
    AND (
      (auth.uid() IS NOT NULL AND (b.auth_user_id = auth.uid() OR b.id = auth.uid()::TEXT))
      OR (public.bw_current_user_email() <> '' AND (
        LOWER(TRIM(COALESCE(b.owner_email, ''))) = public.bw_current_user_email()
        OR LOWER(TRIM(COALESCE(b.email, ''))) = public.bw_current_user_email()
      ))
    );
$$;

CREATE OR REPLACE FUNCTION public.bw_worker_ids()
RETURNS SETOF TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT w.id
  FROM public.workers w
  WHERE UPPER(TRIM(COALESCE(w.business_code, ''))) <> ''
    AND UPPER(TRIM(COALESCE(w.business_code, ''))) <> 'SYSTEM'
    AND (
      (auth.uid() IS NOT NULL AND (w.auth_user_id = auth.uid() OR w.id = auth.uid()::TEXT))
      OR (public.bw_current_user_email() <> '' AND LOWER(TRIM(COALESCE(w.email_address, ''))) = public.bw_current_user_email())
    );
$$;

CREATE OR REPLACE FUNCTION public.bw_worker_business_codes()
RETURNS SETOF TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT DISTINCT UPPER(TRIM(w.business_code))
  FROM public.workers w
  WHERE w.id IN (SELECT public.bw_worker_ids());
$$;

CREATE OR REPLACE FUNCTION public.bw_user_business_codes()
RETURNS SETOF TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT code FROM public.bw_owned_business_codes()
  UNION
  SELECT code FROM public.bw_worker_business_codes();
$$;

-- 4. ENSURE RLS IS ENABLED ON ALL CORE TENANT TABLES
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wage_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wage_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- 5. REPLACE WIDE-OPEN "Allow all access" POLICIES WITH TENANT-SCOPED RLS
-- Note: Preserves service_role full bypass (built into PostgreSQL/Supabase)
-- and Super Admin access via public.bw_is_super_admin().

-- 5a. public.businesses
DROP POLICY IF EXISTS "Allow all access to businesses" ON public.businesses;
DROP POLICY IF EXISTS "bw_businesses_select" ON public.businesses;
DROP POLICY IF EXISTS "bw_businesses_insert" ON public.businesses;
DROP POLICY IF EXISTS "bw_businesses_update" ON public.businesses;
DROP POLICY IF EXISTS "bw_businesses_delete" ON public.businesses;

CREATE POLICY "bw_businesses_select" ON public.businesses
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(code)) IN (SELECT public.bw_user_business_codes())
  );

CREATE POLICY "bw_businesses_insert" ON public.businesses
  FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_is_super_admin()
    OR (
      UPPER(TRIM(code)) <> 'SYSTEM'
      AND (
        (auth.uid() IS NOT NULL AND (auth_user_id = auth.uid() OR id = auth.uid()::TEXT))
        OR (public.bw_current_user_email() <> '' AND LOWER(TRIM(COALESCE(owner_email, email, ''))) = public.bw_current_user_email())
      )
    )
  );

CREATE POLICY "bw_businesses_update" ON public.businesses
  FOR UPDATE TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(code)) IN (SELECT public.bw_owned_business_codes())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR (
      UPPER(TRIM(code)) IN (SELECT public.bw_owned_business_codes())
      AND UPPER(TRIM(code)) <> 'SYSTEM'
    )
  );

CREATE POLICY "bw_businesses_delete" ON public.businesses
  FOR DELETE TO authenticated
  USING (public.bw_is_super_admin());

-- 5b. public.workers
DROP POLICY IF EXISTS "Allow all access to workers" ON public.workers;
DROP POLICY IF EXISTS "bw_workers_select" ON public.workers;
DROP POLICY IF EXISTS "bw_workers_insert" ON public.workers;
DROP POLICY IF EXISTS "bw_workers_update" ON public.workers;
DROP POLICY IF EXISTS "bw_workers_delete" ON public.workers;

CREATE POLICY "bw_workers_select" ON public.workers
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
    OR id IN (SELECT public.bw_worker_ids())
  );

CREATE POLICY "bw_workers_insert" ON public.workers
  FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_is_super_admin()
    OR (
      UPPER(TRIM(business_code)) <> 'SYSTEM'
      AND UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_workers_update" ON public.workers
  FOR UPDATE TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
    OR id IN (SELECT public.bw_worker_ids())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR (
      UPPER(TRIM(business_code)) <> 'SYSTEM'
      AND (
        UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
        OR (
          id IN (SELECT public.bw_worker_ids())
          AND UPPER(TRIM(business_code)) IN (SELECT public.bw_worker_business_codes())
        )
      )
    )
  );

CREATE POLICY "bw_workers_delete" ON public.workers
  FOR DELETE TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
  );

-- 5c. public.attendance
DROP POLICY IF EXISTS "Allow all access to attendance" ON public.attendance;
DROP POLICY IF EXISTS "bw_attendance_select" ON public.attendance;
DROP POLICY IF EXISTS "bw_attendance_insert" ON public.attendance;
DROP POLICY IF EXISTS "bw_attendance_update" ON public.attendance;
DROP POLICY IF EXISTS "bw_attendance_delete" ON public.attendance;

CREATE POLICY "bw_attendance_select" ON public.attendance
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = attendance.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_attendance_insert" ON public.attendance
  FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = attendance.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_attendance_update" ON public.attendance
  FOR UPDATE TO authenticated
  USING (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = attendance.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = attendance.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_attendance_delete" ON public.attendance
  FOR DELETE TO authenticated
  USING (
    public.bw_is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = attendance.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

-- 5d. public.corrections
DROP POLICY IF EXISTS "Allow all access to corrections" ON public.corrections;
DROP POLICY IF EXISTS "bw_corrections_select" ON public.corrections;
DROP POLICY IF EXISTS "bw_corrections_insert" ON public.corrections;
DROP POLICY IF EXISTS "bw_corrections_update" ON public.corrections;

CREATE POLICY "bw_corrections_select" ON public.corrections
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = corrections.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_corrections_insert" ON public.corrections
  FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = corrections.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_corrections_update" ON public.corrections
  FOR UPDATE TO authenticated
  USING (
    public.bw_is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = corrections.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

-- 5e. public.leave_requests
DROP POLICY IF EXISTS "Allow all access to leave_requests" ON public.leave_requests;
DROP POLICY IF EXISTS "bw_leave_requests_select" ON public.leave_requests;
DROP POLICY IF EXISTS "bw_leave_requests_insert" ON public.leave_requests;
DROP POLICY IF EXISTS "bw_leave_requests_update" ON public.leave_requests;

CREATE POLICY "bw_leave_requests_select" ON public.leave_requests
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = leave_requests.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_leave_requests_insert" ON public.leave_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = leave_requests.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_leave_requests_update" ON public.leave_requests
  FOR UPDATE TO authenticated
  USING (
    public.bw_is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = leave_requests.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

-- 5f. public.payments
DROP POLICY IF EXISTS "Allow all access to payments" ON public.payments;
DROP POLICY IF EXISTS "bw_payments_select" ON public.payments;
DROP POLICY IF EXISTS "bw_payments_write" ON public.payments;

CREATE POLICY "bw_payments_select" ON public.payments
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR worker_id IN (SELECT public.bw_worker_ids())
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = payments.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

CREATE POLICY "bw_payments_write" ON public.payments
  FOR ALL TO authenticated
  USING (
    public.bw_is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = payments.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.workers w
      WHERE w.id = payments.worker_id
        AND UPPER(TRIM(w.business_code)) IN (SELECT public.bw_owned_business_codes())
    )
  );

-- 5g. public.wage_settings & public.wage_snapshots
DROP POLICY IF EXISTS "Allow all access to wage_settings" ON public.wage_settings;
DROP POLICY IF EXISTS "bw_wage_settings_select" ON public.wage_settings;
DROP POLICY IF EXISTS "bw_wage_settings_write" ON public.wage_settings;

CREATE POLICY "bw_wage_settings_select" ON public.wage_settings
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  );

CREATE POLICY "bw_wage_settings_write" ON public.wage_settings
  FOR ALL TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
  );

DROP POLICY IF EXISTS "Allow all access to wage_snapshots" ON public.wage_snapshots;
DROP POLICY IF EXISTS "bw_wage_snapshots_select" ON public.wage_snapshots;
DROP POLICY IF EXISTS "bw_wage_snapshots_write" ON public.wage_snapshots;

CREATE POLICY "bw_wage_snapshots_select" ON public.wage_snapshots
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  );

CREATE POLICY "bw_wage_snapshots_write" ON public.wage_snapshots
  FOR ALL TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_owned_business_codes())
  );

-- 5h. public.notifications & public.live_activities
DROP POLICY IF EXISTS "Allow all access to notifications" ON public.notifications;
DROP POLICY IF EXISTS "bw_notifications_select" ON public.notifications;
DROP POLICY IF EXISTS "bw_notifications_write" ON public.notifications;

CREATE POLICY "bw_notifications_select" ON public.notifications
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_id)) IN (SELECT public.bw_owned_business_codes())
    OR (
      UPPER(TRIM(business_id)) IN (SELECT public.bw_worker_business_codes())
      AND (
        user_id IN (SELECT public.bw_worker_ids())
        OR worker_id IN (SELECT public.bw_worker_ids())
        OR user_id = 'all'
      )
    )
  );

CREATE POLICY "bw_notifications_write" ON public.notifications
  FOR ALL TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_id)) IN (SELECT public.bw_user_business_codes())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_id)) IN (SELECT public.bw_user_business_codes())
  );

DROP POLICY IF EXISTS "Allow all access to live_activities" ON public.live_activities;
DROP POLICY IF EXISTS "bw_live_activities_select" ON public.live_activities;
DROP POLICY IF EXISTS "bw_live_activities_write" ON public.live_activities;

CREATE POLICY "bw_live_activities_select" ON public.live_activities
  FOR SELECT TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  );

CREATE POLICY "bw_live_activities_write" ON public.live_activities
  FOR ALL TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  );

-- 5i. public.conversations, public.conversation_participants, public.chat_messages
DROP POLICY IF EXISTS "Allow all access to conversations" ON public.conversations;
DROP POLICY IF EXISTS "bw_conversations_access" ON public.conversations;

CREATE POLICY "bw_conversations_access" ON public.conversations
  FOR ALL TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  );

DROP POLICY IF EXISTS "Allow all access to conversation_participants" ON public.conversation_participants;
DROP POLICY IF EXISTS "bw_conversation_participants_access" ON public.conversation_participants;

CREATE POLICY "bw_conversation_participants_access" ON public.conversation_participants
  FOR ALL TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  );

DROP POLICY IF EXISTS "Allow all access to chat_messages" ON public.chat_messages;
DROP POLICY IF EXISTS "bw_chat_messages_access" ON public.chat_messages;

CREATE POLICY "bw_chat_messages_access" ON public.chat_messages
  FOR ALL TO authenticated
  USING (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  )
  WITH CHECK (
    public.bw_is_super_admin()
    OR UPPER(TRIM(business_code)) IN (SELECT public.bw_user_business_codes())
  );
