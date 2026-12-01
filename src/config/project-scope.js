/**
 * Which projects a viewer may pick in project switchers (e.g. /wayfinding).
 *
 * UI scoping only — the public anon key can still read every project's rows
 * directly, so this is not an authorization boundary; that needs server-side
 * (RLS / RPC) enforcement.
 */

/**
 * @template {{ poi_type: string }} P
 * @param {P[]} projects
 * @param {{ isSuperadmin: boolean, poiType: string | null | undefined }} viewer
 * @returns {P[]}
 */
export function scopeProjectsForViewer(projects, { isSuperadmin, poiType }) {
  const list = Array.isArray(projects) ? projects : [];
  if (isSuperadmin) return list;
  const own = String(poiType ?? '').trim().toLowerCase();
  if (!own) return [];
  return list.filter((p) => String(p?.poi_type ?? '').trim().toLowerCase() === own);
}
