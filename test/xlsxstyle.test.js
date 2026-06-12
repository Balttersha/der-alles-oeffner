const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const X = require('../lib/xlsxstyle.js');

function tmp(n) { return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aox-')), n); }

test('xlsxstyle: Werte + Fett/Textfarbe/Fuellung ueberleben Round-Trip', async () => {
  const sheets = [{
    name: 'Blatt1',
    data: [['Name', 'Umsatz'], ['Anna', '12000']],
    styles: { '1,1': { bold: true, color: '#FF0000', fill: '#FFFF00' } }
  }];
  const p = tmp('t.xlsx');
  await X.writeXlsx(p, sheets);
  const back = await X.readXlsx(p);

  assert.equal(back.sheets[0].data[0][0], 'Name');
  assert.equal(back.sheets[0].data[1][1], '12000');
  const st = back.sheets[0].styles['1,1'];
  assert.ok(st, 'Style fehlt nach Round-Trip');
  assert.equal(st.bold, true);
  assert.equal(st.color, '#FF0000');
  assert.equal(st.fill, '#FFFF00');
});

test('xlsxstyle: Formelzelle bleibt als = erhalten', async () => {
  const sheets = [{ name: 'S', data: [['a'], ['=1+2']], styles: {} }];
  const p = tmp('f.xlsx');
  await X.writeXlsx(p, sheets);
  const back = await X.readXlsx(p);
  assert.equal(back.sheets[0].data[1][0], '=1+2');
});
