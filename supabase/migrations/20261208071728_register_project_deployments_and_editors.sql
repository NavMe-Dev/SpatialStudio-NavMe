BEGIN;

-- A project created after the RBAC rollout needs the same deployment record
-- as projects registered by the foundation migration.
WITH projects AS (
  SELECT id, btrim(poi_type) AS poi_type,
    CASE WHEN lower(btrim(environment)) IN ('production', 'testing', 'poc')
      THEN lower(btrim(environment)) ELSE 'production' END AS environment_code,
    count(*) OVER (PARTITION BY lower(btrim(poi_type))) AS scope_count
  FROM public.navme_logins
  WHERE nullif(btrim(poi_type), '') IS NOT NULL
    AND lower(btrim(email)) <> 'superadmin@navme.space'
), registered AS (
  INSERT INTO navme_rbac.project_environments (deployment_login_id, project_login_id, environment_code, poi_type)
  SELECT id, id, environment_code, poi_type FROM projects WHERE scope_count = 1
  ON CONFLICT DO NOTHING
  RETURNING id, poi_type
)
INSERT INTO navme_rbac.project_memberships
  (account_id, project_environment_id, role_code, legacy_member_id, created_by, created_at)
SELECT member.account_id, registered.id,
  CASE member.role WHEN 'project_admin' THEN 'admin' ELSE 'legacy_sub_admin' END,
  member.id, member.created_by, member.created_at
FROM registered
JOIN public.navme_project_members member ON lower(btrim(member.poi_type)) = lower(btrim(registered.poi_type))
JOIN public.navme_accounts account ON account.id = member.account_id AND account.is_active
WHERE member.is_active AND member.role IN ('project_admin', 'sub_admin')
ON CONFLICT DO NOTHING;

-- Stale deployment labels can be reconciled, but old editing grants must
-- never follow a project into a different environment or project scope.
WITH changed AS (
  UPDATE navme_rbac.project_environments deployment
  SET environment_code = CASE WHEN lower(btrim(login.environment)) IN ('production', 'testing', 'poc')
      THEN lower(btrim(login.environment)) ELSE 'production' END
  FROM public.navme_logins login
  WHERE deployment.deployment_login_id = login.id
    AND deployment.environment_code IS DISTINCT FROM CASE
      WHEN lower(btrim(login.environment)) IN ('production', 'testing', 'poc')
        THEN lower(btrim(login.environment)) ELSE 'production' END
  RETURNING deployment.id
)
UPDATE navme_rbac.project_memberships assignment SET is_active = false
FROM changed WHERE assignment.project_environment_id = changed.id AND assignment.is_active;

CREATE FUNCTION navme_rbac.register_project_deployment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(NEW.poi_type);
  v_environment text := CASE WHEN lower(btrim(NEW.environment)) IN ('production', 'testing', 'poc')
    THEN lower(btrim(NEW.environment)) ELSE 'production' END;
  v_deployment uuid;
BEGIN
  IF nullif(v_name, '') IS NULL OR lower(btrim(NEW.email)) = 'superadmin@navme.space' THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM public.navme_logins login
    WHERE login.id <> NEW.id AND lower(btrim(login.poi_type)) = lower(v_name)
      AND lower(btrim(login.email)) <> 'superadmin@navme.space') THEN
    RETURN NEW;
  END IF;

  -- An existing deployment keeps its ID. Reassign access explicitly after
  -- changing its environment or renaming its project.
  UPDATE navme_rbac.project_environments deployment
  SET environment_code = v_environment, poi_type = v_name
  WHERE deployment.deployment_login_id = NEW.id
    AND (deployment.environment_code IS DISTINCT FROM v_environment
      OR deployment.poi_type IS DISTINCT FROM v_name)
  RETURNING deployment.id INTO v_deployment;

  IF FOUND THEN
    UPDATE navme_rbac.project_memberships SET is_active = false
    WHERE project_environment_id = v_deployment AND is_active;
  ELSE
    INSERT INTO navme_rbac.project_environments (deployment_login_id, project_login_id, environment_code, poi_type)
    VALUES (NEW.id, NEW.id, v_environment, v_name)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION navme_rbac.register_project_deployment() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER register_project_deployment
AFTER INSERT OR UPDATE OF poi_type, environment ON public.navme_logins
FOR EACH ROW EXECUTE FUNCTION navme_rbac.register_project_deployment();

CREATE OR REPLACE FUNCTION navme_rbac.open_assigned_project(p_email text, p_password text, p_project_name text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := navme_rbac.authenticate_account(p_email, p_password);
  v_project jsonb;
BEGIN
  SELECT jsonb_build_object(
    'account_id', v_actor, 'role_code', access.role_code,
    'poi_type', login.poi_type, 'environment', access.environment_code,
    'map_code', login.map_code, 'client_id', login.client_id, 'client_secret', login.client_secret,
    'features', (SELECT to_jsonb(feature) FROM public.navme_project_features feature
      WHERE lower(btrim(feature.poi_type)) = lower(btrim(login.poi_type))
      ORDER BY feature.updated_at DESC NULLS LAST LIMIT 1)
  ) INTO v_project
  FROM navme_rbac.effective_project_access(v_actor) access
  JOIN public.navme_logins login ON login.id::text = access.deployment_id
  WHERE lower(btrim(access.poi_type)) = lower(btrim(p_project_name))
    AND access.role_code IN ('admin', 'developer') AND 'PROJECT_EDIT' = ANY(access.permissions);

  IF v_project IS NULL THEN
    RAISE EXCEPTION 'This account cannot edit the requested project' USING ERRCODE = 'PT403';
  END IF;
  RETURN v_project;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
