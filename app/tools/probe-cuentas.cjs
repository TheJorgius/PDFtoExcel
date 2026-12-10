const { extractPdf } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text');
const { parseCuentas } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/cuentas');
(async () => {
  const doc = await extractPdf(process.argv[2]);
  const parsed = parseCuentas(doc.pages);
  console.log("kind:", parsed.kind);
  console.log("headerLines:", parsed.headerLines.length);
  console.log("tableHeader:", JSON.stringify(parsed.tableHeader, null, 2));
  console.log("rows:", parsed.rows.length);
  console.log("transactions:", parsed.transactions);
  console.log("footerLines:", parsed.footerLines);
  if (parsed.rows.length > 0) {
    console.log("First 5 rows:", parsed.rows.slice(0, 5).map(r => ({ kind: r.kind, text: r.text, fee: r.fee, amount: r.amount })));
  }
})();