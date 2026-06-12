const test = require('node:test');
const assert = require('node:assert');
const T = require('../src/lib/tools.js');

// ---------------------------------------------------------------------------
// Zeilen-Werkzeuge
// ---------------------------------------------------------------------------

test('sortLines: alphabetisch aufsteigend', () => {
  assert.equal(T.sortLines('Banane\nApfel\nClementine'), 'Apfel\nBanane\nClementine');
});

test('sortLines: absteigend', () => {
  assert.equal(T.sortLines('a\nc\nb', { desc: true }), 'c\nb\na');
});

test('sortLines: numerisch (nicht lexikografisch)', () => {
  assert.equal(T.sortLines('10\n2\n1', { numeric: true }), '1\n2\n10');
});

test('dedupeLines: behaelt erste Reihenfolge, entfernt Duplikate', () => {
  assert.equal(T.dedupeLines('a\nb\na\nc\nb'), 'a\nb\nc');
});

test('removeEmptyLines: entfernt leere und Whitespace-Zeilen', () => {
  assert.equal(T.removeEmptyLines('a\n\n  \nb'), 'a\nb');
});

test('trimLines: trimmt jede Zeile', () => {
  assert.equal(T.trimLines('  a  \n\tb\t'), 'a\nb');
});

test('reverseLines: kehrt Reihenfolge um', () => {
  assert.equal(T.reverseLines('a\nb\nc'), 'c\nb\na');
});

test('changeCase: GROSS / klein / Titel', () => {
  assert.equal(T.changeCase('hallo welt', 'upper'), 'HALLO WELT');
  assert.equal(T.changeCase('Hallo WELT', 'lower'), 'hallo welt');
  assert.equal(T.changeCase('hallo schöne welt', 'title'), 'Hallo Schöne Welt');
});

// ---------------------------------------------------------------------------
// Konvertierung
// ---------------------------------------------------------------------------

test('csvToJson: Kopfzeile wird zu Schluesseln', () => {
  const out = T.csvToJson('Name,Stadt\nAnna,Berlin\nBernd,Köln');
  assert.deepEqual(JSON.parse(out), [
    { Name: 'Anna', Stadt: 'Berlin' },
    { Name: 'Bernd', Stadt: 'Köln' }
  ]);
});

test('csvToJson: Felder in Anfuehrungszeichen mit Komma', () => {
  const out = T.csvToJson('Name,Notiz\nAnna,"Hallo, Welt"');
  assert.deepEqual(JSON.parse(out), [{ Name: 'Anna', Notiz: 'Hallo, Welt' }]);
});

test('jsonToCsv: Objektarray wird zu CSV mit Header', () => {
  const csv = T.jsonToCsv('[{"a":1,"b":2},{"a":3,"b":4}]');
  assert.equal(csv, 'a,b\n1,2\n3,4');
});

test('jsonToCsv: quotet Felder mit Komma', () => {
  const csv = T.jsonToCsv('[{"x":"a,b"}]');
  assert.equal(csv, 'x\n"a,b"');
});

test('prettyJson: rueckt mit 2 Leerzeichen ein', () => {
  assert.equal(T.prettyJson('{"a":1}'), '{\n  "a": 1\n}');
});

test('minifyJson: entfernt Leerraum', () => {
  assert.equal(T.minifyJson('{\n  "a": 1\n}'), '{"a":1}');
});

test('sortJsonKeys: sortiert Schluessel rekursiv', () => {
  const out = T.sortJsonKeys('{"b":1,"a":{"d":4,"c":3}}');
  assert.equal(out, '{\n  "a": {\n    "c": 3,\n    "d": 4\n  },\n  "b": 1\n}');
});

// ---------------------------------------------------------------------------
// Codieren / Decodieren
// ---------------------------------------------------------------------------

test('base64: Roundtrip mit Umlauten', () => {
  const s = 'Grüße, Wörld! €';
  assert.equal(T.base64Decode(T.base64Encode(s)), s);
});

test('base64Encode: bekannter Wert', () => {
  assert.equal(T.base64Encode('hi'), 'aGk=');
});

test('url: Roundtrip', () => {
  const s = 'a b&c=d/ä';
  assert.equal(T.urlDecode(T.urlEncode(s)), s);
});

test('urlEncode: Leerzeichen und Sonderzeichen', () => {
  assert.equal(T.urlEncode('a b'), 'a%20b');
});

// ---------------------------------------------------------------------------
// Textstatistik
// ---------------------------------------------------------------------------

test('textStats: zaehlt Zeichen, Woerter, Zeilen, Saetze', () => {
  const st = T.textStats('Hallo Welt. Wie geht es?\nZweite Zeile!');
  assert.equal(st.words, 7);
  assert.equal(st.lines, 2);
  assert.equal(st.sentences, 3);
  assert.equal(st.chars, 'Hallo Welt. Wie geht es?\nZweite Zeile!'.length);
});

test('textStats: leerer Text ist 0 Woerter', () => {
  const st = T.textStats('   ');
  assert.equal(st.words, 0);
});

// ---------------------------------------------------------------------------
// Fuzzy-Suche (Befehlspalette)
// ---------------------------------------------------------------------------

test('fuzzyMatch: Zeichen in Reihenfolge => Treffer', () => {
  assert.ok(T.fuzzyMatch('spu', 'Speichern unter') >= 0);
});

test('fuzzyMatch: nicht in Reihenfolge => kein Treffer', () => {
  assert.equal(T.fuzzyMatch('zzz', 'Speichern'), -1);
});

test('fuzzyMatch: Praefix schlaegt verstreut', () => {
  const prefix = T.fuzzyMatch('spe', 'Speichern');
  const scattered = T.fuzzyMatch('spe', 'Suchen Pfade ersetzen');
  assert.ok(prefix > scattered);
});

test('fuzzyFilter: leere Query gibt alle unveraendert', () => {
  const items = ['Eins', 'Zwei', 'Drei'];
  assert.deepEqual(T.fuzzyFilter('', items), items);
});

test('fuzzyFilter: sortiert nach Score, filtert Nicht-Treffer', () => {
  const items = ['Speichern', 'Suchen', 'Drucken'];
  const out = T.fuzzyFilter('su', items);
  assert.deepEqual(out, ['Suchen']);
});

test('fuzzyFilter: mit keyFn fuer Objekte', () => {
  const items = [{ label: 'Speichern' }, { label: 'Öffnen' }];
  const out = T.fuzzyFilter('off', items, (x) => x.label);
  assert.deepEqual(out, [{ label: 'Öffnen' }]);
});
