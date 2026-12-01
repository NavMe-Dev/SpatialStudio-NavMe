-- Route login-table writes through superadmin-verified RPCs instead of anon DML.

UPDATE public.navme_accounts a
SET password = legacy.password,
    is_superadmin = true,
    is_active = true,
    updated_at = now()
FROM (
  SELECT l.password
  FROM public.navme_logins l
  WHERE lower(trim(l.email)) = 'superadmin@navme.space'
  ORDER BY l.created_at DESC NULLS LAST
  LIMIT 1
) legacy
WHERE lower(trim(a.email)) = 'superadmin@navme.space';

INSERT INTO public.navme_accounts (email, password, display_name, is_superadmin, is_active)
SELECT 'superadmin@navme.space', legacy.password, 'Superadmin', true, true
FROM (
  SELECT l.password
  FROM public.navme_logins l
  WHERE lower(trim(l.email)) = 'superadmin@navme.space'
  ORDER BY l.created_at DESC NULLS LAST
  LIMIT 1
) legacy
WHERE NOT EXISTS (
  SELECT 1
  FROM public.navme_accounts a
  WHERE lower(trim(a.email)) = 'superadmin@navme.space'
);

CREATE OR REPLACE FUNCTION public.verify_navme_account(p_email text, p_password text)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT a.id
  FROM public.navme_accounts a
  WHERE lower(trim(a.email)) = lower(trim(p_email))
    AND a.password = p_password
    AND a.is_active
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.authenticate_navme_account(p_email text, p_password text)
RETURNS TABLE (
  account_id uuid,
  email text,
  is_superadmin boolean,
  role text,
  poi_type text,
  map_code text,
  client_id text,
  client_secret text,
  member_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  aid uuid;
  acc public.navme_accounts%ROWTYPE;
  mem public.navme_project_members%ROWTYPE;
  login_row public.navme_logins%ROWTYPE;
BEGIN
  aid := public.verify_navme_account(p_email, p_password);
  IF aid IS NULL THEN
    RAISE EXCEPTION 'Invalid credentials';
  END IF;

  SELECT * INTO acc FROM public.navme_accounts WHERE id = aid;

  IF acc.is_superadmin THEN
    account_id := acc.id;
    email := acc.email;
    is_superadmin := true;
    role := 'superadmin';
    poi_type := NULL;
    map_code := NULL;
    client_id := NULL;
    client_secret := NULL;
    member_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO mem
  FROM public.navme_project_members m
  WHERE m.account_id = aid AND m.is_active
  LIMIT 1;

  IF mem.id IS NULL THEN
    RAISE EXCEPTION 'Account has no active project membership';
  END IF;

  SELECT * INTO login_row
  FROM public.navme_logins l
  WHERE lower(trim(l.poi_type)) = lower(trim(mem.poi_type))
  ORDER BY l.created_at DESC NULLS LAST
  LIMIT 1;

  account_id := acc.id;
  email := acc.email;
  is_superadmin := false;
  role := mem.role;
  poi_type := mem.poi_type;
  map_code := login_row.map_code;
  client_id := login_row.client_id;
  client_secret := login_row.client_secret;
  member_id := mem.id;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.authenticate_login_navme(p_email text, p_password text)
RETURNS TABLE (
  email text,
  poi_type text,
  map_code text,
  client_id text,
  client_secret text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT l.email, l.poi_type, l.map_code, l.client_id, l.client_secret
  FROM public.navme_logins l
  WHERE lower(trim(l.email)) = lower(trim(p_email))
    AND l.password = p_password
    AND lower(trim(l.email)) <> 'superadmin@navme.space'
  ORDER BY l.created_at DESC NULLS LAST
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.verify_navme_superadmin(p_email text, p_password text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.navme_accounts a
    WHERE lower(trim(a.email)) = lower(trim(p_email))
      AND a.password = p_password
      AND a.is_active
      AND a.is_superadmin
  )
$$;

ALTER TABLE public.navme_project_features
  ADD COLUMN IF NOT EXISTS login_id uuid,
  ADD COLUMN IF NOT EXISTS matterport_navigation boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS companion_model text DEFAULT 'guidebot',
  ADD COLUMN IF NOT EXISTS walkthrough_mode text NOT NULL DEFAULT 'walkthrough_first';

ALTER TABLE public.navme_tenant_languages
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.navme_project_features
  ADD COLUMN IF NOT EXISTS project_url text,
  ADD COLUMN IF NOT EXISTS whitelabeled_url text;

DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'admin_upsert_project_features'
  LOOP
    EXECUTE format('DROP FUNCTION %s', fn);
  END LOOP;
END
$$;

CREATE FUNCTION public.admin_upsert_project_features(
  p_email text,
  p_password text,
  p_poi_type text,
  p_login_id uuid DEFAULT NULL::uuid,
  p_people_search boolean DEFAULT true,
  p_save_location boolean DEFAULT true,
  p_block_enabled boolean DEFAULT true,
  p_mini3d_gta_embed boolean DEFAULT false,
  p_custom_media boolean DEFAULT true,
  p_assistant boolean DEFAULT false,
  p_snapshot boolean DEFAULT false,
  p_whatsapp boolean DEFAULT false,
  p_feedback boolean DEFAULT false,
  p_languages boolean DEFAULT false,
  p_fps_display boolean DEFAULT false,
  p_localization_display boolean DEFAULT false,
  p_navme_robo_companion boolean DEFAULT false,
  p_facilities boolean DEFAULT false,
  p_treasure boolean DEFAULT false,
  p_guided_tours boolean DEFAULT false,
  p_matterport_navigation boolean DEFAULT false,
  p_companion_model text DEFAULT NULL::text,
  p_walkthrough_mode text DEFAULT NULL::text
)
RETURNS public.navme_project_features
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result public.navme_project_features;
  clean_poi_type text := trim(p_poi_type);
  clean_model text := lower(nullif(trim(coalesce(p_companion_model, '')), ''));
  clean_walkthrough text := lower(nullif(trim(coalesce(p_walkthrough_mode, '')), ''));
BEGIN
  IF NOT public.verify_navme_superadmin(p_email, p_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  IF clean_poi_type IS NULL OR clean_poi_type = '' THEN
    RAISE EXCEPTION 'poi_type is required';
  END IF;
  IF clean_model IS NOT NULL AND clean_model NOT IN ('guidebot', 'ramanujan') THEN
    clean_model := 'guidebot';
  END IF;
  IF clean_walkthrough IS NOT NULL
     AND clean_walkthrough NOT IN ('walkthrough_first', 'ar_first', 'hybrid') THEN
    clean_walkthrough := 'walkthrough_first';
  END IF;

  INSERT INTO public.navme_project_features (
    login_id, poi_type, people_search, save_location, block_enabled, mini3d_gta_embed,
    custom_media, assistant, snapshot, whatsapp, feedback, languages, fps_display,
    localization_display, navme_robo_companion, facilities, treasure, guided_tours,
    matterport_navigation, companion_model, walkthrough_mode, updated_at
  )
  VALUES (
    p_login_id, clean_poi_type, p_people_search, p_save_location, p_block_enabled,
    p_mini3d_gta_embed, p_custom_media, p_assistant, p_snapshot, p_whatsapp,
    p_feedback, p_languages, p_fps_display, p_localization_display,
    p_navme_robo_companion, p_facilities, p_treasure, p_guided_tours,
    p_matterport_navigation, coalesce(clean_model, 'guidebot'),
    coalesce(clean_walkthrough, 'walkthrough_first'), now()
  )
  ON CONFLICT (poi_type) DO UPDATE SET
    login_id = coalesce(EXCLUDED.login_id, navme_project_features.login_id),
    people_search = EXCLUDED.people_search,
    save_location = EXCLUDED.save_location,
    block_enabled = EXCLUDED.block_enabled,
    mini3d_gta_embed = EXCLUDED.mini3d_gta_embed,
    custom_media = EXCLUDED.custom_media,
    assistant = EXCLUDED.assistant,
    snapshot = EXCLUDED.snapshot,
    whatsapp = EXCLUDED.whatsapp,
    feedback = EXCLUDED.feedback,
    languages = EXCLUDED.languages,
    fps_display = EXCLUDED.fps_display,
    localization_display = EXCLUDED.localization_display,
    navme_robo_companion = EXCLUDED.navme_robo_companion,
    facilities = EXCLUDED.facilities,
    treasure = EXCLUDED.treasure,
    guided_tours = EXCLUDED.guided_tours,
    matterport_navigation = EXCLUDED.matterport_navigation,
    companion_model = coalesce(clean_model, navme_project_features.companion_model),
    walkthrough_mode = coalesce(clean_walkthrough, navme_project_features.walkthrough_mode),
    updated_at = now()
  RETURNING * INTO result;

  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_init_tenant_languages(
  p_email text,
  p_password text,
  p_poi_type text
)
RETURNS SETOF public.navme_tenant_languages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  clean_poi_type text := trim(p_poi_type);
BEGIN
  IF NOT public.verify_navme_superadmin(p_email, p_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  IF clean_poi_type IS NULL OR clean_poi_type = '' THEN
    RAISE EXCEPTION 'poi_type is required';
  END IF;

  INSERT INTO public.navme_tenant_languages (poi_type, lang_code, native_label, is_enabled, sort_order)
  VALUES
    (clean_poi_type, 'en', 'English', true, 1),
    (clean_poi_type, 'es', 'Español', false, 2),
    (clean_poi_type, 'fr', 'Français', false, 3),
    (clean_poi_type, 'ar', 'العربية', false, 4),
    (clean_poi_type, 'zh', '中文', false, 5),
    (clean_poi_type, 'ja', '日本語', false, 6),
    (clean_poi_type, 'hi', 'हिन्दी', false, 7),
    (clean_poi_type, 'kn', 'ಕನ್ನಡ', false, 8),
    (clean_poi_type, 'pt', 'Português', false, 9),
    (clean_poi_type, 'ta', 'தமிழ்', false, 10),
    (clean_poi_type, 'te', 'తెలుగు', false, 11),
    (clean_poi_type, 'ml', 'മലയാളം', false, 12),
    (clean_poi_type, 'bn', 'বাংলা', false, 13)
  ON CONFLICT (poi_type, lang_code) DO NOTHING;

  RETURN QUERY
  SELECT l.*
  FROM public.navme_tenant_languages l
  WHERE lower(l.poi_type) = lower(clean_poi_type)
  ORDER BY l.sort_order, l.lang_code;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_upsert_tenant_language(
  p_email text,
  p_password text,
  p_poi_type text,
  p_lang_code text,
  p_is_enabled boolean
)
RETURNS public.navme_tenant_languages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result public.navme_tenant_languages;
  clean_poi_type text := trim(p_poi_type);
  clean_lang_code text := lower(trim(p_lang_code));
BEGIN
  IF NOT public.verify_navme_superadmin(p_email, p_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  IF clean_poi_type IS NULL OR clean_poi_type = '' OR clean_lang_code IS NULL OR clean_lang_code = '' THEN
    RAISE EXCEPTION 'poi_type and lang_code are required';
  END IF;

  PERFORM public.admin_init_tenant_languages(p_email, p_password, clean_poi_type);
  UPDATE public.navme_tenant_languages
  SET is_enabled = p_is_enabled, updated_at = now()
  WHERE lower(poi_type) = lower(clean_poi_type)
    AND lang_code = clean_lang_code
  RETURNING * INTO result;

  IF result IS NULL THEN
    RAISE EXCEPTION 'Unknown language code % for tenant %', clean_lang_code, clean_poi_type;
  END IF;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_project_features(
  p_email text,
  p_password text,
  p_poi_type text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.verify_navme_superadmin(p_email, p_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.navme_tenant_languages
  WHERE lower(poi_type) = lower(trim(p_poi_type));
  DELETE FROM public.navme_project_features
  WHERE lower(poi_type) = lower(trim(p_poi_type));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_assign_project_admin(
  p_email text,
  p_password text,
  p_poi_type text,
  p_admin_email text,
  p_admin_password text,
  p_display_name text DEFAULT NULL
)
RETURNS TABLE (
  account_id uuid,
  member_id uuid,
  poi_type text,
  role text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  clean_poi text := trim(p_poi_type);
  clean_admin_email text := lower(trim(p_admin_email));
  clean_display_name text := coalesce(nullif(trim(p_display_name), ''), split_part(lower(trim(p_admin_email)), '@', 1));
  aid uuid;
  mid uuid;
BEGIN
  IF NOT public.verify_navme_superadmin(p_email, p_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  IF clean_poi IS NULL OR clean_poi = '' THEN
    RAISE EXCEPTION 'poi_type is required';
  END IF;
  IF clean_admin_email IS NULL OR clean_admin_email = '' OR nullif(p_admin_password, '') IS NULL THEN
    RAISE EXCEPTION 'admin email and password are required';
  END IF;

  SELECT a.id INTO aid
  FROM public.navme_accounts a
  WHERE lower(trim(a.email)) = clean_admin_email
  LIMIT 1;

  IF aid IS NULL THEN
    INSERT INTO public.navme_accounts (email, password, display_name, is_superadmin, is_active)
    VALUES (clean_admin_email, p_admin_password, clean_display_name, false, true)
    RETURNING id INTO aid;
  ELSE
    UPDATE public.navme_accounts a
    SET password = p_admin_password,
        display_name = clean_display_name,
        is_active = true,
        is_superadmin = false,
        updated_at = now()
    WHERE a.id = aid;
  END IF;

  UPDATE public.navme_project_members m
  SET is_active = false
  WHERE lower(trim(m.poi_type)) = lower(clean_poi)
    AND m.role = 'project_admin'
    AND m.is_active;

  UPDATE public.navme_project_members m
  SET is_active = false
  WHERE m.account_id = aid AND m.is_active;

  INSERT INTO public.navme_project_members (account_id, poi_type, role, created_by, is_active)
  VALUES (
    aid,
    clean_poi,
    'project_admin',
    (SELECT a.id FROM public.navme_accounts a WHERE lower(trim(a.email)) = lower(trim(p_email)) LIMIT 1),
    true
  )
  RETURNING id INTO mid;

  account_id := aid;
  member_id := mid;
  poi_type := clean_poi;
  role := 'project_admin';
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_upsert_project_experience_urls(
  p_email text,
  p_password text,
  p_poi_type text,
  p_project_url text DEFAULT NULL,
  p_whitelabeled_url text DEFAULT NULL
)
RETURNS public.navme_project_features
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  result public.navme_project_features;
  clean_poi_type text := trim(p_poi_type);
BEGIN
  IF NOT public.verify_navme_superadmin(p_email, p_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  IF clean_poi_type IS NULL OR clean_poi_type = '' THEN
    RAISE EXCEPTION 'poi_type is required';
  END IF;

  INSERT INTO public.navme_project_features (poi_type, project_url, whitelabeled_url, updated_at)
  VALUES (
    clean_poi_type,
    nullif(trim(p_project_url), ''),
    nullif(trim(p_whitelabeled_url), ''),
    now()
  )
  ON CONFLICT (poi_type) DO UPDATE SET
    project_url = EXCLUDED.project_url,
    whitelabeled_url = EXCLUDED.whitelabeled_url,
    updated_at = now()
  RETURNING * INTO result;

  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_create_project_login(
  p_admin_email text,
  p_admin_password text,
  p_email text,
  p_password text,
  p_poi_type text,
  p_environment text,
  p_map_code text,
  p_client_id text,
  p_client_secret text
)
RETURNS SETOF public.navme_logins
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.verify_navme_superadmin(p_admin_email, p_admin_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  IF nullif(trim(p_email), '') IS NULL OR lower(trim(p_email)) = 'superadmin@navme.space' THEN
    RAISE EXCEPTION 'A non-superadmin login email is required';
  END IF;
  IF nullif(p_password, '') IS NULL THEN
    RAISE EXCEPTION 'Tenant login password is required';
  END IF;
  IF nullif(trim(p_poi_type), '') IS NULL THEN
    RAISE EXCEPTION 'Project name is required';
  END IF;
  IF coalesce(p_environment, '') NOT IN ('poc', 'testing', 'production') THEN
    RAISE EXCEPTION 'Invalid project environment';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.navme_logins l
    WHERE lower(trim(l.email)) = lower(trim(p_email))
  ) THEN
    RAISE EXCEPTION 'Tenant login email is already in use' USING ERRCODE = '23505';
  END IF;

  RETURN QUERY
  INSERT INTO public.navme_logins (email, password, poi_type, environment, map_code, client_id, client_secret)
  VALUES (
    trim(p_email),
    p_password,
    trim(p_poi_type),
    p_environment,
    nullif(trim(p_map_code), ''),
    nullif(trim(p_client_id), ''),
    nullif(trim(p_client_secret), '')
  )
  RETURNING *;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_project_login(
  p_admin_email text,
  p_admin_password text,
  p_id text,
  p_patch jsonb
)
RETURNS SETOF public.navme_logins
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.verify_navme_superadmin(p_admin_email, p_admin_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  IF nullif(trim(p_id), '') IS NULL OR jsonb_typeof(p_patch) <> 'object' THEN
    RAISE EXCEPTION 'A login id and object patch are required';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_object_keys(p_patch) AS keys(key)
    WHERE key NOT IN ('email', 'password', 'poi_type', 'environment', 'map_code', 'client_id', 'client_secret')
  ) THEN
    RAISE EXCEPTION 'Unsupported login field';
  END IF;
  IF p_patch ? 'email' AND (
    nullif(trim(p_patch->>'email'), '') IS NULL
    OR lower(trim(p_patch->>'email')) = 'superadmin@navme.space'
  ) THEN
    RAISE EXCEPTION 'A non-superadmin login email is required';
  END IF;
  IF p_patch ? 'password' AND nullif(p_patch->>'password', '') IS NULL THEN
    RAISE EXCEPTION 'Tenant login password cannot be empty';
  END IF;
  IF p_patch ? 'poi_type' AND nullif(trim(p_patch->>'poi_type'), '') IS NULL THEN
    RAISE EXCEPTION 'Project name cannot be empty';
  END IF;
  IF p_patch ? 'environment' AND coalesce(p_patch->>'environment', '') NOT IN ('poc', 'testing', 'production') THEN
    RAISE EXCEPTION 'Invalid project environment';
  END IF;
  IF p_patch ? 'email' AND EXISTS (
    SELECT 1
    FROM public.navme_logins l
    WHERE lower(trim(l.email)) = lower(trim(p_patch->>'email'))
      AND l.id::text <> p_id
  ) THEN
    RAISE EXCEPTION 'Tenant login email is already in use' USING ERRCODE = '23505';
  END IF;

  RETURN QUERY
  UPDATE public.navme_logins l
  SET email = CASE WHEN p_patch ? 'email' THEN p_patch->>'email' ELSE l.email END,
      password = CASE WHEN p_patch ? 'password' THEN p_patch->>'password' ELSE l.password END,
      poi_type = CASE WHEN p_patch ? 'poi_type' THEN p_patch->>'poi_type' ELSE l.poi_type END,
      environment = CASE WHEN p_patch ? 'environment' THEN p_patch->>'environment' ELSE l.environment END,
      map_code = CASE WHEN p_patch ? 'map_code' THEN p_patch->>'map_code' ELSE l.map_code END,
      client_id = CASE WHEN p_patch ? 'client_id' THEN p_patch->>'client_id' ELSE l.client_id END,
      client_secret = CASE WHEN p_patch ? 'client_secret' THEN p_patch->>'client_secret' ELSE l.client_secret END
  WHERE l.id::text = p_id
    AND lower(trim(l.email)) <> 'superadmin@navme.space'
  RETURNING l.*;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant login not found';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_project_login(
  p_admin_email text,
  p_admin_password text,
  p_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_id text;
BEGIN
  IF NOT public.verify_navme_superadmin(p_admin_email, p_admin_password) THEN
    RAISE EXCEPTION 'Unauthorized superadmin credentials' USING ERRCODE = '42501';
  END IF;
  IF nullif(trim(p_id), '') IS NULL THEN
    RAISE EXCEPTION 'A tenant login id is required';
  END IF;

  DELETE FROM public.navme_logins l
  WHERE l.id::text = p_id
    AND lower(trim(l.email)) <> 'superadmin@navme.space'
  RETURNING l.id::text INTO deleted_id;

  IF deleted_id IS NULL THEN
    RAISE EXCEPTION 'Tenant login not found';
  END IF;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_navme_account(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_navme_superadmin(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.authenticate_navme_account(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.authenticate_login_navme(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_create_project_login(text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_update_project_login(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_delete_project_login(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_upsert_project_features(
  text, text, text, uuid,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, text, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_init_tenant_languages(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_upsert_tenant_language(text, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_delete_project_features(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_assign_project_admin(text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_upsert_project_experience_urls(text, text, text, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.authenticate_navme_account(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.authenticate_login_navme(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_project_login(text, text, text, text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_project_login(text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_project_login(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_project_features(
  text, text, text, uuid,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, text, text
) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_init_tenant_languages(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_tenant_language(text, text, text, text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_project_features(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_assign_project_admin(text, text, text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_upsert_project_experience_urls(text, text, text, text, text) TO anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.navme_logins FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
