'use strict';

const { cleanText, joinItems } = require('./pdf-text');

const MONTHS = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5,
  julio: 6, agosto: 7, septiembre: 8, octubre: 9, noviembre: 10, diciembre: 11,
};

function parseDateText(value) {
  const text = cleanText(value);
  const match = /^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(text);
  if (!match) return null;
  const month = MONTHS[match[1].toLowerCase()];
  if (month === undefined) return null;
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (day < 1 || day > 31) return null;
  return new Date(Date.UTC(year, month, day));
}

/**
 * Convierte "13,743.89 USD" o "1.234,56 EUR" en un objeto numerico.
 */
function parseMoney(value) {
  const text = cleanText(value).replace(/\u2212/g, '-');
  if (!text) return null;

  const match = /^([-+]?\d[\d.,]*)\s*([A-Z]{3})?$/.exec(text);
  if (!match) return null;

  let numberText = match[1];
  const lastComma = numberText.lastIndexOf(',');
  const lastDot = numberText.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      numberText = numberText.replace(/\./g, '').replace(',', '.');
    } else {
      numberText = numberText.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const parts = numberText.split(',');
    if (parts.length > 2 || (parts[1] && parts[1].length === 3 && parts[0].replace(/[-+]/g, '').length <= 3)) {
      numberText = numberText.replace(/,/g, '');
    } else {
      numberText = numberText.replace(',', '.');
    }
  }

  const number = Number(numberText);
  if (!Number.isFinite(number)) return null;

  return {
    value: number,
    currency: match[2] || '',
    raw: text,
  };
}

function parseDetail(value) {
  const text = cleanText(value);
  const result = {
    dateText: '',
    dateValue: null,
    transactionId: '',
    reference: '',
    category: '',
    note: '',
  };
  if (!text) return result;

  const dateMatch = /^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+\s+\d{1,2},?\s+\d{4})\s*\|\s*/.exec(text);
  if (dateMatch) result.dateText = dateMatch[1];

  const parts = text.split(' | ');
  for (const part of parts) {
    const item = part.trim();
    const separator = item.indexOf(':');
    if (separator === -1) continue;
    const key = item.slice(0, separator).trim().toLowerCase();
    const content = item.slice(separator + 1).trim();

    if (key === 'transaction') result.transactionId = content;
    else if (key === 'reference') result.reference = content;
    else if (key === 'category') result.category = content;
    else if (key === 'note') result.note = content;
  }

  if (!result.dateText) {
    const first = parts[0] || '';
    const match = /^([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+\s+\d{1,2},?\s+\d{4})/.exec(first.trim());
    if (match) result.dateText = match[1];
  }

  result.dateValue = parseDateText(result.dateText);
  return result;
}

function parseDescription(value) {
  const text = cleanText(value);
  const result = {
    type: 'Movimiento',
    person: '',
    counterparty: '',
    description: text,
    cancelled: false,
  };
  if (!text) return result;

  const personMatch = /^(?:Spent by|Withdrawn by|By)\s+(.+?)(?:\s+·\s+Cancelled)?$/i.exec(
    text.split(' | ')[0].trim()
  );
  if (personMatch) result.person = personMatch[1].trim();

  if (text.startsWith('|')) {
    result.type = 'Transferencia recibida';
    result.counterparty = text.replace(/^\|\s*/, '').trim();
    result.description = result.counterparty;
    return result;
  }

  const parts = text.split(' | ');
  const first = (parts.shift() || '').trim();
  const rest = parts.join(' | ').trim();
  result.counterparty = rest || first;

  if (/^Spent by /i.test(first)) {
    result.type = 'Pago con tarjeta';
  } else if (/^Withdrawn by /i.test(first)) {
    result.type = 'Retirada';
  } else if (/^By /i.test(first) && /cancelled/i.test(first)) {
    result.type = 'Pago con tarjeta (cancelado)';
    result.cancelled = true;
  } else if (/^Sent$/i.test(first)) {
    result.type = 'Transferencia enviada';
  } else if (/^Moved$/i.test(first)) {
    result.type = 'Conversión';
  } else if (/^Received/i.test(first)) {
    result.type = 'Transferencia recibida';
  } else if (/^Refund/i.test(first)) {
    result.type = 'Reembolso';
  }

  return result;
}

function normalizeBlock(block) {
  const first = block.lines[0];
  const rest = block.lines.slice(1);
  const detailText = rest
    .map((line) => line.left)
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  const firstFee = parseMoney(first.fee);
  const firstAmount = parseMoney(first.amount);
  const detailFee = rest.map((line) => parseMoney(line.fee)).find(Boolean) || null;
  const detailAmount = rest.map((line) => parseMoney(line.amount)).find(Boolean) || null;
  const detail = parseDetail(detailText);
  const description = parseDescription(first.left);

  const amount = firstAmount || detailAmount;
  const fee = firstFee || detailFee;
  let secondaryAmount = null;
  if (detailAmount && (!amount || detailAmount.value !== amount.value || detailAmount.currency !== amount.currency)) {
    secondaryAmount = detailAmount;
  }

  return {
    dateText: detail.dateText,
    dateValue: detail.dateValue,
    type: description.type,
    person: description.person,
    counterparty: description.counterparty,
    cancelled: description.cancelled,
    description: description.description,
    category: detail.category,
    reference: detail.reference,
    note: detail.note,
    transactionId: detail.transactionId,
    fee,
    amount,
    secondaryAmount,
    detailText,
    blockLines: block.lines.length,
  };
}

