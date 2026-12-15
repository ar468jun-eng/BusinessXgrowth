-- ====================================================================
-- Supabase Master Database Schema
-- File: schema.sql
-- Application: Business & Wages
-- Description: Production-ready master database schema for Business & Wages.
--              Creates all 11 tables with robust data integrity types,
--              automatic UUID fallbacks, value checks, indexes, and
--              development-level RLS policies.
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
-- NOTE: Uses TEXT primary key with UUID default to ensure 100% compatibility
-- with both local-first offline-sync generated IDs and DB-generated values.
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
    check_in TEXT, -- Keeps TEXT to prevent parsing errors on custom time strings from client
    check_out TEXT, -- Keeps TEXT to prevent parsing errors on custom time strings from client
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
    time TEXT, -- Stores active time descriptions or duration formats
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

-- ====================================================================
-- Enable Row Level Security (RLS) on all Tables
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

-- ====================================================================
-- Generate Row Level Security (RLS) Policies
-- [DEVELOPMENT ONLY WARNING]: These policies grant full read/write access
-- to enable quick local and sandbox synchronization testing. For a 
-- production launch, secure these tables using strict authenticated-only or
-- tenant-isolation policies.
-- ====================================================================

-- 1. Policies for public.businesses
CREATE POLICY "Enable read/write access for all users on businesses"
ON public.businesses FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 2. Policies for public.workers
CREATE POLICY "Enable read/write access for all users on workers"
ON public.workers FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 3. Policies for public.attendance
CREATE POLICY "Enable read/write access for all users on attendance"
ON public.attendance FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 4. Policies for public.corrections
CREATE POLICY "Enable read/write access for all users on corrections"
ON public.corrections FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 5. Policies for public.leave_requests
CREATE POLICY "Enable read/write access for all users on leave_requests"
ON public.leave_requests FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 6. Policies for public.notifications
CREATE POLICY "Enable read/write access for all users on notifications"
ON public.notifications FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 7. Policies for public.live_activities
CREATE POLICY "Enable read/write access for all users on live_activities"
ON public.live_activities FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 8. Policies for public.payments
CREATE POLICY "Enable read/write access for all users on payments"
ON public.payments FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 9. Policies for public.wage_settings
CREATE POLICY "Enable read/write access for all users on wage_settings"
ON public.wage_settings FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 10. Policies for public.wage_snapshots
CREATE POLICY "Enable read/write access for all users on wage_snapshots"
ON public.wage_snapshots FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- 11. Policies for public.feedback
CREATE POLICY "Enable read/write access for all users on feedback"
ON public.feedback FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ====================================================================
-- 12. Table: email_logs
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.email_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient TEXT NOT NULL,
    email_type TEXT NOT NULL,
    subject TEXT NOT NULL,
    status TEXT NOT NULL,
    retry_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    provider TEXT NOT NULL DEFAULT 'smtp.gmail.com',
    message_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_bw_email_logs_recipient ON public.email_logs (recipient);
CREATE INDEX IF NOT EXISTS idx_bw_email_logs_status ON public.email_logs (status);
CREATE INDEX IF NOT EXISTS idx_bw_email_logs_created_at ON public.email_logs (created_at DESC);

ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.email_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.email_logs TO service_role;

