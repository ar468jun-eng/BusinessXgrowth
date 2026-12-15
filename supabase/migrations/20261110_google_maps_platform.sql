-- ====================================================================
-- Migration: 20261110_google_maps_platform.sql
-- Application: Business & Wages
-- Purpose: Google Maps Platform Integration & Super Admin Control
--          Stores authoritative Google Maps configuration, API toggles,
--          default locations, and administrative audit history.
-- ====================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Table: google_maps_config
CREATE TABLE IF NOT EXISTS public.google_maps_config (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    browser_key_reference TEXT,
    server_secret_reference TEXT,
    default_location JSONB NOT NULL DEFAULT '{"lat": 28.6139, "lng": 77.2090, "city": "New Delhi", "address": "Connaught Place, New Delhi"}'::jsonb,
    default_zoom INTEGER NOT NULL DEFAULT 12 CHECK (default_zoom BETWEEN 1 AND 21),
    map_type_id TEXT NOT NULL DEFAULT 'roadmap' CHECK (map_type_id IN ('roadmap', 'satellite', 'hybrid', 'terrain')),
    map_id TEXT DEFAULT NULL,
    enabled_apis JSONB NOT NULL DEFAULT '{"mapsJs": true, "places": true, "geocoding": true, "routes": true}'::jsonb,
    validation_status TEXT NOT NULL DEFAULT 'VALID' CHECK (validation_status IN ('VALID', 'INVALID', 'UNTESTED')),
    last_validation_error TEXT,
    last_verified_at TIMESTAMPTZ,
    updated_by TEXT NOT NULL DEFAULT 'Super Admin',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    version INTEGER NOT NULL DEFAULT 1
);

-- Seed initial Google Maps configuration record
INSERT INTO public.google_maps_config (
    id,
    enabled,
    browser_key_reference,
    server_secret_reference,
    default_location,
    default_zoom,
    map_type_id,
    map_id,
    enabled_apis,
    validation_status,
    updated_by,
    version
) VALUES (
    '00000000-0000-0000-0000-000000000001',
    TRUE,
    NULL,
    NULL,
    '{"lat": 28.6139, "lng": 77.2090, "city": "New Delhi", "address": "Connaught Place, New Delhi"}'::jsonb,
    12,
    'roadmap',
    NULL,
    '{"mapsJs": true, "places": true, "geocoding": true, "routes": true}'::jsonb,
    'UNTESTED',
    'SYSTEM_INIT',
    1
) ON CONFLICT (id) DO NOTHING;

-- 2. Table: admin_audit_logs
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

-- Indexes
CREATE INDEX IF NOT EXISTS idx_google_maps_config_enabled ON public.google_maps_config(enabled);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action ON public.admin_audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_category ON public.admin_audit_logs(category);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at ON public.admin_audit_logs(created_at);

-- 3. Row Level Security Policies
ALTER TABLE public.google_maps_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- google_maps_config: Read allowed for all authenticated and anonymous users
CREATE POLICY google_maps_config_read ON public.google_maps_config
    FOR SELECT
    USING (TRUE);

-- google_maps_config: Modifications restricted to service_role and verified Super Admins
CREATE POLICY google_maps_config_service_modify ON public.google_maps_config
    FOR ALL
    USING (
        auth.jwt() ->> 'role' = 'service_role'
        OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com')
    )
    WITH CHECK (
        auth.jwt() ->> 'role' = 'service_role'
        OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com')
    );

-- admin_audit_logs: Read & insert restricted to Super Admins and service_role
CREATE POLICY admin_audit_logs_access ON public.admin_audit_logs
    FOR ALL
    USING (
        auth.jwt() ->> 'role' = 'service_role'
        OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com')
    )
    WITH CHECK (
        auth.jwt() ->> 'role' = 'service_role'
        OR auth.jwt() ->> 'email' IN ('business.wages@gmail.com', 'ar468jun@gmail.com', 'tejastratechdistrubutors@gmail.com')
    );

-- 4. Hardened Table-Level Privileges
REVOKE ALL ON public.google_maps_config, public.admin_audit_logs FROM PUBLIC, anon;
GRANT SELECT ON public.google_maps_config TO anon, authenticated;
GRANT ALL ON public.google_maps_config, public.admin_audit_logs TO service_role;
