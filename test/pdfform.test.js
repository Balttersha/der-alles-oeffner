const test = require('node:test');
const assert = require('node:assert');
const { PDFDocument } = require('pdf-lib');

test('PDF-Formular: Textfeld ausfuellen und nach Round-Trip lesen', async () => {
  // Formular-PDF erzeugen
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 200]);
  const form = doc.getForm();
  form.createTextField('name').addToPage(page, { x: 20, y: 100, width: 200, height: 20 });
  const bytes = await doc.save();

  // laden + ausfuellen (genau wie openForm in der App)
  const re = await PDFDocument.load(bytes);
  re.getForm().getTextField('name').setText('Kevin');
  const out = await re.save();

  // zuruecklesen: Wert muss erhalten sein
  const back = await PDFDocument.load(out);
  assert.equal(back.getForm().getTextField('name').getText(), 'Kevin');
});

test('PDF-Formular: Checkbox setzen und zuruecklesen', async () => {
  const doc = await PDFDocument.create();
  const page = doc.addPage([300, 200]);
  doc.getForm().createCheckBox('ok').addToPage(page, { x: 20, y: 60, width: 14, height: 14 });
  const bytes = await doc.save();

  const re = await PDFDocument.load(bytes);
  re.getForm().getCheckBox('ok').check();
  const out = await re.save();

  const back = await PDFDocument.load(out);
  assert.equal(back.getForm().getCheckBox('ok').isChecked(), true);
});
