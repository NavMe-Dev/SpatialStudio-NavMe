import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  clearLocalDemoSession,
  getLocalDemoSession,
  matchDemoCredentials,
  setLocalDemoSession,
} from '../src/config/demo-logins.js';

test('local demo credentials match case-insensitive email and exact password', () => {
  assert.deepEqual(
    matchDemoCredentials(' DEMO.SUPERADMIN@NAVME.LOCAL ', 'DemoSuper123!'),
    {
      role: 'superadmin',
      email: 'demo.superadmin@navme.local',
      displayName: 'Demo Super Admin',
    },
  );
  assert.deepEqual(
    matchDemoCredentials('demo.subadmin@navme.local', 'DemoSub123!'),
    {
      role: 'developer',
      email: 'demo.subadmin@navme.local',
      displayName: 'Demo Project User',
    },
  );
  assert.equal(matchDemoCredentials('demo.superadmin@navme.local', 'wrong'), null);
});

test('local demo session persists identity only and rejects mismatched roles', () => {
  const previousStorage = globalThis.sessionStorage;
  const values = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  try {
    const account = matchDemoCredentials('demo.subadmin@navme.local', 'DemoSub123!');
    setLocalDemoSession(account);
    const stored = [...values.values()][0];
    assert.equal(stored.includes('DemoSub123!'), false);
    assert.equal(getLocalDemoSession().role, 'developer');

    values.set([...values.keys()][0], JSON.stringify({ ...account, role: 'superadmin' }));
    assert.equal(getLocalDemoSession(), null);
    clearLocalDemoSession();
    assert.equal(getLocalDemoSession(), null);
  } finally {
    if (previousStorage === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previousStorage;
  }
});

test('offline role-based demo contains five assigned projects and a scheduled work week', async () => {
  const source = await readFile(
    new URL('../src/ui/local-demo-workspace.js', import.meta.url),
    'utf8',
  );

  assert.match(source, /Visitor Center/);
  assert.match(source, /Campus Wayfinding/);
  assert.match(source, /Innovation Lab/);
  assert.match(source, /North Pavilion/);
  assert.match(source, /East Atrium/);
  assert.match(source, /37\.5/);
  assert.match(source, /Platform Overview/);
  assert.match(source, /My Workspace/);
  assert.match(source, /NAV_BY_ROLE/);
  assert.doesNotMatch(source, /services\/supabase/, 'offline demo must not call Supabase services');
});
