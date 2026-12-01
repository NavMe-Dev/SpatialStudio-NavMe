-- Partial bootstrap for a new Supabase project.
-- Contains only tables whose CREATE TABLE definitions are present in this repository
-- and which do not require an omitted legacy table to be created first.
--
-- This creates schema only: no user/project rows, auth RPCs, Storage buckets, or
-- broad anon/authenticated policies are created. RLS is enabled and client-role
-- access is revoked until reviewed policies and RPCs are added.
--
-- Intentionally omitted:
-- - navme_poi_categories and navme_guided_tour_stops: both reference navme_pois,
--   whose canonical CREATE TABLE definition is absent from the repository.
-- - Legacy/content tables and dependent functions whose definitions are incomplete.

BEGIN;

CREATE TABLE IF NOT EXISTS public.navme_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  poi_type text NOT NULL,
  name text NOT NULL,
  icon_key text NOT NULL DEFAULT 'map-pin',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT navme_categories_poi_type_name_key UNIQUE (poi_type, name)
);

CREATE INDEX IF NOT EXISTS navme_categories_poi_type_idx
  ON public.navme_categories (poi_type);

CREATE TABLE IF NOT EXISTS public.navme_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password text NOT NULL,
  display_name text,
  is_superadmin boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT navme_accounts_email_unique UNIQUE (email)
);

CREATE UNIQUE INDEX IF NOT EXISTS navme_accounts_email_ci_idx
  ON public.navme_accounts (lower(trim(email)));

CREATE TABLE IF NOT EXISTS public.navme_project_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.navme_accounts(id) ON DELETE CASCADE,
  poi_type text NOT NULL,
  role text NOT NULL CHECK (role IN ('project_admin', 'sub_admin')),
  created_by uuid REFERENCES public.navme_accounts(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS navme_project_members_one_active_account
  ON public.navme_project_members (account_id)
  WHERE is_active;

CREATE UNIQUE INDEX IF NOT EXISTS navme_project_members_one_project_admin
  ON public.navme_project_members (lower(trim(poi_type)))
  WHERE is_active AND role = 'project_admin';

CREATE INDEX IF NOT EXISTS navme_project_members_poi_type_idx
  ON public.navme_project_members (poi_type);

COMMENT ON TABLE public.navme_accounts IS
  'Dashboard login identities for NavMe RBAC (superadmin / project admin / sub-admin).';

COMMENT ON TABLE public.navme_project_members IS
  'Binds an account to one poi_type with role project_admin or sub_admin.';

CREATE TABLE IF NOT EXISTS public.navme_user_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  poi_type text,
  actor_email text NOT NULL,
  actor_role text NOT NULL,
  actor_account_id uuid,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  entity_label text,
  created_email text,
  summary text NOT NULL,
  details jsonb
);

CREATE INDEX IF NOT EXISTS navme_user_logs_created_at_idx
  ON public.navme_user_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS navme_user_logs_poi_type_created_at_idx
  ON public.navme_user_logs (poi_type, created_at DESC);

COMMENT ON TABLE public.navme_user_logs IS
  'Editor and access-control activity. Access requires reviewed policies or RPCs.';

CREATE TABLE IF NOT EXISTS public.navme_project_api_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poi_type text NOT NULL,
  name text NOT NULL,
  public_id text NOT NULL,
  api_key text NOT NULL,
  key_prefix text NOT NULL,
  created_by uuid REFERENCES public.navme_accounts(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT navme_project_api_credentials_public_id_key UNIQUE (public_id),
  CONSTRAINT navme_project_api_credentials_name_len
    CHECK (char_length(trim(name)) BETWEEN 1 AND 120)
);

CREATE INDEX IF NOT EXISTS navme_project_api_credentials_poi_idx
  ON public.navme_project_api_credentials (lower(trim(poi_type)), created_at DESC);

COMMENT ON TABLE public.navme_project_api_credentials IS
  'Project-scoped API credentials. Manage through reviewed SECURITY DEFINER RPCs.';

CREATE TABLE IF NOT EXISTS public.navme_floors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid,
  poi_type text NOT NULL,
  name text NOT NULL,
  slice_y double precision NOT NULL DEFAULT 0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT navme_floors_poi_type_name_key UNIQUE (poi_type, name)
);

CREATE INDEX IF NOT EXISTS navme_floors_poi_type_idx
  ON public.navme_floors (poi_type);

CREATE TABLE IF NOT EXISTS public.navme_guided_tours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid,
  poi_type text NOT NULL,
  name text NOT NULL,
  pace text NOT NULL DEFAULT 'standard'
    CHECK (pace IN ('relaxed', 'standard', 'express')),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  approx_distance_m double precision,
  expected_duration_min integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT navme_guided_tours_poi_type_name_key UNIQUE (poi_type, name)
);

CREATE INDEX IF NOT EXISTS navme_guided_tours_poi_type_idx
  ON public.navme_guided_tours (poi_type);

ALTER TABLE public.navme_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navme_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navme_project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navme_user_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navme_project_api_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navme_floors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.navme_guided_tours ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.navme_categories,
  public.navme_accounts,
  public.navme_project_members,
  public.navme_user_logs,
  public.navme_project_api_credentials,
  public.navme_floors,
  public.navme_guided_tours
FROM PUBLIC, anon, authenticated;

COMMIT;
