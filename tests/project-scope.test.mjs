import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scopeProjectsForViewer } from '../src/config/project-scope.js';

const ALL = ['Blowing Rock', 'Clubhouse', 'GCU', 'MDLOFFICE', 'UNCC', 'VITM'].map((poi_type) => ({
  poi_type,
  media_url: `https://my.matterport.com/show/?m=${poi_type}`,
}));

test('project user sees only their own project', () => {
  const out = scopeProjectsForViewer(ALL, { isSuperadmin: false, poiType: 'UNCC' });
  assert.deepEqual(out.map((p) => p.poi_type), ['UNCC']);
});

test('poi_type match is case- and whitespace-insensitive', () => {
  const out = scopeProjectsForViewer(ALL, { isSuperadmin: false, poiType: '  uncc ' });
  assert.deepEqual(out.map((p) => p.poi_type), ['UNCC']);
});

test('another organization project is never offered to a project user', () => {
  const out = scopeProjectsForViewer(ALL, { isSuperadmin: false, poiType: 'UNCC' });
  for (const other of ['Blowing Rock', 'Clubhouse', 'GCU', 'MDLOFFICE', 'VITM']) {
    assert.ok(!out.some((p) => p.poi_type === other), `${other} leaked`);
  }
});

test('no signed-in project means no projects (fail closed)', () => {
  assert.deepEqual(scopeProjectsForViewer(ALL, { isSuperadmin: false, poiType: '' }), []);
  assert.deepEqual(scopeProjectsForViewer(ALL, { isSuperadmin: false, poiType: null }), []);
});

test('superadmin keeps cross-organization access', () => {
  const out = scopeProjectsForViewer(ALL, { isSuperadmin: true, poiType: 'UNCC' });
  assert.equal(out.length, ALL.length);
});

test('project without a Matterport space yields an empty list', () => {
  assert.deepEqual(scopeProjectsForViewer(ALL, { isSuperadmin: false, poiType: 'Room' }), []);
});
