BEGIN;

ALTER TABLE public.navme_pois
  ADD COLUMN IF NOT EXISTS poi_name_en text,
  ADD COLUMN IF NOT EXISTS poi_names jsonb,
  ADD COLUMN IF NOT EXISTS translate_name boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS descriptions jsonb;

NOTIFY pgrst, 'reload schema';
COMMIT;
