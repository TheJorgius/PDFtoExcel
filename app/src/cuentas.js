'use strict';

const { cleanText, joinItems } = require('./pdf-text');

const HEADER_KEYWORDS = [
  'extracto', 'statement', 'movimientos', 'transactions',
  'saldo', 'balance', 'fecha', 'date', 'concepto', 'description',
  'importe', 'amount', 'cargo', 'abono', 'debit', 'credit',
  'cuenta', 'account', 'iban', 'titular', 'holder',
  'periodo', 'period', 'desde', 'hasta', 'from', 'to',
  'entidad', 'bank', 'banco', 'oficina', 'branch'
];

const FOOTER_KEYWORDS = [
  'saldo final', 'final balance', 'total', 'totales',
  'página', 'page', 'continuará', 'continued',
  'fdo', 'firmado', 'autorizado', 'authorized'
];

const TRANSACTION_KEYWORDS = [
  'transferencia', 'transfer', 'tarjeta', 'card', 'cajero', 'atm',
  'recibo', 'direct debit', 'domiciliación', 'standing order',
  'bizum', 'swift', 'sepa', 'nomina', 'payroll', 'pension',
  'interés', 'interest', 'comisión', 'fee', 'comision',
  'devolución', 'return', 'anulación', 'reversal'
];

function looksLikeHeaderLine(text) {
  const lower = text.toLowerCase();
  const words = lower.split(/\s+/);
  const hits = HEADER_KEYWORDS.filter(kw => words.includes(kw)).length;
  return hits >= 2;
}

function looksLikeFooterLine(text) {
  const lower = text.toLowerCase();
  return FOOTER_KEYWORDS.some(kw => lower.includes(kw));
}

function looksLikeTransactionLine(text) {
  const lower = text.toLowerCase();
  return TRANSACTION_KEYWORDS.some(kw => lower.includes(kw));
}

function parseMoney(text) {
  if (!text) return null;
  const cleaned = text.replace(/[^\d.,\-]/g, '').replace(',', '.');
  const value = parseFloat(cleaned);
  if (isNaN(value)) return null;
  const currencyMatch = text.match(/([A-Z]{3}|[€$£])/);
  return {
    value,
    currency: currencyMatch ? currencyMatch[1].replace('€', 'EUR').replace('$', 'USD').replace('£', 'GBP') : 'EUR',
    raw: text.trim()
  };
}

function detectColumnStructure(lines, pageWidth) {
  const feeX = pageWidth * 0.6;
  const amountX = pageWidth * 0.75;
  const descEndX = pageWidth * 0.55;

  let hasFeeCol = false;
  let hasAmountCol = false;

  for (const line of lines) {
    for (const item of line.items) {
      if (item.x >= amountX) hasAmountCol = true;
      else if (item.x >= feeX) hasFeeCol = true;
    }
  }

  return { hasFeeCol, hasAmountCol, feeX, amountX, descEndX };
}

function splitLineColumns(line, structure) {
  const left = [];
  const fee = [];
  const amount = [];

  for (const item of line.items) {
    const text = cleanText(item.str);
    if (!text) continue;
    if (item.x >= structure.amountX) amount.push(item);
    else if (item.x >= structure.feeX) fee.push(item);
    else left.push(item);
  }

  return {
    left: joinItems(left),
    fee: joinItems(fee),
    amount: joinItems(amount)
  };
}

function parseCuentas(pages) {
  const headerLines = [];
  const footerLines = [];
  const transactionBlocks = [];
  let currentBlock = null;
  let inTable = false;
  let tableHeader = null;
  let structure = null;

  for (const page of pages) {
    if (!structure) {
      structure = detectColumnStructure(page.lines, page.width);
    }

    for (const line of page.lines) {
      const text = cleanText(line.text);
      if (!text) continue;

      const cols = splitLineColumns(line, structure);
      const feeMoney = parseMoney(cols.fee);
      const amountMoney = parseMoney(cols.amount);

      if (!inTable) {
        if (looksLikeHeaderLine(text)) {
          headerLines.push({
            page: page.number,
            y: line.y,
            size: Math.max(...line.items.map(i => i.height), 9),
            text,
            cols
          });
          continue;
        }

        const hasFeeHeader = line.items.some(item => /^fee$/i.test(cleanText(item.str)));
        const hasAmountHeader = line.items.some(item => /^amount$/i.test(cleanText(item.str)));
        const hasConceptoHeader = line.items.some(item => /^(concepto|description|fecha|date|detalle|detail)$/i.test(cleanText(item.str)));
        const hasImporteHeader = line.items.some(item => /^(importe|amount|cargo|abono|debit|credit)$/i.test(cleanText(item.str)));

        if ((hasFeeHeader && hasAmountHeader) || (hasConceptoHeader && hasImporteHeader)) {
          const leftItems = line.items.filter(item => item.x < structure.feeX);
          const feeItems = line.items.filter(item => item.x >= structure.feeX && item.x < structure.amountX);
          const amountItems = line.items.filter(item => item.x >= structure.amountX);

          tableHeader = {
            page: page.number,
            y: line.y,
            size: Math.max(...line.items.map(i => i.height), 9),
            left: joinItems(leftItems) || 'Concepto',
            fee: joinItems(feeItems) || 'Fee',
            amount: joinItems(amountItems) || 'Amount'
          };
          inTable = true;
          continue;
        }

        headerLines.push({
          page: page.number,
          y: line.y,
          size: Math.max(...line.items.map(i => i.height), 9),
          text,
          cols
        });
        continue;
      }

      if (looksLikeFooterLine(text)) {
        footerLines.push({
          page: page.number,
          y: line.y,
          size: Math.max(...line.items.map(i => i.height), 9),
          text
        });
        continue;
      }

      const isMain = cols.left && (feeMoney || amountMoney || looksLikeTransactionLine(cols.left));

      if (isMain) {
        if (currentBlock) {
          transactionBlocks.push(currentBlock);
        }
        currentBlock = {
          page: page.number,
          y: line.y,
          size: Math.max(...line.items.map(i => i.height), 9),
          lines: [{
            kind: 'main',
            page: page.number,
            y: line.y,
            size: Math.max(...line.items.map(i => i.height), 9),
            text: cols.left,
            fee: feeMoney,
            amount: amountMoney
          }]
        };
      } else if (currentBlock) {
        currentBlock.lines.push({
          kind: 'detail',
          page: page.number,
          y: line.y,
          size: Math.max(...line.items.map(i => i.height), 9),
          text: cols.left,
          fee: feeMoney,
          amount: amountMoney
        });
      }
    }
  }

  if (currentBlock) {
    transactionBlocks.push(currentBlock);
  }

  const rows = [];
  for (const block of transactionBlocks) {
    for (const line of block.lines) {
      rows.push(line);
    }
  }

  return {
    kind: 'cuentas',
    headerLines,
    footerLines: footerLines.map(f => f.text).join(' '),
    tableHeader: tableHeader || { left: 'Concepto', fee: 'Fee', amount: 'Amount', page: 1, y: 0, size: 9 },
    rows,
    transactions: transactionBlocks.length,
    blockCount: transactionBlocks.length
  };
}

module.exports = {
  parseCuentas,
  looksLikeHeaderLine,
  looksLikeFooterLine,
  looksLikeTransactionLine,
  parseMoney,
  detectColumnStructure
};