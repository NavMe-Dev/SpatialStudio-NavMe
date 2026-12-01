import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCategoryName, CATEGORY_NAME_MAX } from '../src/config/category-limits.js';

test('empty and whitespace-only category names are rejected', () => {
  assert.equal(cleanCategoryName(''), '');
  assert.equal(cleanCategoryName('   \t  '), '');
  assert.equal(cleanCategoryName(null), '');
});

test('category names are trimmed and capped', () => {
  assert.equal(cleanCategoryName('  Dining  '), 'Dining');
  assert.equal(cleanCategoryName('x'.repeat(208)).length, CATEGORY_NAME_MAX);
});
