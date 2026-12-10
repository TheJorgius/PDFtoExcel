'use strict';

const ExcelJS = require('exceljs');

const FONT = 'Tahoma';
const TEXT_DARK = 'FF0D0E0C';
const TEXT_SOFT = 'FF454645';

// Ancho (en caracteres) del bloque de titular/membresía dentro de la columna A.
// Sirve para colocar "Membership" y "P108438526" a media página, como en el PDF.
const HEADER_MID_COLUMN = 50;

/**
 * Formato de numero que imita al PDF: importe + codigo de moneda.
 * Se conservan los decimales que muestra el documento (17.30 -> 2, 13,750 -> 0).
 */
function moneyNumberFormat(money) {
  const currency = String(money.currency || '').toUpperCase();
  const suffix = currency ? ` [$${currency}]` : '';
  const raw = String(money.raw || '');
  const decimals = /[.,](\d{1,2})\s*[A-Z]{3}?$/.test(raw);

  if (!money.value) return `0${suffix}`;
  return `${decimals ? '#,##0.00' : '#,##0'}${suffix}`;
}

function isSoftHeader(text) {
  const value = String(text || '').trim();
  return (
    /^Rue du Trône/i.test(value) ||
    /^Brussels$/i.test(value) ||
    /^1050$/i.test(value) ||
    /^Belgium$/i.test(value) ||
    /^Generated on:/i.test(value) ||
    /^Type:/i.test(value) ||
    /^Hidden transactions:/i.test(value) ||
    /^Date range:/i.test(value) ||
    /UNCREWED AEROSYSTEMS/i.test(value) ||
    /^Avenida del /i.test(value) ||
    /^Daganzo de /i.test(value) ||
    /^28814$/i.test(value) ||
    /^Spain$/i.test(value)
  );
}

function buildDocumentRows(parsed) {
  const rows = [];

  for (const line of parsed.headerRows || []) {
    rows.push({
      type: 'header',
      page: line.page,
      y: line.y,
      size: line.size,
      text: line.left,
      mid: line.mid,
      soft: isSoftHeader(line.left),
    });
  }

  const table = parsed.tableHeader || {};
  rows.push({
    type: 'table-header',
    page: table.page || 1,
    y: Number.isFinite(table.y) ? table.y : 0,
    size: table.size || 8.3,
    text: table.month || '',
    feeText: table.fee || 'Fee',
    amountText: table.amount || 'Amount',
  });

  for (const row of parsed.rows) {
    rows.push({
      type: row.kind,
      page: row.page,
      y: row.y,
      size: row.size,
      text: row.text,
      fee: row.fee,
      amount: row.amount,
    });
  }

  return rows;
}

/**
 * Calcula el alto de cada fila a partir de la separacion vertical del PDF,
 * para que los bloques queden espaciados igual que en el documento original.
 */
function computeRowHeights(rows) {
  return rows.map((row, index) => {
    const size = Number(row.size) || 8.3;
    const base = Math.max(15, Math.round(size * 1.4));
    const next = rows[index + 1];

    if (!next || next.page !== row.page) return base;

    const gap = row.y - next.y;
    if (!Number.isFinite(gap) || gap <= 0) return base;

    return Math.max(base, Math.min(120, Math.round(gap * 0.9)));
  });
}

function setMoneyCell(cell, money, soft) {
  if (!money) return;
  cell.value = money.value;
  cell.numFmt = moneyNumberFormat(money);
  cell.alignment = { vertical: 'top', horizontal: 'right' };
  cell.font = { name: FONT, size: 8.3, color: { argb: soft ? TEXT_SOFT : TEXT_DARK } };
}

