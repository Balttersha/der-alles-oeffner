// Geteilte, reine Logik fuer das Schreiben von Text in PDFs:
// Hex-Farbe -> PDF-rgb, Schriftart-Mapping und mehrzeilige Platzierung.
// UMD: laeuft im Renderer (window.AOPdfText) UND in Node-Tests (require).
(function (root, factory) {
  const lib = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  if (root) root.AOPdfText = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // '#rrggbb' oder '#rgb' -> { r, g, b } im Bereich 0..1 (fuer PDFLib.rgb).
  function parseColorToRgb(hex) {
    let h = String(hex).trim().replace(/^#/, '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return { r: 0, g: 0, b: 0 };
    return {
      r: parseInt(h.slice(0, 2), 16) / 255,
      g: parseInt(h.slice(2, 4), 16) / 255,
      b: parseInt(h.slice(4, 6), 16) / 255
    };
  }

  // App-Schriftname -> PDFLib-Standardschrift (StandardFonts-Schluessel).
  function fontFamilyToStandard(family) {
    const map = { standard: 'Helvetica', serif: 'TimesRoman', mono: 'Courier' };
    return map[String(family)] || 'Helvetica';
  }

  // Mehrzeiligen Text vom Canvas-Klickpunkt in PDF-Koordinaten umrechnen.
  // PDF-Ursprung ist unten links, Y zeigt nach oben; der Klickpunkt ist die
  // obere linke Ecke des Textblocks. Liefert pro Zeile { text, x, y, size }.
  function layoutTextLines(text, opts) {
    const x = opts.x, y = opts.y, scale = opts.scale, pageHeight = opts.pageHeight;
    const sizePt = opts.sizePt || 12;
    const lineGap = opts.lineGap || 1.3;
    const pdfX = x / scale;
    const clickPdfY = pageHeight - y / scale;   // PDF-Y des Klickpunkts (Oberkante)
    const firstBaseline = clickPdfY - sizePt;   // Grundlinie der ersten Zeile
    const lineHeight = sizePt * lineGap;
    return String(text).split('\n').map((line, i) => ({
      text: line,
      x: pdfX,
      y: Math.max(2, firstBaseline - i * lineHeight),
      size: sizePt
    }));
  }

  return { parseColorToRgb, fontFamilyToStandard, layoutTextLines };
});
