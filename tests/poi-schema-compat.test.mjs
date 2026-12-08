import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mutatePoiWithSchemaFallback } from '../src/services/poi-schema-compat.js';

function missingColumn(field, table = 'navme_pois') {
  return new Error('Database 400', {
    cause: { code: 'PGRST204', message: `Could not find the '${field}' column of '${table}' in the schema cache` },
  });
}

test('POI creation and editing keep core fields when translation columns are missing', async () => {
  const body = {
    poi_name: 'Reception', poi_type: 'Testing', poi_name_en: 'Reception',
    poi_names: { en: 'Reception' }, translate_name: true,
    floor_id: 'floor-1', pos_x: 2, expected_pos_x: 4, expected_normal_x: 0,
  };
  for (const method of ['POST', 'PATCH']) {
    let successfulWrites = 0;
    const mutate = async (_method, _path, payload) => {
      for (const column of ['poi_name_en', 'poi_names', 'translate_name']) {
        if (Object.hasOwn(payload, column)) throw missingColumn(column);
      }
      successfulWrites++;
      return [{ id: 'saved-poi', ...payload }];
    };
    const [saved] = await mutatePoiWithSchemaFallback(mutate, method, 'navme_pois', body);
    assert.equal(successfulWrites, 1);
    assert.equal(saved.poi_name, 'Reception');
    assert.equal(saved.poi_type, 'Testing');
    assert.equal(saved.floor_id, 'floor-1');
    assert.equal(saved.pos_x, 2);
    assert.equal(saved.expected_pos_x, 4);
    assert.equal(saved.expected_normal_x, 0);
    assert.equal(body.translate_name, true);
  }
});

test('POI translation keeps the JSON map when only a per-language column is missing', async () => {
  const translations = { en: 'Reception', fr: 'Accueil' };
  const mutate = async (_method, _path, payload) => {
    if (Object.hasOwn(payload, 'poi_name_fr')) throw missingColumn('poi_name_fr');
    return payload;
  };
  assert.deepEqual(await mutatePoiWithSchemaFallback(mutate, 'PATCH', 'navme_pois', {
    poi_name_fr: 'Accueil', poi_names: translations,
  }), { poi_names: translations });
});

test('POI fallback rejects missing required fields, empty translation writes, and authorization errors', async () => {
  for (const error of [
    missingColumn('poi_type'), missingColumn('poi_name_en', 'navme_media'),
    new Error('Unauthorized', { cause: { code: '42501' } }),
  ]) {
    let calls = 0;
    await assert.rejects(mutatePoiWithSchemaFallback(async () => {
      calls++;
      throw error;
    }, 'POST', 'navme_pois', { poi_name_en: 'Reception', poi_type: 'Testing' }), error);
    assert.equal(calls, 1);
  }
  const error = missingColumn('poi_names');
  await assert.rejects(mutatePoiWithSchemaFallback(async () => { throw error; },
    'PATCH', 'navme_pois', { poi_names: { en: 'Reception' } }), error);
});
