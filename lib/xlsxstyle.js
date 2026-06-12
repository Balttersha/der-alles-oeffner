// XLSX mit Zell-Stilen lesen/schreiben (exceljs). Wird vom Hauptprozess + Tests genutzt.
// Modell je Blatt: { name, data: [[...Werte]], styles: { "r,c": {bold, color, fill} } }
const ExcelJS = require('exceljs');

function argbToHex(argb) {
  if (!argb) return null;
  const s = argb.length === 8 ? argb.slice(2) : argb;
  return '#' + s.toUpperCase();
}
function hexToArgb(hex) {
  return 'FF' + String(hex).replace('#', '').toUpperCase();
}

function cellValueToString(cell) {
  const v = cell.value;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.formula != null) return '=' + v.formula;
    if (v.result != null) return String(v.result);
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.text != null) return String(v.text);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return String(v.hyperlink || '');
  }
  return String(v);
}

function readCellStyle(cell) {
  const st = {};
  if (cell.font && cell.font.bold) st.bold = true;
  if (cell.font && cell.font.color && cell.font.color.argb) {
    const hex = argbToHex(cell.font.color.argb);
    if (hex && hex !== '#000000') st.color = hex;
  }
  if (cell.fill && cell.fill.type === 'pattern' && cell.fill.fgColor && cell.fill.fgColor.argb) {
    st.fill = argbToHex(cell.fill.fgColor.argb);
  }
  return Object.keys(st).length ? st : null;
}

function applyCellStyle(cell, st) {
  const font = {};
  if (st.bold) font.bold = true;
  if (st.color) font.color = { argb: hexToArgb(st.color) };
  if (Object.keys(font).length) cell.font = font;
  if (st.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hexToArgb(st.fill) } };
}

async function readXlsx(filePath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const sheets = [];
  wb.eachSheet((ws) => {
    const data = [];
    const styles = {};
    const rows = ws.rowCount || 0;
    const cols = ws.columnCount || 0;
    for (let r = 1; r <= rows; r++) {
      const row = ws.getRow(r);
      const arr = [];
      for (let c = 1; c <= cols; c++) {
        const cell = row.getCell(c);
        arr.push(cellValueToString(cell));
        const st = readCellStyle(cell);
        if (st) styles[(r - 1) + ',' + (c - 1)] = st;
      }
      data.push(arr);
    }
    sheets.push({ name: ws.name, data: data.length ? data : [['']], styles });
  });
  return { sheets: sheets.length ? sheets : [{ name: 'Tabelle1', data: [['']], styles: {} }] };
}

async function writeXlsx(filePath, sheets) {
  const wb = new ExcelJS.Workbook();
  const list = sheets && sheets.length ? sheets : [{ name: 'Tabelle1', data: [['']], styles: {} }];
  list.forEach((s, idx) => {
    const name = (s.name || ('Tabelle' + (idx + 1))).slice(0, 31).replace(/[\\/?*\[\]:]/g, '_');
    const ws = wb.addWorksheet(name);
    (s.data || [['']]).forEach((row, r) => {
      row.forEach((val, c) => {
        const cell = ws.getCell(r + 1, c + 1);
        if (typeof val === 'string' && val[0] === '=') {
          cell.value = { formula: val.slice(1) };
        } else if (val !== '' && val != null && String(val).trim() !== '' && !isNaN(Number(val))) {
          cell.value = Number(val);
        } else {
          cell.value = val == null ? '' : val;
        }
        const st = s.styles && s.styles[r + ',' + c];
        if (st) applyCellStyle(cell, st);
      });
    });
  });
  await wb.xlsx.writeFile(filePath);
}

module.exports = { readXlsx, writeXlsx };
