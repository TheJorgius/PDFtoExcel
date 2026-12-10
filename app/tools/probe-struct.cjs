const { extractPdf } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/pdf-text');
const { detectColumnStructure } = require('C:/Users/jorge/Documents/Agente IA/De PDF a excel/app/src/cuentas');
(async () => {
  const doc = await extractPdf(process.argv[2]);
  for (const page of doc.pages) {
    const structure = detectColumnStructure(page.lines, page.width);
    console.log("Page", page.number, "structure:", JSON.stringify(structure, null, 2));
  }
})();
