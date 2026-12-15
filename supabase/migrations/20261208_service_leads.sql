-- Additive Migration: B2B Service Leads & Follow-Up Tracking
-- Reuses existing service_leads and lead_followups tables without creating duplicates.
-- Preserves all 25 existing workforce, payroll, Razorpay, and platform tables untouched.
-- Security: Strict RLS denying all anonymous and client-authenticated direct reads/writes;
-- full server-side access is granted exclusively to service_role.

CREATE TABLE IF NOT EXISTS public.service_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  enquiry_type TEXT NOT NULL DEFAULT 'quote' CHECK (enquiry_type IN ('quote', 'consultation', 'general', 'service')),
  business_name TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  business_email TEXT NOT NULL,
  contact_phone TEXT,
  country TEXT NOT NULL,
  website TEXT,
  required_services TEXT[] NOT NULL DEFAULT '{}',
  monthly_workload TEXT NOT NULL,
  preferred_contact_method TEXT NOT NULL DEFAULT 'email' CHECK (preferred_contact_method IN ('email', 'whatsapp', 'phone', 'video_call')),
  consultation_window TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'proposal_sent', 'qualified', 'closed_won', 'closed_lost')),
  next_followup_at TIMESTAMPTZ,
  internal_notes TEXT DEFAULT '',
  acknowledgement_sent BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Safely evolve existing service_leads deployments without dropping or duplicating tables
ALTER TABLE public.service_leads ADD COLUMN IF NOT EXISTS contact_phone TEXT;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'service_leads_enquiry_type_check'
      AND conrelid = 'public.service_leads'::regclass
  ) THEN
    ALTER TABLE public.service_leads DROP CONSTRAINT service_leads_enquiry_type_check;
  END IF;
  ALTER TABLE public.service_leads
    ADD CONSTRAINT service_leads_enquiry_type_check
    CHECK (enquiry_type IN ('quote', 'consultation', 'general', 'service'));
END $$;

CREATE TABLE IF NOT EXISTS public.lead_followups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.service_leads(id) ON DELETE CASCADE,
  actor_email TEXT NOT NULL,
  note TEXT NOT NULL,
  status_change TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_service_leads_status ON public.service_leads(status);
CREATE INDEX IF NOT EXISTS idx_service_leads_enquiry_type ON public.service_leads(enquiry_type);
CREATE INDEX IF NOT EXISTS idx_service_leads_created_at ON public.service_leads(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lead_followups_lead_id ON public.lead_followups(lead_id);

-- Strict Row-Level Security: Never expose enquiry PII publicly or to workspace users
ALTER TABLE public.service_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_followups ENABLE ROW LEVEL SECURITY;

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

REVOKE ALL ON public.service_leads, public.lead_followups FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.service_leads, public.lead_followups TO service_role;