CREATE POLICY bw_email_logs_service_role_all
ON public.email_logs FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ====================================================================
-- 13. Table: conversations (Full-Time Real-Time Two-Way Chat)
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
-- Indexes for High Performance Chat Retrieval
-- ====================================================================
CREATE INDEX IF NOT EXISTS idx_conversations_business ON public.conversations (business_code);
CREATE INDEX IF NOT EXISTS idx_conversation_participants_convo ON public.conversation_participants (conversation_id);
CREATE INDEX IF NOT EXISTS idx_conversation_participants_worker ON public.conversation_participants (worker_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_convo ON public.chat_messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender ON public.chat_messages (sender_user_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_business ON public.chat_messages (business_code);

-- ====================================================================
-- RLS Policies for Chat System
-- ====================================================================
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Enable read/write access for all users on conversations"
ON public.conversations FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on conversation_participants"
ON public.conversation_participants FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Enable read/write access for all users on chat_messages"
ON public.chat_messages FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ====================================================================
-- 15. Razorpay Exclusive Payment Gateway Infrastructure
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.razorpay_settings (
    id TEXT PRIMARY KEY DEFAULT 'default',
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    environment TEXT NOT NULL DEFAULT 'TEST' CHECK (environment IN ('TEST', 'LIVE')),
    test_key_id TEXT,
    test_key_secret TEXT,
    test_webhook_secret TEXT,
    live_key_id TEXT,
    live_key_secret TEXT,
    live_webhook_secret TEXT,
    last_verified_at TIMESTAMPTZ,
    last_verification_status TEXT DEFAULT 'PENDING' CHECK (last_verification_status IN ('SUCCESS', 'FAILED', 'PENDING')),
    last_verification_error TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by TEXT NOT NULL DEFAULT 'SYSTEM'
);

CREATE TABLE IF NOT EXISTS public.payment_orders (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    order_id TEXT NOT NULL UNIQUE,
    business_code TEXT REFERENCES public.businesses(code) ON DELETE SET NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 100),
    amount_in_rupees NUMERIC(10, 2) NOT NULL CHECK (amount_in_rupees >= 1),
    currency TEXT NOT NULL DEFAULT 'INR',
    environment TEXT NOT NULL DEFAULT 'TEST' CHECK (environment IN ('TEST', 'LIVE')),
    status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PAID', 'FAILED', 'EXPIRED', 'REFUNDED')),
    receipt TEXT,
    customer_email TEXT,
    customer_phone TEXT,
    notes JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.payment_verifications (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    order_id TEXT NOT NULL REFERENCES public.payment_orders(order_id) ON DELETE CASCADE,
    payment_id TEXT NOT NULL UNIQUE,
    signature TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('VERIFIED', 'FAILED')),
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verified_by TEXT NOT NULL DEFAULT 'SERVER',
    error_message TEXT
);

CREATE TABLE IF NOT EXISTS public.webhook_events (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    event_id TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    provider TEXT NOT NULL DEFAULT 'RAZORPAY',
    payload JSONB NOT NULL,
    processed BOOLEAN NOT NULL DEFAULT FALSE,
    processed_at TIMESTAMPTZ,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_business ON public.payment_orders(business_code);
CREATE INDEX IF NOT EXISTS idx_payment_orders_status ON public.payment_orders(status);
CREATE INDEX IF NOT EXISTS idx_payment_orders_env ON public.payment_orders(environment);
CREATE INDEX IF NOT EXISTS idx_payment_verifications_order ON public.payment_verifications(order_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_processed ON public.webhook_events(processed, event_type);

ALTER TABLE public.razorpay_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow authenticated read on payment_orders"
ON public.payment_orders FOR SELECT TO authenticated, anon USING (true);

-- ====================================================================
-- 16. Razorpay Monthly Recurring Subscriptions Infrastructure
-- ====================================================================

CREATE TABLE IF NOT EXISTS public.billing_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    razorpay_plan_id TEXT NOT NULL,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 1.00),
    amount_in_paise INTEGER NOT NULL CHECK (amount_in_paise >= 100),
    currency TEXT NOT NULL DEFAULT 'INR',
    billing_interval TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('monthly', 'yearly')),
    interval_count INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.billing_plans (
    plan_code, name, description, razorpay_plan_id, amount, amount_in_paise, currency, billing_interval, interval_count, is_active
) VALUES 
('monthly_standard_in', 'Standard Business Monthly (India)', 'Full access to attendance tracking, automated payroll, geofencing, and employee management.', 'plan_monthly_in_99', 99.00, 9900, 'INR', 'monthly', 1, TRUE),
('monthly_standard_global', 'Standard Business Monthly (International)', 'International tier with full workforce management features and multi-device access.', 'plan_monthly_global_999', 999.00, 99900, 'INR', 'monthly', 1, TRUE)
ON CONFLICT (plan_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.user_subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL,
    customer_email TEXT NOT NULL,
    business_code TEXT,
    plan_id UUID NOT NULL REFERENCES public.billing_plans(id),
    razorpay_subscription_id TEXT NOT NULL UNIQUE,
    razorpay_customer_id TEXT,
    status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'authenticated', 'active', 'pending', 'halted', 'cancelled', 'completed', 'expired', 'paused')),
    current_cycle_start TIMESTAMPTZ,
    current_cycle_end TIMESTAMPTZ,
    next_billing_at TIMESTAMPTZ,
    total_cycles INTEGER NOT NULL DEFAULT 12,
    cycles_completed INTEGER NOT NULL DEFAULT 0,
    cancel_at_cycle_end BOOLEAN NOT NULL DEFAULT FALSE,
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    last_payment_id TEXT,
    last_payment_amount NUMERIC(10, 2),
    last_payment_at TIMESTAMPTZ,
    last_webhook_event_id TEXT,
    last_webhook_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subscription_payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_subscription_id UUID NOT NULL REFERENCES public.user_subscriptions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    razorpay_payment_id TEXT NOT NULL UNIQUE,
    razorpay_order_id TEXT,
    razorpay_signature TEXT,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    amount_in_paise INTEGER NOT NULL CHECK (amount_in_paise >= 100),
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'captured' CHECK (status IN ('captured', 'failed', 'refunded', 'pending')),
    cycle_number INTEGER NOT NULL DEFAULT 1,
    invoice_id TEXT,
    payment_method TEXT,
    error_code TEXT,
    error_description TEXT,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.razorpay_webhook_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_id TEXT NOT NULL UNIQUE,
    event_type TEXT NOT NULL,
    payload JSONB NOT NULL,
    processed BOOLEAN NOT NULL DEFAULT FALSE,
    processed_at TIMESTAMPTZ,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_user_id ON public.user_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_business ON public.user_subscriptions(business_code);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_status ON public.user_subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_rzp_id ON public.user_subscriptions(razorpay_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_sub_id ON public.subscription_payments(user_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_payment_id ON public.subscription_payments(razorpay_payment_id);
CREATE INDEX IF NOT EXISTS idx_subscription_webhook_event_id ON public.razorpay_webhook_events(event_id);

ALTER TABLE public.billing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.razorpay_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "billing_plans_read" ON public.billing_plans FOR SELECT TO authenticated, anon USING (is_active = TRUE);
CREATE POLICY "billing_plans_service_write" ON public.billing_plans FOR ALL USING (auth.jwt() ->> 'role' = 'service_role') WITH CHECK (auth.jwt() ->> 'role' = 'service_role');
CREATE POLICY "user_subscriptions_read_own" ON public.user_subscriptions FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "user_subscriptions_service_write" ON public.user_subscriptions FOR ALL USING (auth.jwt() ->> 'role' = 'service_role') WITH CHECK (auth.jwt() ->> 'role' = 'service_role');
CREATE POLICY "subscription_payments_read_own" ON public.subscription_payments FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "subscription_payments_service_write" ON public.subscription_payments FOR ALL USING (auth.jwt() ->> 'role' = 'service_role') WITH CHECK (auth.jwt() ->> 'role' = 'service_role');
CREATE POLICY "razorpay_webhook_events_service_only" ON public.razorpay_webhook_events FOR ALL USING (auth.jwt() ->> 'role' = 'service_role') WITH CHECK (auth.jwt() ->> 'role' = 'service_role');

-- Explicit privilege tightening
REVOKE ALL ON public.billing_plans, public.user_subscriptions, public.subscription_payments, public.razorpay_webhook_events FROM PUBLIC, anon;
GRANT SELECT ON public.billing_plans TO anon, authenticated;
GRANT SELECT ON public.user_subscriptions, public.subscription_payments TO authenticated;
GRANT ALL ON public.billing_plans, public.user_subscriptions, public.subscription_payments, public.razorpay_webhook_events TO service_role;
-- ====================================================================
-- 12. Table: google_maps_config
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.google_maps_config (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    browser_key_reference TEXT,
    server_secret_reference TEXT,
    default_location JSONB NOT NULL DEFAULT '{"lat": 28.6139, "lng": 77.2090, "city": "New Delhi", "address": "Connaught Place, New Delhi"}'::jsonb,
    default_zoom INTEGER NOT NULL DEFAULT 12 CHECK (default_zoom BETWEEN 1 AND 21),
    map_type_id TEXT NOT NULL DEFAULT 'roadmap' CHECK (map_type_id IN ('roadmap', 'satellite', 'hybrid', 'terrain')),
    map_id TEXT DEFAULT 'DEMO_MAP_ID',
    enabled_apis JSONB NOT NULL DEFAULT '{"mapsJs": true, "places": true, "geocoding": true, "routes": true}'::jsonb,
    validation_status TEXT NOT NULL DEFAULT 'VALID' CHECK (validation_status IN ('VALID', 'INVALID', 'UNTESTED')),
    last_validation_error TEXT,
    last_verified_at TIMESTAMPTZ,
    updated_by TEXT NOT NULL DEFAULT 'Super Admin',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    version INTEGER NOT NULL DEFAULT 1
);

-- ====================================================================
-- 13. Table: admin_audit_logs
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    admin_id TEXT NOT NULL,
    admin_email TEXT NOT NULL,
    action TEXT NOT NULL,
    category TEXT NOT NULL,
    setting_key TEXT,
    old_value JSONB,
    new_value JSONB,
    details TEXT,
    status TEXT DEFAULT 'SUCCESS',
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_google_maps_config_enabled ON public.google_maps_config(enabled);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action ON public.admin_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_category ON public.admin_audit_logs(category);

ALTER TABLE public.google_maps_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "google_maps_config_read" ON public.google_maps_config FOR SELECT TO authenticated, anon USING (TRUE);
CREATE POLICY "google_maps_config_service_write" ON public.google_maps_config FOR ALL USING (auth.jwt() ->> 'role' = 'service_role') WITH CHECK (auth.jwt() ->> 'role' = 'service_role');
CREATE POLICY "admin_audit_logs_service_write" ON public.admin_audit_logs FOR ALL USING (auth.jwt() ->> 'role' = 'service_role') WITH CHECK (auth.jwt() ->> 'role' = 'service_role');

REVOKE ALL ON public.google_maps_config, public.admin_audit_logs FROM PUBLIC, anon;
GRANT SELECT ON public.google_maps_config TO anon, authenticated;
GRANT ALL ON public.google_maps_config, public.admin_audit_logs TO service_role;

-- ====================================================================
-- 14. Tables: service_leads, lead_followups & lead_notifications (B2B CRM)
-- ====================================================================
CREATE OR REPLACE FUNCTION public.bw_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.service_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reference_number TEXT NOT NULL UNIQUE,
    enquiry_type TEXT NOT NULL DEFAULT 'quote' CHECK (enquiry_type IN ('quote', 'consultation', 'service', 'general')),
    business_name TEXT NOT NULL,
    contact_person TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    country TEXT NOT NULL,
    website TEXT,
    requested_services TEXT[] NOT NULL DEFAULT '{}',
    monthly_workload TEXT NOT NULL,
    preferred_contact_method TEXT NOT NULL DEFAULT 'email' CHECK (preferred_contact_method IN ('email', 'whatsapp', 'phone', 'video_call')),
    message TEXT NOT NULL,
    consultation_preference TEXT,
    whatsapp_consent BOOLEAN NOT NULL DEFAULT FALSE,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'proposal_sent', 'qualified', 'closed_won', 'closed_lost')),
    next_followup_at TIMESTAMPTZ,
    internal_notes TEXT NOT NULL DEFAULT '',
    acknowledgement_sent BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lead_followups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.service_leads(id) ON DELETE CASCADE,
    admin_user_id TEXT NOT NULL,
    note TEXT NOT NULL,
    followup_date TIMESTAMPTZ,
    outcome TEXT,
    status_change TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lead_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.service_leads(id) ON DELETE CASCADE,
    notification_type TEXT NOT NULL CHECK (notification_type IN ('customer_acknowledgement', 'business_alert', 'admin_reply', 'followup_reminder')),
    channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
    recipient TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'unconfigured', 'skipped_no_consent')),
    provider_message_id TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    error_message TEXT,
    payload_subject TEXT,
    payload_body TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_leads_status ON public.service_leads(status);
