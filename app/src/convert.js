'use strict';

const fs = require('fs');
const path = require('path');

const { extractPdf, isWiseDocument } = require('./pdf-text');
const { parseWise } = require('./wise');
const { parseCuentas } = require('./cuentas');
const { parseGeneric } = require('./generic');
const { parseLiteral } = require('./literal');
const { buildWiseWorkbook, buildCuentasWorkbook, buildGenericWorkbook, buildLiteralWorkbook, writeWorkbook } = require('./xlsx-writer');

function ensureDirectory(directory) {
  if (!directory) throw new Error('No se ha indicado una carpeta de destino.');
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

function uniqueOutputPath(directory, baseName, extension, overwrite) {
  let candidate = path.join(directory, `${baseName}${extension}`);
  if (overwrite) return candidate;

  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${baseName} (${counter})${extension}`);
    counter += 1;
  }
  return candidate;
}

function normalizeMode(mode) {
  return ['auto', 'wise', 'cuentas', 'generic', 'literal'].includes(mode) ? mode : 'auto';
}

function isCuentasDocument(text) {
  const lower = String(text || '').toLowerCase();
  const keywords = ['extracto', 'statement', 'movimientos', 'transactions', 'saldo', 'balance', 'cuenta', 'account', 'iban', 'entidad', 'banco', 'bank'];
  return keywords.filter(kw => lower.includes(kw)).length >= 3;
}

async function convertPdf(inputPath, options = {}) {
  const report = typeof options.onProgress === 'function' ? options.onProgress : () => {};

  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error('El archivo PDF no existe.');
  }
  if (path.extname(inputPath).toLowerCase() !== '.pdf') {
    throw new Error('El archivo seleccionado no es un PDF.');
  }

  const outputDirectory = ensureDirectory(options.outputDir || path.dirname(inputPath));
  const requestedMode = normalizeMode(options.mode);
  const overwrite = Boolean(options.overwrite);

  report({ phase: 'reading', percent: 2, message: 'Leyendo el PDF…' });
  const extraction = await extractPdf(inputPath, {
    onProgress: (fraction) => {
      report({
        phase: 'reading',
        percent: 4 + Math.round(fraction * 51),
        message: `Leyendo páginas… ${Math.round(fraction * 100)}%`,
      });
    },
  });

  if (!extraction.allText.trim()) {
    throw new Error('El PDF no contiene texto seleccionable. Si es un escaneo, necesitaría OCR.');
  }

  report({ phase: 'parsing', percent: 60, message: 'Detectando la estructura…' });

  let resolvedMode = requestedMode;
  let parsed = null;
  let warnings = [];

  if (requestedMode === 'auto') {
    const wiseCandidate = isWiseDocument(extraction.allText);
    const cuentasCandidate = isCuentasDocument(extraction.allText);

    if (wiseCandidate) {
      try {
        parsed = parseWise(extraction.pages);
        resolvedMode = 'wise';
      } catch (error) {
        warnings.push('No se pudo leer como extracto Wise; probando modo cuentas…');
        try {
          parsed = parseCuentas(extraction.pages);
          resolvedMode = 'cuentas';
        } catch (e) {
          warnings.push('No se pudo leer como extracto bancario; se usará el modo genérico.');
          resolvedMode = 'generic';
        }
      }
    } else if (cuentasCandidate) {
      try {
        parsed = parseCuentas(extraction.pages);
        resolvedMode = 'cuentas';
      } catch (error) {
        warnings.push('No se pudo leer como extracto bancario; se usará el modo genérico.');
        resolvedMode = 'generic';
      }
    } else {
      resolvedMode = 'generic';
    }
  } else if (requestedMode === 'wise') {
    try {
      parsed = parseWise(extraction.pages);
      resolvedMode = 'wise';
    } catch (error) {
      throw error;
    }
  } else if (requestedMode === 'cuentas') {
    try {
      parsed = parseCuentas(extraction.pages);
      resolvedMode = 'cuentas';
    } catch (error) {
      throw error;
    }
  } else if (requestedMode === 'literal') {
    try {
      parsed = parseLiteral(extraction.pages);
      resolvedMode = 'literal';
    } catch (error) {
      throw error;
    }
  } else {
    resolvedMode = 'generic';
  }

  if (!parsed) {
    parsed = parseGeneric(extraction.pages);
    if (resolvedMode === 'auto') resolvedMode = 'generic';
  }

  report({ phase: 'writing', percent: 74, message: 'Creando el libro de Excel…' });

  const baseName = path.basename(inputPath, path.extname(inputPath));
  const outputPath = uniqueOutputPath(outputDirectory, baseName, '.xlsx', overwrite);

  let workbook;
  switch (parsed.kind) {
    case 'wise':
      workbook = buildWiseWorkbook(parsed, { fileName: extraction.fileName });
      break;
    case 'cuentas':
      workbook = buildCuentasWorkbook(parsed, { fileName: extraction.fileName });
      break;
    case 'generic':
      workbook = buildGenericWorkbook(parsed, { fileName: extraction.fileName });
      break;
    case 'literal':
      workbook = buildLiteralWorkbook(parsed, { fileName: extraction.fileName });
      break;
    default:
      workbook = buildGenericWorkbook(parsed, { fileName: extraction.fileName });
  }

  await writeWorkbook(workbook, outputPath);

  let transactionCount = 0;
  let rowCount = 0;

  if (parsed.kind === 'wise') {
    transactionCount = parsed.transactions?.length || 0;
    rowCount = parsed.rows?.length || 0;
  } else if (parsed.kind === 'cuentas') {
    transactionCount = parsed.transactions || parsed.blockCount || 0;
    rowCount = parsed.rows?.length || 0;
  } else if (parsed.kind === 'literal') {
    transactionCount = parsed.totalLines || 0;
    rowCount = parsed.totalLines || 0;
  } else {
    transactionCount = parsed.pages?.reduce((total, page) => total + (page.rows?.length || 0), 0) || 0;
    rowCount = parsed.pages?.reduce((total, page) => total + (page.rows?.length || 0), 0) || 0;
  }

  report({ phase: 'done', percent: 100, message: 'Conversión completada.' });

  return {
    input: inputPath,
    output: outputPath,
    fileName: extraction.fileName,
    mode: resolvedMode,
    pages: extraction.pageCount,
    transactions: transactionCount,
    rows: rowCount,
    warnings,
  };
}

module.exports = {
  convertPdf,
  uniqueOutputPath,
};
