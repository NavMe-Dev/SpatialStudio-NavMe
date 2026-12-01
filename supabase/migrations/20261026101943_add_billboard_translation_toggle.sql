-- Match the POI translation checkbox: checked by default, persisted per billboard.
alter table public.navme_media
  add column if not exists translate_billboard boolean not null default true;

comment on column public.navme_media.translate_billboard is
  'When true, billboard title/description and PNG assets are generated for every supported language.';

notify pgrst, 'reload schema';
