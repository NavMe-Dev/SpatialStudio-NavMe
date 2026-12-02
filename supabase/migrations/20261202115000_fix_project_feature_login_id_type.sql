DO $$
DECLARE
  login_id_type oid;
BEGIN
  ALTER TABLE public.navme_project_features
    ADD COLUMN IF NOT EXISTS login_id bigint;

  SELECT a.atttypid INTO login_id_type
  FROM pg_attribute a
  WHERE a.attrelid = 'public.navme_project_features'::regclass
    AND a.attname = 'login_id'
    AND a.attnum > 0
    AND NOT a.attisdropped;

  IF login_id_type = 'uuid'::regtype THEN
    IF EXISTS (
      SELECT 1 FROM public.navme_project_features WHERE login_id IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Cannot convert non-null UUID project feature login IDs to bigint';
    END IF;
    ALTER TABLE public.navme_project_features
      ALTER COLUMN login_id TYPE bigint USING NULL::bigint;
  ELSIF login_id_type = 'integer'::regtype OR login_id_type = 'smallint'::regtype THEN
    ALTER TABLE public.navme_project_features
      ALTER COLUMN login_id TYPE bigint USING login_id::bigint;
  ELSIF login_id_type <> 'bigint'::regtype THEN
    RAISE EXCEPTION 'Unsupported navme_project_features.login_id type: %', format_type(login_id_type, NULL);
  END IF;
END
$$;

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
  p_login_id bigint DEFAULT NULL::bigint,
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

REVOKE ALL ON FUNCTION public.admin_upsert_project_features(
  text, text, text, bigint,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_upsert_project_features(
  text, text, text, bigint,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, text, text
) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
