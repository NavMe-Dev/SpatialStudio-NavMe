BEGIN;

-- The dashboard still reads the legacy tables until protected API callers migrate.
CREATE SCHEMA IF NOT EXISTS navme_rbac;
REVOKE ALL ON SCHEMA navme_rbac FROM PUBLIC, anon, authenticated;

CREATE TABLE navme_rbac.environments (
  code text PRIMARY KEY,
  label text NOT NULL UNIQUE
);

CREATE TABLE navme_rbac.roles (
  code text PRIMARY KEY,
  label text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('global', 'project')),
  UNIQUE (code, scope)
);

CREATE TABLE navme_rbac.permissions (
  code text PRIMARY KEY
);

CREATE TABLE navme_rbac.role_permissions (
  role_code text NOT NULL REFERENCES navme_rbac.roles(code) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES navme_rbac.permissions(code),
  PRIMARY KEY (role_code, permission_code)
);

-- Copy both ID types from the existing table rather than assuming bigint or UUID.
-- A logical project may have one deployment per environment. Each deployment is
-- backed by its own legacy project row and spatial-data scope.
CREATE TABLE navme_rbac.project_environments AS
SELECT l.id AS deployment_login_id, l.id AS project_login_id
FROM public.navme_logins l WITH NO DATA;

ALTER TABLE navme_rbac.project_environments
  ALTER COLUMN deployment_login_id SET NOT NULL,
  ALTER COLUMN project_login_id SET NOT NULL,
  ADD COLUMN id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ADD COLUMN environment_code text NOT NULL REFERENCES navme_rbac.environments(code),
  ADD COLUMN poi_type text NOT NULL CHECK (btrim(poi_type) <> ''),
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD UNIQUE (deployment_login_id),
  ADD UNIQUE (project_login_id, environment_code),
  ADD FOREIGN KEY (deployment_login_id) REFERENCES public.navme_logins(id) ON DELETE CASCADE,
  ADD FOREIGN KEY (project_login_id) REFERENCES public.navme_logins(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX project_environments_scope_idx
  ON navme_rbac.project_environments (lower(btrim(poi_type)));

CREATE TABLE navme_rbac.global_roles (
  account_id uuid NOT NULL REFERENCES public.navme_accounts(id) ON DELETE CASCADE,
  role_code text NOT NULL,
  role_scope text GENERATED ALWAYS AS ('global'::text) STORED,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, role_code),
  FOREIGN KEY (role_code, role_scope) REFERENCES navme_rbac.roles(code, scope)
);

CREATE TABLE navme_rbac.project_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.navme_accounts(id) ON DELETE CASCADE,
  project_environment_id uuid NOT NULL REFERENCES navme_rbac.project_environments(id) ON DELETE CASCADE,
  role_code text NOT NULL,
  role_scope text GENERATED ALWAYS AS ('project'::text) STORED,
  allow_production_write boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.navme_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (role_code, role_scope) REFERENCES navme_rbac.roles(code, scope)
);

CREATE UNIQUE INDEX project_memberships_active_assignment_idx
  ON navme_rbac.project_memberships (account_id, project_environment_id) WHERE is_active;
CREATE INDEX project_memberships_environment_idx
  ON navme_rbac.project_memberships (project_environment_id, account_id);

CREATE TABLE navme_rbac.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (btrim(email) <> ''),
  token_digest bytea NOT NULL UNIQUE,
  invited_by uuid REFERENCES public.navme_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  CHECK (expires_at > created_at),
  CHECK (accepted_at IS NULL OR revoked_at IS NULL)
);

