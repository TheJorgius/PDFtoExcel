const { extractPdf } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text');
(async () => {
  const doc = await extractPdf(process.argv[2]);
  for (const page of doc.pages) {
    for (const line of page.lines) {
      if (line.y > 240 && line.y < 250) {
        console.log("Line y=", line.y.toFixed(1), "text=", JSON.stringify(line.text));
        console.log("  items count:", line.items.length);
        line.items.forEach((it, i) => console.log(`  [${i}] str=`, JSON.stringify(it.str), "x=", it.x.toFixed(1), "w=", it.width.toFixed(1)));
      }
    }
  }
})();
