import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignSourceLanguage } from '../src/services/translation-merge.js';

const LANGS = ['en', 'es', 'fr', 'hi'];

test('renaming "New POI" replaces the stale English name and clears old translations', () => {
  const next = alignSourceLanguage({
    current: { en: 'New POI', es: 'Nuevo POI', fr: 'Nouveau POI', hi: 'नया POI' },
    text: 'Starbucks',
    langCodes: LANGS,
  });
  assert.deepEqual(next, { en: 'Starbucks', es: '', fr: '', hi: '' });
});

test('already-translated save (English matches) changes nothing', () => {
  const next = alignSourceLanguage({
    current: { en: 'Starbucks', es: 'Starbucks', fr: 'Starbucks' },
    text: 'Starbucks',
    langCodes: LANGS,
  });
  assert.equal(next, null);
});

test('legacy row without an English entry keeps its other translations', () => {
  const next = alignSourceLanguage({ current: { es: 'Biblioteca' }, text: 'Library', langCodes: LANGS });
  assert.deepEqual(next, { en: 'Library', es: 'Biblioteca', fr: '', hi: '' });
});

test('edited text is trimmed; whitespace-only differences are not a rename', () => {
  assert.equal(alignSourceLanguage({ current: { en: 'Gym' }, text: '  Gym  ', langCodes: LANGS }), null);
});

test('descriptions follow the same rule (cleared description)', () => {
  const next = alignSourceLanguage({ current: { en: 'Old text', es: 'Texto viejo' }, text: '', langCodes: LANGS });
  assert.deepEqual(next, { en: '', es: '', fr: '', hi: '' });
});
