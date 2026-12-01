import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAVME_LANGUAGES } from '../src/config/languages.js';
import { pickBillboardFields, existingBillboardTranslations, billboardMediaUrl, billboardTextForLanguage, sourceOnlyBillboardTranslationFields } from '../src/services/billboard-translations.js';

test('media persistence retains all POI-style billboard columns and maps', () => {
  const row = {id: 'id', is_billboard: true, translate_billboard: true, billboard_title: 'Welcome', billboard_description: 'Explore',
    billboard_titles: {en: 'Welcome'}, billboard_descriptions: {en: 'Explore'}, billboard_media_urls: {en: 'source.png'}};
  for (const {code} of NAVME_LANGUAGES) {
    row[`billboard_title_${code}`] = `title ${code}`;
    row[`billboard_description_${code}`] = `description ${code}`;
  }
  const actual = pickBillboardFields(row);
  assert.equal(actual.id, undefined);
  assert.equal(Object.keys(actual).length, 7 + NAVME_LANGUAGES.length * 2);
  for(const [key,value] of Object.entries(row)) if(key !== 'id') assert.deepEqual(actual[key], value);
  assert.deepEqual(pickBillboardFields({id:'ordinary-image'}), {});
});

test('unchecked translation stores English and clears every translated language', () => {
  const fields = sourceOnlyBillboardTranslationFields(' Welcome ', ' Explore ');
  assert.deepEqual(fields.billboard_titles, { en: 'Welcome' });
  assert.deepEqual(fields.billboard_descriptions, { en: 'Explore' });
  assert.equal(fields.billboard_title_en, 'Welcome');
  assert.equal(fields.billboard_description_en, 'Explore');
  for (const { code } of NAVME_LANGUAGES.filter(({ code }) => code !== 'en')) {
    assert.equal(fields[`billboard_title_${code}`], null);
    assert.equal(fields[`billboard_description_${code}`], null);
  }
});

test('source edits invalidate old translations; unchanged sources can retry missing languages', () => {
  const row = {billboard_title:'Welcome',billboard_titles:{en:'Welcome',fr:'Bienvenue'},
    billboard_description:'Explore',billboard_descriptions:{en:'Explore',fr:'Explorez'}};
  assert.deepEqual(existingBillboardTranslations(row,'title','Welcome'), row.billboard_titles);
  assert.equal(existingBillboardTranslations(row,'title','New title'), null);
  assert.equal(existingBillboardTranslations(row,'description','New description'), null);
});

test('localized images override previews and fall back to English when missing', () => {
  const row={is_billboard:true,media_url:'base.png',_previewUrl:'blob:english',billboard_media_urls:{en:'english.png',ta:'tamil.png'}};
  assert.equal(billboardMediaUrl(row,'ta'),'tamil.png');
  assert.equal(billboardMediaUrl(row,'ar'),'english.png');
  assert.equal(billboardMediaUrl({...row,billboard_media_urls:{}},'fr'),'base.png');
  assert.equal(billboardMediaUrl({...row,is_billboard:false},'ta'),'');
});

test('incomplete translations never generate a mixed-language card', () => {
  const fields={billboard_title:'Welcome',billboard_description:'Explore',billboard_titles:{fr:'Bienvenue'},billboard_descriptions:{}};
  assert.equal(billboardTextForLanguage(fields,'fr'),null);
  fields.billboard_descriptions.fr='Explorez';
  assert.deepEqual(billboardTextForLanguage(fields,'fr'),{title:'Bienvenue',description:'Explorez'});
  fields.billboard_description=''; fields.billboard_descriptions={};
  assert.deepEqual(billboardTextForLanguage(fields,'fr'),{title:'Bienvenue',description:''});
});
