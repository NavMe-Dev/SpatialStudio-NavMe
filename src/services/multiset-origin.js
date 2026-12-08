/**
 * MultiSet REST API base URL.
 * - Local development and preview: `/api/multiset` is proxied by Vite to `https://api.multiset.ai`.
 * - Production: use Supabase `multiset-proxy` so the browser never calls api.multiset.ai directly.
 */
import { resolveSupabaseConfig } from '../config/supabase-defaults.js';

function trimEnv(value) {
  return typeof value === 'string' ? value.trim().replace(/\/$/, '') : '';
}

function isSupabaseProxyBase(base) {
  return base.includes('/functions/v1/multiset-proxy');
}

export function usesLocalMultisetProxy(env = import.meta.env, hostname = globalThis.location?.hostname) {
  return Boolean(env.DEV) || ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}

export function resolveMultisetOrigin(env = {}) {
  if (env.DEV) return '';

  const { url: supabase } = resolveSupabaseConfig(env);
  const proxy = trimEnv(env.VITE_MULTISET_PROXY_URL);
  if (proxy) return proxy;
  return `${supabase}/functions/v1/multiset-proxy`;
}

/**
 * @param {string} path API path starting with `/v1/...`
 * @param {Record<string, string>} [query] Extra query params (e.g. `{ key: '...' }` for /v1/file)
 * @returns {string} Full URL for fetch()
 */
export function multisetApiUrl(path, query) {
  const suffix = path.startsWith('/') ? path : `/${path}`;

  if (usesLocalMultisetProxy()) {
    let url = `/api/multiset${suffix}`;
    if (query && Object.keys(query).length > 0) {
      const params = new URLSearchParams(query);
      url += `?${params.toString()}`;
    }
    return url;
  }

  const base = resolveMultisetOrigin(import.meta.env);
  if (isSupabaseProxyBase(base)) {
    const u = new URL(base.split('?')[0]);
    u.searchParams.set('_path', suffix);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        u.searchParams.set(key, value);
      }
    }
    return u.toString();
  }

  const u = new URL(`${base}${suffix}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      u.searchParams.set(key, value);
    }
  }
  return u.toString();
}

/**
 * When using Supabase multiset-proxy, swap MultiSet auth for gateway anon key headers.
 * @param {string} url
 * @param {RequestInit} [init]
 * @returns {RequestInit}
 */
export function prepareMultisetFetch(url, init = {}, env = import.meta.env) {
  const base = url.split('?')[0];
  if (!isSupabaseProxyBase(base)) return init;

  const { key } = resolveSupabaseConfig(env);

  const headers = new Headers(init.headers);
  const multisetAuth = headers.get('Authorization');
  if (multisetAuth?.startsWith('Basic ') || multisetAuth?.startsWith('Bearer ')) {
    headers.set('X-Multiset-Authorization', multisetAuth);
    headers.delete('Authorization');
  }
  if (key) {
    headers.set('apikey', key);
    if (!key.startsWith('sb_publishable_')) headers.set('Authorization', `Bearer ${key}`);
  }
  return { ...init, headers };
}

/**
 * @param {string} url
 * @param {RequestInit} [init]
 * @returns {Promise<Response>}
 */
export function multisetFetch(url, init = {}) {
  return fetch(url, prepareMultisetFetch(url, init));
}