function writeWiseSheet(workbook, parsed) {
  const ws = workbook.addWorksheet('Extracto', {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  // Proporciones tomadas de la posicion real de las columnas en el PDF.
  ws.columns = [{ width: 72 }, { width: 16 }, { width: 20 }];

  const rows = buildDocumentRows(parsed);
  const heights = computeRowHeights(rows);

  let rowNumber = 1;
  let previousPage = null;

  rows.forEach((row, index) => {
    // Las paginas del PDF se separan con una fila en blanco y un salto de pagina.
    if (previousPage !== null && row.page !== previousPage) {
      ws.getRow(rowNumber - 1).addPageBreak();
      ws.getRow(rowNumber).height = 16;
      rowNumber += 1;
    }
    previousPage = row.page;

    const excelRow = ws.getRow(rowNumber);
    excelRow.height = heights[index];

    const description = excelRow.getCell(1);

    if (row.type === 'header') {
      let text = row.text || '';
      if (row.mid) {
        const padding = Math.max(2, HEADER_MID_COLUMN - text.length);
        text = `${text}${' '.repeat(padding)}${row.mid}`;
      }
      description.value = text;
      description.font = {
        name: FONT,
        size: Number(row.size) || 8.3,
        color: { argb: row.soft ? TEXT_SOFT : TEXT_DARK },
      };
      description.alignment = { vertical: 'top', horizontal: 'left', indent: 1 };
    } else if (row.type === 'table-header') {
      description.value = row.text;
      description.font = { name: FONT, size: 8.3, color: { argb: TEXT_DARK } };
      description.alignment = { vertical: 'top', horizontal: 'left', indent: 1 };

      const fee = excelRow.getCell(2);
      fee.value = row.feeText;
      fee.font = { name: FONT, size: 8.3, color: { argb: TEXT_DARK } };
      fee.alignment = { vertical: 'top', horizontal: 'left' };

      const amount = excelRow.getCell(3);
      amount.value = row.amountText;
      amount.font = { name: FONT, size: 8.3, color: { argb: TEXT_DARK } };
      amount.alignment = { vertical: 'top', horizontal: 'right' };
    } else {
      const soft = row.type === 'detail';
      description.value = row.text || '';
      description.font = {
        name: FONT,
        size: Number(row.size) || 8.3,
        color: { argb: soft ? TEXT_SOFT : TEXT_DARK },
      };
      description.alignment = { vertical: 'top', horizontal: 'left', indent: 1 };

      setMoneyCell(excelRow.getCell(2), row.fee, soft);
      setMoneyCell(excelRow.getCell(3), row.amount, soft);
    }

    rowNumber += 1;
  });

  if (parsed.footerText) {
    rowNumber += 1;
    ws.mergeCells(`A${rowNumber}:C${rowNumber}`);
    const footer = ws.getCell(`A${rowNumber}`);
    footer.value = parsed.footerText;
    footer.font = { name: FONT, size: 6, color: { argb: TEXT_SOFT } };
    footer.alignment = { wrapText: true, vertical: 'top', horizontal: 'left', indent: 1 };
    ws.getRow(rowNumber).height = 26;
  }

  return ws;
}

function buildWiseWorkbook(parsed) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PDF a Excel';
  workbook.lastModifiedBy = 'PDF a Excel';
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.title = `Extracto ${parsed.header.period || ''}`.trim();
  workbook.subject = 'Conversión de extracto PDF a Excel';

  writeWiseSheet(workbook, parsed);

  return workbook;
}

function writeGenericSheet(workbook, page) {
  const name = `Página ${page.number}`;
  const ws = workbook.addWorksheet(name, {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const widths = page.columns.map((column) =>
    Math.max(10, Math.min(80, (column.max - column.min) / 6.5 + 2))
  );
  ws.columns = widths.map((width) => ({ width }));

  page.rows.forEach((values, rowIndex) => {
    const row = ws.getRow(rowIndex + 1);
    const isHeader = rowIndex === page.headerRowIndex;

    let longest = 1;
    values.forEach((value, columnIndex) => {
      const cell = row.getCell(columnIndex + 1);
      const width = widths[columnIndex] || 14;
      const text = String(value == null ? '' : value);
      const lines = Math.max(1, Math.ceil(text.length / Math.max(1, width * 1.05)));
      longest = Math.max(longest, lines);

      cell.value = text;
      cell.font = {
        name: FONT,
        size: isHeader ? 9.5 : 9,
        bold: isHeader,
        color: { argb: TEXT_DARK },
      };
      cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    });

    row.height = Math.max(15, Math.min(160, longest * 13 + 5));
  });

  return ws;
}

function buildGenericWorkbook(parsed) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PDF a Excel';
  workbook.lastModifiedBy = 'PDF a Excel';
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.title = 'PDF convertido a Excel';
  workbook.subject = 'Conversión de PDF a Excel';

  for (const page of parsed.pages) {
    writeGenericSheet(workbook, page);
  }

  if (!parsed.pages.length) {
    const ws = workbook.addWorksheet('PDF');
    ws.getCell('A1').value = 'No se encontró texto en el PDF.';
  }

  return workbook;
}

function writeCuentasSheet(workbook, parsed) {
  const ws = workbook.addWorksheet('Extracto', {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  ws.columns = [{ width: 72 }, { width: 16 }, { width: 20 }];

  const rows = [];
  for (const line of parsed.headerLines || []) {
    rows.push({
      type: 'header',
      page: line.page,
      y: line.y,
      size: line.size,
      text: line.text,
      mid: line.cols?.left ? '' : undefined
    });
  }

  const table = parsed.tableHeader || {};
  rows.push({
    type: 'table-header',
    page: table.page || 1,
    y: Number.isFinite(table.y) ? table.y : 0,
    size: table.size || 9,
    text: table.left || 'Concepto',
    feeText: table.fee || 'Fee',
    amountText: table.amount || 'Amount'
  });

  for (const row of parsed.rows) {
    rows.push({
      type: row.kind,
      page: row.page,
      y: row.y,
      size: row.size,
      text: row.text,
      fee: row.fee,
      amount: row.amount
    });
  }

  const heights = computeRowHeights(rows);

  let rowNumber = 1;
  let previousPage = null;

  rows.forEach((row, index) => {
    if (previousPage !== null && row.page !== previousPage) {
      ws.getRow(rowNumber - 1).addPageBreak();
      ws.getRow(rowNumber).height = 16;
      rowNumber += 1;
    }
    previousPage = row.page;

    const excelRow = ws.getRow(rowNumber);
    excelRow.height = heights[index];

    const description = excelRow.getCell(1);

    if (row.type === 'header') {
      description.value = row.text || '';
      description.font = {
        name: FONT,
        size: Number(row.size) || 9,
        color: { argb: TEXT_DARK }
      };
      description.alignment = { vertical: 'top', horizontal: 'left', indent: 1 };
    } else if (row.type === 'table-header') {
      description.value = row.text;
      description.font = { name: FONT, size: 9, color: { argb: TEXT_DARK }, bold: true };
      description.alignment = { vertical: 'top', horizontal: 'left', indent: 1 };

      const fee = excelRow.getCell(2);
      fee.value = row.feeText;
      fee.font = { name: FONT, size: 9, color: { argb: TEXT_DARK }, bold: true };
      fee.alignment = { vertical: 'top', horizontal: 'left' };

      const amount = excelRow.getCell(3);
      amount.value = row.amountText;
      amount.font = { name: FONT, size: 9, color: { argb: TEXT_DARK }, bold: true };
      amount.alignment = { vertical: 'top', horizontal: 'right' };
    } else {
      const soft = row.type === 'detail';
      description.value = row.text || '';
      description.font = {
        name: FONT,
        size: Number(row.size) || 9,
        color: { argb: soft ? TEXT_SOFT : TEXT_DARK }
      };
      description.alignment = { vertical: 'top', horizontal: 'left', indent: 1 };

      setMoneyCell(excelRow.getCell(2), row.fee, soft);
      setMoneyCell(excelRow.getCell(3), row.amount, soft);
    }

    rowNumber += 1;
  });

  if (parsed.footerLines) {
    rowNumber += 1;
    ws.mergeCells(`A${rowNumber}:C${rowNumber}`);
    const footer = ws.getCell(`A${rowNumber}`);
    footer.value = parsed.footerLines;
    footer.font = { name: FONT, size: 6, color: { argb: TEXT_SOFT } };
    footer.alignment = { wrapText: true, vertical: 'top', horizontal: 'left', indent: 1 };
    ws.getRow(rowNumber).height = 26;
  }

  return ws;
}

function buildCuentasWorkbook(parsed) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PDF a Excel';
  workbook.lastModifiedBy = 'PDF a Excel';
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.title = 'Extracto Bancario';
  workbook.subject = 'Conversión de extracto bancario PDF a Excel';

  writeCuentasSheet(workbook, parsed);

  return workbook;
}

function writeLiteralSheet(workbook, page) {
  const name = `Página ${page.number}`;
  const ws = workbook.addWorksheet(name, {
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: page.height > page.width ? 'portrait' : 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.3, bottom: 0.3 }
    },
  });

  const lines = page.lines;
  const heights = computeRowHeights(lines);

  let rowNumber = 1;
  let previousPage = null;

  lines.forEach((line, index) => {
    if (previousPage !== null && line.page !== previousPage) {
      ws.getRow(rowNumber - 1).addPageBreak();
      ws.getRow(rowNumber).height = 12;
      rowNumber += 1;
    }
    previousPage = line.page;

    const excelRow = ws.getRow(rowNumber);
    excelRow.height = heights[index];

    if (line.items.length === 1) {
      const cell = excelRow.getCell(1);
      cell.value = line.items[0].text;
      cell.font = { name: FONT, size: line.items[0].size || 9, color: { argb: TEXT_DARK } };
      cell.alignment = { vertical: 'top', horizontal: 'left', indent: Math.max(1, Math.round((line.items[0].x - page.margins.left) / 7)) };
      ws.mergeCells(rowNumber, 1, rowNumber, 5);
    } else {
      line.items.forEach((item, colIdx) => {
        const cell = excelRow.getCell(colIdx + 1);
        cell.value = item.text;
        cell.font = { name: FONT, size: item.size || 9, color: { argb: TEXT_DARK } };
        cell.alignment = { vertical: 'top', horizontal: 'left' };
        const colWidth = Math.max(10, (item.width / 7) + 2);
        if (!ws.columns[colIdx] || ws.columns[colIdx].width < colWidth) {
          ws.columns[colIdx] = { width: Math.min(80, colWidth) };
        }
      });
    }

    rowNumber += 1;
  });

  return ws;
}

function buildLiteralWorkbook(parsed) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PDF a Excel';
  workbook.lastModifiedBy = 'PDF a Excel';
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.title = 'PDF (Modo Literal)';
  workbook.subject = 'Conversión literal de PDF a Excel';

  for (const page of parsed.pages) {
    writeLiteralSheet(workbook, page);
  }

  if (!parsed.pages.length) {
    const ws = workbook.addWorksheet('PDF');
    ws.getCell('A1').value = 'No se encontró texto en el PDF.';
  }

  return workbook;
}

