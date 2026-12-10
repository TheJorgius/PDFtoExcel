'use strict';

const fs = require('fs');
const path = require('path');

const WATERMARK_RE = /official statemen/i;
const PAGE_NUMBER_RE = /^\d+\s*\/\s*\d+$/;
const LETTER = 'A-Za-zÁÉÍÓÚÜÑáéíóúüñ';
const LETTER_SPACING_RE = new RegExp(`\\b(?:[${LETTER}]\\s+){3,}[${LETTER}]\\b`, 'g');

let pdfjsPromise = null;

function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.mjs');
  }
  return pdfjsPromise;
}

function cleanText(value) {
  let text = String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\u00ad/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

/**
 * Detecta si un texto tiene espaciado artificial entre letras
 * (cada carácter separado por espacio) y lo corrige.
 */
function fixLetterSpacing(text) {
  const words = text.split(' ');
  if (words.length < 8) return text;

  const singleCharWords = words.filter(w => w.length === 1).length;
  const ratio = singleCharWords / words.length;

  // Si más del 70% son palabras de un solo carácter, asumimos espaciado artificial
  if (ratio > 0.7) {
    // Unir todo sin espacios
    let joined = words.join('');

    // Heurística simple para restaurar límites de palabra:
    // - minúscula seguida de mayúscula
    // - letra seguida de número o viceversa
    // - puntuación seguida de letra
    joined = joined
      .replace(/([a-záéíóúüñ])([A-ZÁÉÍÓÚÜÑ])/g, '$1 $2')
      .replace(/([a-záéíóúüñ])(\d)/g, '$1 $2')
      .replace(/(\d)([a-záéíóúüñA-ZÁÉÍÓÚÜÑ])/g, '$1 $2')
      .replace(/(,|\.)([A-Za-zÁÉÍÓÚÜÑáéíóúüñ])/g, '$1 $2')
      // Palabras cortas comunes en español - usar límites más seguros
      .replace(/\b(de|la|el|en|y|a|con|por|para|del|al|un|una|los|las)\b/gi, ' $1 ')
      .replace(/\s+/g, ' ')
      .trim();

    return joined;
  }

  return text;
}

/**
 * Une los fragmentos de una misma linea intentando respetar los espacios reales.
 */
function joinItems(items) {
  const sorted = items
    .filter((item) => cleanText(item.str))
    .slice()
    .sort((a, b) => a.x - b.x);

  let out = '';
  let previous = null;

  for (const item of sorted) {
    const text = cleanText(item.str);
    if (!text) continue;

    if (!out) {
      out = text;
    } else {
      const gap = item.x - (previous.x + previous.width);
      const noSpaceBefore = /^[,.;:!?%)\]]/.test(text);
      const noSpaceAfter = /[(\[]$/.test(out);
      const needsSpace = gap > 1.1 && !noSpaceBefore && !noSpaceAfter;
      out += (needsSpace ? ' ' : '') + text;
    }

    previous = item;
  }

  return out;
}

/**
 * Agrupa los fragmentos de texto en lineas visuales.
 */
function buildLines(items) {
  const lines = [];

  for (const item of items) {
    if (!item.text) continue;
    if (WATERMARK_RE.test(item.text)) continue;
    if (PAGE_NUMBER_RE.test(item.text)) continue;
    if (item.height > 25) continue; // marca de agua diagonal

    let line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 2.5);
    if (!line) {
      line = { y: item.y, items: [] };
      lines.push(line);
    }
    line.items.push(item);
  }

  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = joinItems(line.items);
  }

  lines.sort((a, b) => b.y - a.y);
  return lines;
}

/**
 * Clasifica los fragmentos de una linea en las tres columnas del extracto Wise.
 * Se usan posiciones horizontales, no el ancho, porque hay lineas largas de cabecera.
 */
function splitWiseColumns(line, pageWidth) {
  const feeX = pageWidth * 0.66;
  const amountX = pageWidth * 0.8;
  const left = [];
  const fee = [];
  const amount = [];

  for (const item of line.items) {
    if (item.x >= amountX) amount.push(item);
    else if (item.x >= feeX) fee.push(item);
    else left.push(item);
  }

  return {
    left: joinItems(left),
    fee: joinItems(fee),
    amount: joinItems(amount),
  };
}

async function extractPdf(filePath, options = {}) {
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};
  const pdfjs = await loadPdfjs();

  let data;
  try {
    data = new Uint8Array(fs.readFileSync(filePath));
  } catch (error) {
    throw new Error(`No se pudo abrir el archivo: ${error.message}`);
  }

  let document;
  try {
    document = await pdfjs.getDocument({
      data,
      useSystemFonts: true,
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: 0,
    }).promise;
  } catch (error) {
    if (/password/i.test(error.message || '')) {
      throw new Error('El PDF está protegido con contraseña.');
    }
    throw new Error('No se pudo leer el PDF. Puede estar dañado o no ser un PDF válido.');
  }

  const pages = [];
  let allText = '';

  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const items = [];

      for (const raw of textContent.items) {
        if (!('str' in raw)) continue;
        let text = cleanText(raw.str);
        text = fixLetterSpacing(text);
        if (!text) continue;
        const transform = raw.transform || [1, 0, 0, 1, 0, 0];
        items.push({
          text,
          str: text,
          x: transform[4],
          y: transform[5],
          width: Number(raw.width) || 0,
          height: Number(raw.height) || 0,
        });
        allText += text + '\n';
      }

      const lines = buildLines(items);
      for (const line of lines) {
        Object.assign(line, splitWiseColumns(line, viewport.width));
      }

      pages.push({
        number: pageNumber,
        width: viewport.width,
        height: viewport.height,
        lines,
      });

      onProgress(pageNumber / document.numPages);
      await page.cleanup();
    }
  } finally {
    await document.destroy().catch(() => {});
  }

  return {
    filePath,
    fileName: path.basename(filePath),
    pageCount: pages.length,
    pages,
    allText,
  };
}

module.exports = {
  cleanText,
  joinItems,
  buildLines,
  splitWiseColumns,
  extractPdf,
  isWiseDocument(text) {
    const value = String(text || '');
    return /Wise Europe SA/i.test(value) && /Transaction history/i.test(value);
  },
};
