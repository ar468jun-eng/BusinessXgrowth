-- ============================================================================
-- Additive Migration: Business & Wages Leads, Follow-Ups & Notification Audit
-- File: supabase/migrations/20261209_leads_notifications_alignment.sql
--
-- Purpose:
--   1. Creates or additively aligns `public.service_leads` with canonical columns
--      (reference_number, email, phone, requested_services, consultation_preference,
--      whatsapp_consent) without dropping existing data or creating duplicates.
--   2. Creates or additively aligns `public.lead_followups` with admin_user_id,
--      followup_date, and outcome.
--   3. Creates `public.lead_notifications` for truthful Email & WhatsApp
--      delivery tracking and retry management.
--   4. Enforces strict Row-Level Security (RLS) denying all anonymous and
--      client-authenticated direct reads/writes; grants access exclusively to
--      `service_role` (server-side verified Master Admin & public intake APIs).
--
-- Preserves all existing workforce, attendance, payroll, Razorpay & Maps tables.
-- Review before executing against production Supabase PostgreSQL.
-- ============================================================================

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
-- A. public.service_leads
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.service_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_number TEXT NOT NULL UNIQUE,
  enquiry_type TEXT NOT NULL DEFAULT 'quote'
    CHECK (enquiry_type IN ('quote', 'consultation', 'service', 'general')),
  business_name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  country TEXT NOT NULL,
  website TEXT,
  requested_services TEXT[] NOT NULL DEFAULT '{}',
  monthly_workload TEXT NOT NULL,
  preferred_contact_method TEXT NOT NULL DEFAULT 'email'
    CHECK (preferred_contact_method IN ('email', 'whatsapp', 'phone', 'video_call')),
  message TEXT NOT NULL,
  consultation_preference TEXT,
  whatsapp_consent BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'proposal_sent', 'qualified', 'closed_won', 'closed_lost')),
  next_followup_at TIMESTAMPTZ,
  internal_notes TEXT NOT NULL DEFAULT '',
  acknowledgement_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Additively evolve any earlier service_leads table without breaking existing rows
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS reference_number TEXT;
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS requested_services TEXT[] DEFAULT '{}';
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS consultation_preference TEXT;
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS whatsapp_consent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS next_followup_at TIMESTAMPTZ;
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS internal_notes TEXT NOT NULL DEFAULT '';
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS acknowledgement_sent BOOLEAN NOT NULL DEFAULT FALSE;

-- Backfill canonical columns from any legacy column names if present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'service_leads' AND column_name = 'reference_code'
  ) THEN
    EXECUTE 'UPDATE public.service_leads SET reference_number = reference_code WHERE reference_number IS NULL AND reference_code IS NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'service_leads' AND column_name = 'business_email'
  ) THEN
    EXECUTE 'UPDATE public.service_leads SET email = business_email WHERE email IS NULL AND business_email IS NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'service_leads' AND column_name = 'contact_phone'
  ) THEN
    EXECUTE 'UPDATE public.service_leads SET phone = contact_phone WHERE phone IS NULL AND contact_phone IS NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'service_leads' AND column_name = 'required_services'
  ) THEN
    EXECUTE 'UPDATE public.service_leads SET requested_services = required_services WHERE (requested_services IS NULL OR array_length(requested_services, 1) IS NULL) AND required_services IS NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'service_leads' AND column_name = 'consultation_window'
  ) THEN
    EXECUTE 'UPDATE public.service_leads SET consultation_preference = consultation_window WHERE consultation_preference IS NULL AND consultation_window IS NOT NULL';
  END IF;

  -- Ensure enquiry_type constraint supports all 4 enquiry types
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'service_leads_enquiry_type_check'
      AND conrelid = 'public.service_leads'::regclass
  ) THEN
    ALTER TABLE public.service_leads DROP CONSTRAINT service_leads_enquiry_type_check;
  END IF;
  ALTER TABLE public.service_leads
    ADD CONSTRAINT service_leads_enquiry_type_check
    CHECK (enquiry_type IN ('quote', 'consultation', 'service', 'general'));
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_service_leads_reference_number_unique
  ON public.service_leads(reference_number)
  WHERE reference_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_service_leads_status ON public.service_leads(status);
