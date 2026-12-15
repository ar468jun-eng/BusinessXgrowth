-- ============================================================================
-- Migration: 20261210_usd_subscriptions_and_ondemand_services.sql
-- Purpose:   Additive schema for Business & Wages dual revenue streams:
--              1. Software Subscriptions ($19.99 USD/month, 7-day one-time trial,
--                 Wise USD bank transfer with manual Super Admin verification)
--              2. On-Demand Professional Services (custom quotations, multi-currency,
--                 completely independent service invoices & payments)
--
-- Safety:    100% ADDITIVE. Does NOT drop, rename, truncate, or modify existing
--            tables (`businesses`, `workers`, `attendance`, `wage_settings`,
--            `subscription_payments`, `service_leads`, `admin_audit_logs`, etc.).
--            Review carefully before applying to production Supabase.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger helper (idempotent)
CREATE OR REPLACE FUNCTION public.bw_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. WISE PAYMENT SETTINGS (Super Admin Managed, Server-Side Only)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.wise_payment_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  beneficiary_name TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  bank_address TEXT NOT NULL DEFAULT '',
  account_type TEXT NOT NULL DEFAULT 'Checking',
  routing_number TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  swift_bic TEXT NOT NULL DEFAULT '',
  reference_instructions TEXT NOT NULL DEFAULT 'Include your unique Business & Wages payment reference in the Wise transfer memo/reference field.',
  is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 2. SOFTWARE SUBSCRIPTIONS (USD ONLY — $19.99/MONTH + 7-DAY FREE TRIAL)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.business_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_code TEXT NOT NULL UNIQUE REFERENCES public.businesses(code) ON DELETE CASCADE,
  business_name TEXT NOT NULL DEFAULT '',
  owner_email TEXT NOT NULL DEFAULT '',
  plan_name TEXT NOT NULL DEFAULT 'Business & Wages Monthly',
  monthly_price_usd NUMERIC(10, 2) NOT NULL DEFAULT 19.99 CHECK (monthly_price_usd = 19.99),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  status TEXT NOT NULL DEFAULT 'payment_required' CHECK (
    status IN (
      'trialing',
      'active',
      'payment_required',
      'pending_verification',
      'past_due',
      'suspended',
      'cancelled',
      'expired'
    )
  ),
  trial_used BOOLEAN NOT NULL DEFAULT FALSE,
  trial_started_at TIMESTAMPTZ,
  trial_ends_at TIMESTAMPTZ,
  trial_extended_days INTEGER NOT NULL DEFAULT 0,
  trial_reminder_day5_sent_at TIMESTAMPTZ,
  trial_reminder_day6_sent_at TIMESTAMPTZ,
  trial_reminder_day7_sent_at TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  next_billing_at TIMESTAMPTZ,
  overdue_reminder_sent_at TIMESTAMPTZ,
  last_payment_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  suspended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_business_subscriptions_status
  ON public.business_subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_business_subscriptions_trial_ends
  ON public.business_subscriptions(trial_ends_at);
CREATE INDEX IF NOT EXISTS idx_business_subscriptions_next_billing
  ON public.business_subscriptions(next_billing_at);

