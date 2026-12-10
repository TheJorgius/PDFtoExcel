const { extractPdf } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text');
(async () => {
  const doc = await extractPdf(process.argv[2]);
  for (const page of doc.pages) {
    console.log("=== Page", page.number, "===");
    for (const line of page.lines) {
      const text = line.text;
      if (text && /october|fee|amount|concepto|importe/i.test(text)) {
        console.log("  y=", line.y.toFixed(1), "text=", JSON.stringify(text));
        line.items.forEach((it) => console.log("    item:", JSON.stringify(it.str), "x=", it.x.toFixed(1)));
      }
    }
  }
})();
