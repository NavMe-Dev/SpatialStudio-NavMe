import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveMultisetOrigin } from '../src/services/multiset-origin.js';

test('production uses the configured Supabase proxy before a direct MultiSet origin', () => {
  assert.equal(
    resolveMultisetOrigin({
      VITE_MULTISET_PROXY_URL: 'https://peppovvnequoeocnfpuw.supabase.co/functions/v1/multiset-proxy',
      VITE_MULTISET_API_ORIGIN: 'https://api.multiset.ai',
    }),
    'https://peppovvnequoeocnfpuw.supabase.co/functions/v1/multiset-proxy',
  );
});
