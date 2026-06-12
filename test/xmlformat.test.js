const test = require('node:test');
const assert = require('node:assert');
const F = require('../src/lib/formulas.js');

test('formatXml: verschachtelte Tags einruecken', () => {
  assert.equal(F.formatXml('<a><b>x</b></a>'), '<a>\n  <b>x</b>\n</a>');
});

test('formatXml: selbstschliessende Tags ohne Einrueckung', () => {
  assert.equal(F.formatXml('<a/><b/>'), '<a/>\n<b/>');
});

test('formatXml: mehrere Ebenen', () => {
  assert.equal(
    F.formatXml('<r><a><b>1</b></a></r>'),
    '<r>\n  <a>\n    <b>1</b>\n  </a>\n</r>'
  );
});
