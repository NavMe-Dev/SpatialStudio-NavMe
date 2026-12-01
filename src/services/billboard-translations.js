/** Billboard text uses the same language columns + JSON maps as POIs. */
import { NAVME_LANGUAGES } from '../config/languages.js';

export const BILLBOARD_FIELDS = [
  'is_billboard', 'translate_billboard', 'billboard_title', 'billboard_description',
  'billboard_titles', 'billboard_descriptions', 'billboard_media_urls',
  ...NAVME_LANGUAGES.flatMap(({ code }) => [`billboard_title_${code}`, `billboard_description_${code}`]),
];

/** Store the source language only when automatic translation is disabled. */
export function sourceOnlyBillboardTranslationFields(title, description) {
  const sourceTitle = String(title ?? '').trim();
  const sourceDescription = String(description ?? '').trim();
  return {
    billboard_titles: { en: sourceTitle },
    billboard_descriptions: { en: sourceDescription },
    ...Object.fromEntries(
      NAVME_LANGUAGES.flatMap(({ code }) => [
        [`billboard_title_${code}`, code === 'en' ? sourceTitle : null],
        [`billboard_description_${code}`, code === 'en' ? sourceDescription : null],
      ]),
    ),
  };
}

/** Keep translation metadata when media rows pass through insert/normalization. */
export function pickBillboardFields(row) {
  return Object.fromEntries(BILLBOARD_FIELDS.filter(key => row[key] !== undefined).map(key => [key, row[key]]));
}

/** Only reuse translations when the source text is unchanged. */
export function existingBillboardTranslations(row, field, text) {
  return String(row?.[`billboard_${field}`] ?? '').trim() === text.trim()
    ? row?.[field === 'title' ? 'billboard_titles' : 'billboard_descriptions'] ?? null
    : null;
}

/** Missing translations fall back to the source PNG; never choose an old blob preview. */
export function billboardMediaUrl(row, language = 'en') {
  if (!row?.is_billboard) return '';
  return row.billboard_media_urls?.[language] || row.billboard_media_urls?.en || row.media_url || '';
}

/** Render only complete translations, avoiding mixed-language title/description cards. */
export function billboardTextForLanguage(fields, language) {
  const title = fields.billboard_titles?.[language];
  const description = fields.billboard_descriptions?.[language];
  if (fields.billboard_title && !title?.trim()) return null;
  if (fields.billboard_description && !description?.trim()) return null;
  return { title: title || '', description: description || '' };
}
