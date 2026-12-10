const { extractPdf } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text');
const { parseCuentas } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/cuentas');

(async () => {
  const doc = await extractPdf(process.argv[2]);
  
  // Monkey-patch to debug
  const originalParse = parseCuentas;
  
  const pages = doc.pages;
  const structure = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/cuentas').detectColumnStructure(pages[0].lines, pages[0].width);
  console.log("Structure:", JSON.stringify(structure, null, 2));
  
  let inTable = false;
  for (const page of pages) {
    for (const line of page.lines) {
      const text = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text').cleanText(line.text);
      if (!text) continue;
      
      if (!inTable) {
        const hasFeeHeader = line.items.some(item => /^fee$/i.test(require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text').cleanText(item.str)));
        const hasAmountHeader = line.items.some(item => /^amount$/i.test(require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text').cleanText(item.str)));
        
        if (hasFeeHeader || hasAmountHeader) {
          console.log("HEADER CANDIDATE y=", line.y, "text=", JSON.stringify(text), "hasFee:", hasFeeHeader, "hasAmount:", hasAmountHeader);
        }
      }
    }
  }
  
  const parsed = parseCuentas(doc.pages);
  console.log("\nResult:");
  console.log("tableHeader:", JSON.stringify(parsed.tableHeader, null, 2));
  console.log("rows:", parsed.rows.length);
})();