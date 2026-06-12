// Round-Trip-Tests: schreiben + zuruecklesen ueber genau die Bibliotheken,
// die der Hauptprozess nutzt. Faengt Bibliotheks-/Format-Brueche ab.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const XLSX = require('xlsx');

function tmp(name) {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aotest-')), name);
}

test('XLSX schreiben + zuruecklesen', () => {
  const data = [['A', 'B'], ['1', '2'], ['x', 'y']];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(data), 'Blatt1');
  const p = tmp('t.xlsx');
  XLSX.writeFile(wb, p);
  const back = XLSX.readFile(p);
  const aoa = XLSX.utils.sheet_to_json(back.Sheets['Blatt1'], { header: 1, defval: '' });
  assert.equal(aoa[0][0], 'A');
  assert.equal(aoa[2][1], 'y');
});

test('CSV schreiben + zuruecklesen', () => {
  const ws = XLSX.utils.aoa_to_sheet([['Name', 'Wert'], ['Anna', '3']]);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const p = tmp('t.csv');
  fs.writeFileSync(p, csv, 'utf8');
  const wb = XLSX.readFile(p, { raw: false });
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  assert.equal(aoa[1][0], 'Anna');
  assert.equal(aoa[1][1], '3');
});

test('DOCX schreiben (html-to-docx) + lesen (mammoth)', async () => {
  const HTMLtoDOCX = require('html-to-docx');
  const mammoth = require('mammoth');
  const html = '<h1>Titel</h1><p>Ein <b>fetter</b> Absatz.</p>';
  const buf = await HTMLtoDOCX('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>' + html + '</body></html>', null, {});
  const p = tmp('t.docx');
  fs.writeFileSync(p, Buffer.isBuffer(buf) ? buf : Buffer.from(buf));
  const r = await mammoth.convertToHtml({ path: p });
  assert.match(r.value, /Titel/);
  assert.match(r.value, /fetter/);
});

test('PDF erzeugen + Seiten zaehlen (pdf-lib)', async () => {
  const { PDFDocument } = require('pdf-lib');
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]); doc.addPage([200, 200]);
  const p = tmp('t.pdf');
  fs.writeFileSync(p, await doc.save());
  const back = await PDFDocument.load(fs.readFileSync(p));
  assert.equal(back.getPageCount(), 2);
});

test('PDF Seite loeschen (pdf-lib)', async () => {
  const { PDFDocument } = require('pdf-lib');
  const doc = await PDFDocument.create();
  doc.addPage(); doc.addPage(); doc.addPage();
  doc.removePage(1);
  const back = await PDFDocument.load(await doc.save());
  assert.equal(back.getPageCount(), 2);
});

test('Prettier formatiert (code:format)', async () => {
  const prettier = require('prettier');
  const out = await prettier.format('const x={a:1};', { parser: 'babel', singleQuote: true, semi: true });
  assert.match(out, /const x = \{ a: 1 \};/);
});