-- ============================================================================
-- 3. SOFTWARE SUBSCRIPTION INVOICES ($19.99 USD ONLY)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  payment_reference TEXT NOT NULL UNIQUE,
  subscription_id UUID NOT NULL REFERENCES public.business_subscriptions(id) ON DELETE CASCADE,
  business_code TEXT NOT NULL REFERENCES public.businesses(code) ON DELETE CASCADE,
  billing_period_start TIMESTAMPTZ NOT NULL,
  billing_period_end TIMESTAMPTZ NOT NULL,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 19.99 CHECK (amount = 19.99),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  status TEXT NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'pending_verification', 'paid', 'rejected', 'overdue', 'void')
  ),
  due_date TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  reminder_sent_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_business
  ON public.subscription_invoices(business_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_invoices_status
  ON public.subscription_invoices(status);

-- ============================================================================
-- 4. SOFTWARE SUBSCRIPTION PAYMENTS (WISE USD MANUAL VERIFICATION)
--    Named `business_subscription_payments` to avoid collision with legacy
--    Razorpay table `public.subscription_payments`.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.business_subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.subscription_invoices(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES public.business_subscriptions(id) ON DELETE CASCADE,
  business_code TEXT NOT NULL REFERENCES public.businesses(code) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL DEFAULT 19.99 CHECK (amount = 19.99),
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  payment_method TEXT NOT NULL DEFAULT 'wise_usd_bank_transfer',
  payment_reference TEXT NOT NULL,
  sender_name TEXT,
  transfer_date DATE,
  proof_url TEXT,
  proof_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (
    status IN ('pending_verification', 'approved', 'rejected')
  ),
  submitted_by TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_business_sub_payments_business
  ON public.business_subscription_payments(business_code, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_business_sub_payments_status
  ON public.business_subscription_payments(status);

-- ============================================================================
-- 5. ON-DEMAND PROFESSIONAL SERVICE REQUESTS (INDEPENDENT FROM SUBSCRIPTIONS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.service_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number TEXT NOT NULL UNIQUE,
  business_code TEXT REFERENCES public.businesses(code) ON DELETE SET NULL,
  lead_id UUID REFERENCES public.service_leads(id) ON DELETE SET NULL,
  requester_name TEXT NOT NULL,
  requester_email TEXT NOT NULL,
  requester_phone TEXT,
  business_name TEXT,
  service_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  desired_timeline TEXT,
  preferred_currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (
    status IN (
      'submitted',
      'reviewing',
      'quotation_sent',
      'accepted',
      'rejected',
      'payment_pending',
      'paid',
      'in_progress',
      'completed',
      'cancelled'
    )
  ),
  internal_notes TEXT,
  delivery_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_requests_business
  ON public.service_requests(business_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_requests_status
  ON public.service_requests(status);
CREATE INDEX IF NOT EXISTS idx_service_requests_email
  ON public.service_requests(requester_email);

-- ============================================================================
-- 6. ON-DEMAND SERVICE QUOTATIONS (CUSTOM PRICE & AGREED CURRENCY)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.service_quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quotation_number TEXT NOT NULL UNIQUE,
  service_request_id UUID NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
  business_code TEXT REFERENCES public.businesses(code) ON DELETE SET NULL,
  pricing_model TEXT NOT NULL DEFAULT 'project' CHECK (
    pricing_model IN ('project', 'hourly', 'task', 'recurring')
  ),
  scope_summary TEXT NOT NULL,
  deliverables JSONB NOT NULL DEFAULT '[]'::jsonb,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  valid_until TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (
    status IN ('sent', 'accepted', 'rejected', 'expired', 'superseded')
  ),
  sent_by TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  customer_response_note TEXT,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_quotations_request
  ON public.service_quotations(service_request_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_quotations_business
  ON public.service_quotations(business_code);

-- ============================================================================
-- 7. ON-DEMAND SERVICE INVOICES (STRICTLY SEPARATE FROM SUBSCRIPTION INVOICES)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.service_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  payment_reference TEXT NOT NULL UNIQUE,
  service_request_id UUID NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
  quotation_id UUID NOT NULL REFERENCES public.service_quotations(id) ON DELETE RESTRICT,
  business_code TEXT REFERENCES public.businesses(code) ON DELETE SET NULL,
  customer_email TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK (
    status IN ('unpaid', 'pending_verification', 'paid', 'rejected', 'cancelled')
  ),
  due_date TIMESTAMPTZ NOT NULL,
  paid_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_invoices_business
  ON public.service_invoices(business_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_invoices_request
  ON public.service_invoices(service_request_id);
CREATE INDEX IF NOT EXISTS idx_service_invoices_status
  ON public.service_invoices(status);

-- ============================================================================
-- 8. ON-DEMAND SERVICE PAYMENTS (STRICTLY SEPARATE FROM SUBSCRIPTION PAYMENTS)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.service_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_invoice_id UUID NOT NULL REFERENCES public.service_invoices(id) ON DELETE CASCADE,
  service_request_id UUID NOT NULL REFERENCES public.service_requests(id) ON DELETE CASCADE,
  business_code TEXT REFERENCES public.businesses(code) ON DELETE SET NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'USD',
  payment_method TEXT NOT NULL DEFAULT 'wise_bank_transfer',
  payment_reference TEXT NOT NULL,
  sender_name TEXT,
  transfer_date DATE,
  proof_url TEXT,
  proof_note TEXT,
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (
    status IN ('pending_verification', 'approved', 'rejected')
  ),
  submitted_by TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_payments_business
  ON public.service_payments(business_code, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_service_payments_status
  ON public.service_payments(status);

-- ============================================================================
-- 9. ROW LEVEL SECURITY (TENANT ISOLATION & SERVICE ROLE ACCESS)
-- ============================================================================
ALTER TABLE public.wise_payment_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_payments ENABLE ROW LEVEL SECURITY;

-- Wise payment settings: strictly service_role only (never directly accessible to anon/authenticated)
DROP POLICY IF EXISTS wise_payment_settings_service_all ON public.wise_payment_settings;
CREATE POLICY wise_payment_settings_service_all ON public.wise_payment_settings
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

-- Business Subscriptions: service_role full + business owner SELECT own record only
DROP POLICY IF EXISTS business_subscriptions_service_all ON public.business_subscriptions;
CREATE POLICY business_subscriptions_service_all ON public.business_subscriptions
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS business_subscriptions_owner_select ON public.business_subscriptions;
CREATE POLICY business_subscriptions_owner_select ON public.business_subscriptions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.code = business_subscriptions.business_code
        AND LOWER(b.owner_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    )
  );

-- Subscription Invoices: service_role full + business owner SELECT own invoices only
DROP POLICY IF EXISTS subscription_invoices_service_all ON public.subscription_invoices;
CREATE POLICY subscription_invoices_service_all ON public.subscription_invoices
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS subscription_invoices_owner_select ON public.subscription_invoices;
CREATE POLICY subscription_invoices_owner_select ON public.subscription_invoices
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.code = subscription_invoices.business_code
        AND LOWER(b.owner_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    )
  );

-- Business Subscription Payments: service_role full + business owner SELECT own payments only
DROP POLICY IF EXISTS business_sub_payments_service_all ON public.business_subscription_payments;
CREATE POLICY business_sub_payments_service_all ON public.business_subscription_payments
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS business_sub_payments_owner_select ON public.business_subscription_payments;
CREATE POLICY business_sub_payments_owner_select ON public.business_subscription_payments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.code = business_subscription_payments.business_code
        AND LOWER(b.owner_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    )
  );

-- On-Demand Service Requests: service_role full + owner/requester SELECT own only
DROP POLICY IF EXISTS service_requests_service_all ON public.service_requests;
CREATE POLICY service_requests_service_all ON public.service_requests
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS service_requests_owner_select ON public.service_requests;
CREATE POLICY service_requests_owner_select ON public.service_requests
  FOR SELECT TO authenticated
  USING (
    LOWER(requester_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    OR (
      business_code IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.code = service_requests.business_code
          AND LOWER(b.owner_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
      )
    )
  );

-- On-Demand Service Quotations: service_role full + owner SELECT own only
DROP POLICY IF EXISTS service_quotations_service_all ON public.service_quotations;
CREATE POLICY service_quotations_service_all ON public.service_quotations
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS service_quotations_owner_select ON public.service_quotations;
CREATE POLICY service_quotations_owner_select ON public.service_quotations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.service_requests sr
      WHERE sr.id = service_quotations.service_request_id
        AND (
          LOWER(sr.requester_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
          OR (
            sr.business_code IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.businesses b
              WHERE b.code = sr.business_code
                AND LOWER(b.owner_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
            )
          )
        )
    )
  );

-- On-Demand Service Invoices: service_role full + owner SELECT own only
DROP POLICY IF EXISTS service_invoices_service_all ON public.service_invoices;
CREATE POLICY service_invoices_service_all ON public.service_invoices
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS service_invoices_owner_select ON public.service_invoices;
CREATE POLICY service_invoices_owner_select ON public.service_invoices
  FOR SELECT TO authenticated
  USING (
    LOWER(customer_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
    OR (
      business_code IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.code = service_invoices.business_code
          AND LOWER(b.owner_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
      )
    )
  );

-- On-Demand Service Payments: service_role full + owner SELECT own only
DROP POLICY IF EXISTS service_payments_service_all ON public.service_payments;
CREATE POLICY service_payments_service_all ON public.service_payments
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS service_payments_owner_select ON public.service_payments;
CREATE POLICY service_payments_owner_select ON public.service_payments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.service_invoices si
      WHERE si.id = service_payments.service_invoice_id
        AND (
          LOWER(si.customer_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
          OR (
            si.business_code IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.businesses b
              WHERE b.code = si.business_code
                AND LOWER(b.owner_email) = LOWER(COALESCE(auth.jwt() ->> 'email', ''))
            )
          )
        )
    )
  );

-- ============================================================================
-- 10. UPDATED_AT TRIGGERS
-- ============================================================================
DROP TRIGGER IF EXISTS trg_wise_payment_settings_updated_at ON public.wise_payment_settings;
CREATE TRIGGER trg_wise_payment_settings_updated_at
  BEFORE UPDATE ON public.wise_payment_settings
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

DROP TRIGGER IF EXISTS trg_business_subscriptions_updated_at ON public.business_subscriptions;
CREATE TRIGGER trg_business_subscriptions_updated_at
  BEFORE UPDATE ON public.business_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

DROP TRIGGER IF EXISTS trg_subscription_invoices_updated_at ON public.subscription_invoices;
CREATE TRIGGER trg_subscription_invoices_updated_at
  BEFORE UPDATE ON public.subscription_invoices
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

DROP TRIGGER IF EXISTS trg_business_sub_payments_updated_at ON public.business_subscription_payments;
CREATE TRIGGER trg_business_sub_payments_updated_at
  BEFORE UPDATE ON public.business_subscription_payments
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

DROP TRIGGER IF EXISTS trg_service_requests_updated_at ON public.service_requests;
CREATE TRIGGER trg_service_requests_updated_at
  BEFORE UPDATE ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

DROP TRIGGER IF EXISTS trg_service_quotations_updated_at ON public.service_quotations;
CREATE TRIGGER trg_service_quotations_updated_at
  BEFORE UPDATE ON public.service_quotations
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

DROP TRIGGER IF EXISTS trg_service_invoices_updated_at ON public.service_invoices;
CREATE TRIGGER trg_service_invoices_updated_at
  BEFORE UPDATE ON public.service_invoices
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

DROP TRIGGER IF EXISTS trg_service_payments_updated_at ON public.service_payments;
CREATE TRIGGER trg_service_payments_updated_at
  BEFORE UPDATE ON public.service_payments
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();
