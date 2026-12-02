ALTER TABLE IF EXISTS public.treasure_items
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

NOTIFY pgrst, 'reload schema';
