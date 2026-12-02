CREATE OR REPLACE FUNCTION public.verify_navme_project_access(
  p_email text,
  p_password text,
  p_poi_type text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account_id uuid;
BEGIN
  IF nullif(trim(p_email), '') IS NULL
     OR nullif(p_password, '') IS NULL
     OR nullif(trim(p_poi_type), '') IS NULL THEN
    RETURN false;
  END IF;

  IF public.verify_navme_superadmin(p_email, p_password) THEN
    RETURN true;
  END IF;

  v_account_id := public.verify_navme_account(p_email, p_password);
  IF v_account_id IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1
      FROM public.navme_project_members m
      WHERE m.account_id = v_account_id
        AND m.is_active
        AND lower(trim(m.poi_type)) = lower(trim(p_poi_type))
    );
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.navme_logins l
    WHERE lower(trim(l.email)) = lower(trim(p_email))
      AND l.password = p_password
      AND lower(trim(l.poi_type)) = lower(trim(p_poi_type))
      AND lower(trim(l.email)) <> 'superadmin@navme.space'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.project_get_environment(
  p_email text,
  p_password text,
  p_poi_type text
)
RETURNS TABLE(environment text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.verify_navme_project_access(p_email, p_password, p_poi_type) THEN
    RAISE EXCEPTION 'Unauthorized project credentials' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT l.environment::text
  FROM public.navme_logins l
  WHERE lower(trim(l.poi_type)) = lower(trim(p_poi_type))
  ORDER BY l.created_at DESC NULLS LAST
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not found';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.project_get_features(
  p_email text,
  p_password text,
  p_poi_type text
)
RETURNS SETOF public.navme_project_features
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.verify_navme_project_access(p_email, p_password, p_poi_type) THEN
    RAISE EXCEPTION 'Unauthorized project credentials' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT f.*
  FROM public.navme_project_features f
  WHERE lower(trim(f.poi_type)) = lower(trim(p_poi_type))
  ORDER BY f.updated_at DESC NULLS LAST
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_navme_project_access(text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.project_get_environment(text, text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.project_get_features(text, text, text)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.project_get_environment(text, text, text)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.project_get_features(text, text, text)
  TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
