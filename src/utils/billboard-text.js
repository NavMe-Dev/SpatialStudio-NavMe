/** Wrap canvas text at word boundaries, splitting oversized words by grapheme. */
export function wrapBillboardLines(ctx, text, maxWidth, language) {
  const raw = String(text ?? '').replace(/\r\n?/g, '\n').trim() || ' ';
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(language || undefined, { granularity: 'grapheme' })
    : null;
  const lines = [];
  for (const paragraph of raw.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      const graphemes = segmenter
        ? Array.from(segmenter.segment(word), part => part.segment)
        : Array.from(word);
      for (const grapheme of graphemes) {
        if (line && ctx.measureText(line + grapheme).width > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += grapheme;
      }
    }
    lines.push(line);
  }
  return lines;
}