function buildSheetRows(blocks) {
  const rows = [];

  for (const block of blocks) {
    block.lines.forEach((line, index) => {
      const fee = parseMoney(line.fee);
      const amount = parseMoney(line.amount);
      const text = line.left || '';

      if (!text && !fee && !amount) return;

      rows.push({
        kind: index === 0 ? 'main' : 'detail',
        page: line.page,
        y: line.y,
        size: line.size || 8.3,
        text,
        fee,
        amount,
      });
    });
  }

  return rows;
}

function parseHeader(headerText) {
  const lines = String(headerText || '')
    .split('\n')
    .map(cleanText)
    .filter(Boolean);

  const membershipLine = lines.find((line) => /\bP\d{6,}\b/.test(line)) || '';
  const membership = (membershipLine.match(/\bP\d{6,}\b/) || [''])[0];
  const accountHolder = membershipLine.replace(/\s*\bP\d{6,}\b\s*/, '').trim();
  const period = lines.find((line) => /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+ \d{1,2}, \d{4}.*\s-\s.*\d{4}/.test(line)) || '';
  const generated = (lines.find((line) => /^Generated on:/i.test(line)) || '').replace(/^Generated on:\s*/i, '');
  const dateRange = (lines.find((line) => /^Date range:/i.test(line)) || '').replace(/^Date range:\s*/i, '');
  const filters = lines.filter((line) => /^(Type|Hidden transactions|Date range):/i.test(line));

  const address = [];
  let inAddress = false;
  for (const line of lines) {
    if (/^Wise Europe SA/i.test(line)) {
      inAddress = true;
      continue;
    }
    if (/^Transaction history/i.test(line)) break;
    if (inAddress) address.push(line);
  }

  return {
    lines,
    membership,
    accountHolder,
    period,
    generated,
    dateRange,
    filters,
    address,
  };
}

/**
 * Extrae la cabecera, las filas visuales y los movimientos normalizados de un extracto Wise.
 */
function parseWise(pages) {
  const headerLines = [];
  const headerRows = [];
  const dataLines = [];
  const footerLines = [];
  let tableHeader = null;
  let inTable = false;

  for (const page of pages) {
    let inFooter = false;
    const midThreshold = page.width * 0.35;
    const rightThreshold = page.width * 0.66;

    for (const line of page.lines) {
      if (inFooter) {
        if (line.text) footerLines.push(line.text);
        continue;
      }

      const feeText = cleanText(line.fee);
      const amountText = cleanText(line.amount);

      if (!inTable && /^Fee$/i.test(feeText) && /^Amount$/i.test(amountText)) {
        tableHeader = {
          month: cleanText(line.left) || '',
          fee: feeText,
          amount: amountText,
          page: page.number,
          y: line.y,
          size: Math.max(...line.items.map((item) => item.height), 8.3),
        };
        inTable = true;
        continue;
      }

      if (!inTable) {
        if (line.text) {
          const items = line.items || [];
          headerLines.push(line.text);
          headerRows.push({
            page: page.number,
            y: line.y,
            size: Math.max(...items.map((item) => item.height), 8.3),
            left: joinItems(items.filter((item) => item.x < midThreshold)),
            mid: joinItems(items.filter((item) => item.x >= midThreshold && item.x < rightThreshold)),
            right: joinItems(items.filter((item) => item.x >= rightThreshold)),
          });
        }
        continue;
      }

      if (/Wise is the trading name/i.test(line.left) || /^office at Rue Du/i.test(line.left)) {
        inFooter = true;
        if (line.left) footerLines.push(line.left);
        continue;
      }

      if (!line.left && !feeText && !amountText) continue;
      dataLines.push({
        page: page.number,
        y: line.y,
        left: cleanText(line.left),
        fee: feeText,
        amount: amountText,
        size: Math.max(...line.items.map((item) => item.height), 8.3),
      });
    }
  }

  if (!inTable) {
    throw new Error('No se encontró la tabla de movimientos del extracto Wise.');
  }

  const blocks = [];
  let current = null;
  let previous = null;

  for (const line of dataLines) {
    const gap = previous && previous.page === line.page ? previous.y - line.y : Infinity;
    if (!current || !previous || previous.page !== line.page || gap > 24) {
      current = { page: line.page, lines: [] };
      blocks.push(current);
    }
    current.lines.push(line);
    previous = line;
  }

  const headerText = headerLines.join('\n');
  const transactions = blocks
    .filter((block) => block.lines.length > 0)
    .map(normalizeBlock)
    .filter((transaction) => transaction.description || transaction.amount);

  return {
    kind: 'wise',
    headerText,
    headerRows,
    header: parseHeader(headerText),
    tableHeader: tableHeader || { month: '', fee: 'Fee', amount: 'Amount', page: 1, y: 0, size: 8.3 },
    footerText: footerLines.join(' '),
    rows: buildSheetRows(blocks),
    transactions,
    blockCount: blocks.length,
  };
}

module.exports = {
  parseWise,
  parseMoney,
  parseDateText,
  parseDetail,
  parseDescription,
  parseHeader,
  buildSheetRows,
  normalizeBlock,
};
