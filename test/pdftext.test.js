const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/lib/pdftext.js');

// ---------------------------------------------------------------------------
// Farbe: Hex -> PDF-rgb (0..1)
// ---------------------------------------------------------------------------

test('parseColorToRgb: Schwarz und Weiss', () => {
  assert.deepEqual(P.parseColorToRgb('#000000'), { r: 0, g: 0, b: 0 });
  assert.deepEqual(P.parseColorToRgb('#ffffff'), { r: 1, g: 1, b: 1 });
});

test('parseColorToRgb: reines Rot', () => {
  assert.deepEqual(P.parseColorToRgb('#ff0000'), { r: 1, g: 0, b: 0 });
});

test('parseColorToRgb: Marken-Rot wird zu 217/38/32', () => {
  const c = P.parseColorToRgb('#d92620');
  assert.equal(Math.round(c.r * 255), 217);
  assert.equal(Math.round(c.g * 255), 38);
  assert.equal(Math.round(c.b * 255), 32);
});

test('parseColorToRgb: 3-stelliges Kurz-Hex', () => {
  assert.deepEqual(P.parseColorToRgb('#fff'), { r: 1, g: 1, b: 1 });
});

// ---------------------------------------------------------------------------
// Schriftart -> PDF-Standardschrift
// ---------------------------------------------------------------------------

test('fontFamilyToStandard: bekannte Familien', () => {
  assert.equal(P.fontFamilyToStandard('standard'), 'Helvetica');
  assert.equal(P.fontFamilyToStandard('serif'), 'TimesRoman');
  assert.equal(P.fontFamilyToStandard('mono'), 'Courier');
});

test('fontFamilyToStandard: unbekannt faellt auf Helvetica zurueck', () => {
  assert.equal(P.fontFamilyToStandard('irgendwas'), 'Helvetica');
});

// ---------------------------------------------------------------------------
// Mehrzeilige Platzierung in PDF-Koordinaten (Ursprung unten links, Y nach oben)
// ---------------------------------------------------------------------------

const base = { x: 100, y: 50, scale: 2, pageHeight: 800, sizePt: 12, lineGap: 1.5 };

test('layoutTextLines: eine Zeile, Canvas -> PDF-Koordinaten', () => {
  const out = P.layoutTextLines('Hallo', base);
  assert.deepEqual(out, [{ text: 'Hallo', x: 50, y: 763, size: 12 }]);
});

test('layoutTextLines: zweite Zeile liegt um Zeilenhoehe tiefer', () => {
  const out = P.layoutTextLines('A\nB', base);
  assert.equal(out.length, 2);
  assert.deepEqual(out[0], { text: 'A', x: 50, y: 763, size: 12 });
  assert.deepEqual(out[1], { text: 'B', x: 50, y: 745, size: 12 }); // 763 - 12*1.5
});

test('layoutTextLines: Y wird nicht negativ (Mindestwert 2)', () => {
  const out = P.layoutTextLines('1\n2\n3\n4\n5', { x: 0, y: 0, scale: 1, pageHeight: 20, sizePt: 10, lineGap: 2 });
  out.forEach((l) => assert.ok(l.y >= 2, 'y >= 2, war ' + l.y));
});

test('layoutTextLines: Standardwerte fuer sizePt und lineGap', () => {
  const out = P.layoutTextLines('X', { x: 0, y: 0, scale: 1, pageHeight: 100 });
  assert.equal(out[0].size, 12);          // Default-Groesse
  assert.equal(out[0].x, 0);
  assert.equal(out[0].y, 88);             // 100 - 0 - 12
});