CREATE INDEX IF NOT EXISTS idx_service_leads_enquiry_type ON public.service_leads(enquiry_type);
CREATE INDEX IF NOT EXISTS idx_service_leads_email ON public.service_leads(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_service_leads_created_at ON public.service_leads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_followups_lead_id ON public.lead_followups(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_followups_followup_date ON public.lead_followups(followup_date);
CREATE INDEX IF NOT EXISTS idx_lead_notifications_lead_id ON public.lead_notifications(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_notifications_status ON public.lead_notifications(status);

DROP TRIGGER IF EXISTS trg_service_leads_updated_at ON public.service_leads;
CREATE TRIGGER trg_service_leads_updated_at BEFORE UPDATE ON public.service_leads FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

DROP TRIGGER IF EXISTS trg_lead_notifications_updated_at ON public.lead_notifications;
CREATE TRIGGER trg_lead_notifications_updated_at BEFORE UPDATE ON public.lead_notifications FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

ALTER TABLE public.service_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Deny public access to service_leads" ON public.service_leads;
CREATE POLICY "Deny public access to service_leads" ON public.service_leads FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "Deny public access to lead_followups" ON public.lead_followups;
CREATE POLICY "Deny public access to lead_followups" ON public.lead_followups FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "Deny public access to lead_notifications" ON public.lead_notifications;
CREATE POLICY "Deny public access to lead_notifications" ON public.lead_notifications FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "Service role full access to service_leads" ON public.service_leads;
CREATE POLICY "Service role full access to service_leads" ON public.service_leads FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access to lead_followups" ON public.lead_followups;
CREATE POLICY "Service role full access to lead_followups" ON public.lead_followups FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access to lead_notifications" ON public.lead_notifications;
CREATE POLICY "Service role full access to lead_notifications" ON public.lead_notifications FOR ALL TO service_role USING (true) WITH CHECK (true);

REVOKE ALL ON public.service_leads, public.lead_followups, public.lead_notifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.service_leads, public.lead_followups, public.lead_notifications TO service_role;


