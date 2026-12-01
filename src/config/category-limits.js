/** Longest category name accepted in the dashboard (labels must fit pins and lists). */
export const CATEGORY_NAME_MAX = 60;

/**
 * Trimmed, length-limited category name, or '' if not usable.
 * @param {unknown} value
 */
export function cleanCategoryName(value) {
  return String(value ?? '').trim().slice(0, CATEGORY_NAME_MAX);
}
