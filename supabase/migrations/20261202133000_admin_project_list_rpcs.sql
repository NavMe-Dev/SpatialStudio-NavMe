CREATE OR REPLACE FUNCTION public.admin_list_project_logins(
  p_email text,
  p_password text
)
RETURNS SETOF public.navme_logins
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.verify_navme_superadmin(p_email, p_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT l.*
  FROM public.navme_logins l
  WHERE lower(trim(l.email)) <> 'superadmin@navme.space'
  ORDER BY l.poi_type ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_project_features(
  p_email text,
  p_password text
)
RETURNS SETOF public.navme_project_features
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.verify_navme_superadmin(p_email, p_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT f.*
  FROM public.navme_project_features f
  ORDER BY f.poi_type ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_project_logins(text, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_project_features(text, text)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_list_project_logins(text, text)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_project_features(text, text)
  TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
