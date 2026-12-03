import ExcelJS from 'exceljs';

const file = process.argv[2];
if (!file) throw new Error('Usage: tsx scripts/inspect-workbook.ts <workbook.xlsx>');
const requestedSheet = process.argv.find((value) => value.startsWith('--sheet='))?.slice('--sheet='.length);
const summaryOnly = process.argv.includes('--summary');
const findText = process.argv.find((value) => value.startsWith('--find='))?.slice('--find='.length).toLowerCase();

const workbook = new ExcelJS.Workbook();
await workbook.xlsx.readFile(file);

for (const sheet of workbook.worksheets) {
  console.log(JSON.stringify({ name: sheet.name, rows: sheet.rowCount, columns: sheet.columnCount }));
  if (summaryOnly || (requestedSheet && requestedSheet !== sheet.name)) continue;
  if (findText) {
    sheet.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => {
      if (String(cell.text).toLowerCase().includes(findText)) console.log(JSON.stringify({ sheet: sheet.name, address: cell.address, value: cell.text }));
    }));
    continue;
  }
  for (let rowNumber = 1; rowNumber <= Math.min(sheet.rowCount, 120); rowNumber += 1) {
    const values = sheet.getRow(rowNumber).values;
    if (Array.isArray(values) && values.some((value) => value !== null && value !== undefined && value !== '')) {
      console.log(rowNumber, JSON.stringify(values));
    }
  }
}
