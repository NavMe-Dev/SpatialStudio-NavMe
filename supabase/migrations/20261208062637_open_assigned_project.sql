BEGIN;

CREATE FUNCTION navme_rbac.open_assigned_project(p_email text, p_password text, p_project_name text)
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
    'account_id', v_actor,
    'poi_type', login.poi_type,
    'environment', access.environment_code,
    'map_code', login.map_code,
    'client_id', login.client_id,
    'client_secret', login.client_secret,
    'features', (SELECT to_jsonb(feature) FROM public.navme_project_features feature
      WHERE lower(btrim(feature.poi_type)) = lower(btrim(login.poi_type))
      ORDER BY feature.updated_at DESC NULLS LAST LIMIT 1)
  ) INTO v_project
  FROM navme_rbac.effective_project_access(v_actor) access
  JOIN public.navme_logins login ON login.id::text = access.deployment_id
  WHERE lower(btrim(access.poi_type)) = lower(btrim(p_project_name))
    AND access.role_code = 'admin' AND 'PROJECT_EDIT' = ANY(access.permissions);

  IF v_project IS NULL THEN
    RAISE EXCEPTION 'This account cannot edit the requested project' USING ERRCODE = 'PT403';
  END IF;
  RETURN v_project;
END;
$$;

CREATE FUNCTION public.rbac_open_assigned_project(p_email text, p_password text, p_project_name text)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT navme_rbac.open_assigned_project(p_email, p_password, p_project_name)
$$;

REVOKE ALL ON FUNCTION navme_rbac.open_assigned_project(text, text, text),
  public.rbac_open_assigned_project(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION navme_rbac.open_assigned_project(text, text, text),
  public.rbac_open_assigned_project(text, text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
