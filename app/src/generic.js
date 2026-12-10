'use strict';

const { cleanText } = require('./pdf-text');

function splitIntoCells(line, gapThreshold = null) {
  const items = line.items
    .filter((item) => cleanText(item.str))
    .slice()
    .sort((a, b) => a.x - b.x);

  if (!items.length) return [];

  const avgCharWidth = items.reduce((sum, i) => sum + (i.width / Math.max(1, i.str.length)), 0) / items.length;
  const adaptiveGap = gapThreshold ?? Math.max(6, avgCharWidth * 2.5);

  const cells = [];
  let current = null;
  let previousEnd = 0;

  for (const item of items) {
    const text = cleanText(item.str);
    if (!text) continue;

    const itemEnd = item.x + item.width;

    if (!current) {
      current = { x: item.x, end: itemEnd, parts: [text], size: item.height };
    } else {
      const gap = item.x - previousEnd;
      if (gap > adaptiveGap) {
        cells.push(current);
        current = { x: item.x, end: itemEnd, parts: [text], size: item.height };
      } else {
        const needsSpace = gap > 1.1 && !/^[,.;:!?%)\]]/.test(text) && !/[(\[]$/.test(current.parts.join(''));
        current.parts.push((needsSpace ? ' ' : '') + text);
        current.end = Math.max(current.end, itemEnd);
        current.size = Math.max(current.size, item.height);
      }
    }

    previousEnd = itemEnd;
  }

  if (current) cells.push(current);

  return cells.map((cell) => ({
    x: cell.x,
    end: cell.end,
    text: cell.parts.join('').replace(/\s+/g, ' ').trim(),
    size: cell.size
  }));
}

/**
 * Agrupa los inicios de celda en columnas estables para toda la pagina.
 * Usa clustering adaptativo basado en la densidad de columnas.
 */
function computeColumnClusters(allCells, pageWidth) {
  const starts = allCells
    .map((cell) => cell.x)
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);

  if (!starts.length) return { centers: [], clusters: [] };

  const minGap = pageWidth * 0.02;
  const maxGap = pageWidth * 0.15;

  const clusters = [];
  for (const start of starts) {
    const last = clusters[clusters.length - 1];
    if (!last) {
      clusters.push({ sum: start, count: 1, min: start, max: start });
    } else {
      const avg = last.sum / last.count;
      const gap = start - avg;
      if (gap > maxGap || (gap > minGap && last.count >= 3)) {
        clusters.push({ sum: start, count: 1, min: start, max: start });
      } else {
        last.sum += start;
        last.count += 1;
        last.max = start;
      }
    }
  }

  const centers = clusters.map((cluster) => cluster.sum / cluster.count);
  return { centers, clusters };
}

function nearestColumn(centers, x) {
  let bestIndex = 0;
  let bestDistance = Infinity;
  for (let index = 0; index < centers.length; index += 1) {
    const distance = Math.abs(centers[index] - x);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function looksLikeHeader(texts) {
  const joined = texts.join(' ').toLowerCase();
  const markers = ['date', 'fecha', 'amount', 'importe', 'description', 'descripción', 'concepto', 'fee', 'comisión', 'total', 'balance', 'saldo', 'cargo', 'abono', 'debit', 'credit', 'referencia', 'ref', 'concept'];
  const hits = markers.filter((marker) => joined.includes(marker)).length;
  return hits >= 2;
}

function buildGenericPage(page) {
  const allCells = [];
  const preparedLines = [];

  for (const line of page.lines) {
    const cells = splitIntoCells(line);
    if (!cells.length) continue;
    allCells.push(...cells);
    preparedLines.push({ y: line.y, cells, size: Math.max(...line.items.map(i => i.height), 9) });
  }

  if (!preparedLines.length) {
    return {
      number: page.number,
      rows: [],
      columns: [],
      headerRowIndex: -1,
      usedWidth: page.width,
    };
  }

  const { centers } = computeColumnClusters(allCells, page.width);
  const rows = [];
  let headerRowIndex = -1;

  for (const line of preparedLines) {
    const row = new Array(centers.length).fill('');
    const sizes = new Array(centers.length).fill(9);
    const textByColumn = new Map();

    for (const cell of line.cells) {
      const index = nearestColumn(centers, cell.x);
      const previous = textByColumn.get(index) || '';
      textByColumn.set(index, previous ? `${previous} ${cell.text}` : cell.text);
      sizes[index] = Math.max(sizes[index], cell.size || 9);
    }

    for (const [index, text] of textByColumn) {
      row[index] = text;
    }

    rows.push({ cells: row, sizes, y: line.y });
  }

  for (let index = 0; index < rows.length; index += 1) {
    const nonEmpty = rows[index].cells.filter(Boolean);
    if (nonEmpty.length >= 2 && looksLikeHeader(nonEmpty)) {
      headerRowIndex = index;
      break;
    }
  }

  const usedIndices = centers.map((_, index) => index).filter((index) =>
    rows.some((row) => cleanText(row.cells[index]))
  );
  const usedCenters = usedIndices.map((index) => centers[index]);
  const usedRows = rows.map((row) => ({
    cells: usedIndices.map((index) => row.cells[index]),
    sizes: usedIndices.map((index) => row.sizes[index]),
    y: row.y
  }));

  const rowsWithMultipleCells = rows.filter((row) => row.cells.filter(Boolean).length > 1).length;
  const isDocument = rows.length > 0 && rowsWithMultipleCells / rows.length < 0.4;

  let finalRows, finalColumns;
  if (isDocument) {
    finalRows = rows.map((row) => ({
      cells: [row.cells.filter(Boolean).join(' ').trim()],
      sizes: [Math.max(...row.sizes.filter(s => s > 0), 9)],
      y: row.y
    })).filter((row) => row.cells[0]);
    finalColumns = [{ min: 0, max: page.width }];
  } else {
    finalRows = usedRows;
    finalColumns = usedIndices.map((index, position) => {
      const values = preparedLines
        .flatMap((line) => line.cells)
        .filter((cell) => nearestColumn(centers, cell.x) === index);
      const min = values.length ? Math.min(...values.map((cell) => cell.x)) : usedCenters[position];
      const max = values.length ? Math.max(...values.map((cell) => cell.end)) : min + 80;
      return { min, max };
    });
  }

  return {
    number: page.number,
    rows: finalRows,
    columns: finalColumns,
    headerRowIndex: isDocument ? -1 : headerRowIndex,
    usedWidth: page.width,
    isDocument
  };
}

function parseGeneric(pages) {
  return {
    kind: 'generic',
    pages: pages.map(buildGenericPage).filter((page) => page.rows.length > 0),
  };
}

module.exports = {
  parseGeneric,
  buildGenericPage,
  splitIntoCells,
  computeColumnClusters,
  looksLikeHeader
};