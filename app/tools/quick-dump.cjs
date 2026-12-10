const ExcelJS = require('exceljs');
const wb = new ExcelJS.Workbook();
wb.xlsx.readFile(process.argv[2]).then(() => {
  for (const ws of wb.worksheets) {
    console.log(`=== ${ws.name} (${ws.rowCount}x${ws.columnCount}) ===`);
    ws.eachRow({ includeEmpty: false }, (row, r) => {
      const cells = [];
      row.eachCell({ includeEmpty: false }, (cell) => {
        const v = cell.value;
        const text = v && typeof v === 'object' && v.richText ? v.richText.map(p => p.text).join('') : v;
        cells.push(`${cell.address}=${JSON.stringify(text)}`);
      });
      if (cells.length) console.log(`r${r} :: ${cells.join(' | ')}`);
    });
  }
});