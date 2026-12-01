import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revalidateSavedLogin, AuthRejectedError } from '../src/config/session-restore.js';

const SAVED = { email: 'admin@uncc.example', password: 'secret' };
const LOGIN = { role: 'project_admin', poiType: 'UNCC', mapCode: 'MAP-1', isSuperadmin: false };

test('valid saved login restores the session', async () => {
  const r = await revalidateSavedLogin(SAVED, async () => LOGIN);
  assert.equal(r.status, 'ok');
  assert.equal(r.login.poiType, 'UNCC');
});

test('rejected credentials are reported as invalid (session gets cleared)', async () => {
  const r = await revalidateSavedLogin(SAVED, async () => null);
  assert.equal(r.status, 'invalid');
});

test('network failure is transient, not a sign-out', async () => {
  const r = await revalidateSavedLogin(SAVED, async () => {
    throw new TypeError('Failed to fetch');
  });
  assert.equal(r.status, 'error');
});

test('server 5xx is transient, not a sign-out', async () => {
  const r = await revalidateSavedLogin(SAVED, async () => {
    throw new Error('Database 503: upstream unavailable');
  });
  assert.equal(r.status, 'error');
});

test('superadmin credentials are not restored as a project session', async () => {
  const r = await revalidateSavedLogin(SAVED, async () => ({ ...LOGIN, role: 'superadmin', isSuperadmin: true }));
  assert.equal(r.status, 'superadmin');
});

test('login without a project scope is invalid', async () => {
  const r = await revalidateSavedLogin(SAVED, async () => ({ ...LOGIN, mapCode: null }));
  assert.equal(r.status, 'invalid');
});

test('missing saved credentials never call the server', async () => {
  let called = false;
  const r = await revalidateSavedLogin(null, async () => {
    called = true;
    return LOGIN;
  });
  assert.equal(r.status, 'invalid');
  assert.equal(called, false);
});

test('AuthRejectedError is distinguishable from transient errors', () => {
  assert.ok(new AuthRejectedError('nope') instanceof AuthRejectedError);
  assert.ok(!(new Error('Failed to fetch') instanceof AuthRejectedError));
});
