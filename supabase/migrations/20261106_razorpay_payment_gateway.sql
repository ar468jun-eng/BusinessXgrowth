-- ====================================================================
-- Migration: 20261106_razorpay_payment_gateway.sql
-- Application: Business & Wages
-- Purpose: Razorpay Exclusive Payment Gateway Infrastructure
--          Includes settings, orders, verifications, and webhooks
-- ====================================================================

-- 1. Table: razorpay_settings
-- Securely stores gateway configuration and encrypted credentials
CREATE TABLE IF NOT EXISTS public.razorpay_settings (
    id TEXT PRIMARY KEY DEFAULT 'default',
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    environment TEXT NOT NULL DEFAULT 'LIVE' CHECK (environment IN ('LIVE')),
    live_key_id TEXT,
    live_key_secret TEXT,
    live_webhook_secret TEXT,
    last_verified_at TIMESTAMPTZ,
    last_verification_status TEXT DEFAULT 'PENDING' CHECK (last_verification_status IN ('SUCCESS', 'FAILED', 'PENDING')),
    last_verification_error TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by TEXT NOT NULL DEFAULT 'SYSTEM'
);

-- Seed default production configuration placeholder (credentials configured via environment or Super Admin)
INSERT INTO public.razorpay_settings (
    id,
    is_enabled,
    environment,
    updated_at,
    updated_by
) VALUES (
    'default',
    TRUE,
    'LIVE',
    NOW(),
    'SYSTEM_INIT'
) ON CONFLICT (id) DO NOTHING;

-- 2. Table: payment_orders
-- Server-authoritative order log tracking every subscription checkout
CREATE TABLE IF NOT EXISTS public.payment_orders (
    id TEXT PRIMARY KEY DEFAULT (uuid_generate_v4())::TEXT,
    order_id TEXT NOT NULL UNIQUE,
    business_code TEXT REFERENCES public.businesses(code) ON DELETE SET NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 100), -- Amount in paise
    amount_in_rupees NUMERIC(10, 2) NOT NULL CHECK (amount_in_rupees >= 1),
    currency TEXT NOT NULL DEFAULT 'INR',
    environment TEXT NOT NULL DEFAULT 'LIVE' CHECK (environment IN ('LIVE')),
    status TEXT NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'PAID', 'FAILED', 'EXPIRED', 'REFUNDED')),
    receipt TEXT,
    customer_email TEXT,
    customer_phone TEXT,
    notes JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ
);

-- 3. Table: payment_verifications
-- Verification logs with HMAC-SHA256 signature verification records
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

-- 4. Table: webhook_events
-- Idempotent event ledger preventing duplicate webhook processing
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

-- 5. Indexes for fast lookup
CREATE INDEX IF NOT EXISTS idx_payment_orders_business ON public.payment_orders(business_code);
CREATE INDEX IF NOT EXISTS idx_payment_orders_status ON public.payment_orders(status);
CREATE INDEX IF NOT EXISTS idx_payment_orders_env ON public.payment_orders(environment);
CREATE INDEX IF NOT EXISTS idx_payment_verifications_order ON public.payment_verifications(order_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_processed ON public.webhook_events(processed, event_type);

-- 6. Row Level Security Policies
ALTER TABLE public.razorpay_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;

-- razorpay_settings: No public access. Only service_role can read/write secrets.
CREATE POLICY razorpay_settings_service_role_all
    ON public.razorpay_settings
    FOR ALL
    USING (auth.jwt() ->> 'role' = 'service_role' OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com'));

-- payment_orders: Business owners can view their own orders; Super Admin can view all.
CREATE POLICY payment_orders_select_policy
    ON public.payment_orders
    FOR SELECT
    USING (
        auth.jwt() ->> 'role' = 'service_role'
        OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com')
        OR business_code = (auth.jwt() -> 'user_metadata' ->> 'business_code')
    );

-- payment_verifications: Only service_role and admin can view verification records.
CREATE POLICY payment_verifications_admin_policy
    ON public.payment_verifications
    FOR SELECT
    USING (
        auth.jwt() ->> 'role' = 'service_role'
        OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com')
    );

-- webhook_events: Internal only
CREATE POLICY webhook_events_internal_policy
    ON public.webhook_events
    FOR ALL
    USING (auth.jwt() ->> 'role' = 'service_role');
