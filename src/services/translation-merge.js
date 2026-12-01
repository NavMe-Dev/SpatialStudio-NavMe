/**
 * Decide which translated language fields are safe to write back.
 *
 * Only languages that a provider actually translated are written. Failed
 * languages, empty results and results identical to the source text are left
 * untouched so they never overwrite an existing value or masquerade as done.
 */

/**
 * @param {{
 *   sourceText: string,
 *   existing: Record<string, string> | null | undefined,
 *   translated: Record<string, string>,
 *   failed: string[],
 *   missing: string[],
 *   columnPrefix: string,
 *   jsonField?: string | null,
 * }} input
 *   `missing` — language codes that needed a translation before this run.
 * @returns {{
 *   patch: Record<string, unknown> | null,
 *   filled: string[],
 *   failed: string[],
 *   unchanged: string[],
 * }}
 */
export function pickTranslationPatch({
  sourceText,
  existing,
  translated,
  failed,
  missing,
  columnPrefix,
  jsonField = null,
}) {
  const source = String(sourceText ?? '').trim();
  const failedSet = new Set(failed);
  const prior = existing && typeof existing === 'object' ? existing : {};
  /** @type {string[]} */
  const filled = [];
  /** @type {string[]} */
  const failedOut = [];
  /** @type {string[]} */
  const unchanged = [];
  /** @type {Record<string, unknown>} */
  const patch = {};

  for (const code of missing) {
    const value = String(translated?.[code] ?? '').trim();
    if (failedSet.has(code) || !value) {
      failedOut.push(code);
      continue;
    }
    if (value.localeCompare(source, undefined, { sensitivity: 'accent' }) === 0) {
      unchanged.push(code);
      continue;
    }
    patch[`${columnPrefix}_${code}`] = value;
    filled.push(code);
  }

  if (!filled.length) return { patch: null, filled, failed: failedOut, unchanged };

  if (jsonField) {
    /** @type {Record<string, string>} */
    const merged = {};
    for (const [code, v] of Object.entries(prior)) {
      if (String(v ?? '').trim()) merged[code] = String(v).trim();
    }
    for (const code of filled) merged[code] = /** @type {string} */ (patch[`${columnPrefix}_${code}`]);
    patch[jsonField] = merged;
  }
  return { patch, filled, failed: failedOut, unchanged };
}

/**
 * Keep the source-language (English) translation in step with edited text.
 *
 * The UI shows the translated value before the base column, so a stale
 * `en` translation (e.g. "New POI" after a rename) hides the edit. When the
 * stored English text is the PREVIOUS text, the other languages are translations
 * of that old text too, so they are cleared. Legacy rows with no English entry
 * keep their other translations.
 *
 * @param {{ current: Record<string, unknown> | null | undefined, text: unknown, langCodes: string[] }} input
 * @returns {Record<string, string> | null}  new language map, or null if nothing changes
 */
export function alignSourceLanguage({ current, text, langCodes }) {
  const value = String(text ?? '').trim();
  const map = current && typeof current === 'object' ? current : {};
  const sourceNow = String(map.en ?? '').trim();
  if (sourceNow === value) return null;
  /** @type {Record<string, string>} */
  const next = {};
  for (const code of langCodes) next[code] = sourceNow ? '' : String(map[code] ?? '').trim();
  next.en = value;
  return next;
}
