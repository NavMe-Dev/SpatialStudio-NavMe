import test from 'node:test';
import assert from 'node:assert/strict';
import { wrapBillboardLines } from '../src/utils/billboard-text.js';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const ctx = { measureText: text => ({ width: Array.from(segmenter.segment(text)).length }) };

test('Chinese descriptions and long titles fit within the content width', () => {
  for (const text of ['用于计算机实验室，支持编程、软件开发、多媒体设计和其他实验', 'VeryLongTitleWithoutAnySpaces']) {
    const lines = wrapBillboardLines(ctx, text, 8, 'zh');
    assert.ok(lines.length > 1);
    assert.ok(lines.every(line => ctx.measureText(line).width <= 8));
    assert.equal(lines.join(''), text);
  }
});

test('preserves word boundaries and explicit blank lines', () => {
  assert.deepEqual(wrapBillboardLines(ctx, 'hello world\n\nnext', 8), ['hello', 'world', '', 'next']);
});

test('keeps combining marks and emoji sequences together', () => {
  const text = 'हि'.repeat(5) + '👩‍💻'.repeat(3);
  const lines = wrapBillboardLines(ctx, text, 3, 'hi');
  assert.equal(lines.join(''), text);
  assert.deepEqual(lines, ['हिहिहि', 'हिहि👩‍💻', '👩‍💻👩‍💻']);
});


test('Japanese mixed with Latin text wraps at measured pixel widths', () => {
  const measure = { measureText: text => ({ width: Array.from(segmenter.segment(text)).reduce(
    (sum, part) => sum + (/^[\x00-\x7f]+$/.test(part.segment) ? 8 : 17), 0,
  ) }) };
  const text = 'Apple Mac\nシステムを購入教育用のコンピュータラボで、プログラミング、ソフトウェア開発、マルチメディアデザイン、その他の実践的な学習活動をサポートします';
  const lines = wrapBillboardLines(measure, text, 356, 'ja');
  assert.equal(lines[0], 'Apple Mac');
  assert.ok(lines.length > 3);
  assert.ok(lines.every(line => measure.measureText(line).width <= 356));
  assert.equal(lines.slice(1).join(''), text.split('\n')[1]);
});
