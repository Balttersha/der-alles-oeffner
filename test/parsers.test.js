const test = require('node:test');
const assert = require('node:assert');
const P = require('../lib/parsers.js');
const JSZip = require('jszip');

test('extOf', () => {
  assert.equal(P.extOf('C:\\a\\b\\datei.TXT'), 'txt');
  assert.equal(P.extOf('/x/y/archiv.tar.gz'), 'gz');
  assert.equal(P.extOf('ohneendung'), '');
});

test('mimeForImage / mimeForMedia', () => {
  assert.equal(P.mimeForImage('png'), 'image/png');
  assert.equal(P.mimeForImage('xyz'), 'application/octet-stream');
  assert.equal(P.mimeForMedia('mp3'), 'audio/mpeg');
  assert.equal(P.mimeForMedia('mp4'), 'video/mp4');
});

test('looksBinary', () => {
  assert.equal(P.looksBinary(Buffer.from('reiner text')), false);
  assert.equal(P.looksBinary(Buffer.from([65, 0, 66])), true);
});

test('rtfToText entfernt Steuerworte', () => {
  const t = P.rtfToText('{\\rtf1\\ansi Hallo \\b Welt\\b0 .\\par Zeile zwei.\\par}');
  assert.match(t, /Hallo/);
  assert.match(t, /Welt/);
  assert.match(t, /Zeile zwei/);
  assert.ok(!t.includes('\\rtf'));
  assert.ok(!t.includes('{'));
});

test('xmlToText mit Umbruch-Tags und Entities', () => {
  const t = P.xmlToText('<p>Eins</p><p>Zwei &amp; Drei</p>', ['p']);
  assert.match(t, /Eins/);
  assert.match(t, /Zwei & Drei/);
  assert.ok(!t.includes('<p>'));
});

test('odtToText liest content.xml', async () => {
  const z = new JSZip();
  z.file('content.xml', '<office><text:h>Titel</text:h><text:p>Absatz eins.</text:p></office>');
  const buf = await z.generateAsync({ type: 'nodebuffer' });
  const t = await P.odtToText(buf);
  assert.match(t, /Titel/);
  assert.match(t, /Absatz eins/);
});

test('pptxToText liest Folien-Text', async () => {
  const z = new JSZip();
  z.file('ppt/slides/slide1.xml', '<p><a:t>Folie A</a:t><a:t>Punkt 1</a:t></p>');
  z.file('ppt/slides/slide2.xml', '<p><a:t>Folie B</a:t></p>');
  const buf = await z.generateAsync({ type: 'nodebuffer' });
  const t = await P.pptxToText(buf);
  assert.match(t, /Folie A/);
  assert.match(t, /Punkt 1/);
  assert.match(t, /Folie B/);
  assert.match(t, /=== Folie 1 ===/);
});

test('listArchive listet Dateien (ohne Ordner)', async () => {
  const z = new JSZip();
  z.file('a.txt', 'x');
  z.file('ordner/b.json', '{}');
  const buf = await z.generateAsync({ type: 'nodebuffer' });
  const entries = await P.listArchive(buf);
  const names = entries.map((e) => e.name);
  assert.deepEqual(names, ['a.txt', 'ordner/b.json']);
});
