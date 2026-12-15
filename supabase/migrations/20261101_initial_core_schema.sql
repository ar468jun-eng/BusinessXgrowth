-- ====================================================================
-- Migration: 20261101_initial_core_schema.sql
-- Application: Business & Wages
-- Description: Baseline schema establishing core business tables,
--              employee records, attendance, wages, email logs, and
--              real-time chat messaging with RLS policies and indexes.
-- ====================================================================

-- Enable UUID extension if not already enabled
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ====================================================================
-- 1. Table: businesses
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.businesses (
    code TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT,
    email TEXT,
    mobile TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    country TEXT,
    postal_code TEXT,
    default_payment_type TEXT,
    owner_name TEXT,
    owner_email TEXT,
    logo_url TEXT,
    status TEXT DEFAULT 'Approved' CHECK (status IN ('Approved', 'Pending', 'Rejected', 'Suspended')),
    pin TEXT,
    temporary_pin TEXT,
    pin_status TEXT DEFAULT 'Permanent',
    must_change_password BOOLEAN DEFAULT FALSE,
    temporary_pin_created_at TIMESTAMPTZ,
    timezone TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    id TEXT UNIQUE DEFAULT (uuid_generate_v4())::TEXT
);

-- ====================================================================
-- 2. Table: workers
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.workers (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    business_code TEXT REFERENCES public.businesses(code) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    mobile_number TEXT,
    email_address TEXT,
    payment_type TEXT,
    salary_amount NUMERIC(12, 2) DEFAULT 0.00 CHECK (salary_amount >= 0),
    joining_date DATE,
    status TEXT DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive', 'Terminated', 'Suspended', 'Onboarding', 'Probation', 'Invitation Sent', 'Invitation Accepted', 'Invitation Expired')),
    avatar_url TEXT,
    temporary_pin TEXT,
    pin_status TEXT DEFAULT 'Temporary' CHECK (pin_status IN ('Temporary', 'Completed', 'Setup Pending', 'Active', 'Permanent')),
    pin TEXT,
    invitation_token TEXT,
    invitation_status TEXT DEFAULT 'Invitation Sent' CHECK (invitation_status IN ('Invitation Sent', 'Invitation Accepted', 'Accepted', 'Active', 'Invitation Expired', 'Expired', 'Pending')),
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ,
    must_change_password BOOLEAN DEFAULT TRUE,
    temporary_pin_created_at TIMESTAMPTZ,
    profile_completed BOOLEAN DEFAULT FALSE,
    dob DATE,
    city TEXT,
    state TEXT,
    postal_code TEXT,
    profile_photo TEXT,
    designation TEXT,
    department TEXT
);

-- ====================================================================
-- 3. Table: attendance
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.attendance (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    worker_id TEXT REFERENCES public.workers(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    check_in TEXT,
    check_out TEXT,
    status TEXT NOT NULL CHECK (status IN ('Present', 'Absent', 'Half Day', 'Leave', 'On Leave', 'Late', 'Holiday')),
    total_duration TEXT,
    ot_hours TEXT,
    manager_notes TEXT
);

-- ====================================================================
-- 4. Table: corrections
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.corrections (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    worker_id TEXT REFERENCES public.workers(id) ON DELETE CASCADE,
    worker_name TEXT,
    date DATE NOT NULL,
    current_check_in TEXT,
    current_check_out TEXT,
    requested_check_in TEXT,
    requested_check_out TEXT,
    reason TEXT,
    status TEXT DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    created_at TIMESTAMPTZ,
    attendance_id TEXT REFERENCES public.attendance(id) ON DELETE SET NULL,
    processed_by TEXT,
    processed_at TIMESTAMPTZ,
    manager_notes TEXT
);

-- ====================================================================
-- 5. Table: leave_requests
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.leave_requests (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    worker_id TEXT REFERENCES public.workers(id) ON DELETE CASCADE,
    worker_name TEXT,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    type TEXT,
    reason TEXT,
    status TEXT DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    created_at TIMESTAMPTZ
);

-- ====================================================================
-- 6. Table: notifications
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    business_id TEXT,
    user_id TEXT,
    user_role TEXT,
    type TEXT,
    title TEXT,
    message TEXT,
    reference_id TEXT,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ
);

-- ====================================================================
-- 7. Table: live_activities
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.live_activities (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    business_id TEXT,
    worker_id TEXT,
    worker_name TEXT,
    type TEXT,
    activity TEXT,
    time TEXT,
    date DATE,
    duration TEXT
);

-- ====================================================================
-- 8. Table: payments
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.payments (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    worker_id TEXT REFERENCES public.workers(id) ON DELETE CASCADE,
    period_name TEXT,
    period_range TEXT,
    pay_date DATE,
    net_pay NUMERIC(12, 2) DEFAULT 0.00 CHECK (net_pay >= 0),
    base_salary NUMERIC(12, 2) DEFAULT 0.00 CHECK (base_salary >= 0),
    bonus NUMERIC(12, 2) DEFAULT 0.00 CHECK (bonus >= 0),
    advances NUMERIC(12, 2) DEFAULT 0.00 CHECK (advances >= 0),
    deductions NUMERIC(12, 2) DEFAULT 0.00 CHECK (deductions >= 0),
    status TEXT DEFAULT 'Pending' CHECK (status IN ('Pending', 'Paid', 'Processing', 'Failed', 'Cancelled'))
);