function writeGenericSheet(workbook, page) {
  const name = `Página ${page.number}`;
  const ws = workbook.addWorksheet(name, {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const widths = page.columns.map((column) =>
    Math.max(10, Math.min(80, (column.max - column.min) / 6.5 + 2))
  );
  ws.columns = widths.map((width) => ({ width }));

  page.rows.forEach((rowData, rowIndex) => {
    const row = ws.getRow(rowIndex + 1);
    const isHeader = rowIndex === page.headerRowIndex;

    let longest = 1;
    const values = rowData.cells || rowData;
    const sizes = rowData.sizes || [];

    values.forEach((value, columnIndex) => {
      const cell = row.getCell(columnIndex + 1);
      const width = widths[columnIndex] || 14;
      const text = String(value == null ? '' : value);
      const lines = Math.max(1, Math.ceil(text.length / Math.max(1, width * 1.05)));
      longest = Math.max(longest, lines);

      cell.value = text;
      const fontSize = sizes[columnIndex] || (isHeader ? 9.5 : 9);
      cell.font = {
        name: FONT,
        size: fontSize,
        bold: isHeader,
        color: { argb: TEXT_DARK },
      };
      cell.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    });

    row.height = Math.max(15, Math.min(160, longest * 13 + 5));
  });

  return ws;
}

async function writeWorkbook(workbook, outputPath) {
  await workbook.xlsx.writeFile(outputPath);
}

module.exports = {
  buildWiseWorkbook,
  buildCuentasWorkbook,
  buildGenericWorkbook,
  buildLiteralWorkbook,
  writeWorkbook,
  moneyNumberFormat,
};
