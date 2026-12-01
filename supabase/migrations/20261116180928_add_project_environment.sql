-- Treat unclassified existing projects as live until an admin reviews them.
ALTER TABLE public.navme_logins
  ADD COLUMN environment text NOT NULL DEFAULT 'production'
  CHECK (environment IN ('poc', 'testing', 'production'));

-- New projects start as proofs of concept.
ALTER TABLE public.navme_logins ALTER COLUMN environment SET DEFAULT 'poc';

COMMENT ON COLUMN public.navme_logins.environment IS
  'Project environment: poc, testing, or production. Production requires an admin acknowledgement on opening.';
