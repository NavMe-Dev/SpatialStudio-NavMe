ALTER TABLE public.navme_media
  ADD COLUMN IF NOT EXISTS height double precision NOT NULL DEFAULT 1;

NOTIFY pgrst, 'reload schema';
