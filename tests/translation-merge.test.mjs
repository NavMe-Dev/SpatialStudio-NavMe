import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTranslationPatch } from '../src/services/translation-merge.js';

const base = { columnPrefix: 'poi_name', jsonField: 'poi_names' };

test('successful translations are written', () => {
  const r = pickTranslationPatch({
    ...base,
    sourceText: 'Main Entrance',
    existing: { en: 'Main Entrance' },
    translated: { en: 'Main Entrance', es: 'Entrada principal', fr: 'Entrée principale' },
    failed: [],
    missing: ['es', 'fr'],
  });
  assert.deepEqual(r.filled, ['es', 'fr']);
  assert.equal(r.patch.poi_name_es, 'Entrada principal');
  assert.equal(r.patch.poi_names.fr, 'Entrée principale');
});

test('a provider failure does not overwrite the existing value', () => {
  const r = pickTranslationPatch({
    ...base,
    sourceText: 'Library',
    existing: { en: 'Library', es: 'Library' },
    translated: { es: '', fr: 'Bibliothèque' },
    failed: ['es'],
    missing: ['es', 'fr'],
  });
  assert.ok(!('poi_name_es' in r.patch), 'failed language must not be in the patch');
  assert.equal(r.patch.poi_names.es, 'Library', 'existing json value kept');
  assert.deepEqual(r.failed, ['es']);
});

test('an empty result is treated as a failure', () => {
  const r = pickTranslationPatch({
    ...base,
    sourceText: 'Library',
    existing: {},
    translated: { es: '   ' },
    failed: [],
    missing: ['es'],
  });
  assert.equal(r.patch, null);
  assert.deepEqual(r.failed, ['es']);
});

test('text returned unchanged from English is never saved as a translation', () => {
  for (const name of ['101 CHHS', '222B WW', 'Starbucks', "Wendy's"]) {
    const r = pickTranslationPatch({
      ...base,
      sourceText: name,
      existing: { en: name },
      translated: { es: name },
      failed: [],
      missing: ['es'],
    });
    assert.equal(r.patch, null, `${name} must not be written`);
    assert.deepEqual(r.unchanged, ['es']);
  }
});

test('all languages failing produces no database write', () => {
  const r = pickTranslationPatch({
    ...base,
    sourceText: 'Gym',
    existing: { en: 'Gym' },
    translated: {},
    failed: ['es', 'fr'],
    missing: ['es', 'fr'],
  });
  assert.equal(r.patch, null);
  assert.deepEqual(r.failed, ['es', 'fr']);
});

test('languages that were not missing are never touched', () => {
  const r = pickTranslationPatch({
    ...base,
    sourceText: 'Gym',
    existing: { en: 'Gym', es: 'Gimnasio (manual)' },
    translated: { es: 'Gimnasio', fr: 'Salle de sport' },
    failed: [],
    missing: ['fr'],
  });
  assert.ok(!('poi_name_es' in r.patch));
  assert.equal(r.patch.poi_names.es, 'Gimnasio (manual)');
  assert.equal(r.patch.poi_name_fr, 'Salle de sport');
});
