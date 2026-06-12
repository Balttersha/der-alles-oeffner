// Geteilte, reine Logik fuer das Werkzeuge-Menue + die Befehlspalette.
// UMD: laeuft im Renderer (window.AOTools) UND in Node-Tests (require).
// Alles ohne eval/Function und ohne Node-Abhaengigkeiten (CSP-konform).
(function (root, factory) {
  const lib = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = lib;
  if (root) root.AOTools = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- Zeilen-Werkzeuge -----------------------------------------------------

  function toLines(text) { return String(text).split('\n'); }

  function sortLines(text, opts) {
    opts = opts || {};
    const lines = toLines(text);
    lines.sort((a, b) => {
      if (opts.numeric) return (parseFloat(a) || 0) - (parseFloat(b) || 0);
      return a.localeCompare(b, 'de', { sensitivity: 'base' });
    });
    if (opts.desc) lines.reverse();
    return lines.join('\n');
  }

  function dedupeLines(text) {
    const seen = new Set();
    return toLines(text).filter((l) => (seen.has(l) ? false : (seen.add(l), true))).join('\n');
  }

  function removeEmptyLines(text) {
    return toLines(text).filter((l) => l.trim() !== '').join('\n');
  }

  function trimLines(text) {
    return toLines(text).map((l) => l.trim()).join('\n');
  }

  function reverseLines(text) {
    return toLines(text).reverse().join('\n');
  }

  function changeCase(text, mode) {
    const s = String(text);
    if (mode === 'upper') return s.toUpperCase();
    if (mode === 'lower') return s.toLowerCase();
    if (mode === 'title') return s.replace(/\S+/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    return s;
  }

  // ---- CSV <-> JSON ---------------------------------------------------------

  // Robuster CSV-Parser: behandelt "Felder mit , und ""Quotes""" sowie Zeilenumbrueche.
  function parseCsv(text, delim) {
    delim = delim || ',';
    const rows = [];
    let row = [], field = '', inQuotes = false;
    const s = String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inQuotes) {
        if (c === '"') {
          if (s[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
        } else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
    row.push(field); rows.push(row);
    // letzte komplett leere Zeile (durch abschliessenden Umbruch) entfernen
    if (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
    return rows;
  }

  function csvToJson(csv, delim) {
    const rows = parseCsv(csv, delim);
    if (!rows.length) return '[]';
    const headers = rows[0];
    const out = rows.slice(1).map((r) => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = r[i] != null ? r[i] : ''; });
      return obj;
    });
    return JSON.stringify(out, null, 2);
  }

  function csvEscape(value, delim) {
    const s = value == null ? '' : String(value);
    if (s.indexOf(delim) !== -1 || s.indexOf('"') !== -1 || s.indexOf('\n') !== -1) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function jsonToCsv(jsonText, delim) {
    delim = delim || ',';
    const arr = JSON.parse(jsonText);
    const list = Array.isArray(arr) ? arr : [arr];
    const headers = [];
    list.forEach((o) => Object.keys(o || {}).forEach((k) => { if (headers.indexOf(k) === -1) headers.push(k); }));
    const lines = [headers.map((h) => csvEscape(h, delim)).join(delim)];
    list.forEach((o) => {
      lines.push(headers.map((h) => csvEscape(o ? o[h] : '', delim)).join(delim));
    });
    return lines.join('\n');
  }

  // ---- JSON-Werkzeuge -------------------------------------------------------

  function prettyJson(jsonText, indent) {
    return JSON.stringify(JSON.parse(jsonText), null, indent || 2);
  }

  function minifyJson(jsonText) {
    return JSON.stringify(JSON.parse(jsonText));
  }

  function sortDeep(v) {
    if (Array.isArray(v)) return v.map(sortDeep);
    if (v && typeof v === 'object') {
      const out = {};
      Object.keys(v).sort().forEach((k) => { out[k] = sortDeep(v[k]); });
      return out;
    }
    return v;
  }
  function sortJsonKeys(jsonText) {
    return JSON.stringify(sortDeep(JSON.parse(jsonText)), null, 2);
  }

  // ---- Codieren / Decodieren ------------------------------------------------

  // UTF-8-sichere Base64 ohne Buffer/unescape (laeuft in Renderer + Node).
  function base64Encode(str) {
    const utf8 = encodeURIComponent(String(str)).replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
    return btoa(utf8);
  }
  function base64Decode(b64) {
    const bin = atob(String(b64));
    const pct = bin.split('').map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
    return decodeURIComponent(pct);
  }
  function urlEncode(str) { return encodeURIComponent(String(str)); }
  function urlDecode(str) { return decodeURIComponent(String(str)); }

  // ---- Textstatistik --------------------------------------------------------

  function textStats(text) {
    const s = String(text);
    const words = (s.match(/\S+/g) || []).length;
    const sentences = (s.match(/[.!?]+/g) || []).length;
    return {
      chars: s.length,
      charsNoSpaces: s.replace(/\s/g, '').length,
      words,
      lines: s === '' ? 0 : s.split('\n').length,
      sentences,
      readingMin: Math.round((words / 200) * 10) / 10
    };
  }

  // ---- Fuzzy-Suche (Befehlspalette) -----------------------------------------

  function isSep(ch) { return /[\s\-_.,/]/.test(ch); }

  // Umlaute/Akzente entfernen, damit "off" auch "Öffnen" findet.
  function fold(s) { return String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase(); }

  // Liefert einen Score (>=0) wenn alle Query-Zeichen in Reihenfolge in str
  // vorkommen (Gross/Klein + Umlaute egal), sonst -1. Praefixe/zusammenhaengende
  // Treffer und Wortanfaenge geben hoehere Scores.
  function fuzzyMatch(query, str) {
    const q = fold(query);
    const t = fold(str);
    if (!q) return 0;
    let score = 0, prev = -2, pos = 0;
    for (let k = 0; k < q.length; k++) {
      const idx = t.indexOf(q[k], pos);
      if (idx === -1) return -1;
      let s = 1;
      if (idx === prev + 1) s += 2;                       // zusammenhaengend
      if (idx === 0 || isSep(t[idx - 1])) s += 2;         // Wortanfang
      score += s;
      prev = idx;
      pos = idx + 1;
    }
    return score;
  }

  function fuzzyFilter(query, items, keyFn) {
    const key = keyFn || ((x) => x);
    if (!String(query).trim()) return items.slice();
    return items
      .map((item, i) => ({ item, i, score: fuzzyMatch(query, key(item)) }))
      .filter((r) => r.score >= 0)
      .sort((a, b) => (b.score - a.score) || (a.i - b.i))
      .map((r) => r.item);
  }

  return {
    sortLines, dedupeLines, removeEmptyLines, trimLines, reverseLines, changeCase,
    parseCsv, csvToJson, jsonToCsv, prettyJson, minifyJson, sortJsonKeys,
    base64Encode, base64Decode, urlEncode, urlDecode,
    textStats, fuzzyMatch, fuzzyFilter
  };
});
