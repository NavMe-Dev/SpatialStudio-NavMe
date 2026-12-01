/** NavMe Supabase + tenant config for standalone Vite build. */

/**
 * Vite only inlines env present during `npm run build`. Configure the Supabase
 * anon key as a build-time variable in the deployment environment.
 */
const FALLBACK_SUPABASE_URL = 'https://znfwcohrpkiccibqcfpn.supabase.co';

function envOr(name: keyof ImportMetaEnv, fallback: string): string {
  const raw = (import.meta.env[name] ?? '').toString().trim();
  return raw || fallback;
}

function poiTypeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const fromQuery = new URLSearchParams(window.location.search).get('poi_type');
  return String(fromQuery ?? '').trim();
}

// ─────────────────────────────────────────────────────────────────────────
//  👇 CHANGE THE POI TYPE HERE ONLY  👇
//  main.ts, Mini3dGtaEmbed, and the rest all read NAVME_CONFIG.tenant.
//  Optional override: VITE_NAVME_POI_TYPE in .env (build-time).
// ─────────────────────────────────────────────────────────────────────────
export const DEFAULT_POI_TYPE = 'room';

export const NAVME_CONFIG = {
  supabaseUrl: envOr('VITE_SUPABASE_URL', FALLBACK_SUPABASE_URL),
  supabaseAnonKey: envOr('VITE_SUPABASE_ANON_KEY', ''),
  /** Active POI / tenant — always derived from DEFAULT_POI_TYPE (or VITE_NAVME_POI_TYPE). */
  tenant: poiTypeFromUrl() || envOr('VITE_NAVME_POI_TYPE', DEFAULT_POI_TYPE),
  /**
   * "View in AR" button target.
   * Change here, or override at build time with VITE_VIEW_IN_AR_URL.
   */
  viewInArUrl: envOr('VITE_VIEW_IN_AR_URL', 'https://webxr.run/a8VDG8eLb0wEO'),
} as const;
