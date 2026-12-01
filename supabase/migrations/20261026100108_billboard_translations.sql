-- Preserve editable billboard text and POI-style translations alongside PNG assets.
-- Existing image rows remain unchanged; their original text cannot be recovered from PNGs.
alter table public.navme_media
  add column if not exists is_billboard boolean not null default false,
  add column if not exists billboard_title text,
  add column if not exists billboard_description text,
  add column if not exists billboard_titles jsonb not null default '{}'::jsonb,
  add column if not exists billboard_descriptions jsonb not null default '{}'::jsonb,
  add column if not exists billboard_media_urls jsonb not null default '{}'::jsonb,
  add column if not exists billboard_title_en text,
  add column if not exists billboard_description_en text,
  add column if not exists billboard_title_es text,
  add column if not exists billboard_description_es text,
  add column if not exists billboard_title_fr text,
  add column if not exists billboard_description_fr text,
  add column if not exists billboard_title_ar text,
  add column if not exists billboard_description_ar text,
  add column if not exists billboard_title_zh text,
  add column if not exists billboard_description_zh text,
  add column if not exists billboard_title_ja text,
  add column if not exists billboard_description_ja text,
  add column if not exists billboard_title_hi text,
  add column if not exists billboard_description_hi text,
  add column if not exists billboard_title_kn text,
  add column if not exists billboard_description_kn text,
  add column if not exists billboard_title_pt text,
  add column if not exists billboard_description_pt text,
  add column if not exists billboard_title_ta text,
  add column if not exists billboard_description_ta text,
  add column if not exists billboard_title_te text,
  add column if not exists billboard_description_te text,
  add column if not exists billboard_title_ml text,
  add column if not exists billboard_description_ml text,
  add column if not exists billboard_title_bn text,
  add column if not exists billboard_description_bn text;

comment on column public.navme_media.billboard_media_urls is
  'Language code to public PNG URL. media_url remains the source-language fallback.';

notify pgrst, 'reload schema';
