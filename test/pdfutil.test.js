const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/lib/pdfutil.js');

test('canvasToPdf: skaliert und spiegelt die Y-Achse', () => {
  assert.deepEqual(P.canvasToPdf(100, 50, 2, 500), { x: 50, y: 475 });
});

test('canvasToPdf: scale 1', () => {
  assert.deepEqual(P.canvasToPdf(10, 20, 1, 200), { x: 10, y: 180 });
});

test('rectToPdf: normalisiert Ecken und spiegelt Y', () => {
  assert.deepEqual(P.rectToPdf({ x0: 10, y0: 20, x1: 30, y1: 60 }, 1, 100),
    { x: 10, y: 40, width: 20, height: 40 });
});

test('pathToPdf: wandelt alle Punkte einer Linie um', () => {
  const pts = [{ x: 0, y: 0 }, { x: 10, y: 10 }];
  assert.deepEqual(P.pathToPdf(pts, 1, 100), [{ x: 0, y: 100 }, { x: 10, y: 90 }]);
});
