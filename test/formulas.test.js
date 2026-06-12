const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/lib/formulas.js');

const data = [
  ['Name', 'Rolle', 'Umsatz'],
  ['Anna', 'Coach', '12000'],
  ['Bernd', 'Berater', '8500'],
  ['Carla', 'Trainer', '3000']
];

test('colLetter', () => {
  assert.equal(F.colLetter(0), 'A');
  assert.equal(F.colLetter(2), 'C');
  assert.equal(F.colLetter(25), 'Z');
  assert.equal(F.colLetter(26), 'AA');
  assert.equal(F.colLetter(27), 'AB');
});

test('colIndexFromLetters', () => {
  assert.equal(F.colIndexFromLetters('A'), 0);
  assert.equal(F.colIndexFromLetters('C'), 2);
  assert.equal(F.colIndexFromLetters('AA'), 26);
});

test('SUMME / SUM', () => {
  assert.equal(F.evalFormula('=SUMME(C2:C4)', data, 0), 23500);
  assert.equal(F.evalFormula('=SUM(C2:C4)', data, 0), 23500);
});

test('MITTELWERT / AVERAGE', () => {
  assert.equal(F.evalFormula('=MITTELWERT(C2:C4)', data, 0), Math.round((23500 / 3) * 1e6) / 1e6);
  assert.equal(F.evalFormula('=AVERAGE(C2:C3)', data, 0), 10250);
});

test('MIN / MAX / ANZAHL', () => {
  assert.equal(F.evalFormula('=MIN(C2:C4)', data, 0), 3000);
  assert.equal(F.evalFormula('=MAX(C2:C4)', data, 0), 12000);
  assert.equal(F.evalFormula('=ANZAHL(C2:C4)', data, 0), 3);
});

test('Zellbezug + Arithmetik', () => {
  assert.equal(F.evalFormula('=C2+C3', data, 0), 20500);
  assert.equal(F.evalFormula('=C2-C3', data, 0), 3500);
  assert.equal(F.evalFormula('=C2*2', data, 0), 24000);
  assert.equal(F.evalFormula('=C4/2', data, 0), 1500);
});

test('Operator-Vorrang + Klammern + unaeres Minus', () => {
  assert.equal(F.evalFormula('=2+3*4', data, 0), 14);
  assert.equal(F.evalFormula('=(2+3)*4', data, 0), 20);
  assert.equal(F.evalFormula('=-5+10', data, 0), 5);
});

test('Semikolon als Argument-Trenner', () => {
  assert.equal(F.evalFormula('=SUMME(C2;C3;C4)', data, 0), 23500);
});

test('verschachtelte Formeln', () => {
  const d = [['x'], ['=5+5'], ['=A2*2']];
  assert.equal(F.evalFormula('=A3', d, 0), 20);
});

test('Fehler bei ungueltiger Eingabe', () => {
  assert.equal(F.evalFormula('=A1+', data, 0), '#FEHLER');
  assert.equal(F.evalFormula('=BlaBla', data, 0), '#FEHLER');
});

test('Zyklus terminiert (kein Haenger)', () => {
  const d = [['=A1']];
  assert.equal(F.evalFormula('=A1', d, 0), 0);
});

test('cellDisplay zeigt Wert oder Formelergebnis', () => {
  assert.equal(F.cellDisplay('hallo', data), 'hallo');
  assert.equal(F.cellDisplay('=SUMME(C2:C3)', data), '20500');
  assert.equal(F.cellDisplay('', data), '');
});

test('hexDumpLines formatiert korrekt', () => {
  const bytes = new Uint8Array([0x48, 0x69, 0x00, 0x41]); // "Hi.A"
  const lines = F.hexDumpLines(bytes);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^00000000  48 69 00 41/);
  assert.match(lines[0], /Hi\.A$/);
});
