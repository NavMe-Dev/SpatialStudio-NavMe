BEGIN;

CREATE OR REPLACE FUNCTION navme_rbac.require_platform_admin(p_email text, p_password text)
RETURNS uuid
LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
DECLARE
  v_actor uuid := navme_rbac.authenticate_account(p_email, p_password);
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.navme_accounts a JOIN navme_rbac.global_roles g ON g.account_id = a.id
    WHERE a.id = v_actor AND a.is_active AND a.is_superadmin AND g.role_code = 'superadmin'
  ) THEN
    RAISE EXCEPTION 'Super Admin access required' USING ERRCODE = 'PT403';
  END IF;
  RETURN v_actor;
END;
$$;

CREATE OR REPLACE FUNCTION navme_rbac.admin_manage(
  p_email text, p_password text, p_action text, p_data jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_actor uuid := navme_rbac.require_platform_admin(p_email, p_password);
  v_account public.navme_accounts%ROWTYPE;
  v_assignment navme_rbac.project_memberships%ROWTYPE;
  v_project uuid;
  v_target text;
  v_old jsonb;
  v_new jsonb;
  v_email text;
  v_token text;
  v_role text;
BEGIN
  IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Expected a management request object' USING ERRCODE = '22023';
  END IF;

  IF p_action = 'overview' THEN
    RETURN jsonb_build_object(
      'users', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', a.id, 'email', a.email,
        'display_name', a.display_name, 'is_active', a.is_active, 'is_superadmin', a.is_superadmin) ORDER BY a.email)
        FROM public.navme_accounts a), '[]'::jsonb),
      'projects', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.environment_code, p.poi_type)
        FROM navme_rbac.effective_project_access(v_actor) p), '[]'::jsonb),
      'roles', COALESCE((SELECT jsonb_agg(to_jsonb(r) || jsonb_build_object('permissions',
        COALESCE((SELECT jsonb_agg(rp.permission_code ORDER BY rp.permission_code) FROM navme_rbac.role_permissions rp WHERE rp.role_code = r.code), '[]'::jsonb)) ORDER BY r.label)
        FROM navme_rbac.roles r WHERE r.scope = 'project'), '[]'::jsonb),
      'permissions', COALESCE((SELECT jsonb_agg(p.code ORDER BY p.code) FROM navme_rbac.permissions p
        WHERE p.code NOT IN ('ROLE_MANAGE', 'ENVIRONMENT_MANAGE')), '[]'::jsonb),
      'assignments', COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC)
        FROM navme_rbac.project_memberships m WHERE m.is_active), '[]'::jsonb),
      'audit', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.created_at DESC)
        FROM (SELECT action, actor_account_id, target_id, created_at FROM navme_rbac.audit_events ORDER BY created_at DESC LIMIT 20) e), '[]'::jsonb)
    );
  ELSIF p_action = 'invite' THEN
    v_email := lower(btrim(p_data->>'email'));
    IF v_email IS NULL OR length(v_email) > 254 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
      RAISE EXCEPTION 'Enter a valid email address' USING ERRCODE = '22023';
    END IF;
    -- Serialize issuance and acceptance for the same email.
    PERFORM pg_advisory_xact_lock(hashtextextended('navme-rbac-invite:' || v_email, 0));
    IF EXISTS (SELECT 1 FROM public.navme_accounts a WHERE lower(btrim(a.email)) = v_email)
      OR EXISTS (SELECT 1 FROM public.navme_logins l WHERE lower(btrim(l.email)) = v_email) THEN
      RAISE EXCEPTION 'An account already exists for this email' USING ERRCODE = '23505';
    END IF;
    UPDATE navme_rbac.invitations SET revoked_at = now()
    WHERE email = v_email AND accepted_at IS NULL AND revoked_at IS NULL;
    v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    INSERT INTO navme_rbac.invitations (email, token_digest, invited_by, expires_at)
    VALUES (v_email, sha256(convert_to(v_token, 'UTF8')), v_actor, now() + interval '1 day') RETURNING id INTO v_target;
    v_new := jsonb_build_object('email', v_email);
  ELSIF p_action = 'save_project_role' THEN
    v_role := p_data->>'role_code';
    IF v_role IS NULL OR v_role !~ '^[a-z][a-z0-9_]{1,39}$' OR v_role IN ('superadmin', 'legacy_sub_admin')
      OR NULLIF(btrim(p_data->>'label'), '') IS NULL OR length(p_data->>'label') > 80
      OR jsonb_typeof(p_data->'permissions') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Invalid project role' USING ERRCODE = '22023';
    END IF;
    IF NOT (p_data->'permissions' ? 'PROJECT_VIEW') OR EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(p_data->'permissions') requested(code)
      WHERE NOT EXISTS (SELECT 1 FROM navme_rbac.permissions p WHERE p.code = requested.code)
        OR requested.code IS NULL OR requested.code IN ('ROLE_MANAGE', 'ENVIRONMENT_MANAGE')
        OR (v_role = 'viewer' AND requested.code NOT IN ('PROJECT_VIEW', 'BUILDING_VIEW', 'FLOOR_VIEW'))
    ) THEN RAISE EXCEPTION 'Invalid project permission' USING ERRCODE = '22023'; END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('navme-rbac-role:' || v_role, 0));
    IF EXISTS (SELECT 1 FROM navme_rbac.roles WHERE code = v_role AND scope <> 'project') THEN
      RAISE EXCEPTION 'Global roles are managed separately' USING ERRCODE = 'PT403';
    END IF;
    v_target := v_role;
    SELECT jsonb_build_object('label', r.label, 'permissions', (SELECT jsonb_agg(permission_code ORDER BY permission_code)
      FROM navme_rbac.role_permissions WHERE role_code = r.code)) INTO v_old FROM navme_rbac.roles r WHERE r.code = v_role;
    INSERT INTO navme_rbac.roles (code, label, scope) VALUES (v_role, btrim(p_data->>'label'), 'project')
      ON CONFLICT (code) DO UPDATE SET label = EXCLUDED.label;
    DELETE FROM navme_rbac.role_permissions WHERE role_code = v_role;
    INSERT INTO navme_rbac.role_permissions (role_code, permission_code)
      SELECT DISTINCT v_role, value FROM jsonb_array_elements_text(p_data->'permissions');
    v_new := jsonb_build_object('label', btrim(p_data->>'label'), 'permissions', p_data->'permissions');
  ELSIF p_action = 'set_platform_admin' THEN
    IF jsonb_typeof(p_data->'is_superadmin') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'Choose whether to grant or revoke Super Admin access' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('navme-rbac:platform-admin', 0));
    v_actor := navme_rbac.require_platform_admin(p_email, p_password);
    SELECT * INTO v_account FROM public.navme_accounts WHERE id = (p_data->>'account_id')::uuid AND is_active FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Select an active account' USING ERRCODE = '22023'; END IF;
    IF v_account.id = v_actor THEN RAISE EXCEPTION 'You cannot change your own platform role' USING ERRCODE = 'PT403'; END IF;
    v_target := v_account.id::text;
    v_old := jsonb_build_object('is_superadmin', v_account.is_superadmin);
    IF (p_data->>'is_superadmin')::boolean THEN
      INSERT INTO navme_rbac.global_roles (account_id, role_code) VALUES (v_account.id, 'superadmin') ON CONFLICT DO NOTHING;
    ELSE
      DELETE FROM navme_rbac.global_roles WHERE account_id = v_account.id AND role_code = 'superadmin';
    END IF;
    UPDATE public.navme_accounts SET is_superadmin = (p_data->>'is_superadmin')::boolean, updated_at = now()
      WHERE id = v_account.id RETURNING jsonb_build_object('is_superadmin', is_superadmin) INTO v_new;
  ELSIF p_action = 'update_user' THEN
    SELECT * INTO v_account FROM public.navme_accounts WHERE id = (p_data->>'account_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Account not found' USING ERRCODE = '22023'; END IF;
    IF v_account.is_superadmin OR EXISTS (SELECT 1 FROM navme_rbac.global_roles WHERE account_id = v_account.id) THEN
      RAISE EXCEPTION 'Platform administrator accounts require a separate management workflow' USING ERRCODE = 'PT403';
    END IF;
    IF jsonb_typeof(p_data->'is_active') IS DISTINCT FROM 'boolean'
       OR length(COALESCE(p_data->>'display_name', '')) > 120 THEN
      RAISE EXCEPTION 'Invalid account details' USING ERRCODE = '22023';
    END IF;
    v_target := v_account.id::text;
    v_old := jsonb_build_object('display_name', v_account.display_name, 'is_active', v_account.is_active);
    UPDATE public.navme_accounts SET display_name = NULLIF(btrim(p_data->>'display_name'), ''),
      is_active = (p_data->>'is_active')::boolean, updated_at = now()
    WHERE id = v_account.id RETURNING jsonb_build_object('display_name', display_name, 'is_active', is_active) INTO v_new;
  ELSIF p_action IN ('assign_projects', 'revoke_assignment') THEN
    IF p_action = 'assign_projects' THEN
      SELECT * INTO v_account FROM public.navme_accounts WHERE id = (p_data->>'account_id')::uuid AND is_active FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Select an active account' USING ERRCODE = '22023'; END IF;
      IF jsonb_typeof(p_data->'projects') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Select project assignments' USING ERRCODE = '22023';
      END IF;
      IF jsonb_array_length(p_data->'projects') NOT BETWEEN 1 AND 100 THEN
        RAISE EXCEPTION 'Select between 1 and 100 project assignments' USING ERRCODE = '22023';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_data->'projects') x GROUP BY x->>'project_environment_id' HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'Each project environment can be assigned only once per request' USING ERRCODE = '22023';
      END IF;
      FOR v_new IN SELECT value FROM jsonb_array_elements(p_data->'projects') LOOP
        v_project := (v_new->>'project_environment_id')::uuid;
        v_role := v_new->>'role_code';
        PERFORM navme_rbac.require_project_permission(v_actor, v_project, 'PROJECT_ASSIGN');
        IF NOT EXISTS (SELECT 1 FROM navme_rbac.roles WHERE code = v_role AND scope = 'project')
          OR (v_new ? 'allow_production_write' AND jsonb_typeof(v_new->'allow_production_write') <> 'boolean') THEN
          RAISE EXCEPTION 'Invalid project role or Production permission' USING ERRCODE = '22023';
        END IF;
        IF COALESCE((v_new->>'allow_production_write')::boolean, false) AND NOT EXISTS (
          SELECT 1 FROM navme_rbac.project_environments WHERE id = v_project AND environment_code = 'production'
        ) THEN RAISE EXCEPTION 'Production write grants require a Production project' USING ERRCODE = '22023'; END IF;
        SELECT * INTO v_assignment FROM navme_rbac.project_memberships
        WHERE account_id = v_account.id AND project_environment_id = v_project AND is_active FOR UPDATE;
        v_old := CASE WHEN FOUND THEN to_jsonb(v_assignment) ELSE NULL END;
        -- An identical repeat is safe and creates no extra membership or audit event.
        IF v_assignment.id IS NOT NULL AND v_assignment.role_code = v_role
          AND v_assignment.allow_production_write = COALESCE((v_new->>'allow_production_write')::boolean, false) THEN
          CONTINUE;
        END IF;
        UPDATE navme_rbac.project_memberships SET is_active = false WHERE id = v_assignment.id;
        INSERT INTO navme_rbac.project_memberships (account_id, project_environment_id, role_code, allow_production_write, created_by)
        VALUES (v_account.id, v_project, v_role, COALESCE((v_new->>'allow_production_write')::boolean, false), v_actor)
        RETURNING * INTO v_assignment;
        INSERT INTO navme_rbac.audit_events (actor_account_id, project_environment_id, action, target_id, previous_values, current_values)
        VALUES (v_actor, v_project, p_action, v_account.id::text, v_old, to_jsonb(v_assignment));
      END LOOP;
      RETURN jsonb_build_object('ok', true);
    END IF;

    SELECT * INTO v_assignment FROM navme_rbac.project_memberships WHERE id = (p_data->>'assignment_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Assignment not found' USING ERRCODE = '22023'; END IF;
    IF NOT v_assignment.is_active THEN RETURN jsonb_build_object('ok', true); END IF;
    v_target := v_assignment.account_id::text;
    v_project := v_assignment.project_environment_id;
    v_old := to_jsonb(v_assignment);
    UPDATE navme_rbac.project_memberships SET is_active = false WHERE id = v_assignment.id RETURNING * INTO v_assignment;
    v_new := to_jsonb(v_assignment);
  ELSE
    RAISE EXCEPTION 'Unsupported RBAC management action' USING ERRCODE = '22023';
  END IF;

  INSERT INTO navme_rbac.audit_events (actor_account_id, project_environment_id, action, target_id, previous_values, current_values)
  VALUES (v_actor, v_project, p_action, v_target, v_old, v_new);
  RETURN CASE WHEN v_token IS NULL THEN jsonb_build_object('ok', true)
    ELSE jsonb_build_object('ok', true, 'token', v_token) END;
END;
$$;

CREATE OR REPLACE FUNCTION navme_rbac.accept_invitation(p_token text, p_password text, p_display_name text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_invitation navme_rbac.invitations%ROWTYPE;
  v_account uuid;
  v_email text;
BEGIN
  IF COALESCE(NULLIF(current_setting('request.method', true), ''), 'POST') <> 'POST' THEN
    RAISE EXCEPTION 'Use POST to accept an invitation' USING ERRCODE = 'PT405';
  END IF;
  IF p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' OR p_password IS NULL
     OR length(p_password) NOT BETWEEN 12 AND 256 OR length(COALESCE(p_display_name, '')) > 120 THEN
    RAISE EXCEPTION 'Invalid invitation or account details' USING ERRCODE = '22023';
  END IF;
  SELECT email INTO v_email FROM navme_rbac.invitations WHERE token_digest = sha256(convert_to(p_token, 'UTF8'));
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation is unavailable' USING ERRCODE = 'PT403'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('navme-rbac-invite:' || v_email, 0));
  SELECT * INTO v_invitation FROM navme_rbac.invitations
  WHERE token_digest = sha256(convert_to(p_token, 'UTF8')) AND accepted_at IS NULL
    AND revoked_at IS NULL AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invitation is unavailable' USING ERRCODE = 'PT403'; END IF;

  -- Use the current NavMe account credential format so the existing login can verify it.
  INSERT INTO public.navme_accounts (email, password, display_name)
  VALUES (v_invitation.email, p_password, NULLIF(btrim(p_display_name), '')) RETURNING id INTO v_account;
  UPDATE navme_rbac.invitations SET accepted_at = now() WHERE id = v_invitation.id;
  INSERT INTO navme_rbac.audit_events (actor_account_id, action, target_id)
  VALUES (v_account, 'accept_invitation', v_account::text);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.rbac_admin_manage(p_email text, p_password text, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT navme_rbac.admin_manage(p_email, p_password, p_action, p_data); $$;

CREATE OR REPLACE FUNCTION public.rbac_accept_invitation(p_token text, p_password text, p_display_name text)
RETURNS boolean LANGUAGE sql SECURITY INVOKER SET search_path = ''
AS $$ SELECT navme_rbac.accept_invitation(p_token, p_password, p_display_name); $$;

REVOKE ALL ON FUNCTION navme_rbac.require_platform_admin(text, text), navme_rbac.admin_manage(text, text, text, jsonb),
  navme_rbac.accept_invitation(text, text, text), public.rbac_admin_manage(text, text, text, jsonb),
  public.rbac_accept_invitation(text, text, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION navme_rbac.admin_manage(text, text, text, jsonb), navme_rbac.accept_invitation(text, text, text),
  public.rbac_admin_manage(text, text, text, jsonb), public.rbac_accept_invitation(text, text, text) TO anon, authenticated;

-- Keep existing legacy login credentials usable for active accounts only.
CREATE OR REPLACE FUNCTION public.authenticate_login_navme(p_email text, p_password text)
RETURNS TABLE (email text, poi_type text, map_code text, client_id text, client_secret text)
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT l.email, l.poi_type, l.map_code, l.client_id, l.client_secret
  FROM public.navme_logins l
  WHERE lower(btrim(l.email)) = lower(btrim(p_email)) AND l.password = p_password
    AND lower(btrim(l.email)) <> 'superadmin@navme.space'
    AND NOT EXISTS (SELECT 1 FROM public.navme_accounts a
      WHERE lower(btrim(a.email)) = lower(btrim(l.email)) AND a.is_active IS NOT TRUE)
  ORDER BY l.created_at DESC NULLS LAST LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.authenticate_login_navme(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.authenticate_login_navme(text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.verify_navme_project_access(p_email text, p_password text, p_poi_type text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_account_id uuid;
BEGIN
  IF NULLIF(btrim(p_email), '') IS NULL OR NULLIF(p_password, '') IS NULL OR NULLIF(btrim(p_poi_type), '') IS NULL
    OR EXISTS (SELECT 1 FROM public.navme_accounts a
      WHERE lower(btrim(a.email)) = lower(btrim(p_email)) AND a.is_active IS NOT TRUE) THEN
    RETURN false;
  END IF;
  IF public.verify_navme_superadmin(p_email, p_password) THEN RETURN true; END IF;
  v_account_id := public.verify_navme_account(p_email, p_password);
  IF v_account_id IS NOT NULL THEN
    RETURN EXISTS (SELECT 1 FROM public.navme_project_members m WHERE m.account_id = v_account_id
      AND m.is_active AND lower(btrim(m.poi_type)) = lower(btrim(p_poi_type)));
  END IF;
  RETURN EXISTS (SELECT 1 FROM public.navme_logins l WHERE lower(btrim(l.email)) = lower(btrim(p_email))
    AND l.password = p_password AND lower(btrim(l.poi_type)) = lower(btrim(p_poi_type))
    AND lower(btrim(l.email)) <> 'superadmin@navme.space');
END;
$$;
REVOKE ALL ON FUNCTION public.verify_navme_project_access(text, text, text) FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
