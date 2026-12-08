BEGIN;

ALTER TABLE navme_rbac.project_memberships ADD COLUMN legacy_member_id uuid UNIQUE;

-- Link assignments imported by the foundation migration without changing their status.
UPDATE navme_rbac.project_memberships assignment
SET legacy_member_id = member.id
FROM public.navme_project_members member, navme_rbac.project_environments environment
WHERE environment.id = assignment.project_environment_id
  AND lower(btrim(environment.poi_type)) = lower(btrim(member.poi_type))
  AND member.account_id = assignment.account_id
  AND member.created_at = assignment.created_at
  AND assignment.role_code = CASE member.role WHEN 'project_admin' THEN 'admin' WHEN 'sub_admin' THEN 'legacy_sub_admin' END
  AND NOT EXISTS (
    SELECT 1 FROM navme_rbac.project_memberships earlier
    WHERE earlier.account_id = assignment.account_id
      AND earlier.role_code = assignment.role_code
      AND earlier.created_at = assignment.created_at
      AND earlier.id < assignment.id
      AND earlier.project_environment_id IN (
        SELECT matching.id FROM navme_rbac.project_environments matching
        WHERE lower(btrim(matching.poi_type)) = lower(btrim(member.poi_type))
      )
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.navme_project_members earlier
    WHERE earlier.account_id = member.account_id AND earlier.role = member.role
      AND earlier.created_at = member.created_at AND earlier.id < member.id
      AND lower(btrim(earlier.poi_type)) = lower(btrim(member.poi_type))
  );

-- Repair members added since the foundation ran. The presence of any previous
-- assignment for the account and environment prevents restoring revoked access.
INSERT INTO navme_rbac.project_memberships
  (account_id, project_environment_id, role_code, legacy_member_id, created_by, created_at)
SELECT DISTINCT ON (member.account_id, environment.id)
  member.account_id, environment.id,
  CASE member.role WHEN 'project_admin' THEN 'admin' ELSE 'legacy_sub_admin' END,
  member.id, member.created_by, member.created_at
FROM public.navme_project_members member
JOIN public.navme_accounts account ON account.id = member.account_id AND account.is_active
JOIN navme_rbac.project_environments environment ON lower(btrim(environment.poi_type)) = lower(btrim(member.poi_type))
WHERE member.is_active AND member.role IN ('project_admin', 'sub_admin')
  AND NOT EXISTS (
    SELECT 1 FROM navme_rbac.project_memberships assignment
    WHERE assignment.account_id = member.account_id AND assignment.project_environment_id = environment.id
  )
  AND (SELECT count(*) FROM navme_rbac.project_environments matching
       WHERE lower(btrim(matching.poi_type)) = lower(btrim(member.poi_type))) = 1
ORDER BY member.account_id, environment.id, member.created_at DESC, member.id;

CREATE FUNCTION navme_rbac.sync_project_team_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_environment uuid;
  v_role text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    IF TG_OP = 'UPDATE' AND NEW.is_active IS NOT DISTINCT FROM OLD.is_active THEN
      RETURN NEW;
    END IF;
    UPDATE navme_rbac.project_memberships
    SET is_active = false
    WHERE legacy_member_id = OLD.id AND is_active;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  END IF;

  v_role := CASE NEW.role WHEN 'project_admin' THEN 'admin' WHEN 'sub_admin' THEN 'legacy_sub_admin' END;
  IF NOT NEW.is_active OR v_role IS NULL THEN RETURN NEW; END IF;

  SELECT environment.id INTO v_environment
  FROM navme_rbac.project_environments environment
  WHERE lower(btrim(environment.poi_type)) = lower(btrim(NEW.poi_type))
    AND NOT EXISTS (
      SELECT 1 FROM navme_rbac.project_environments other
      WHERE other.id <> environment.id
        AND lower(btrim(other.poi_type)) = lower(btrim(NEW.poi_type))
    );
  IF v_environment IS NULL THEN RETURN NEW; END IF;

  -- A manually assigned role takes precedence. A legacy reactivation reuses
  -- the linked row and never creates a duplicate active assignment.
  UPDATE navme_rbac.project_memberships assignment
  SET is_active = true
  WHERE assignment.legacy_member_id = NEW.id AND NOT EXISTS (
    SELECT 1 FROM navme_rbac.project_memberships existing
    WHERE existing.account_id = NEW.account_id AND existing.project_environment_id = v_environment
      AND existing.is_active
  );
  IF NOT FOUND THEN
    INSERT INTO navme_rbac.project_memberships
      (account_id, project_environment_id, role_code, legacy_member_id, created_by, created_at)
    VALUES (NEW.account_id, v_environment, v_role, NEW.id, NEW.created_by, NEW.created_at)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION navme_rbac.sync_project_team_access() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sync_project_team_access
AFTER INSERT OR UPDATE OF is_active OR DELETE ON public.navme_project_members
FOR EACH ROW EXECUTE FUNCTION navme_rbac.sync_project_team_access();

COMMIT;
