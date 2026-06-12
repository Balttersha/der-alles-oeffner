// Geteilte, reine Logik fuer das Tabellen-Raster: Mini-Formel-Engine + Hex-Dump.
// UMD: laeuft im Renderer (window.AOLib) UND in Node-Tests (require).
// CSP-konform - kein eval/Function.
(function (root, factory) {
  const lib = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  if (root) root.AOLib = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function colLetter(n) {
    let s = '';
    n += 1;
    while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  function colIndexFromLetters(letters) {
    let n = 0;
    for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }

  function numOf(v) {
    if (v == null || v === '') return 0;
    const n = parseFloat(String(v).replace(',', '.'));
    return isNaN(n) ? 0 : n;
  }

  function cellNum(ref, data, depth) {
    const m = /^([A-Z]+)(\d+)$/.exec(ref);
    if (!m) return 0;
    const c = colIndexFromLetters(m[1]), r = parseInt(m[2]) - 1;
    const v = data[r] && data[r][c];
    if (typeof v === 'string' && v[0] === '=') return Number(evalFormula(v, data, (depth || 0) + 1)) || 0;
    return numOf(v);
  }

  function rangeNums(a, b, data) {
    const ma = /^([A-Z]+)(\d+)$/.exec(a), mb = /^([A-Z]+)(\d+)$/.exec(b);
    if (!ma || !mb) return [];
    const c0 = colIndexFromLetters(ma[1]), r0 = parseInt(ma[2]) - 1;
    const c1 = colIndexFromLetters(mb[1]), r1 = parseInt(mb[2]) - 1;
    const out = [];
    for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++)
      for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) {
        const raw = data[r] && data[r][c];
        if (raw === '' || raw == null) continue;
        out.push(cellNum(colLetter(c) + (r + 1), data, 0));
      }
    return out;
  }

  // Sicherer Arithmetik-Parser (+ - * / Klammern) - kein eval/Function (CSP-konform)
  function safeArith(input) {
    const s = String(input).replace(/\s+/g, '');
    let i = 0;
    function expr() {
      let v = term();
      while (s[i] === '+' || s[i] === '-') { const op = s[i++]; const t = term(); v = op === '+' ? v + t : v - t; }
      return v;
    }
    function term() {
      let v = factor();
      while (s[i] === '*' || s[i] === '/') { const op = s[i++]; const f = factor(); v = op === '*' ? v * f : v / f; }
      return v;
    }
    function factor() {
      if (s[i] === '(') { i++; const v = expr(); if (s[i] === ')') i++; return v; }
      if (s[i] === '-') { i++; return -factor(); }
      if (s[i] === '+') { i++; return factor(); }
      let num = '';
      while (i < s.length && /[0-9.]/.test(s[i])) num += s[i++];
      if (num === '') throw new Error('Zahl erwartet');
      return parseFloat(num);
    }
    const r = expr();
    if (i < s.length) throw new Error('Unerwartetes Zeichen');
    return r;
  }

  function evalFormula(formula, data, depth) {
    if (depth > 25) return '#ZYKLUS';
    try {
      let expr = String(formula).slice(1).trim();
      expr = expr.replace(/(SUMME|SUM|MITTELWERT|AVERAGE|AVG|MIN|MAX|ANZAHL|COUNT)\s*\(([^)]*)\)/gi, (mm, fn, args) => {
        let vals = [];
        args.replace(/;/g, ',').split(',').forEach((a) => {
          a = a.trim(); if (!a) return;
          if (a.includes(':')) { const p = a.split(':'); vals = vals.concat(rangeNums(p[0].trim(), p[1].trim(), data)); }
          else if (/^[A-Z]+\d+$/i.test(a)) vals.push(cellNum(a.toUpperCase(), data, depth));
          else { const n = parseFloat(a.replace(',', '.')); if (!isNaN(n)) vals.push(n); }
        });
        const F = fn.toUpperCase();
        if (F === 'SUM' || F === 'SUMME') return vals.reduce((s, v) => s + v, 0);
        if (F === 'AVERAGE' || F === 'AVG' || F === 'MITTELWERT') return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
        if (F === 'MIN') return vals.length ? Math.min(...vals) : 0;
        if (F === 'MAX') return vals.length ? Math.max(...vals) : 0;
        return vals.length;
      });
      expr = expr.replace(/[A-Z]+\d+/gi, (ref) => cellNum(ref.toUpperCase(), data, depth));
      if (!/^[-+*/().,\d\s]*$/.test(expr)) return '#FEHLER';
      const res = safeArith(expr.trim() || '0');
      return (typeof res === 'number' && isFinite(res)) ? Math.round(res * 1e6) / 1e6 : '#FEHLER';
    } catch (e) { return '#FEHLER'; }
  }

  function cellDisplay(v, data) {
    if (typeof v === 'string' && v[0] === '=') return String(evalFormula(v, data, 0));
    return v != null ? v : '';
  }

  // Hex-Dump: Bytes (Uint8Array/Buffer) -> Zeilen "offset  hex  ascii"
  function hexDumpLines(bytes) {
    const lines = [];
    for (let off = 0; off < bytes.length; off += 16) {
      const slice = bytes.subarray(off, off + 16);
      const hex = Array.from(slice).map((b) => b.toString(16).padStart(2, '0')).join(' ');
      const ascii = Array.from(slice).map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
      lines.push(off.toString(16).padStart(8, '0') + '  ' + hex.padEnd(48, ' ') + '  ' + ascii);
    }
    return lines;
  }

  // Tabelle nach einer Spalte filtern. Kopfzeile (Zeile 0) bleibt immer.
  // Query: Teilstring (Gross/Klein egal) ODER numerischer Vergleich (>=, <=, >, <, = Zahl).
  function cellText(row, colIndex) {
    return String(row[colIndex] == null ? '' : row[colIndex]);
  }
  function filterSheet(data, colIndex, query) {
    const raw = String(query).trim();
    const m = /^(>=|<=|>|<|=)\s*(-?\d+(?:[.,]\d+)?)$/.exec(raw);
    if (m) {
      const target = parseFloat(m[2].replace(',', '.'));
      const cmp = {
        '>': (a) => a > target, '<': (a) => a < target,
        '>=': (a) => a >= target, '<=': (a) => a <= target, '=': (a) => a === target
      }[m[1]];
      return data.filter((row, i) => {
        if (i === 0) return true;
        const v = parseFloat(cellText(row, colIndex).replace(',', '.'));
        return !isNaN(v) && cmp(v);
      });
    }
    const q = raw.toLowerCase();
    return data.filter((row, i) => i === 0 || cellText(row, colIndex).toLowerCase().includes(q));
  }

  // XML einfach einruecken (kein eval/Lib). Tags auf eigene Zeilen, Tiefe -> 2 Leerzeichen.
  function formatXml(xml) {
    const normalized = String(xml).replace(/>\s*</g, '><').trim();
    const lines = normalized.replace(/></g, '>\n<').split('\n');
    let indent = 0;
    const out = [];
    lines.forEach((lineRaw) => {
      const line = lineRaw.trim();
      if (!line) return;
      const isClosing = /^<\//.test(line);
      const isSelf = /\/>\s*$/.test(line) || /^<\?/.test(line) || /^<!/.test(line);
      const isOpen = /^<[^/!?]/.test(line) && !isSelf;
      const openCloseSame = isOpen && line.indexOf('</') !== -1;
      if (isClosing) indent = Math.max(0, indent - 1);
      out.push('  '.repeat(indent) + line);
      if (isOpen && !openCloseSame) indent++;
    });
    return out.join('\n');
  }

  return { colLetter, colIndexFromLetters, numOf, cellNum, rangeNums, safeArith, evalFormula, cellDisplay, hexDumpLines, filterSheet, formatXml };
});
