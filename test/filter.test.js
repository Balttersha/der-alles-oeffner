const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/lib/formulas.js');

const data = [
  ['Name', 'Rolle', 'Stadt'],
  ['Anna', 'Coach', 'Berlin'],
  ['Bernd', 'Berater', 'München'],
  ['Carla', 'Coach', 'Bremen']
];

test('filterSheet: Teilstring, Gross/Klein egal, Kopfzeile bleibt', () => {
  const out = F.filterSheet(data, 1, 'coach');
  assert.deepEqual(out, [
    ['Name', 'Rolle', 'Stadt'],
    ['Anna', 'Coach', 'Berlin'],
    ['Carla', 'Coach', 'Bremen']
  ]);
});

const nums = [
  ['Name', 'Umsatz'],
  ['Anna', '12000'],
  ['Bernd', '8500'],
  ['Carla', '3000']
];

test('filterSheet: numerischer Vergleich groesser', () => {
  const out = F.filterSheet(nums, 1, '>5000');
  assert.deepEqual(out, [
    ['Name', 'Umsatz'],
    ['Anna', '12000'],
    ['Bernd', '8500']
  ]);
});

test('filterSheet: numerischer Vergleich kleiner-gleich', () => {
  const out = F.filterSheet(nums, 1, '<=8500');
  assert.deepEqual(out, [
    ['Name', 'Umsatz'],
    ['Bernd', '8500'],
    ['Carla', '3000']
  ]);
});
