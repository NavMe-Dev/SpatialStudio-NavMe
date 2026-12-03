export const DEFAULT_SUPABASE_URL = 'https://peppovvnequoeocnfpuw.supabase.co';
export const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_WtSA-Ty0v_W9r0o6DSzQ8A_Z5sAliWS';

export function resolveSupabaseConfig(env = {}) {
  const url = env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '') || DEFAULT_SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY?.trim();
  return {
    url,
    key: key || (url === DEFAULT_SUPABASE_URL ? DEFAULT_SUPABASE_PUBLISHABLE_KEY : ''),
  };
}
