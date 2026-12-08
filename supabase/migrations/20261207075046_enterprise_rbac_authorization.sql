BEGIN;

CREATE OR REPLACE FUNCTION navme_rbac.authenticate_account(p_email text, p_password text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
DECLARE
  v_actor uuid;
BEGIN
  -- PostgREST GET arguments are URL parameters. Accept credentials in POST bodies only.
  IF COALESCE(NULLIF(current_setting('request.method', true), ''), 'POST') <> 'POST' THEN
    RAISE EXCEPTION 'Use POST for account credentials' USING ERRCODE = 'PT405';
  END IF;
  v_actor := public.verify_navme_account(p_email, p_password);
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in to access the project' USING ERRCODE = 'PT401';
  END IF;
  RETURN v_actor;
END;
$$;

-- This helper accepts a server-verified account ID. Browser roles cannot call it.
CREATE OR REPLACE FUNCTION navme_rbac.effective_project_access(p_actor uuid)
RETURNS TABLE (
  project_environment_id uuid,
  project_id text,
  deployment_id text,
  poi_type text,
  environment_code text,
  role_code text,
  permissions text[]
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH actor AS (
    SELECT a.id, a.is_superadmin AND EXISTS (
      SELECT 1 FROM navme_rbac.global_roles g WHERE g.account_id = a.id AND g.role_code = 'superadmin'
    ) AS platform_admin
    FROM public.navme_accounts a WHERE a.id = p_actor AND a.is_active
  ), assignments AS (
    SELECT e.*, a.platform_admin,
      CASE WHEN a.platform_admin THEN 'superadmin' ELSE m.role_code END AS effective_role,
      m.allow_production_write IS TRUE AS production_write
    FROM actor a CROSS JOIN navme_rbac.project_environments e
    JOIN public.navme_logins l ON l.id = e.deployment_login_id
    LEFT JOIN navme_rbac.project_memberships m
      ON m.account_id = a.id AND m.project_environment_id = e.id AND m.is_active
    WHERE (a.platform_admin OR m.id IS NOT NULL)
      AND lower(btrim(l.email)) <> 'superadmin@navme.space'
      AND lower(btrim(l.poi_type)) = lower(btrim(e.poi_type))
      AND e.environment_code = CASE WHEN lower(btrim(l.environment)) IN ('production', 'testing', 'poc')
        THEN lower(btrim(l.environment)) ELSE 'production' END
      AND NOT EXISTS (
        SELECT 1 FROM public.navme_logins other
        WHERE other.id <> l.id AND lower(btrim(other.email)) <> 'superadmin@navme.space'
          AND lower(btrim(other.poi_type)) = lower(btrim(l.poi_type))
      )
  )
  SELECT a.id, a.project_login_id::text, a.deployment_login_id::text, a.poi_type,
         a.environment_code, a.effective_role, p.permissions
  FROM assignments a
  CROSS JOIN LATERAL (
    SELECT array_agg(rp.permission_code ORDER BY rp.permission_code) AS permissions
    FROM navme_rbac.role_permissions rp
    WHERE rp.role_code = a.effective_role
      AND (a.platform_admin OR (
        rp.permission_code NOT IN ('ROLE_MANAGE', 'ENVIRONMENT_MANAGE')
        AND (a.environment_code <> 'production' OR a.production_write
          OR rp.permission_code IN ('PROJECT_VIEW', 'BUILDING_VIEW', 'FLOOR_VIEW', 'ANALYTICS_VIEW', 'AUDIT_VIEW'))
      ))
  ) p
  WHERE 'PROJECT_VIEW' = ANY(p.permissions);
$$;

CREATE OR REPLACE FUNCTION navme_rbac.list_my_projects(p_email text, p_password text)
RETURNS TABLE (
  project_environment_id uuid, project_id text, deployment_id text, poi_type text,
  environment_code text, role_code text, permissions text[]
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := navme_rbac.authenticate_account(p_email, p_password);
BEGIN
  RETURN QUERY SELECT access.* FROM navme_rbac.effective_project_access(v_actor) access
    ORDER BY access.environment_code, access.poi_type;
END;
$$;

-- Future mutation RPCs must call this inside the same transaction as their write.
CREATE OR REPLACE FUNCTION navme_rbac.require_project_permission(
  p_actor uuid, p_project_environment_id uuid, p_permission text
)
RETURNS void
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM navme_rbac.effective_project_access(p_actor) access
    WHERE access.project_environment_id = p_project_environment_id
      AND p_permission = ANY(access.permissions)
  ) THEN
    RAISE EXCEPTION 'Project access denied' USING ERRCODE = 'PT403';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION navme_rbac.check_my_project_permission(
  p_email text, p_password text, p_project_environment_id uuid, p_permission text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := navme_rbac.authenticate_account(p_email, p_password);
BEGIN
  PERFORM navme_rbac.require_project_permission(v_actor, p_project_environment_id, p_permission);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.rbac_list_my_projects(p_email text, p_password text)
RETURNS TABLE (
  project_environment_id uuid, project_id text, deployment_id text, poi_type text,
  environment_code text, role_code text, permissions text[]
)
LANGUAGE sql
STABLE SECURITY INVOKER
SET search_path = ''
AS $$ SELECT * FROM navme_rbac.list_my_projects(p_email, p_password); $$;

CREATE OR REPLACE FUNCTION public.rbac_check_my_project_permission(
  p_email text, p_password text, p_project_environment_id uuid, p_permission text
)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT navme_rbac.check_my_project_permission(p_email, p_password, p_project_environment_id, p_permission);
$$;

REVOKE ALL ON FUNCTION navme_rbac.authenticate_account(text, text),
  navme_rbac.effective_project_access(uuid), navme_rbac.require_project_permission(uuid, uuid, text),
  navme_rbac.list_my_projects(text, text), navme_rbac.check_my_project_permission(text, text, uuid, text),
  public.rbac_list_my_projects(text, text), public.rbac_check_my_project_permission(text, text, uuid, text)
FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA navme_rbac TO anon, authenticated;
GRANT EXECUTE ON FUNCTION navme_rbac.list_my_projects(text, text),
  navme_rbac.check_my_project_permission(text, text, uuid, text), public.rbac_list_my_projects(text, text),
  public.rbac_check_my_project_permission(text, text, uuid, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
