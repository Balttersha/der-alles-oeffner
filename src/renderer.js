// AllesOeffner - Renderer (Frontend-Logik)
// Verwaltet Tabs, die verschiedenen Ansichten/Editoren und das Speichern.
// Datei-I/O laeuft ausschliesslich ueber window.api (siehe preload.js).

(function () {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);

  // PDF.js-Worker konfigurieren (lokale Datei, kein CDN).
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '../node_modules/pdfjs-dist/build/pdf.worker.min.js';
  }

  const state = {
    tabs: [],          // { id, path, name, kind, dirty, el, getPayload, readOnly, ... }
    activeId: null,
    seq: 1,
    theme: localStorage.getItem('theme') || 'dunkel',
    accent: localStorage.getItem('accent') || 'blau',
    autosave: localStorage.getItem('autosave') === '1',
    closed: [],            // Stapel zuletzt geschlossener Dateipfade
    autosaveTimers: {}
  };

  const els = {
    tabbar: $('#tabbar'),
    area: $('#editor-area'),
    welcome: $('#welcome'),
    statusText: $('#status-text'),
    statusKind: $('#status-kind'),
    statusStats: $('#status-stats'),
    statusAutosave: $('#status-autosave'),
    recent: $('#recent-list'),
    btnSave: $('#btn-save'),
    btnSaveAs: $('#btn-saveas'),
    btnPreview: $('#btn-preview'),
    cheatsheet: $('#cheatsheet')
  };

  function isDarkTheme() { return state.theme !== 'hell'; }

  // ---------------------------------------------------------------------------
  // Hilfsfunktionen
  // ---------------------------------------------------------------------------

  const uid = () => 't' + state.seq++;
  const basename = (p) => (p ? p.split(/[\\/]/).pop() : 'Unbenannt');
  const extname = (p) => {
    const b = basename(p).toLowerCase();
    const i = b.lastIndexOf('.');
    return i >= 0 ? b.slice(i + 1) : '';
  };
  const current = () => state.tabs.find((t) => t.id === state.activeId) || null;

  function setStatus(msg) { els.statusText.textContent = msg; }

  const KIND_LABEL = {
    text: 'Text / Code', docx: 'Word-Dokument', xlsx: 'Excel-Tabelle', csv: 'CSV-Tabelle',
    pdf: 'PDF (Seiten-Editor)', image: 'Bild (Ansicht)', media: 'Medien (Ansicht)',
    zip: 'Archiv (Ansicht)', hex: 'Hex (Ansicht)'
  };

  // Endung -> CodeMirror-Modus
  function modeForExt(ext) {
    const map = {
      js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
      ts: 'javascript', tsx: 'javascript', json: { name: 'javascript', json: true }, jsonc: { name: 'javascript', json: true },
      html: 'htmlmixed', htm: 'htmlmixed',
      xml: 'xml', svg: 'xml',
      css: 'css', scss: 'css', sass: 'css', less: 'css',
      md: 'markdown', markdown: 'markdown',
      py: 'python',
      c: 'text/x-csrc', h: 'text/x-csrc', cpp: 'text/x-c++src', hpp: 'text/x-c++src', cc: 'text/x-c++src',
      cs: 'text/x-csharp', java: 'text/x-java', kt: 'text/x-kotlin', swift: 'text/x-swift',
      sh: 'shell', bash: 'shell', zsh: 'shell',
      yml: 'yaml', yaml: 'yaml',
      sql: 'sql', php: 'php', go: 'go', rs: 'rust', rb: 'ruby'
    };
    return map[ext] || null;
  }

  // Endung -> Prettier-Parser (fuer "Code formatieren")
  function prettierParser(ext) {
    const m = {
      js: 'babel', mjs: 'babel', cjs: 'babel', jsx: 'babel', ts: 'typescript', tsx: 'typescript',
      json: 'json', jsonc: 'json', html: 'html', htm: 'html',
      css: 'css', scss: 'scss', less: 'less', md: 'markdown', markdown: 'markdown',
      yml: 'yaml', yaml: 'yaml'
    };
    return m[ext] || null;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // JSON-Wert rekursiv als aufklappbaren Baum (details/summary)
  function jsonTreeNode(key, value) {
    const keyHtml = key !== null ? `<span class="jt-key">${escapeHtml(key)}</span>: ` : '';
    if (value !== null && typeof value === 'object') {
      const isArr = Array.isArray(value);
      const det = document.createElement('details');
      det.open = true;
      const sum = document.createElement('summary');
      sum.innerHTML = keyHtml + `<span class="jt-type">${isArr ? 'Array [' + value.length + ']' : 'Object {' + Object.keys(value).length + '}'}</span>`;
      det.appendChild(sum);
      const body = document.createElement('div');
      body.className = 'jt-children';
      Object.keys(value).forEach((k) => body.appendChild(jsonTreeNode(k, value[k])));
      det.appendChild(body);
      return det;
    }
    const row = document.createElement('div');
    row.className = 'jt-leaf';
    const t = value === null ? 'null' : typeof value;
    row.innerHTML = keyHtml + `<span class="jt-val jt-${t}">${escapeHtml(JSON.stringify(value))}</span>`;
    return row;
  }

  // ---------------------------------------------------------------------------
  // Tab-Verwaltung
  // ---------------------------------------------------------------------------

  function renderTabs() {
    els.tabbar.innerHTML = '';
    state.tabs.forEach((t, index) => {
      const tab = document.createElement('div');
      tab.className = 'tab' + (t.id === state.activeId ? ' active' : '') + (t.pinned ? ' pinned' : '');
      tab.title = t.path || t.name;
      tab.draggable = true;

      if (t.dirty) {
        const dot = document.createElement('span');
        dot.className = 'tab-dot';
        tab.appendChild(dot);
      }
      const name = document.createElement('span');
      name.className = 'tab-name';
      name.textContent = t.name;
      tab.appendChild(name);

      const pin = document.createElement('button');
      pin.className = 'tab-pin';
      pin.textContent = t.pinned ? '📌' : '○';
      pin.title = t.pinned ? 'Lösen' : 'Anheften';
      pin.addEventListener('click', (e) => { e.stopPropagation(); t.pinned = !t.pinned; renderTabs(); });
      tab.appendChild(pin);

      const close = document.createElement('button');
      close.className = 'tab-close';
      close.textContent = '×';
      close.title = 'Schließen';
      close.addEventListener('click', (e) => { e.stopPropagation(); closeTab(t.id); });
      tab.appendChild(close);

      tab.addEventListener('click', () => activate(t.id));
      tab.addEventListener('dblclick', () => { t.pinned = !t.pinned; renderTabs(); });

      // Drag-zum-Sortieren
      tab.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/x-tab', t.id);
        e.dataTransfer.effectAllowed = 'move';
        tab.classList.add('dragging');
      });
      tab.addEventListener('dragend', () => tab.classList.remove('dragging'));
      tab.addEventListener('dragover', (e) => {
        if (e.dataTransfer.types.includes('text/x-tab')) { e.preventDefault(); tab.classList.add('drag-over'); }
      });
      tab.addEventListener('dragleave', () => tab.classList.remove('drag-over'));
      tab.addEventListener('drop', (e) => {
        const id = e.dataTransfer.getData('text/x-tab');
        tab.classList.remove('drag-over');
        if (id && id !== t.id) { e.preventDefault(); e.stopPropagation(); reorderTab(id, index); }
      });

      els.tabbar.appendChild(tab);
    });
    els.welcome.style.display = state.tabs.length ? 'none' : 'flex';
  }

  function reorderTab(dragId, targetIndex) {
    const from = state.tabs.findIndex((t) => t.id === dragId);
    if (from < 0) return;
    const [moved] = state.tabs.splice(from, 1);
    state.tabs.splice(targetIndex, 0, moved);
    renderTabs();
    saveSession();
  }

  function activate(id) {
    state.activeId = id;
    state.tabs.forEach((t) => t.el.classList.toggle('active', t.id === id));
    renderTabs();
    const tab = current();
    if (tab) {
      if (tab.cm) setTimeout(() => { tab.cm.refresh(); tab.cm.focus(); }, 10);
      if (tab.onActivate) setTimeout(tab.onActivate, 10);
    }
    updateToolbar();
    saveSession();
  }

  function closeTab(id) {
    const idx = state.tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const tab = state.tabs[idx];
    if (tab.dirty && !confirm(`"${tab.name}" hat ungespeicherte Änderungen. Trotzdem schließen?`)) return;
    if (tab.path) { state.closed.push(tab.path); if (state.closed.length > 20) state.closed.shift(); }
    tab.el.remove();
    state.tabs.splice(idx, 1);
    if (state.activeId === id) {
      const next = state.tabs[idx] || state.tabs[idx - 1] || null;
      state.activeId = next ? next.id : null;
      if (next) activate(next.id);
    }
    renderTabs();
    updateToolbar();
    saveSession();
    if (!state.tabs.length) {
      setStatus('Bereit');
      els.statusKind.textContent = '';
      els.statusStats.textContent = '';
    }
  }

  function reopenClosed() {
    const p = state.closed.pop();
    if (p) openPath(p);
  }

  function markDirty(tab, dirty = true) {
    if (tab.dirty === dirty) return;
    tab.dirty = dirty;
    renderTabs();
  }

  function updateToolbar() {
    const tab = current();
    const ro = tab ? tab.readOnly : true;
    els.btnSave.disabled = !tab || ro;
    els.btnSaveAs.disabled = !tab || ro;
    const hasPreview = tab && (tab.isMarkdown || tab.isJson);
    els.btnPreview.hidden = !hasPreview;
    if (hasPreview) els.btnPreview.textContent = tab.isJson ? 'Baum' : 'Vorschau';
    els.statusKind.textContent = tab ? (KIND_LABEL[tab.kind] || '') + (ro ? '  ·  schreibgeschützt' : '') : '';
    updateStats();
  }

  function updateStats() {
    const tab = current();
    if (tab && tab.cm) {
      const v = tab.cm.getValue();
      const words = (v.match(/\S+/g) || []).length;
      els.statusStats.textContent = `${tab.cm.lineCount()} Zeilen · ${words} Wörter · ${v.length} Zeichen`;
    } else {
      els.statusStats.textContent = '';
    }
  }

  // ---------------------------------------------------------------------------
  // Oeffnen
  // ---------------------------------------------------------------------------

  async function openDialog() {
    const paths = await window.api.openDialog();
    if (!paths) return;
    for (const p of paths) await openPath(p);
  }

  async function openPath(filePath, silent) {
    const existing = state.tabs.find((t) => t.path === filePath);
    if (existing) { activate(existing.id); return; }

    setStatus('Öffne ' + basename(filePath) + ' ...');
    let data;
    try {
      data = await window.api.readFile(filePath);
    } catch (e) {
      if (!silent) alert('Fehler beim Öffnen: ' + e.message);
      setStatus('Bereit');
      return;
    }
    if (!data || data.error) {
      if (!silent) alert(data && data.error ? data.error : 'Datei konnte nicht gelesen werden.');
      setStatus('Bereit');
      return;
    }
    createTab(filePath, data);
    addRecent(filePath);
    setStatus(basename(filePath) + ' geöffnet');
  }

  function createTab(filePath, data) {
    const id = uid();
    const pane = document.createElement('div');
    pane.className = 'pane';
    pane.dataset.id = id;
    els.area.appendChild(pane);

    const tab = {
      id, path: filePath, name: basename(filePath),
      kind: data.kind, dirty: false, el: pane, readOnly: false
    };

    switch (data.kind) {
      case 'text': buildText(tab, pane, data); break;
      case 'docx': buildDocx(tab, pane, data); break;
      case 'xlsx': buildXlsx(tab, pane, data); break;
      case 'csv': buildXlsx(tab, pane, data, { csv: true, delimiter: data.delimiter }); break;
      case 'pdf': buildPdf(tab, pane, data); break;
      case 'image': buildImage(tab, pane, data); break;
      case 'media': buildMedia(tab, pane, data); break;
      case 'zip': buildZip(tab, pane, data); break;
      case 'hex': buildHex(tab, pane, data); break;
      default: buildText(tab, pane, { kind: 'text', text: data.text || '', language: extname(filePath) });
    }

    state.tabs.push(tab);
    renderTabs();
    activate(id);
  }

  function newDoc() {
    const id = uid();
    const pane = document.createElement('div');
    pane.className = 'pane';
    pane.dataset.id = id;
    els.area.appendChild(pane);
    const tab = { id, path: null, untitled: true, name: 'Unbenannt-' + state.seq, kind: 'text', dirty: false, el: pane, readOnly: false };
    buildText(tab, pane, { kind: 'text', text: '', language: 'md' });
    state.tabs.push(tab);
    renderTabs();
    activate(id);
  }

  // Neuen, noch nicht gespeicherten Tab aus erzeugten Daten oeffnen (z.B. PDF-Auszug, Text-Export)
  function openSynthetic(name, kind, data) {
    const id = uid();
    const pane = document.createElement('div');
    pane.className = 'pane';
    pane.dataset.id = id;
    els.area.appendChild(pane);
    const tab = { id, path: null, untitled: true, name, kind, dirty: true, el: pane, readOnly: false };
    if (kind === 'pdf') buildPdf(tab, pane, data);
    else buildText(tab, pane, data);
    state.tabs.push(tab);
    renderTabs();
    activate(id);
    return tab;
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Text / Code (CodeMirror)
  // ---------------------------------------------------------------------------

  function buildText(tab, pane, data) {
    const host = document.createElement('div');
    host.className = 'cm-host';
    const preview = document.createElement('div');
    preview.className = 'md-preview';
    pane.appendChild(host);
    pane.appendChild(preview);

    const ext = data.language || extname(tab.path);
    const mode = modeForExt(ext);
    const isMd = ext === 'md' || ext === 'markdown';
    const isJson = ext === 'json' || ext === 'jsonc';

    const cm = CodeMirror(host, {
      value: data.text || '',
      mode: mode,
      theme: isDarkTheme() ? 'material-darker' : 'default',
      lineNumbers: true,
      lineWrapping: isMd || mode === null,
      autoCloseBrackets: true,
      matchBrackets: true,
      styleActiveLine: true,
      readOnly: !!data.readOnly,
      tabSize: 2,
      indentUnit: 2
    });

    cm.on('change', () => {
      markDirty(tab);
      if (tab.previewOn) renderPreview();
      if (current() === tab) updateStats();
      scheduleAutosave(tab);
    });

    function renderPreview() {
      if (isJson) {
        preview.innerHTML = '';
        try {
          preview.appendChild(jsonTreeNode(null, JSON.parse(cm.getValue())));
        } catch (e) {
          preview.innerHTML = '<div class="jt-error">Kein gültiges JSON: ' + escapeHtml(e.message) + '</div>';
        }
      } else if (window.marked) {
        preview.innerHTML = marked.parse(cm.getValue());
      }
    }

    tab.cm = cm;
    tab.readOnly = !!data.readOnly;
    tab.note = data.note || '';
    tab.formatExt = ext;
    tab.isMarkdown = isMd;
    tab.isJson = isJson;
    tab.previewOn = false;
    tab.renderPreview = renderPreview;
    tab.togglePreview = () => {
      tab.previewOn = !tab.previewOn;
      pane.classList.toggle('split', tab.previewOn);
      preview.classList.toggle('json-tree', isJson && tab.previewOn);
      if (tab.previewOn) renderPreview();
      setTimeout(() => cm.refresh(), 30);
    };
    tab.onActivate = () => { cm.refresh(); if (tab.note) setStatus(tab.note); };
    tab.getPayload = () => ({ kind: 'text', text: cm.getValue() });
    tab.exportHtml = () => ((isMd && window.marked) ? marked.parse(cm.getValue()) : '<pre>' + escapeHtml(cm.getValue()) + '</pre>');

    setTimeout(() => cm.refresh(), 40);
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Word (DOCX) - Rich-Text
  // ---------------------------------------------------------------------------

  function buildDocx(tab, pane, data) {
    const bar = document.createElement('div');
    bar.className = 'rt-toolbar';

    const ed = document.createElement('div');
    ed.className = 'rt-editor';
    ed.contentEditable = 'true';
    ed.spellcheck = true;
    ed.lang = 'de';
    ed.innerHTML = data.html || '<p></p>';
    ed.addEventListener('input', () => { markDirty(tab); scheduleAutosave(tab); });

    const exec = (cmd, arg) => { ed.focus(); document.execCommand(cmd, false, arg || null); markDirty(tab); };

    function addBtn(label, title, fn, css) {
      const b = document.createElement('button');
      b.className = 'rt-btn'; b.textContent = label; b.title = title;
      if (css) b.style.cssText = css;
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', fn);
      bar.appendChild(b);
    }
    function addSep() { const s = document.createElement('span'); s.className = 'rt-sep'; bar.appendChild(s); }

    addBtn('B', 'Fett', () => exec('bold'), 'font-weight:700');
    addBtn('I', 'Kursiv', () => exec('italic'), 'font-style:italic');
    addBtn('U', 'Unterstrichen', () => exec('underline'), 'text-decoration:underline');
    addBtn('S', 'Durchgestrichen', () => exec('strikeThrough'), 'text-decoration:line-through');
    addSep();

    // Schriftgroesse
    const size = document.createElement('select');
    size.className = 'rt-select'; size.title = 'Schriftgröße';
    [['Größe', ''], ['Klein', '2'], ['Normal', '3'], ['Groß', '5'], ['Sehr groß', '6']]
      .forEach(([l, v]) => { const o = document.createElement('option'); o.textContent = l; o.value = v; size.appendChild(o); });
    size.addEventListener('mousedown', (e) => e.stopPropagation());
    size.addEventListener('change', () => { if (size.value) exec('fontSize', size.value); size.selectedIndex = 0; });
    bar.appendChild(size);

    // Textfarbe
    const color = document.createElement('input');
    color.type = 'color'; color.className = 'rt-color'; color.title = 'Textfarbe'; color.value = '#222222';
    color.addEventListener('input', () => exec('foreColor', color.value));
    bar.appendChild(color);
    addSep();

    addBtn('H1', 'Überschrift 1', () => exec('formatBlock', 'H1'));
    addBtn('H2', 'Überschrift 2', () => exec('formatBlock', 'H2'));
    addBtn('P', 'Absatz', () => exec('formatBlock', 'P'));
    addBtn('„ “', 'Zitat', () => exec('formatBlock', 'BLOCKQUOTE'));
    addSep();

    addBtn('⯇', 'Linksbündig', () => exec('justifyLeft'));
    addBtn('☰', 'Zentriert', () => exec('justifyCenter'));
    addBtn('⯈', 'Rechtsbündig', () => exec('justifyRight'));
    addSep();

    addBtn('• Liste', 'Aufzählung', () => exec('insertUnorderedList'));
    addBtn('1. Liste', 'Nummerierte Liste', () => exec('insertOrderedList'));
    addSep();

    addBtn('Tabelle', 'Tabelle einfügen', () => {
      const r = parseInt(prompt('Zeilen?', '3')) || 0;
      const c = parseInt(prompt('Spalten?', '3')) || 0;
      if (r < 1 || c < 1) return;
      let html = '<table style="border-collapse:collapse" border="1"><tbody>';
      for (let i = 0; i < r; i++) { html += '<tr>'; for (let j = 0; j < c; j++) html += '<td style="padding:6px 10px">&nbsp;</td>'; html += '</tr>'; }
      html += '</tbody></table><p></p>';
      exec('insertHTML', html);
    });
    addBtn('Bild', 'Bild einfügen', async () => {
      const paths = await window.api.openDialog();
      if (!paths || !paths.length) return;
      const d = await window.api.readFile(paths[0]);
      if (d && d.kind === 'image') exec('insertImage', d.dataUrl);
      else setStatus('Nur Bilddateien können eingefügt werden.');
    });

    pane.appendChild(bar);
    pane.appendChild(ed);

    tab.getPayload = () => ({ kind: 'docx', html: ed.innerHTML });
    tab.exportHtml = () => ed.innerHTML;
    if (data.messages && data.messages.length) {
      setStatus('Word-Dokument geöffnet (einige Stile wurden vereinfacht).');
    }
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Excel (XLSX) - editierbares Raster
  // ---------------------------------------------------------------------------

  // Tabellen-Logik (Formel-Engine + Hex-Dump) aus dem geteilten, getesteten Modul.
  // src/lib/formulas.js wird in index.html VOR renderer.js geladen (window.AOLib).
  const { colLetter, colIndexFromLetters, evalFormula, cellDisplay, hexDumpLines, filterSheet, formatXml } = window.AOLib;
  const { canvasToPdf, rectToPdf, pathToPdf } = window.AOPdf;
  const Tx = window.AOTools; // Werkzeuge + Befehlspalette (src/lib/tools.js)
  const Px = window.AOPdfText; // PDF-Text schreiben: Farbe/Schrift/Platzierung (src/lib/pdftext.js)

  function buildXlsx(tab, pane, data, opts) {
    opts = opts || {};
    tab.isCsv = !!opts.csv;
    tab.delimiter = opts.delimiter || ',';
    tab.sheets = (data.sheets && data.sheets.length ? data.sheets : [{ name: 'Tabelle1', data: [['']] }])
      .map((s) => ({
        name: s.name,
        data: s.data && s.data.length ? s.data.map((r) => r.slice()) : [['']],
        styles: s.styles ? Object.assign({}, s.styles) : {}
      }));
    tab.activeSheet = 0;
    tab.activeCell = null;

    const toolbar = document.createElement('div');
    toolbar.className = 'xlsx-toolbar';
    const addRow = mkBtn('+ Zeile', () => { sheet().data.push(new Array(maxCols()).fill('')); renderGrid(); markDirty(tab); });
    const addCol = mkBtn('+ Spalte', () => { sheet().data.forEach((r) => r.push('')); renderGrid(); markDirty(tab); });
    toolbar.appendChild(addRow);
    toolbar.appendChild(addCol);
    toolbar.appendChild(mkBtn('Diagramm', () => showChart()));

    // Zellformat (Fett / Textfarbe / Fuellung) fuer die zuletzt angeklickte Zelle
    function applyFormat(patch) {
      const ac = tab.activeCell;
      if (!ac) { setStatus('Erst eine Zelle anklicken, dann formatieren'); return; }
      const s = sheet();
      const key = ac.r + ',' + ac.c;
      const next = Object.assign({}, s.styles[key] || {}, patch);
      Object.keys(next).forEach((k) => { if (!next[k]) delete next[k]; });
      if (Object.keys(next).length) s.styles[key] = next; else delete s.styles[key];
      markDirty(tab); renderGrid();
    }
    const btnBold = mkBtn('F', () => {
      const ac = tab.activeCell; if (!ac) { setStatus('Erst eine Zelle anklicken'); return; }
      const cur = sheet().styles[ac.r + ',' + ac.c];
      applyFormat({ bold: !(cur && cur.bold) });
    });
    btnBold.style.fontWeight = 'bold'; btnBold.title = 'Fett (aktive Zelle)';
    const colorIn = document.createElement('input');
    colorIn.type = 'color'; colorIn.className = 'rt-color'; colorIn.title = 'Textfarbe'; colorIn.value = '#d6336c';
    colorIn.addEventListener('input', () => applyFormat({ color: colorIn.value.toUpperCase() }));
    const fillIn = document.createElement('input');
    fillIn.type = 'color'; fillIn.className = 'rt-color'; fillIn.title = 'Füllfarbe'; fillIn.value = '#fff3bf';
    fillIn.addEventListener('input', () => applyFormat({ fill: fillIn.value.toUpperCase() }));
    const btnClear = mkBtn('⌫ Format', () => {
      const ac = tab.activeCell; if (!ac) return;
      delete sheet().styles[ac.r + ',' + ac.c]; markDirty(tab); renderGrid();
    });
    btnClear.title = 'Formatierung der Zelle entfernen';
    toolbar.append(btnBold, colorIn, fillIn, btnClear);

    // Spaltenfilter (Logik test-driven in src/lib/formulas.js: filterSheet)
    tab.filterCol = 0;
    tab.filterQuery = '';
    const filterCol = document.createElement('select');
    filterCol.className = 'rt-select';
    filterCol.title = 'Spalte zum Filtern';
    const filterInput = document.createElement('input');
    filterInput.className = 'pdf-search';
    filterInput.placeholder = 'Filter: Text oder >100, <=50 ...';
    filterCol.addEventListener('change', () => { tab.filterCol = +filterCol.value || 0; renderGrid(); });
    filterInput.addEventListener('input', () => { tab.filterQuery = filterInput.value; renderGrid(); });
    toolbar.appendChild(filterCol);
    toolbar.appendChild(filterInput);

    const formulaHint = document.createElement('span');
    formulaHint.className = 'xlsx-hint';
    formulaHint.textContent = 'Formeln mit = · Filter pro Spalte';
    toolbar.appendChild(formulaHint);

    const sheetBar = document.createElement('div');
    sheetBar.className = 'sheet-bar';
    const gridWrap = document.createElement('div');
    gridWrap.className = 'grid-wrap';

    pane.appendChild(toolbar);
    pane.appendChild(sheetBar);
    pane.appendChild(gridWrap);

    function sheet() { return tab.sheets[tab.activeSheet]; }
    function maxCols() { return sheet().data.reduce((m, r) => Math.max(m, r.length), 1); }

    function renderSheetBar() {
      sheetBar.innerHTML = '';
      tab.sheets.forEach((s, i) => {
        const b = document.createElement('button');
        b.className = 'sheet-tab' + (i === tab.activeSheet ? ' active' : '');
        b.textContent = s.name;
        b.addEventListener('click', () => { tab.activeSheet = i; renderSheetBar(); renderGrid(); });
        sheetBar.appendChild(b);
      });
    }

    function renderGrid() {
      const s = sheet();
      const cols = maxCols();
      // Zeilen auf gleiche Spaltenzahl auffuellen
      s.data.forEach((r) => { while (r.length < cols) r.push(''); });

      // Filter-Spalten-Dropdown an aktuelle Spalten anpassen
      const prevCol = tab.filterCol;
      filterCol.innerHTML = '';
      for (let c = 0; c < cols; c++) {
        const o = document.createElement('option');
        const head = s.data[0] && s.data[0][c];
        o.value = String(c);
        o.textContent = colLetter(c) + (head ? ' (' + String(head).slice(0, 12) + ')' : '');
        filterCol.appendChild(o);
      }
      filterCol.value = String(Math.min(prevCol, cols - 1));
      tab.filterCol = +filterCol.value || 0;
      const filtering = !!(tab.filterQuery && tab.filterQuery.trim());

      const table = document.createElement('table');
      table.className = 'grid';

      const thead = document.createElement('thead');
      const htr = document.createElement('tr');
      const corner = document.createElement('th');
      corner.className = 'rowhead';
      htr.appendChild(corner);
      for (let c = 0; c < cols; c++) {
        const th = document.createElement('th');
        th.textContent = colLetter(c);
        th.style.cursor = 'pointer';
        th.title = 'Klicken: nach dieser Spalte sortieren';
        th.addEventListener('click', () => sortByColumn(c));
        htr.appendChild(th);
      }
      thead.appendChild(htr);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      s.data.forEach((row, r) => {
        // Filter: nicht passende Datenzeilen ausblenden (Kopfzeile bleibt)
        if (filtering && r !== 0 && filterSheet([s.data[0], row], tab.filterCol, tab.filterQuery).length < 2) return;
        const tr = document.createElement('tr');
        const rh = document.createElement('td');
        rh.className = 'rowhead';
        rh.textContent = r + 1;
        tr.appendChild(rh);
        for (let c = 0; c < cols; c++) {
          const td = document.createElement('td');
          const raw = row[c];
          const isFormula = typeof raw === 'string' && raw[0] === '=';
          td.className = 'cell' + (isFormula ? ' formula' : '');
          td.contentEditable = 'true';
          td.textContent = cellDisplay(raw, s.data);
          td.dataset.r = r;
          td.dataset.c = c;
          const st = s.styles[r + ',' + c];
          if (st) {
            if (st.bold) td.style.fontWeight = 'bold';
            if (st.color) td.style.color = st.color;
            if (st.fill) td.style.background = st.fill;
          }
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);

      // Beim Fokus die Roh-Eingabe (z.B. Formel) zeigen
      table.addEventListener('focusin', (e) => {
        const td = e.target;
        if (td.classList && td.classList.contains('cell')) {
          tab.activeCell = { r: +td.dataset.r, c: +td.dataset.c };
          const raw = s.data[+td.dataset.r][+td.dataset.c];
          td.textContent = raw != null ? raw : '';
        }
      });
      table.addEventListener('input', (e) => {
        const td = e.target;
        if (td.classList && td.classList.contains('cell')) {
          s.data[+td.dataset.r][+td.dataset.c] = td.textContent;
          markDirty(tab);
          scheduleAutosave(tab);
        }
      });
      // Beim Verlassen Formeln neu berechnen
      table.addEventListener('focusout', () => {
        if (s.data.some((rw) => rw.some((v) => typeof v === 'string' && v[0] === '='))) renderGrid();
      });

      gridWrap.innerHTML = '';
      gridWrap.appendChild(table);
    }

    let sortDir = {};
    function sortByColumn(c) {
      const s = sheet();
      sortDir[c] = sortDir[c] === 1 ? -1 : 1;
      const dir = sortDir[c];
      const header = s.data[0] || [];
      const body = s.data.slice(1);
      body.sort((ra, rb) => {
        const a = ra[c], b = rb[c];
        const na = parseFloat(String(a).replace(',', '.')), nb = parseFloat(String(b).replace(',', '.'));
        let cmp;
        if (!isNaN(na) && !isNaN(nb)) cmp = na - nb;
        else cmp = String(a == null ? '' : a).localeCompare(String(b == null ? '' : b), 'de');
        return cmp * dir;
      });
      s.data = [header].concat(body);
      markDirty(tab);
      renderGrid();
      setStatus('Sortiert nach Spalte ' + colLetter(c) + (dir > 0 ? ' ↑' : ' ↓'));
    }

    function showChart() {
      const s = sheet();
      const cols = maxCols();
      let valCol = -1;
      for (let c = 1; c < cols; c++) {
        if (s.data.slice(1).some((r) => r[c] !== '' && r[c] != null && !isNaN(parseFloat(String(r[c]).replace(',', '.'))))) { valCol = c; break; }
      }
      if (valCol < 0) { setStatus('Keine numerische Spalte für ein Diagramm gefunden'); return; }
      const rows = s.data.slice(1).filter((r) => (r[0] != null && r[0] !== '') || (r[valCol] != null && r[valCol] !== ''));
      const labels = rows.map((r) => String(r[0] == null ? '' : r[0]));
      const vals = rows.map((r) => parseFloat(String(r[valCol]).replace(',', '.')) || 0);
      if (!vals.length) { setStatus('Keine Daten für ein Diagramm'); return; }
      const max = Math.max(1, ...vals);
      const W = 480, H = 280, pad = 34, bw = (W - pad * 2) / vals.length;
      let bars = '';
      vals.forEach((v, i) => {
        const h = (v / max) * (H - pad * 2);
        const x = pad + i * bw + 4, y = H - pad - h;
        bars += `<rect x="${x}" y="${y}" width="${Math.max(2, bw - 8)}" height="${h}" rx="2" fill="var(--accent)"></rect>`;
        bars += `<text x="${x + (bw - 8) / 2}" y="${H - pad + 13}" font-size="10" text-anchor="middle" fill="var(--muted)">${escapeHtml(labels[i].slice(0, 9))}</text>`;
        bars += `<text x="${x + (bw - 8) / 2}" y="${y - 4}" font-size="10" text-anchor="middle" fill="var(--text)">${v}</text>`;
      });
      const title = (s.data[0] && s.data[0][valCol]) || ('Spalte ' + colLetter(valCol));
      showOverlay('Diagramm: ' + title, `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-height:60vh">${bars}<line x1="${pad}" y1="${H - pad}" x2="${W - pad + 10}" y2="${H - pad}" stroke="var(--line-2)"/></svg>`);
    }

    function mkBtn(label, fn) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = label;
      b.addEventListener('click', fn);
      return b;
    }

    if (tab.isCsv) sheetBar.style.display = 'none';
    renderSheetBar();
    renderGrid();
    tab.getPayload = () => (tab.isCsv
      ? { kind: 'csv', delimiter: tab.delimiter, sheets: [{ name: tab.sheets[0].name, data: tab.sheets[0].data }] }
      : { kind: 'xlsx', sheets: tab.sheets.map((s) => ({ name: s.name, data: s.data, styles: s.styles })) });
    tab.xlsxActions = {
      sort: sortByColumn, chart: showChart, recompute: renderGrid,
      setFilter: (col, q) => {
        tab.filterCol = col; tab.filterQuery = q;
        filterInput.value = q; filterCol.value = String(col);
        renderGrid();
      },
      setStyle: (r, c, st) => { sheet().styles[r + ',' + c] = st; tab.activeCell = { r, c }; markDirty(tab); renderGrid(); }
    };
  }

  // ---------------------------------------------------------------------------
  // Ansicht: PDF (ansehen + Seiten verwalten + markieren)
  // ---------------------------------------------------------------------------

  function bytesFromBase64(b64) {
    const raw = atob(b64);
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    return arr;
  }
  function base64FromBytes(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function buildPdf(tab, pane, data) {
    tab.readOnly = false;
    tab.pdfBytes = bytesFromBase64(data.base64);
    let scale = 1.1;
    let pdfDoc = null;
    let selectedPage = 0;
    let tool = 'none'; // 'none' | 'highlight' | 'draw' | 'note'
    tab.noteStyle = { sizePt: 14, color: '#d92620', family: 'standard' };
    const undoStack = []; // letzte pdfBytes-Staende vor jeder Annotation (max 20)

    const mkBtn = (label, title, fn) => {
      const b = document.createElement('button');
      b.className = 'btn'; b.textContent = label; if (title) b.title = title;
      b.addEventListener('click', fn);
      return b;
    };

    const toolbar = document.createElement('div');
    toolbar.className = 'pdf-toolbar';
    const info = document.createElement('span');
    info.textContent = 'Lade PDF ...';
    const search = document.createElement('input');
    search.className = 'pdf-search'; search.placeholder = 'Im PDF suchen ...';
    search.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(search.value); });
    const spacer = document.createElement('span'); spacer.style.flex = '1';
    const zoomLabel = document.createElement('span'); zoomLabel.className = 'pdf-zoom';
    function setTool(t, btn) {
      tool = (tool === t) ? 'none' : t;
      [btnHl, btnDraw, btnNote].forEach((b) => b.classList.remove('btn-primary'));
      if (tool !== 'none') btn.classList.add('btn-primary');
      body.classList.toggle('tool-mode', tool !== 'none');
      noteBar.hidden = tool !== 'note';
      const hint = { highlight: 'Markieren: Bereich aufziehen', draw: 'Zeichnen: mit gedrückter Maus ziehen', note: 'Notiz: auf die Seite klicken, dann tippen' };
      setStatus(tool === 'none' ? 'Werkzeug aus' : hint[tool]);
    }
    const btnHl = mkBtn('Markieren', 'Bereich gelb markieren', () => setTool('highlight', btnHl));
    const btnDraw = mkBtn('Zeichnen', 'Freihand zeichnen', () => setTool('draw', btnDraw));
    const btnNote = mkBtn('Notiz', 'Text-Notiz setzen', () => setTool('note', btnNote));

    toolbar.append(
      info, search, spacer,
      mkBtn('−', 'Verkleinern', () => { scale = Math.max(0.4, scale - 0.15); renderPages(); }),
      zoomLabel,
      mkBtn('+', 'Vergrößern', () => { scale = Math.min(3, scale + 0.15); renderPages(); }),
      mkBtn('⟳ Drehen', 'Seite drehen', () => guard(rotatePage)),
      mkBtn('Löschen', 'Seite löschen', () => guard(deletePage)),
      mkBtn('Extrahieren', 'Seite als neue PDF', () => guard(extractPage)),
      mkBtn('Zusammenführen', 'Weitere PDF anhängen', () => guard(mergePdf)),
      mkBtn('Teilen', 'Aktuelle Seite herauslösen', () => guard(extractPage)),
      btnHl, btnDraw, btnNote,
      mkBtn('Rückgängig', 'Letzte Annotation zurücknehmen', () => guard(undoPdf)),
      mkBtn('Formular', 'Formularfelder ausfüllen', () => guard(openForm)),
      mkBtn('Text exportieren', 'Gesamten Text als Notiz', () => guard(exportText))
    );

    // Stil-Leiste fuer das Schreiben (nur sichtbar bei aktivem Notiz-Werkzeug)
    const noteBar = document.createElement('div');
    noteBar.className = 'pdf-note-bar';
    noteBar.hidden = true;
    const nbLabel = document.createElement('span'); nbLabel.className = 'nb-label'; nbLabel.textContent = 'Text schreiben:';
    const sizeIn = document.createElement('input');
    sizeIn.type = 'number'; sizeIn.min = '6'; sizeIn.max = '96'; sizeIn.value = String(tab.noteStyle.sizePt);
    sizeIn.className = 'nb-size'; sizeIn.title = 'Schriftgröße (pt)';
    sizeIn.addEventListener('change', () => { tab.noteStyle.sizePt = Math.max(6, Math.min(96, parseInt(sizeIn.value) || 14)); });
    const colorIn = document.createElement('input');
    colorIn.type = 'color'; colorIn.value = tab.noteStyle.color; colorIn.className = 'nb-color'; colorIn.title = 'Textfarbe';
    colorIn.addEventListener('input', () => { tab.noteStyle.color = colorIn.value; });
    const fontSel = document.createElement('select');
    fontSel.className = 'nb-font'; fontSel.title = 'Schriftart';
    [['standard', 'Standard'], ['serif', 'Serif'], ['mono', 'Mono']].forEach(([v, t]) => {
      const o = document.createElement('option'); o.value = v; o.textContent = t; fontSel.appendChild(o);
    });
    fontSel.value = tab.noteStyle.family;
    fontSel.addEventListener('change', () => { tab.noteStyle.family = fontSel.value; });
    const nbHint = document.createElement('span'); nbHint.className = 'nb-hint'; nbHint.textContent = 'auf die Seite klicken → tippen → Setzen (Strg+Enter)';
    noteBar.append(nbLabel, sizeIn, colorIn, fontSel, nbHint);

    const body = document.createElement('div');
    body.className = 'pdf-body';
    const thumbs = document.createElement('div');
    thumbs.className = 'pdf-thumbs';
    const cont = document.createElement('div');
    cont.className = 'pdf-pages';
    body.append(thumbs, cont);
    pane.appendChild(toolbar);
    pane.appendChild(noteBar);
    pane.appendChild(body);

    async function guard(fn) {
      try { await fn(); } catch (e) { setStatus('PDF-Aktion fehlgeschlagen: ' + e.message); }
    }

    async function reload() {
      pdfDoc = await pdfjsLib.getDocument({ data: tab.pdfBytes.slice() }).promise;
      info.textContent = pdfDoc.numPages + ' Seite(n)';
      if (selectedPage >= pdfDoc.numPages) selectedPage = pdfDoc.numPages - 1;
      await renderThumbs();
      await renderPages();
    }

    async function renderThumbs() {
      thumbs.innerHTML = '';
      for (let n = 1; n <= pdfDoc.numPages; n++) {
        const page = await pdfDoc.getPage(n);
        const vp = page.getViewport({ scale: 0.2 });
        const c = document.createElement('canvas');
        c.className = 'pdf-thumb' + (n - 1 === selectedPage ? ' selected' : '');
        c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        const wrap = document.createElement('div');
        wrap.className = 'pdf-thumb-wrap' + (n - 1 === selectedPage ? ' selected' : '');
        wrap.draggable = true;
        const num = document.createElement('span'); num.className = 'pdf-thumb-num'; num.textContent = n;
        wrap.append(c, num);
        const idx = n - 1;
        wrap.addEventListener('click', () => { selectedPage = idx; markSelected(); scrollToPage(idx); });
        wrap.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/pdf-page', String(idx)));
        wrap.addEventListener('dragover', (e) => { e.preventDefault(); wrap.classList.add('drag-over'); });
        wrap.addEventListener('dragleave', () => wrap.classList.remove('drag-over'));
        wrap.addEventListener('drop', (e) => {
          e.preventDefault(); wrap.classList.remove('drag-over');
          const from = parseInt(e.dataTransfer.getData('text/pdf-page'));
          if (!isNaN(from) && from !== idx) guard(() => reorderPages(from, idx));
        });
        thumbs.appendChild(wrap);
      }
    }

    function markSelected() {
      [...thumbs.children].forEach((w, i) => {
        w.classList.toggle('selected', i === selectedPage);
        const c = w.querySelector('canvas'); if (c) c.classList.toggle('selected', i === selectedPage);
      });
    }

    function scrollToPage(idx) {
      const el = cont.children[idx];
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    async function renderPages() {
      if (!pdfDoc) return;
      zoomLabel.textContent = Math.round(scale * 100) + '%';
      cont.innerHTML = '';
      for (let n = 1; n <= pdfDoc.numPages; n++) {
        const page = await pdfDoc.getPage(n);
        const viewport = page.getViewport({ scale });
        const wrap = document.createElement('div');
        wrap.className = 'pdf-page-wrap';
        wrap.style.width = viewport.width + 'px';
        wrap.style.height = viewport.height + 'px';
        const canvas = document.createElement('canvas');
        canvas.className = 'pdf-page';
        canvas.width = viewport.width; canvas.height = viewport.height;
        wrap.appendChild(canvas);
        cont.appendChild(wrap);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        attachTools(wrap, n - 1);
      }
    }

    // Werkzeuge: Markieren (Rechteck), Zeichnen (Freihand), Notiz (Text) - ins PDF gebacken
    function attachTools(wrap, pageIndex) {
      let start = null, preview = null, drawing = null, svg = null;
      const at = (e) => { const r = wrap.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

      wrap.addEventListener('mousedown', (e) => {
        if (tool === 'none') return;
        e.preventDefault();
        const pt = at(e);
        if (tool === 'highlight') {
          start = pt;
          preview = document.createElement('div'); preview.className = 'hl-preview'; wrap.appendChild(preview);
        } else if (tool === 'draw') {
          drawing = [pt];
          svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('class', 'draw-preview');
          svg.setAttribute('width', wrap.clientWidth); svg.setAttribute('height', wrap.clientHeight);
          const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
          poly.setAttribute('fill', 'none'); poly.setAttribute('stroke', '#e0322f'); poly.setAttribute('stroke-width', '2');
          svg.appendChild(poly); svg._poly = poly; wrap.appendChild(svg);
        } else if (tool === 'note') {
          openNoteEditor(wrap, pageIndex, pt);
        }
      });
      wrap.addEventListener('mousemove', (e) => {
        const p = at(e);
        if (preview && start) {
          preview.style.left = Math.min(start.x, p.x) + 'px'; preview.style.top = Math.min(start.y, p.y) + 'px';
          preview.style.width = Math.abs(p.x - start.x) + 'px'; preview.style.height = Math.abs(p.y - start.y) + 'px';
        } else if (drawing && svg) {
          drawing.push(p);
          svg._poly.setAttribute('points', drawing.map((q) => q.x + ',' + q.y).join(' '));
        }
      });
      wrap.addEventListener('mouseup', (e) => {
        const end = at(e);
        if (preview && start) {
          preview.remove(); const rect = start; start = null; preview = null;
          if (Math.abs(end.x - rect.x) > 5 && Math.abs(end.y - rect.y) > 5)
            guard(() => bakeHighlight(pageIndex, { x0: rect.x, y0: rect.y, x1: end.x, y1: end.y }));
        } else if (drawing && svg) {
          const pts = drawing; svg.remove(); drawing = null; svg = null;
          if (pts.length > 1) guard(() => bakeDraw(pageIndex, pts));
        }
      });
      wrap.addEventListener('mouseleave', () => {
        if (preview) { preview.remove(); preview = null; start = null; }
        if (svg) { svg.remove(); svg = null; drawing = null; }
      });
    }

    function pushUndo() {
      undoStack.push(tab.pdfBytes.slice());
      if (undoStack.length > 20) undoStack.shift();
    }
    async function undoPdf() {
      if (!undoStack.length) { setStatus('Nichts zum Rückgängigmachen'); return; }
      tab.pdfBytes = undoStack.pop(); markDirty(tab); await reload();
      setStatus('Annotation zurückgenommen');
    }

    async function bakeHighlight(pageIndex, rc) {
      pushUndo();
      const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
      const pg = src.getPage(pageIndex);
      const r = rectToPdf(rc, scale, pg.getHeight());
      pg.drawRectangle({ x: r.x, y: r.y, width: r.width, height: r.height, color: PDFLib.rgb(1, 0.9, 0.2), opacity: 0.4 });
      tab.pdfBytes = await src.save(); markDirty(tab); await reload();
      setStatus('Markierung hinzugefügt');
    }

    async function bakeDraw(pageIndex, points) {
      pushUndo();
      const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
      const pg = src.getPage(pageIndex);
      const pts = pathToPdf(points, scale, pg.getHeight());
      for (let i = 1; i < pts.length; i++) {
        pg.drawLine({ start: pts[i - 1], end: pts[i], thickness: 2 / scale, color: PDFLib.rgb(0.88, 0.2, 0.18) });
      }
      tab.pdfBytes = await src.save(); markDirty(tab); await reload();
      setStatus('Zeichnung hinzugefügt');
    }

    // Schwebenden, ziehbaren Text-Editor an der Klickposition oeffnen.
    function openNoteEditor(wrap, pageIndex, pt) {
      const existing = wrap.querySelector('.pdf-note-edit');
      if (existing) existing.remove();
      const st = tab.noteStyle;
      const ed = document.createElement('div');
      ed.className = 'pdf-note-edit';
      ed.style.left = pt.x + 'px';
      ed.style.top = pt.y + 'px';
      const fam = { standard: 'Helvetica, Arial, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'Consolas, monospace' };
      const head = document.createElement('div');
      head.className = 'pne-head';
      const grip = document.createElement('span'); grip.className = 'pne-grip'; grip.textContent = '↕ ziehen';
      const setBtn = document.createElement('button'); setBtn.className = 'btn pne-set'; setBtn.textContent = 'Setzen';
      const cancelBtn = document.createElement('button'); cancelBtn.className = 'btn pne-cancel'; cancelBtn.textContent = '✕';
      head.append(grip, setBtn, cancelBtn);
      const ta = document.createElement('textarea');
      ta.className = 'pne-text'; ta.rows = 1; ta.placeholder = 'Text ...';
      ta.style.fontFamily = fam[st.family] || fam.standard;
      ta.style.fontSize = (st.sizePt * scale) + 'px';
      ta.style.color = st.color;
      ta.style.lineHeight = '1.3';
      ed.append(head, ta);
      wrap.appendChild(ed);
      ta.focus();
      const autosize = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
      ta.addEventListener('input', autosize); autosize();

      function commit() {
        const text = ta.value;
        const r = wrap.getBoundingClientRect();
        const tr = ta.getBoundingClientRect();
        const finalPt = { x: tr.left - r.left + 4, y: tr.top - r.top + 2 };
        ed.remove();
        if (text.trim()) guard(() => bakeNoteMulti(pageIndex, finalPt, text, Object.assign({}, st)));
      }
      setBtn.addEventListener('click', commit);
      cancelBtn.addEventListener('click', () => ed.remove());
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); ed.remove(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commit(); }
      });
      // Ziehen ueber den Kopf-Griff
      grip.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const r = wrap.getBoundingClientRect();
        const offX = e.clientX - ed.getBoundingClientRect().left;
        const offY = e.clientY - ed.getBoundingClientRect().top;
        const move = (ev) => {
          ed.style.left = Math.max(0, ev.clientX - r.left - offX) + 'px';
          ed.style.top = Math.max(0, ev.clientY - r.top - offY) + 'px';
        };
        const up = () => { document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up); };
        document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
      });
    }

    // Mehrzeiligen, gestylten Text ins PDF backen (Groesse/Farbe/Schrift aus style).
    async function bakeNoteMulti(pageIndex, pt, text, style) {
      pushUndo();
      const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
      const pg = src.getPage(pageIndex);
      const font = await src.embedFont(PDFLib.StandardFonts[Px.fontFamilyToStandard(style.family)]);
      const col = Px.parseColorToRgb(style.color);
      const lines = Px.layoutTextLines(text, {
        x: pt.x, y: pt.y, scale, pageHeight: pg.getHeight(), sizePt: style.sizePt, lineGap: 1.3
      });
      lines.forEach((l) => {
        if (l.text === '') return;
        pg.drawText(l.text, { x: l.x, y: l.y, size: l.size, font, color: PDFLib.rgb(col.r, col.g, col.b) });
      });
      tab.pdfBytes = await src.save(); markDirty(tab); await reload();
      setStatus('Text geschrieben (' + lines.length + ' Zeile' + (lines.length > 1 ? 'n' : '') + ')');
    }

    async function openForm() {
      const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
      const form = src.getForm();
      const fields = form.getFields();
      if (!fields.length) { setStatus('Dieses PDF hat keine Formularfelder.'); return; }
      const rows = fields.map((f, i) => {
        const name = f.getName();
        const type = f.constructor.name.replace('PDF', '');
        let cur = '';
        try { if (typeof f.getText === 'function') cur = f.getText() || ''; } catch (e) {}
        const isCheck = type.includes('CheckBox');
        const checked = isCheck && typeof f.isChecked === 'function' && f.isChecked();
        const input = isCheck
          ? `<input type="checkbox" data-fi="${i}" ${checked ? 'checked' : ''}>`
          : `<input type="text" data-fi="${i}" value="${escapeHtml(cur)}" style="width:60%">`;
        return `<div class="form-row"><label>${escapeHtml(name)} <span class="form-type">${escapeHtml(type)}</span></label>${input}</div>`;
      }).join('');
      showOverlay('Formular ausfüllen (' + fields.length + ' Felder)',
        rows + '<button class="btn btn-primary form-apply">Übernehmen &amp; speichern</button>');
      const ov = document.querySelector('.overlay:last-child');
      ov.querySelector('.form-apply').addEventListener('click', async () => {
        ov.querySelectorAll('[data-fi]').forEach((el) => {
          const f = fields[+el.dataset.fi];
          try {
            if (el.type === 'checkbox') { el.checked ? f.check() : f.uncheck(); }
            else if (typeof f.setText === 'function') { f.setText(el.value); }
          } catch (e) {}
        });
        tab.pdfBytes = await src.save(); markDirty(tab); ov.remove(); await reload();
        setStatus('Formular gespeichert');
      });
    }

    async function rotatePage() {
      const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
      const pg = src.getPage(selectedPage);
      pg.setRotation(PDFLib.degrees((pg.getRotation().angle + 90) % 360));
      tab.pdfBytes = await src.save(); markDirty(tab); await reload();
      setStatus('Seite ' + (selectedPage + 1) + ' gedreht');
    }

    async function deletePage() {
      const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
      if (src.getPageCount() <= 1) { setStatus('Die letzte Seite kann nicht gelöscht werden'); return; }
      src.removePage(selectedPage);
      tab.pdfBytes = await src.save(); markDirty(tab);
      selectedPage = Math.max(0, selectedPage - 1); await reload();
      setStatus('Seite gelöscht');
    }

    async function extractPage() {
      const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
      const out = await PDFLib.PDFDocument.create();
      const [p] = await out.copyPages(src, [selectedPage]);
      out.addPage(p);
      const bytes = await out.save();
      openSynthetic('Seite-' + (selectedPage + 1) + '.pdf', 'pdf', { kind: 'pdf', base64: base64FromBytes(bytes) });
    }

    async function mergePdf() {
      const paths = await window.api.openDialog();
      if (!paths) return;
      for (const p of paths) {
        if (extname(p) !== 'pdf') continue;
        const d = await window.api.readFile(p);
        if (!d || d.kind !== 'pdf') continue;
        const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
        const add = await PDFLib.PDFDocument.load(bytesFromBase64(d.base64));
        const copied = await src.copyPages(add, add.getPageIndices());
        copied.forEach((pg) => src.addPage(pg));
        tab.pdfBytes = await src.save(); markDirty(tab);
      }
      await reload();
      setStatus('PDF(s) angehängt');
    }

    async function exportText() {
      let out = '';
      for (let n = 1; n <= pdfDoc.numPages; n++) {
        const page = await pdfDoc.getPage(n);
        const tc = await page.getTextContent();
        out += tc.items.map((i) => i.str).join(' ') + '\n\n';
      }
      openSynthetic((tab.name.replace(/\.pdf$/i, '') || 'pdf') + '.txt', 'text', { kind: 'text', text: out.trim(), language: null });
    }

    async function doSearch(q) {
      if (!q) return;
      const needle = q.toLowerCase();
      for (let n = 1; n <= pdfDoc.numPages; n++) {
        const page = await pdfDoc.getPage(n);
        const tc = await page.getTextContent();
        if (tc.items.map((i) => i.str).join(' ').toLowerCase().includes(needle)) {
          selectedPage = n - 1; markSelected(); scrollToPage(n - 1);
          setStatus('Gefunden auf Seite ' + n); return;
        }
      }
      setStatus('Nicht gefunden: ' + q);
    }

    async function reorderPages(from, to) {
      const src = await PDFLib.PDFDocument.load(tab.pdfBytes);
      const out = await PDFLib.PDFDocument.create();
      const order = [...Array(src.getPageCount()).keys()];
      const [m] = order.splice(from, 1); order.splice(to, 0, m);
      const copied = await out.copyPages(src, order);
      copied.forEach((p) => out.addPage(p));
      tab.pdfBytes = await out.save(); markDirty(tab);
      selectedPage = to; await reload();
      setStatus('Seiten neu sortiert');
    }

    (async () => {
      try { await reload(); }
      catch (err) { info.textContent = 'PDF konnte nicht geladen werden: ' + err.message; }
    })();

    tab.getPayload = () => ({ kind: 'pdf', base64: base64FromBytes(tab.pdfBytes) });
    tab.pdfActions = {
      rotate: () => guard(rotatePage), del: () => guard(deletePage),
      extract: () => guard(extractPage), merge: () => guard(mergePdf),
      exportText: () => guard(exportText), search: (q) => doSearch(q),
      select: (i) => { selectedPage = i; markSelected(); },
      pages: () => (pdfDoc ? pdfDoc.numPages : 0),
      form: () => guard(openForm),
      undo: () => guard(undoPdf),
      undoCount: () => undoStack.length,
      testDraw: () => guard(() => bakeDraw(selectedPage, [{ x: 70, y: 70 }, { x: 160, y: 150 }, { x: 250, y: 90 }])),
      testNote: (text, style) => guard(() => bakeNoteMulti(selectedPage, { x: 90, y: 90 },
        text || 'Test-Notiz', Object.assign({ sizePt: 14, color: '#d92620', family: 'standard' }, style || {})))
    };
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Bild (nur Anzeige)
  // ---------------------------------------------------------------------------

  function buildImage(tab, pane, data) {
    tab.readOnly = true;
    const wrap = document.createElement('div');
    wrap.className = 'image-pane';
    const img = document.createElement('img');
    img.src = data.dataUrl;
    wrap.appendChild(img);
    pane.appendChild(wrap);
    tab.getPayload = () => null;
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Audio / Video
  // ---------------------------------------------------------------------------

  function buildMedia(tab, pane, data) {
    tab.readOnly = true;
    const wrap = document.createElement('div');
    wrap.className = 'media-pane';
    const el = document.createElement(data.mediaType === 'video' ? 'video' : 'audio');
    el.src = data.dataUrl;
    el.controls = true;
    if (data.mediaType === 'audio') el.style.width = '70%';
    wrap.appendChild(el);
    pane.appendChild(wrap);
    tab.getPayload = () => null;
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Archiv (ZIP / EPUB / JAR)
  // ---------------------------------------------------------------------------

  function buildZip(tab, pane, data) {
    tab.readOnly = true;
    const bar = document.createElement('div');
    bar.className = 'pdf-toolbar';
    bar.innerHTML = `<span>${data.entries.length} Eintrag(e) · Doppelklick öffnet einen Eintrag</span>`;
    const list = document.createElement('div');
    list.className = 'zip-list';

    data.entries.forEach((entry) => {
      const row = document.createElement('div');
      row.className = 'zip-row';
      const kb = entry.size ? (entry.size / 1024).toFixed(1) + ' KB' : '';
      row.innerHTML = `<span class="zip-name">${escapeHtml(entry.name)}</span><span class="zip-size">${kb}</span>`;
      row.title = 'Doppelklick: öffnen';
      row.addEventListener('dblclick', async () => {
        setStatus('Entpacke ' + basename(entry.name) + ' ...');
        const res = await window.api.zipExtract({ zipPath: tab.path, entryName: entry.name });
        if (res && res.ok) openPath(res.path);
        else setStatus('Konnte Eintrag nicht öffnen: ' + (res && res.error));
      });
      list.appendChild(row);
    });

    pane.appendChild(bar);
    pane.appendChild(list);
    tab.getPayload = () => null;
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Hex (Binärdateien)
  // ---------------------------------------------------------------------------

  function buildHex(tab, pane, data) {
    tab.readOnly = true;
    const bar = document.createElement('div');
    bar.className = 'pdf-toolbar';
    const kb = (data.size / 1024).toFixed(1);
    bar.innerHTML = `<span>Binärdatei · ${kb} KB${data.truncated ? ' (erste 256 KB)' : ''}</span>`;

    const raw = atob(data.base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

    const pre = document.createElement('pre');
    pre.className = 'hex-view';
    pre.textContent = hexDumpLines(bytes).join('\n');

    pane.appendChild(bar);
    pane.appendChild(pre);
    tab.getPayload = () => null;
  }

  // ---------------------------------------------------------------------------
  // Speichern
  // ---------------------------------------------------------------------------

  function filtersForKind(kind, path) {
    switch (kind) {
      case 'docx': return [{ name: 'Word-Dokument', extensions: ['docx'] }];
      case 'xlsx': return [{ name: 'Excel-Tabelle', extensions: ['xlsx'] }];
      case 'csv': return [{ name: 'CSV-Datei', extensions: ['csv'] }, { name: 'TSV-Datei', extensions: ['tsv'] }];
      case 'pdf': return [{ name: 'PDF-Dokument', extensions: ['pdf'] }];
      case 'text': {
        const ext = extname(path) || 'txt';
        return [{ name: 'Aktueller Typ', extensions: [ext] }, { name: 'Textdatei', extensions: ['txt'] }, { name: 'Alle Dateien', extensions: ['*'] }];
      }
      default: return [{ name: 'Alle Dateien', extensions: ['*'] }];
    }
  }

  async function saveActive() {
    const tab = current();
    if (!tab) return;
    if (tab.readOnly) { setStatus(tab.name + ' ist schreibgeschuetzt (nur Ansicht).'); return; }
    if (!tab.path || tab.untitled) return saveAsActive();
    await writeTab(tab, tab.path);
  }

  async function saveAsActive() {
    const tab = current();
    if (!tab || tab.readOnly) return;
    const extByKind = { docx: '.docx', xlsx: '.xlsx', csv: '.csv', pdf: '.pdf' };
    const def = tab.path || (tab.name.includes('.') ? tab.name : tab.name + (extByKind[tab.kind] || '.txt'));
    const filePath = await window.api.saveDialog({ defaultPath: def, filters: filtersForKind(tab.kind, def) });
    if (!filePath) return;
    const ok = await writeTab(tab, filePath);
    if (ok) {
      tab.path = filePath;
      tab.name = basename(filePath);
      tab.untitled = false;
      addRecent(filePath);
      renderTabs();
    }
  }

  async function writeTab(tab, filePath) {
    const payload = tab.getPayload();
    if (!payload) { setStatus('Dieser Typ kann nicht gespeichert werden.'); return false; }
    setStatus('Speichere ' + basename(filePath) + ' ...');
    const res = await window.api.writeFile(Object.assign({ filePath }, payload));
    if (res && res.ok) {
      markDirty(tab, false);
      setStatus(basename(filePath) + ' gespeichert');
      return true;
    }
    alert('Speichern fehlgeschlagen: ' + (res && res.error ? res.error : 'unbekannter Fehler'));
    setStatus('Fehler beim Speichern');
    return false;
  }

  // ---------------------------------------------------------------------------
  // Zuletzt geoeffnet
  // ---------------------------------------------------------------------------

  function getRecent() {
    try { return JSON.parse(localStorage.getItem('recent') || '[]'); } catch (e) { return []; }
  }
  function addRecent(filePath) {
    let r = getRecent().filter((p) => p !== filePath);
    r.unshift(filePath);
    r = r.slice(0, 15);
    localStorage.setItem('recent', JSON.stringify(r));
    renderRecent();
  }
  function renderRecent() {
    const r = getRecent();
    els.recent.innerHTML = '';
    if (!r.length) { els.recent.innerHTML = '<div class="muted">Noch nichts geöffnet</div>'; return; }
    r.forEach((p) => {
      const item = document.createElement('button');
      item.className = 'recent-item';
      item.title = p;
      const name = document.createElement('span');
      name.className = 'ri-name';
      name.textContent = basename(p);
      const pathEl = document.createElement('span');
      pathEl.className = 'ri-path';
      pathEl.textContent = p;
      item.append(name, pathEl);
      item.addEventListener('click', () => openPath(p));
      els.recent.appendChild(item);
    });
  }

  // ---------------------------------------------------------------------------
  // Theme
  // ---------------------------------------------------------------------------

  // ---- Design / Theme ----
  function applyDesign() {
    document.body.dataset.theme = state.theme;
    document.body.dataset.accent = state.accent;
    document.body.classList.toggle('light', state.theme === 'hell');
    const cmTheme = isDarkTheme() ? 'material-darker' : 'default';
    state.tabs.forEach((t) => { if (t.cm) t.cm.setOption('theme', cmTheme); });
  }
  function setTheme(name) { state.theme = name; localStorage.setItem('theme', name); applyDesign(); setStatus('Design: ' + name); }
  function setAccent(name) { state.accent = name; localStorage.setItem('accent', name); applyDesign(); }
  function toggleTheme() { setTheme(isDarkTheme() ? 'hell' : 'dunkel'); }

  // ---- Auto-Speichern ----
  function scheduleAutosave(tab) {
    if (!state.autosave || !tab || !tab.path || tab.readOnly) return;
    clearTimeout(state.autosaveTimers[tab.id]);
    state.autosaveTimers[tab.id] = setTimeout(() => { if (tab.dirty) writeTab(tab, tab.path); }, 1200);
  }
  function setAutosave(on) {
    state.autosave = on;
    localStorage.setItem('autosave', on ? '1' : '0');
    els.statusAutosave.hidden = !on;
    if (on) scheduleAutosave(current());
  }

  // ---- Sitzung wiederherstellen ----
  function saveSession() {
    const open = state.tabs.filter((t) => t.path).map((t) => ({ path: t.path, pinned: !!t.pinned }));
    localStorage.setItem('session', JSON.stringify(open));
  }
  async function restoreSession() {
    let sess;
    try { sess = JSON.parse(localStorage.getItem('session') || '[]'); } catch (e) { sess = []; }
    for (const item of sess) {
      await openPath(item.path, true);
      const t = state.tabs.find((x) => x.path === item.path);
      if (t && item.pinned) t.pinned = true;
    }
    renderTabs();
  }

  // ---- Aktionen ----
  function doFind() { const t = current(); if (t && t.cm) { t.cm.focus(); t.cm.execCommand('find'); } }
  function doReplace() { const t = current(); if (t && t.cm) { t.cm.focus(); t.cm.execCommand('replace'); } }
  function doPrint() { window.print(); }
  function toggleZen() { document.body.classList.toggle('zen'); const t = current(); if (t && t.cm) setTimeout(() => t.cm.refresh(), 50); }
  function toggleCheatsheet() { els.cheatsheet.hidden = !els.cheatsheet.hidden; }
  function togglePreview() { const t = current(); if (t && t.togglePreview) t.togglePreview(); }

  // Generisches Overlay (z.B. Diagramm) - schliesst per Klick auf Rand oder Button
  function showOverlay(title, innerHtml) {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = '<div class="overlay-card"><h2>' + escapeHtml(title) + '</h2><div class="ov-body">' + innerHtml + '</div><button class="btn ov-close">Schließen</button></div>';
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.classList.contains('ov-close')) ov.remove(); });
    document.body.appendChild(ov);
  }

  async function exportAs(format) {
    const tab = current();
    if (!tab || !tab.exportHtml) { setStatus('Export für diesen Tab nicht möglich'); return; }
    const html = tab.exportHtml();
    const base = (tab.name || 'export').replace(/\.[^.]+$/, '');
    const ext = ({ pdf: 'pdf', html: 'html', docx: 'docx' })[format] || 'pdf';
    const filePath = await window.api.saveDialog({
      defaultPath: base + '.' + ext,
      filters: [{ name: format.toUpperCase(), extensions: [ext] }]
    });
    if (!filePath) return;
    setStatus('Exportiere als ' + format.toUpperCase() + ' ...');
    const res = await window.api.exportAs({ format, html, filePath });
    setStatus(res && res.ok ? 'Exportiert: ' + basename(filePath) : 'Export fehlgeschlagen: ' + (res && res.error));
  }

  async function reopenWithEncoding(enc) {
    const tab = current();
    if (!tab || !tab.cm || !tab.path) { setStatus('Zeichensatz nur für gespeicherte Textdateien möglich'); return; }
    const d = await window.api.readFile(tab.path, enc);
    if (d && d.kind === 'text') { tab.cm.setValue(d.text); updateStats(); setStatus('Neu geladen als ' + enc.toUpperCase()); }
  }

  async function showAbout() {
    const i = await window.api.appInfo();
    showOverlay('Über Der alles Öffner',
      '<p style="line-height:1.9">Version <b>' + i.version + '</b><br>Electron ' + i.electron + '<br>Chrome ' + i.chrome + '<br>Node ' + i.node +
      '</p><p style="color:var(--muted)">Universal-Datei-Editor für Text, Code, Office (Word/Excel) und PDF.</p>');
  }

  async function checkUpdate() {
    setStatus('Suche nach Updates ...');
    const r = await window.api.checkUpdate();
    if (!r) return;
    if (r.status === 'dev') {
      showOverlay('Nach Updates suchen',
        '<p>Installierte Version: <b>' + r.current + '</b></p>' +
        '<p style="color:var(--muted);line-height:1.6">Die Update-Prüfung ist nur in der installierten App aktiv (nicht im Entwicklungsmodus).</p>');
    } else if (r.status === 'available') {
      showOverlay('Update verfügbar',
        '<p>Neue Version <b>' + escapeHtml(r.version) + '</b> verfügbar (installiert: ' + escapeHtml(r.current) + ').</p>' +
        '<button class="btn btn-primary up-dl">Herunterladen &amp; installieren</button>');
      const ov = document.querySelector('.overlay:last-child');
      ov.querySelector('.up-dl').addEventListener('click', async () => {
        setStatus('Lade Update ...'); ov.remove();
        const d = await window.api.downloadUpdate();
        if (!d || !d.ok) setStatus('Update fehlgeschlagen: ' + (d && d.error));
      });
    } else if (r.status === 'current') {
      showOverlay('Aktuell', '<p>Du hast bereits die neueste Version (<b>' + escapeHtml(r.current) + '</b>).</p>');
    } else {
      showOverlay('Nach Updates suchen',
        '<p>Es konnte nicht nach Updates gesucht werden.</p>' +
        '<p style="color:var(--muted);line-height:1.6">' + escapeHtml(r.error || '') +
        '<br>Vermutlich ist noch kein Release-Server (GitHub Releases) eingerichtet — siehe README.</p>');
    }
    setStatus('Bereit');
  }

  async function formatActive() {
    const tab = current();
    if (!tab || !tab.cm || tab.readOnly) return;
    if (tab.formatExt === 'xml' || tab.formatExt === 'svg') {
      const cur = tab.cm.getCursor();
      tab.cm.setValue(formatXml(tab.cm.getValue()));
      tab.cm.setCursor(cur);
      setStatus('XML formatiert ✓');
      return;
    }
    const parser = prettierParser(tab.formatExt);
    if (!parser) { setStatus('Formatieren für diesen Dateityp nicht möglich'); return; }
    setStatus('Formatiere ...');
    const res = await window.api.formatCode({ text: tab.cm.getValue(), parser });
    if (res && res.ok) {
      const cur = tab.cm.getCursor();
      tab.cm.setValue(res.text);
      tab.cm.setCursor(cur);
      setStatus('Formatiert ✓');
    } else {
      setStatus('Formatieren fehlgeschlagen: ' + (res && res.error ? res.error : 'unbekannt'));
    }
  }

  // ---------------------------------------------------------------------------
  // Werkzeuge (Text/Code) + Befehlspalette
  // ---------------------------------------------------------------------------

  // Wendet eine reine Text-Transformation auf die Auswahl (oder, ohne Auswahl,
  // das ganze Dokument) im aktiven Text-/Code-Editor an.
  function applyToEditor(fn, label) {
    const tab = current();
    if (!tab || !tab.cm || tab.readOnly) { setStatus('Werkzeug nur im Text-/Code-Editor möglich'); return; }
    const cm = tab.cm;
    const sel = cm.getSelection();
    const input = sel || cm.getValue();
    let out;
    try { out = fn(input); }
    catch (e) { setStatus((label || 'Werkzeug') + ' fehlgeschlagen: ' + e.message); return; }
    if (sel) { cm.replaceSelection(out); }
    else { const c = cm.getCursor(); cm.setValue(out); cm.setCursor(c); }
    cm.focus();
    setStatus((label || 'Werkzeug') + ' ✓' + (sel ? ' (Auswahl)' : ''));
  }

  // name -> [Transformation, Statusmeldung]; Logik liegt getestet in AOTools.
  const TOOL_MAP = {
    sortAsc: [(t) => Tx.sortLines(t), 'Zeilen sortiert (A→Z)'],
    sortDesc: [(t) => Tx.sortLines(t, { desc: true }), 'Zeilen sortiert (Z→A)'],
    sortNum: [(t) => Tx.sortLines(t, { numeric: true }), 'Zeilen numerisch sortiert'],
    dedupe: [(t) => Tx.dedupeLines(t), 'Duplikate entfernt'],
    noEmpty: [(t) => Tx.removeEmptyLines(t), 'Leerzeilen entfernt'],
    trim: [(t) => Tx.trimLines(t), 'Zeilen getrimmt'],
    reverse: [(t) => Tx.reverseLines(t), 'Reihenfolge umgekehrt'],
    upper: [(t) => Tx.changeCase(t, 'upper'), 'GROSSBUCHSTABEN'],
    lower: [(t) => Tx.changeCase(t, 'lower'), 'kleinbuchstaben'],
    title: [(t) => Tx.changeCase(t, 'title'), 'Titel-Schreibweise'],
    csv2json: [(t) => Tx.csvToJson(t), 'CSV zu JSON'],
    json2csv: [(t) => Tx.jsonToCsv(t), 'JSON zu CSV'],
    jsonPretty: [(t) => Tx.prettyJson(t), 'JSON verschönert'],
    jsonMin: [(t) => Tx.minifyJson(t), 'JSON minimiert'],
    jsonSort: [(t) => Tx.sortJsonKeys(t), 'JSON-Schlüssel sortiert'],
    b64enc: [(t) => Tx.base64Encode(t), 'Base64 codiert'],
    b64dec: [(t) => Tx.base64Decode(t), 'Base64 decodiert'],
    urlenc: [(t) => Tx.urlEncode(t), 'URL codiert'],
    urldec: [(t) => Tx.urlDecode(t), 'URL decodiert']
  };

  function runTool(name) {
    if (name === 'stats') return showTextStats();
    const t = TOOL_MAP[name];
    if (t) applyToEditor(t[0], t[1]);
  }

  function showTextStats() {
    const tab = current();
    if (!tab || !tab.cm) { setStatus('Statistik nur im Text-/Code-Editor möglich'); return; }
    const s = Tx.textStats(tab.cm.getValue());
    const row = (k, v) => '<tr><td>' + k + '</td><td style="text-align:right"><b>' + v + '</b></td></tr>';
    showOverlay('Textstatistik', '<table class="stat-table">' +
      row('Zeichen', s.chars) + row('Zeichen (ohne Leerraum)', s.charsNoSpaces) +
      row('Wörter', s.words) + row('Zeilen', s.lines) +
      row('Sätze', s.sentences) + row('Lesezeit', s.readingMin + ' Min') + '</table>');
  }

  // Befehlspalette (Strg+Shift+P): unscharfe Suche ueber alle Aktionen.
  function paletteCommands() {
    const cmds = [
      { label: 'Datei öffnen', run: openDialog },
      { label: 'Neues Dokument', run: newDoc },
      { label: 'Speichern', run: saveActive },
      { label: 'Speichern unter', run: saveAsActive },
      { label: 'Drucken', run: doPrint },
      { label: 'Suchen', run: doFind },
      { label: 'Ersetzen', run: doReplace },
      { label: 'Code formatieren', run: formatActive },
      { label: 'Als PDF exportieren', run: () => exportAs('pdf') },
      { label: 'Als HTML exportieren', run: () => exportAs('html') },
      { label: 'Als Word exportieren', run: () => exportAs('docx') },
      { label: 'Zen-Modus umschalten', run: toggleZen },
      { label: 'Hell / Dunkel umschalten', run: toggleTheme },
      { label: 'Tastatur-Kürzel anzeigen', run: toggleCheatsheet },
      { label: 'Textstatistik', run: showTextStats },
      { label: 'Über Der alles Öffner', run: showAbout }
    ];
    [['Dunkel', 'dunkel'], ['Hell', 'hell'], ['Mitternacht', 'mitternacht'], ['Hoher Kontrast', 'kontrast']]
      .forEach(([name, id]) => cmds.push({ label: 'Design: ' + name, run: () => setTheme(id) }));
    Object.keys(TOOL_MAP).forEach((k) => cmds.push({ label: 'Werkzeug: ' + TOOL_MAP[k][1], run: () => runTool(k) }));
    return cmds;
  }

  function openCommandPalette() {
    if ($('#cmd-palette')) return;
    const all = paletteCommands();
    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.id = 'cmd-palette';
    wrap.innerHTML = '<div class="cmd-card">' +
      '<input class="cmd-input" type="text" placeholder="Befehl eingeben…" autocomplete="off" spellcheck="false">' +
      '<div class="cmd-list"></div></div>';
    document.body.appendChild(wrap);
    const input = wrap.querySelector('.cmd-input');
    const list = wrap.querySelector('.cmd-list');
    let items = all, sel = 0;
    function render() {
      list.innerHTML = '';
      items.forEach((c, i) => {
        const it = document.createElement('div');
        it.className = 'cmd-item' + (i === sel ? ' active' : '');
        it.textContent = c.label;
        it.addEventListener('mousedown', (e) => { e.preventDefault(); fire(c); });
        list.appendChild(it);
      });
      const act = list.querySelector('.cmd-item.active');
      if (act) act.scrollIntoView({ block: 'nearest' });
    }
    function fire(c) { close(); c.run(); }
    function close() { wrap.remove(); }
    input.addEventListener('input', () => { items = Tx.fuzzyFilter(input.value, all, (x) => x.label); sel = 0; render(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); render(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); render(); e.preventDefault(); }
      else if (e.key === 'Enter') { if (items[sel]) fire(items[sel]); e.preventDefault(); }
      else if (e.key === 'Escape') { close(); }
    });
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    render();
    input.focus();
  }

  // ---------------------------------------------------------------------------
  // Verdrahtung
  // ---------------------------------------------------------------------------

  $('#btn-open').addEventListener('click', openDialog);
  $('#btn-new').addEventListener('click', newDoc);
  $('#btn-save').addEventListener('click', saveActive);
  $('#btn-saveas').addEventListener('click', saveAsActive);
  $('#btn-theme').addEventListener('click', toggleTheme);
  els.btnPreview.addEventListener('click', togglePreview);
  $('#welcome-open').addEventListener('click', openDialog);
  $('#welcome-new').addEventListener('click', newDoc);

  // Menue-Aktionen aus dem Hauptprozess
  window.api.onMenu((action) => {
    if (action.startsWith('theme:')) { setTheme(action.slice(6)); return; }
    if (action.startsWith('accent:')) { setAccent(action.slice(7)); return; }
    if (action.startsWith('autosave:')) { setAutosave(action.slice(9) === 'on'); return; }
    if (action.startsWith('export:')) { exportAs(action.slice(7)); return; }
    if (action.startsWith('encoding:')) { reopenWithEncoding(action.slice(9)); return; }
    if (action.startsWith('tool:')) { runTool(action.slice(5)); return; }
    if (action === 'palette') { openCommandPalette(); return; }
    const map = {
      open: openDialog, new: newDoc, save: saveActive, saveAs: saveAsActive,
      close: () => state.activeId && closeTab(state.activeId),
      reopen: reopenClosed, find: doFind, replace: doReplace, print: doPrint,
      format: formatActive, zen: toggleZen, cheatsheet: toggleCheatsheet, toggleTheme,
      about: showAbout, checkUpdate: checkUpdate
    };
    if (map[action]) map[action]();
  });

  // Spickzettel-Overlay
  $('#cheat-close').addEventListener('click', () => { els.cheatsheet.hidden = true; });
  els.cheatsheet.addEventListener('click', (e) => { if (e.target === els.cheatsheet) els.cheatsheet.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !els.cheatsheet.hidden) els.cheatsheet.hidden = true; });

  // Datei per Doppelklick / "Öffnen mit" aus dem Betriebssystem
  window.api.onOpenFile((p) => openPath(p));

  // Hinweis, wenn beim Start ein Update gefunden wurde
  window.api.onUpdateAvailable((v) => setStatus('Update verfügbar: Version ' + v + ' — Hilfe → Nach Updates suchen'));

  // Drag & Drop
  window.addEventListener('dragover', (e) => { e.preventDefault(); });
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files || []);
    for (const f of files) {
      const p = window.api.getPathForFile(f);
      if (p) await openPath(p);
    }
  });

  // Vor dem Schliessen bei ungespeicherten Aenderungen warnen
  window.addEventListener('beforeunload', (e) => {
    if (state.tabs.some((t) => t.dirty)) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  applyDesign();
  setAutosave(state.autosave);
  renderRecent();
  updateToolbar();
  setStatus('Bereit');
  if (!location.search.includes('test=1')) restoreSession();

  // Debug-Hook nur fuer die interne Verifikation (Screenshots + Save-Test).
  window.__test = {
    open: openPath,
    preview: togglePreview,
    newDoc,
    current: () => current(),
    saveTo: (p) => writeTab(current(), p),
    setCM: (v) => { const t = current(); if (t && t.cm) t.cm.setValue(v); },
    getCM: () => { const t = current(); return t && t.cm ? t.cm.getValue() : null; },
    setCell: (r, c, v) => { const t = current(); if (t && t.sheets) t.sheets[t.activeSheet].data[r][c] = v; },
    setTheme, setAccent, cheatsheet: toggleCheatsheet, zen: toggleZen, tabCount: () => state.tabs.length,
    format: formatActive, preview2: togglePreview, kind: () => { const t = current(); return t ? t.kind : null; },
    pdf: () => { const t = current(); return t ? t.pdfActions : null; },
    xlsx: () => { const t = current(); return t ? t.xlsxActions : null; }, exportAs,
    about: showAbout, encoding: reopenWithEncoding, checkUpdate, format2: formatActive,
    palette: openCommandPalette, tool: runTool, stats: showTextStats, toolNames: () => Object.keys(TOOL_MAP)
  };
})();