-- ====================================================================
-- 9. Table: wage_settings
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.wage_settings (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    business_code TEXT REFERENCES public.businesses(code) ON DELETE CASCADE,
    approved_leave_paid BOOLEAN DEFAULT FALSE,
    weekly_off_days JSONB DEFAULT '[]'::jsonb,
    currency TEXT DEFAULT '$',
    default_payment_type TEXT,
    date_format TEXT DEFAULT 'YYYY-MM-DD',
    timezone TEXT DEFAULT 'UTC',
    notification_preferences JSONB DEFAULT '{"email": true, "push": true}'::jsonb,
    future_payroll_rules JSONB,
    future_tax_rules JSONB,
    future_regional_preferences JSONB
);

-- ====================================================================
-- 10. Table: wage_snapshots
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.wage_snapshots (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    business_code TEXT REFERENCES public.businesses(code) ON DELETE CASCADE,
    month TEXT NOT NULL,
    status TEXT DEFAULT 'Draft' CHECK (status IN ('Draft', 'Approved', 'Processed', 'Paid', 'Generated', 'Closed')),
    approved_leave_paid BOOLEAN DEFAULT FALSE,
    weekly_off_days JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ,
    employee_wages JSONB DEFAULT '[]'::jsonb
);

-- ====================================================================
-- 11. Table: feedback
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.feedback (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    type TEXT,
    subject TEXT,
    message TEXT,
    business_code TEXT,
    user_id TEXT,
    user_name TEXT,
    created_at TIMESTAMPTZ
);

-- ====================================================================
-- 12. Table: email_logs
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.email_logs (
    id TEXT PRIMARY KEY,
    recipient TEXT,
    email_type TEXT,
    subject TEXT,
    status TEXT,
    created_at TIMESTAMPTZ,
    error_message TEXT,
    retry_count INTEGER DEFAULT 0
);

-- ====================================================================
-- 13. Table: conversations (Real-Time Two-Way Chat)
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.conversations (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    business_id TEXT,
    business_code TEXT REFERENCES public.businesses(code) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ====================================================================
-- 14. Table: conversation_participants
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.conversation_participants (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    conversation_id TEXT REFERENCES public.conversations(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    worker_id TEXT REFERENCES public.workers(id) ON DELETE CASCADE,
    user_role TEXT NOT NULL CHECK (user_role IN ('admin', 'worker')),
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    last_read_at TIMESTAMPTZ
);

-- ====================================================================
-- 15. Table: chat_messages
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.chat_messages (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    conversation_id TEXT REFERENCES public.conversations(id) ON DELETE CASCADE,
    business_code TEXT,
    sender_user_id TEXT NOT NULL,
    sender_worker_id TEXT,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('admin', 'worker')),
    message TEXT NOT NULL,
    message_type TEXT DEFAULT 'text' CHECK (message_type IN ('text', 'image', 'system')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    is_deleted BOOLEAN DEFAULT FALSE,
    is_read BOOLEAN DEFAULT FALSE,
    read_at TIMESTAMPTZ
);

-- ====================================================================
-- Indexes for High Performance Querying
-- ====================================================================
CREATE INDEX IF NOT EXISTS idx_businesses_emails ON public.businesses (email, owner_email);
CREATE INDEX IF NOT EXISTS idx_businesses_mobile ON public.businesses (mobile);
CREATE INDEX IF NOT EXISTS idx_workers_business ON public.workers (business_code);
CREATE INDEX IF NOT EXISTS idx_workers_mobile ON public.workers (mobile_number);
CREATE INDEX IF NOT EXISTS idx_workers_email ON public.workers (email_address);
CREATE INDEX IF NOT EXISTS idx_attendance_worker_date ON public.attendance (worker_id, date);
CREATE INDEX IF NOT EXISTS idx_corrections_worker ON public.corrections (worker_id);
CREATE INDEX IF NOT EXISTS idx_corrections_attendance ON public.corrections (attendance_id);
CREATE INDEX IF NOT EXISTS idx_leave_requests_worker ON public.leave_requests (worker_id);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications (business_id, user_id, user_role);
CREATE INDEX IF NOT EXISTS idx_live_activities_business ON public.live_activities (business_id);
CREATE INDEX IF NOT EXISTS idx_payments_worker ON public.payments (worker_id);
CREATE INDEX IF NOT EXISTS idx_wage_settings_business ON public.wage_settings (business_code);
CREATE INDEX IF NOT EXISTS idx_wage_snapshots_business ON public.wage_snapshots (business_code, month);
CREATE INDEX IF NOT EXISTS idx_feedback_business ON public.feedback (business_code);
CREATE INDEX IF NOT EXISTS idx_email_logs_recipient ON public.email_logs (recipient);
CREATE INDEX IF NOT EXISTS idx_conversations_business ON public.conversations (business_code);
CREATE INDEX IF NOT EXISTS idx_conversation_participants_convo ON public.conversation_participants (conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversation_participants_worker ON public.conversation_participants (worker_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_convo ON public.chat_messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender ON public.chat_messages (sender_user_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_business ON public.chat_messages (business_code);

-- ====================================================================
-- Enable Row Level Security (RLS) on all Core Tables
-- ====================================================================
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
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- ====================================================================
-- RLS Policies
-- ====================================================================
CREATE POLICY "Enable read/write access for all users on businesses"
ON public.businesses FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on workers"
ON public.workers FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on attendance"
ON public.attendance FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on corrections"
ON public.corrections FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on leave_requests"
ON public.leave_requests FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on notifications"
ON public.notifications FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on live_activities"
ON public.live_activities FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on payments"
ON public.payments FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on wage_settings"
ON public.wage_settings FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on wage_snapshots"
ON public.wage_snapshots FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on feedback"
ON public.feedback FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on email_logs"
ON public.email_logs FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on conversations"
ON public.conversations FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on conversation_participants"
ON public.conversation_participants FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on chat_messages"
ON public.chat_messages FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
