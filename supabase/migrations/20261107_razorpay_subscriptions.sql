-- ====================================================================
-- Migration: 20261107_razorpay_subscriptions.sql
-- Application: Business & Wages
-- Purpose: Razorpay Monthly Recurring Subscriptions Infrastructure
--          Includes billing plans, user subscriptions, payments, and webhook events
-- ====================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Table: billing_plans
-- Server-authoritative catalog of monthly subscription plans
CREATE TABLE IF NOT EXISTS public.billing_plans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    plan_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    razorpay_plan_id TEXT NOT NULL,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 1.00), -- Amount in Rupees
    amount_in_paise INTEGER NOT NULL CHECK (amount_in_paise >= 100), -- Amount in paise
    currency TEXT NOT NULL DEFAULT 'INR',
    billing_interval TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('monthly', 'yearly')),
    interval_count INTEGER NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed initial monthly subscription plans (₹99 for India, ₹999 for International)
INSERT INTO public.billing_plans (
    plan_code,
    name,
    description,
    razorpay_plan_id,
    amount,
    amount_in_paise,
    currency,
    billing_interval,
    interval_count,
    is_active
) VALUES 
(
    'monthly_standard_in',
    'Standard Business Monthly (India)',
    'Full access to attendance tracking, automated payroll, geofencing, and employee management.',
    'plan_monthly_in_99',
    99.00,
    9900,
    'INR',
    'monthly',
    1,
    TRUE
),
(
    'monthly_standard_global',
    'Standard Business Monthly (International)',
    'International tier with full workforce management features and multi-device access.',
    'plan_monthly_global_999',
    999.00,
    99900,
    'INR',
    'monthly',
    1,
    TRUE
)
ON CONFLICT (plan_code) DO UPDATE SET
    amount = EXCLUDED.amount,
    amount_in_paise = EXCLUDED.amount_in_paise,
    updated_at = NOW();

-- 2. Table: user_subscriptions
-- Stores verified customer subscriptions linked to Supabase Auth users
CREATE TABLE IF NOT EXISTS public.user_subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL,
    customer_email TEXT NOT NULL,
    business_code TEXT,
    plan_id UUID NOT NULL REFERENCES public.billing_plans(id),
    razorpay_subscription_id TEXT NOT NULL UNIQUE,
    razorpay_customer_id TEXT,
    status TEXT NOT NULL DEFAULT 'created' CHECK (
        status IN (
            'created',
            'authenticated',
            'active',
            'pending',
            'halted',
            'cancelled',
            'completed',
            'expired',
            'paused'
        )
    ),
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

-- 3. Table: subscription_payments
-- Immutable ledger of every payment transaction (initial checkout + recurring charges)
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

-- 4. Table: razorpay_webhook_events
-- Idempotent ledger for webhook tracking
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

-- 5. Indexes for High-Performance Queries
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_user_id ON public.user_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_business ON public.user_subscriptions(business_code);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_status ON public.user_subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_rzp_id ON public.user_subscriptions(razorpay_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_sub_id ON public.subscription_payments(user_subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_user_id ON public.subscription_payments(user_id);
CREATE INDEX IF NOT EXISTS idx_subscription_payments_payment_id ON public.subscription_payments(razorpay_payment_id);
CREATE INDEX IF NOT EXISTS idx_subscription_webhook_event_id ON public.razorpay_webhook_events(event_id);

-- 6. Row Level Security Policies
ALTER TABLE public.billing_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.razorpay_webhook_events ENABLE ROW LEVEL SECURITY;

-- billing_plans: Public read for active plans; writes restricted to service_role / Super Admins
CREATE POLICY billing_plans_read_policy
    ON public.billing_plans
    FOR SELECT
    USING (is_active = TRUE OR auth.jwt() ->> 'role' = 'service_role');

-- user_subscriptions: Authenticated users can view their own subscription records
CREATE POLICY user_subscriptions_select_own
    ON public.user_subscriptions
    FOR SELECT
    USING (
        auth.uid() = user_id 
        OR auth.jwt() ->> 'role' = 'service_role'
        OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com')
    );

-- user_subscriptions: No direct client modifications allowed. Only service_role can INSERT/UPDATE/DELETE.
CREATE POLICY user_subscriptions_service_modify
    ON public.user_subscriptions
    FOR ALL
    USING (auth.jwt() ->> 'role' = 'service_role')
    WITH CHECK (auth.jwt() ->> 'role' = 'service_role');

-- subscription_payments: Authenticated users can view their own payment receipts
CREATE POLICY subscription_payments_select_own
    ON public.subscription_payments
    FOR SELECT
    USING (
        auth.uid() = user_id 
        OR auth.jwt() ->> 'role' = 'service_role'
        OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com')
    );

-- billing_plans: Writes strictly restricted to service_role
CREATE POLICY billing_plans_service_modify
    ON public.billing_plans
    FOR ALL
    USING (auth.jwt() ->> 'role' = 'service_role')
    WITH CHECK (auth.jwt() ->> 'role' = 'service_role');

-- subscription_payments: Writes strictly restricted to service_role
CREATE POLICY subscription_payments_service_modify
    ON public.subscription_payments
    FOR ALL
    USING (auth.jwt() ->> 'role' = 'service_role')
    WITH CHECK (auth.jwt() ->> 'role' = 'service_role');

-- razorpay_webhook_events: Internal only
CREATE POLICY razorpay_webhook_events_service_only
    ON public.razorpay_webhook_events
    FOR ALL
    USING (auth.jwt() ->> 'role' = 'service_role')
    WITH CHECK (auth.jwt() ->> 'role' = 'service_role');

-- 7. Hardened Table-Level Privileges
REVOKE ALL ON public.billing_plans, public.user_subscriptions, public.subscription_payments, public.razorpay_webhook_events FROM PUBLIC, anon;
GRANT SELECT ON public.billing_plans TO anon, authenticated;
GRANT SELECT ON public.user_subscriptions, public.subscription_payments TO authenticated;
GRANT ALL ON public.billing_plans, public.user_subscriptions, public.subscription_payments, public.razorpay_webhook_events TO service_role;

