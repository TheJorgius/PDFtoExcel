const { extractPdf, cleanText } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text');
const { detectColumnStructure } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/cuentas');
(async () => {
  const doc = await extractPdf(process.argv[2]);
  for (const page of doc.pages) {
    const structure = detectColumnStructure(page.lines, page.width);
    for (const line of page.lines) {
      if (line.y > 240 && line.y < 250) {
        const cols = { left: '', fee: '', amount: '' };
        for (const item of line.items) {
          const text = cleanText(item.str);
          if (!text) continue;
          if (item.x >= structure.amountX) cols.amount += text;
          else if (item.x >= structure.feeX) cols.fee += text;
          else cols.left += text;
        }
        console.log("Line:", JSON.stringify(line.text));
        console.log("  cols:", cols);
        console.log("  hasFeeHeader:", line.items.some(item => /^fee$/i.test(cleanText(item.str))));
        console.log("  hasAmountHeader:", line.items.some(item => /^amount$/i.test(cleanText(item.str))));
        console.log("  hasConceptoHeader:", line.items.some(item => /^(concepto|description|fecha|date|detalle|detail)$/i.test(cleanText(item.str))));
        console.log("  hasImporteHeader:", line.items.some(item => /^(importe|amount|cargo|abono|debit|credit)$/i.test(cleanText(item.str))));
      }
    }
  }
})();
