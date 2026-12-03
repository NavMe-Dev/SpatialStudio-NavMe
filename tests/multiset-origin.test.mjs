import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareMultisetFetch, resolveMultisetOrigin } from '../src/services/multiset-origin.js';
import { resolveSupabaseConfig } from '../src/config/supabase-defaults.js';

test('production uses the configured proxy instead of the direct MultiSet origin', () => {
  assert.equal(
    resolveMultisetOrigin({
      VITE_MULTISET_PROXY_URL: 'https://peppovvnequoeocnfpuw.supabase.co/functions/v1/multiset-proxy',
      VITE_SUPABASE_URL: 'https://another-project.supabase.co',
      VITE_MULTISET_API_ORIGIN: 'https://api.multiset.ai',
    }),
    'https://peppovvnequoeocnfpuw.supabase.co/functions/v1/multiset-proxy',
  );
});

test('production uses the configured Supabase proxy when its explicit URL is absent', () => {
  assert.equal(
    resolveMultisetOrigin({
      VITE_SUPABASE_URL: 'https://peppovvnequoeocnfpuw.supabase.co',
      VITE_MULTISET_API_ORIGIN: 'https://api.multiset.ai',
    }),
    'https://peppovvnequoeocnfpuw.supabase.co/functions/v1/multiset-proxy',
  );
});

test('production falls back to the app Supabase proxy when Render omits proxy env vars', () => {
  assert.equal(
    resolveMultisetOrigin({ VITE_MULTISET_API_ORIGIN: 'https://api.multiset.ai' }),
    'https://peppovvnequoeocnfpuw.supabase.co/functions/v1/multiset-proxy',
  );
});

test('the default proxy uses the same publishable key as the Data API', () => {
  const env = {};
  const { headers } = prepareMultisetFetch(resolveMultisetOrigin(env), {
    headers: { Authorization: 'Basic test' },
  }, env);

  assert.equal(headers.get('apikey'), resolveSupabaseConfig(env).key);
  assert.equal(headers.get('X-Multiset-Authorization'), 'Basic test');
  assert.equal(headers.get('Authorization'), null);
});

test('a custom Supabase project cannot inherit the default project key', () => {
  const env = { VITE_SUPABASE_URL: 'https://other.supabase.co/' };
  assert.deepEqual(resolveSupabaseConfig(env), { url: 'https://other.supabase.co', key: '' });
});