CREATE INDEX IF NOT EXISTS idx_service_leads_enquiry_type ON public.service_leads(enquiry_type);
CREATE INDEX IF NOT EXISTS idx_service_leads_email ON public.service_leads(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_service_leads_created_at ON public.service_leads(created_at DESC);

DROP TRIGGER IF EXISTS trg_service_leads_updated_at ON public.service_leads;
CREATE TRIGGER trg_service_leads_updated_at
  BEFORE UPDATE ON public.service_leads
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

-- ============================================================================
-- B. public.lead_followups
-- ============================================================================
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

ALTER TABLE public.lead_followups ADD COLUMN IF NOT EXISTS admin_user_id TEXT;
ALTER TABLE public.lead_followups ADD COLUMN IF NOT EXISTS followup_date TIMESTAMPTZ;
ALTER TABLE public.lead_followups ADD COLUMN IF NOT EXISTS outcome TEXT;
ALTER TABLE public.lead_followups ADD COLUMN IF NOT EXISTS status_change TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'lead_followups' AND column_name = 'actor_email'
  ) THEN
    EXECUTE 'UPDATE public.lead_followups SET admin_user_id = actor_email WHERE admin_user_id IS NULL AND actor_email IS NOT NULL';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_lead_followups_lead_id ON public.lead_followups(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_followups_created_at ON public.lead_followups(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_followups_followup_date ON public.lead_followups(followup_date);

-- ============================================================================
-- C. public.lead_notifications
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.lead_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.service_leads(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL
    CHECK (notification_type IN ('customer_acknowledgement', 'business_alert', 'admin_reply', 'followup_reminder')),
  channel TEXT NOT NULL
    CHECK (channel IN ('email', 'whatsapp')),
  recipient TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'unconfigured', 'skipped_no_consent')),
  provider_message_id TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  error_message TEXT,
  payload_subject TEXT,
  payload_body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lead_notifications_lead_id ON public.lead_notifications(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_notifications_status ON public.lead_notifications(status);
CREATE INDEX IF NOT EXISTS idx_lead_notifications_channel ON public.lead_notifications(channel);
CREATE INDEX IF NOT EXISTS idx_lead_notifications_created_at ON public.lead_notifications(created_at DESC);

DROP TRIGGER IF EXISTS trg_lead_notifications_updated_at ON public.lead_notifications;
CREATE TRIGGER trg_lead_notifications_updated_at
  BEFORE UPDATE ON public.lead_notifications
  FOR EACH ROW EXECUTE FUNCTION public.bw_set_updated_at();

-- ============================================================================
-- D. Strict Row-Level Security (Deny Public / Client; Allow service_role Only)
-- ============================================================================
ALTER TABLE public.service_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Deny public access to service_leads" ON public.service_leads;
CREATE POLICY "Deny public access to service_leads"
  ON public.service_leads
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS "Deny public access to lead_followups" ON public.lead_followups;
CREATE POLICY "Deny public access to lead_followups"
  ON public.lead_followups
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS "Deny public access to lead_notifications" ON public.lead_notifications;
CREATE POLICY "Deny public access to lead_notifications"
  ON public.lead_notifications
  FOR ALL
  TO anon, authenticated
  USING (false)
  WITH CHECK (false);

DROP POLICY IF EXISTS "Service role full access to service_leads" ON public.service_leads;
CREATE POLICY "Service role full access to service_leads"
  ON public.service_leads
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access to lead_followups" ON public.lead_followups;
CREATE POLICY "Service role full access to lead_followups"
  ON public.lead_followups
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access to lead_notifications" ON public.lead_notifications;
CREATE POLICY "Service role full access to lead_notifications"
  ON public.lead_notifications
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON public.service_leads, public.lead_followups, public.lead_notifications FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.service_leads, public.lead_followups, public.lead_notifications TO service_role;
