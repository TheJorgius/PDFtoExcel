'use strict';

const { cleanText } = require('./pdf-text');

function buildLiteralLines(page) {
  const lines = [];

  for (const line of page.lines) {
    if (!line.text) continue;

    const items = line.items
      .filter(item => cleanText(item.str))
      .sort((a, b) => a.x - b.x);

    if (!items.length) continue;

    const minX = items[0].x;
    const maxX = items[items.length - 1].x + items[items.length - 1].width;
    const centerX = (minX + maxX) / 2;

    lines.push({
      page: page.number,
      y: line.y,
      x: minX,
      centerX,
      width: maxX - minX,
      size: Math.max(...items.map(i => i.height), 9),
      text: line.text,
      items: items.map(item => ({
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        text: cleanText(item.str),
        size: item.height
      }))
    });
  }

  lines.sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    return b.y - a.y;
  });

  return lines;
}

function computeRowHeights(lines) {
  return lines.map((line, index) => {
    const size = line.size || 9;
    const base = Math.max(12, Math.round(size * 1.3));
    const next = lines[index + 1];

    if (!next || next.page !== line.page) return base;

    const gap = line.y - next.y;
    if (!Number.isFinite(gap) || gap <= 0) return base;

    return Math.max(base, Math.min(200, Math.round(gap * 0.85)));
  });
}

function detectPageMargins(lines) {
  const xs = lines.flatMap(l => l.items.map(i => i.x));
  const xe = lines.flatMap(l => l.items.map(i => i.x + i.width));
  return {
    left: Math.min(...xs),
    right: Math.max(...xe),
    width: Math.max(...xe) - Math.min(...xs)
  };
}

function parseLiteral(pages) {
  const allLines = [];
  const pageMargins = [];

  for (const page of pages) {
    const lines = buildLiteralLines(page);
    allLines.push(...lines);
    pageMargins.push(detectPageMargins(lines));
  }

  return {
    kind: 'literal',
    pages: pages.map((page, idx) => ({
      number: page.number,
      width: page.width,
      height: page.height,
      lines: allLines.filter(l => l.page === page.number),
      margins: pageMargins[idx]
    })),
    totalLines: allLines.length
  };
}

module.exports = {
  parseLiteral,
  buildLiteralLines,
  computeRowHeights,
  detectPageMargins
};