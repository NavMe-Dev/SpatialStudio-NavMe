BEGIN;

CREATE FUNCTION navme_rbac.project_get_matterport_map(p_email text, p_password text, p_poi_type text)
RETURNS SETOF public.navme_media
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_scope text := lower(btrim(p_poi_type));
  v_account uuid;
BEGIN
  IF COALESCE(NULLIF(current_setting('request.method', true), ''), 'POST') <> 'POST' THEN
    RAISE EXCEPTION 'Use POST for account credentials' USING ERRCODE = 'PT405';
  END IF;
  IF nullif(btrim(p_email), '') IS NULL OR nullif(p_password, '') IS NULL THEN
    RAISE EXCEPTION 'Sign in to access the project' USING ERRCODE = 'PT401';
  END IF;

  IF public.verify_navme_superadmin(p_email, p_password) IS NOT TRUE THEN
    v_account := public.verify_navme_account(p_email, p_password);
    IF v_account IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM navme_rbac.effective_project_access(v_account) access
        WHERE lower(btrim(access.poi_type)) = v_scope AND 'PROJECT_VIEW' = ANY(access.permissions)
      ) THEN
        RAISE EXCEPTION 'Project access denied' USING ERRCODE = 'PT403';
      END IF;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.authenticate_login_navme(p_email, p_password) login
      WHERE lower(btrim(login.poi_type)) = v_scope
    ) THEN
      RAISE EXCEPTION 'Project access denied' USING ERRCODE = 'PT403';
    END IF;
  END IF;

  RETURN QUERY SELECT media.* FROM public.navme_media media
  WHERE lower(btrim(media.poi_type)) = v_scope
    AND media.is_active IS DISTINCT FROM false
    AND (media.mime_type = 'application/vnd.matterport.space' OR media.media_type::text = 'matterport')
  ORDER BY media.created_at DESC NULLS LAST, media.id DESC;
END;
$$;

CREATE FUNCTION public.project_get_matterport_map(p_email text, p_password text, p_poi_type text)
RETURNS SETOF public.navme_media
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT * FROM navme_rbac.project_get_matterport_map(p_email, p_password, p_poi_type)
$$;

REVOKE ALL ON FUNCTION navme_rbac.project_get_matterport_map(text,text,text),
  public.project_get_matterport_map(text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION navme_rbac.project_get_matterport_map(text,text,text),
  public.project_get_matterport_map(text,text,text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
