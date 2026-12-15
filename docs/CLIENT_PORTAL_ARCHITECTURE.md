# Business & Wages — Future Client Portal Architecture & Security Blueprint

> **Status**: Architectural Planning Specification (Phase 2). Per production readiness standards, no unfinished Client Portal UI is exposed to the public website until every security control, storage policy, and tenant isolation test below is implemented and verified.

---

## 1. Objective & Tenant Isolation Principle

The Future Client Portal will provide contracted B2B service clients (Invoice Processing, Inventory Management, Virtual Assistant, Data Reporting, Web/Software, Digital Marketing, E-Commerce Support) a dedicated workspace completely isolated from:
1. Other B2B service clients (strict tenant boundary by `client_org_id`).
2. Existing Employee & Wage Management Software tables (`businesses`, `workers`, `attendance`, `payments`, `wage_snapshots`).

A client who uses both the Workforce Software and Remote Business Support may optionally link their accounts via verified email, while keeping workforce payroll data and outsourced service files in separate access-controlled schemas and storage buckets.

---

## 2. Core Functional Modules (Planned)

| Module | Capabilities |
| :--- | :--- |
| **Client Registration & Invitations** | Invitation-only onboarding triggered after a lead moves to `closed_won` in Super Admin Leads, preventing unauthorized self-signup into service workspaces. |
| **Client Authentication** | Verified Supabase Auth email/password + optional MFA/WebAuthn; server-verified Bearer JWT on all `/api/client-portal/*` routes. |
| **Service Agreements & Scope of Work** | Immutable versioned records storing signed Scope of Work (SOW), explicit administrative boundaries, SLA turnaround windows, and billing schedule. |
| **Secure Document Upload & Exchange** | Private Supabase Storage bucket (`client-service-documents`) with per-tenant path prefix `/{client_org_id}/{task_id}/{uuid}`, MIME/size allowlisting, virus/magic-byte inspection, and short-lived (5-minute) signed URLs—never public bucket URLs. |
| **Task Submission & Work Status** | Structured task queue (`Submitted`, `In Progress`, `Needs Client Clarification`, `Ready for Review`, `Completed`) with audit timestamps and assignee tracking. |
| **Monthly Reports Archive** | Structured repository for monthly invoice summaries, inventory discrepancy logs, management packs, and SEO/marketing summaries. |
| **Support Requests** | Scoped ticket thread per `client_org_id` with email notification hooks and SLA tracking. |

---

## 3. Proposed Database Schema (Additive Only)

```sql
-- 1. Client Organizations (strictly separate from workforce `businesses` table)
CREATE TABLE public.client_organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_code TEXT NOT NULL UNIQUE, -- e.g. CLN-0001
  company_name TEXT NOT NULL,
  primary_contact_email TEXT NOT NULL,
  country TEXT NOT NULL,
  linked_business_code TEXT REFERENCES public.businesses(code) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Client Portal Memberships (RBAC per client organization)
CREATE TABLE public.client_org_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_org_id UUID NOT NULL REFERENCES public.client_organizations(id) ON DELETE CASCADE,
  auth_user_id UUID NOT NULL,
  member_role TEXT NOT NULL CHECK (member_role IN ('client_owner', 'client_member')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (client_org_id, auth_user_id)
);

-- 3. Service Agreements & Scope of Work
CREATE TABLE public.client_service_agreements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_org_id UUID NOT NULL REFERENCES public.client_organizations(id) ON DELETE CASCADE,
  service_codes TEXT[] NOT NULL,
  scope_summary TEXT NOT NULL,
  limitations_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
  effective_from DATE NOT NULL,
  effective_until DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'expired', 'terminated')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Client Tasks & Work Status
CREATE TABLE public.client_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_org_id UUID NOT NULL REFERENCES public.client_organizations(id) ON DELETE CASCADE,
  service_code TEXT NOT NULL,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'in_progress', 'needs_info', 'review', 'completed')),
  due_date DATE,
  created_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Client File Metadata (Private Storage References Only)
CREATE TABLE public.client_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_org_id UUID NOT NULL REFERENCES public.client_organizations(id) ON DELETE CASCADE,
  task_id UUID REFERENCES public.client_tasks(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL UNIQUE,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('invoice_batch', 'inventory_sheet', 'monthly_report', 'agreement', 'general')),
  uploaded_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 4. Cross-Tenant Security & Row-Level Security (RLS) Design

Every table above MUST enforce RLS with helper verification against `client_org_members`:

```sql
CREATE OR REPLACE FUNCTION public.is_client_org_member(target_org_id UUID)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.client_org_members
    WHERE client_org_id = target_org_id
      AND auth_user_id = auth.uid()
  );
$$;

-- Example RLS enforced across all 5 client portal tables:
ALTER TABLE public.client_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Client members read own org tasks only"
  ON public.client_tasks FOR SELECT TO authenticated
  USING (public.is_client_org_member(client_org_id));

CREATE POLICY "Client members insert own org tasks only"
  ON public.client_tasks FOR INSERT TO authenticated
  WITH CHECK (public.is_client_org_member(client_org_id) AND created_by = auth.uid());
```

### Additional Mandatory Safeguards Before Launch
1. **Zero Cross-Client Storage Enumeration**: Storage bucket policies enforce `(storage.foldername(name))[1] = client_org_id::text` combined with `is_client_org_member()`.
2. **Signed Download Links**: Downloads generate server-verified signed URLs expiring in 300 seconds; every download event writes an entry to `admin_audit_logs`.
3. **Upload Hardening**: Restrict extensions/MIME types (`pdf`, `xlsx`, `xls`, `csv`, `png`, `jpg`, `docx`), enforce per-file size cap (e.g., 15 MB), and sanitize filenames before saving.
4. **Automated Security Regression Suite**: Require cross-tenant penetration unit tests proving Client A cannot list, read, update, or request signed URLs for Client B's tasks, reports, or agreements before enabling the portal route in production.
