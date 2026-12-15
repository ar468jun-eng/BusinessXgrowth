-- ============================================================================
-- Migration: 20261214_bw_email_logs.sql
-- Purpose:   Create and lock down public.email_logs for server-side SMTP audit
--            logging with UUID primary key, strict RLS, and zero public/anon
--            or client-side access.
-- Safety:    Additive and idempotent. Preserves existing tables, roles,
--            private.global_roles, private.is_super_admin(), profiles, and
--            Super Admin accounts. Does NOT store email body contents,
--            temporary PINs, or SMTP credentials.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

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

-- Additive column guarantees in case an earlier version of public.email_logs existed
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS recipient TEXT;
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS email_type TEXT;
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS subject TEXT;
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS error_message TEXT;
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'smtp.gmail.com';
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS message_id TEXT;
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ;

-- Indexes using bw_ naming convention
CREATE INDEX IF NOT EXISTS idx_bw_email_logs_recipient ON public.email_logs (recipient);
CREATE INDEX IF NOT EXISTS idx_bw_email_logs_status ON public.email_logs (status);
CREATE INDEX IF NOT EXISTS idx_bw_email_logs_created_at ON public.email_logs (created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;

-- Remove any legacy permissive policies
DROP POLICY IF EXISTS "Enable read/write access for all users on email_logs" ON public.email_logs;
DROP POLICY IF EXISTS "bw_email_logs_service_role_all" ON public.email_logs;

-- Revoke all access from PUBLIC, anon, and authenticated client roles
REVOKE ALL ON TABLE public.email_logs FROM PUBLIC;
REVOKE ALL ON TABLE public.email_logs FROM anon;
REVOKE ALL ON TABLE public.email_logs FROM authenticated;

-- Permit access strictly through trusted server-side service_role operations
GRANT ALL ON TABLE public.email_logs TO service_role;

CREATE POLICY bw_email_logs_service_role_all
  ON public.email_logs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

COMMENT ON TABLE public.email_logs IS
  'Server-side outbound SMTP delivery audit metadata (no email body content, temporary PINs, or credentials stored). Accessible only via trusted server-side service_role operations.';