CREATE TABLE navme_rbac.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_account_id uuid REFERENCES public.navme_accounts(id) ON DELETE SET NULL,
  project_environment_id uuid REFERENCES navme_rbac.project_environments(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (btrim(action) <> ''),
  target_id text NOT NULL,
  previous_values jsonb,
  current_values jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX audit_events_created_at_idx ON navme_rbac.audit_events (created_at DESC);
CREATE INDEX audit_events_project_idx ON navme_rbac.audit_events (project_environment_id, created_at DESC);

INSERT INTO navme_rbac.environments VALUES
  ('production', 'Production'), ('testing', 'Development'), ('poc', 'POC');

INSERT INTO navme_rbac.roles (code, label, scope) VALUES
  ('superadmin', 'Super Admin', 'global'),
  ('admin', 'Admin', 'project'),
  ('developer', 'Developer', 'project'),
  ('project_manager', 'Project Manager', 'project'),
  ('viewer', 'Viewer', 'project'),
  ('legacy_sub_admin', 'Sub Admin (legacy)', 'project');

INSERT INTO navme_rbac.permissions VALUES
  ('PROJECT_VIEW'), ('PROJECT_CREATE'), ('PROJECT_EDIT'), ('PROJECT_DELETE'),
  ('BUILDING_VIEW'), ('BUILDING_MANAGE'), ('FLOOR_VIEW'), ('FLOOR_MANAGE'),
  ('MAP_UPLOAD'), ('MAP_PROCESS'), ('USER_MANAGE'), ('ROLE_MANAGE'),
  ('PROJECT_ASSIGN'), ('ENVIRONMENT_MANAGE'), ('ANALYTICS_VIEW'), ('AUDIT_VIEW');

INSERT INTO navme_rbac.role_permissions
SELECT 'superadmin', code FROM navme_rbac.permissions;

INSERT INTO navme_rbac.role_permissions (role_code, permission_code)
SELECT roles.code, permissions.code
FROM navme_rbac.roles roles CROSS JOIN navme_rbac.permissions permissions
WHERE roles.scope = 'project'
  AND (permissions.code IN ('PROJECT_VIEW', 'BUILDING_VIEW', 'FLOOR_VIEW')
    OR (roles.code IN ('admin', 'developer') AND permissions.code IN ('PROJECT_EDIT', 'BUILDING_MANAGE', 'FLOOR_MANAGE', 'MAP_UPLOAD', 'MAP_PROCESS'))
    OR (roles.code IN ('admin', 'project_manager') AND permissions.code = 'ANALYTICS_VIEW'));

-- Skip ambiguous scopes. Assigning every match could expand a legacy user's access.
WITH projects AS (
  SELECT l.id, l.poi_type, l.environment,
         count(*) OVER (PARTITION BY lower(btrim(l.poi_type))) AS scope_count
  FROM public.navme_logins l
  WHERE lower(btrim(l.email)) <> 'superadmin@navme.space'
    AND nullif(btrim(l.poi_type), '') IS NOT NULL
)
INSERT INTO navme_rbac.project_environments (deployment_login_id, project_login_id, environment_code, poi_type)
SELECT id, id, CASE WHEN lower(btrim(environment)) IN ('production', 'testing', 'poc')
                   THEN lower(btrim(environment)) ELSE 'production' END, btrim(poi_type)
FROM projects WHERE scope_count = 1;

INSERT INTO navme_rbac.global_roles (account_id, role_code)
SELECT a.id, 'superadmin' FROM public.navme_accounts a WHERE a.is_superadmin AND a.is_active;

INSERT INTO navme_rbac.project_memberships (account_id, project_environment_id, role_code, is_active, created_by, created_at)
SELECT m.account_id, e.id, CASE m.role WHEN 'project_admin' THEN 'admin' ELSE 'legacy_sub_admin' END,
       m.is_active AND a.is_active, m.created_by, m.created_at
FROM public.navme_project_members m
JOIN public.navme_accounts a ON a.id = m.account_id
JOIN navme_rbac.project_environments e ON lower(e.poi_type) = lower(btrim(m.poi_type))
WHERE m.role IN ('project_admin', 'sub_admin');

-- Only future server-side operations with explicit authorization may expose these records.
ALTER TABLE navme_rbac.environments ENABLE ROW LEVEL SECURITY;
ALTER TABLE navme_rbac.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE navme_rbac.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE navme_rbac.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE navme_rbac.project_environments ENABLE ROW LEVEL SECURITY;
ALTER TABLE navme_rbac.global_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE navme_rbac.project_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE navme_rbac.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE navme_rbac.audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA navme_rbac FROM PUBLIC, anon, authenticated;

COMMIT;
