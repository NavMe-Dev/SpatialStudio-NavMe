BEGIN;

CREATE SCHEMA IF NOT EXISTS navme_internal;
GRANT USAGE ON SCHEMA navme_internal TO anon, authenticated;

CREATE OR REPLACE FUNCTION navme_internal.admin_project_matterport(
  p_admin_email text, p_admin_password text, p_project_id text, p_model_id text
)
RETURNS SETOF public.navme_media
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_poi_type public.navme_logins.poi_type%TYPE;
  v_media_id public.navme_media.id%TYPE;
  v_mime constant text := 'application/vnd.matterport.space';
  v_url text;
BEGIN
  IF public.verify_navme_superadmin(p_admin_email, p_admin_password) IS NOT TRUE THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;

  SELECT l.poi_type INTO v_poi_type
  FROM public.navme_logins l
  WHERE l.id::text = p_project_id
    AND lower(trim(l.email)) <> 'superadmin@navme.space'
  FOR UPDATE;

  IF nullif(trim(v_poi_type), '') IS NULL THEN
    RAISE EXCEPTION 'Project not found' USING ERRCODE = '22023';
  END IF;

  IF p_model_id IS NOT NULL THEN
    IF p_model_id !~ '^[A-Za-z0-9]{6,64}$' THEN
      RAISE EXCEPTION 'Invalid Matterport model ID' USING ERRCODE = '22023';
    END IF;
    v_url := 'https://my.matterport.com/show/?m=' || p_model_id;

    SELECT m.id INTO v_media_id
    FROM public.navme_media m
    WHERE m.poi_type = v_poi_type AND (m.mime_type = v_mime OR m.media_type::text = 'matterport')
    ORDER BY m.is_active DESC NULLS LAST, m.created_at DESC NULLS LAST, m.id DESC
    LIMIT 1;

    IF v_media_id IS NULL THEN
      INSERT INTO public.navme_media
        (poi_type, media_url, media_type, mime_type, file_name, label,
         pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, height, is_active)
      VALUES
        (v_poi_type, v_url, 'model', v_mime, p_model_id, '3D space ' || p_model_id,
         0, 0, 0, 0, 0, 0, 1, true)
      RETURNING id INTO v_media_id;
    ELSE
      UPDATE public.navme_media
      SET media_url = v_url, file_name = p_model_id, label = '3D space ' || p_model_id,
          is_active = true, updated_at = now()
      WHERE id = v_media_id AND poi_type = v_poi_type;
    END IF;

    UPDATE public.navme_media m
    SET is_active = false, updated_at = now()
    WHERE m.poi_type = v_poi_type AND m.id <> v_media_id AND m.is_active IS DISTINCT FROM false
      AND (m.mime_type = v_mime OR m.media_type::text = 'matterport');
  END IF;

  RETURN QUERY
  SELECT m.* FROM public.navme_media m
  WHERE m.poi_type = v_poi_type AND (m.mime_type = v_mime OR m.media_type::text = 'matterport')
  ORDER BY m.is_active DESC NULLS LAST, m.created_at DESC NULLS LAST, m.id DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_project_matterport(
  p_admin_email text, p_admin_password text, p_project_id text, p_model_id text DEFAULT NULL
)
RETURNS SETOF public.navme_media
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT * FROM navme_internal.admin_project_matterport(
    p_admin_email, p_admin_password, p_project_id, p_model_id
  );
$$;

REVOKE ALL ON FUNCTION navme_internal.admin_project_matterport(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_project_matterport(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION navme_internal.admin_project_matterport(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_project_matterport(text, text, text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
