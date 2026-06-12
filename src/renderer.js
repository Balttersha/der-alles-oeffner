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
    pdf: 'PDF (Ansicht)', image: 'Bild (Ansicht)', media: 'Medien (Ansicht)',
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

    setTimeout(() => cm.refresh(), 40);
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Word (DOCX) - Rich-Text
  // ---------------------------------------------------------------------------

  function buildDocx(tab, pane, data) {
    const bar = document.createElement('div');
    bar.className = 'rt-toolbar';

    const commands = [
      ['B', 'bold', 'Fett', 'font-weight:700'],
      ['I', 'italic', 'Kursiv', 'font-style:italic'],
      ['U', 'underline', 'Unterstrichen', 'text-decoration:underline'],
      ['H1', 'formatBlock', 'Ueberschrift 1', '', 'H1'],
      ['H2', 'formatBlock', 'Ueberschrift 2', '', 'H2'],
      ['P', 'formatBlock', 'Absatz', '', 'P'],
      ['• Liste', 'insertUnorderedList', 'Aufzaehlung', ''],
      ['1. Liste', 'insertOrderedList', 'Nummerierte Liste', ''],
      ['“', 'formatBlock', 'Zitat', '', 'BLOCKQUOTE']
    ];

    commands.forEach(([label, cmd, title, css, arg]) => {
      const b = document.createElement('button');
      b.className = 'rt-btn';
      b.textContent = label;
      b.title = title;
      if (css) b.style.cssText = css;
      b.addEventListener('mousedown', (e) => e.preventDefault()); // Fokus im Editor halten
      b.addEventListener('click', () => {
        ed.focus();
        if (arg) document.execCommand(cmd, false, arg);
        else document.execCommand(cmd, false, null);
        markDirty(tab);
      });
      bar.appendChild(b);
    });

    const ed = document.createElement('div');
    ed.className = 'rt-editor';
    ed.contentEditable = 'true';
    ed.spellcheck = false;
    ed.innerHTML = data.html || '<p></p>';
    ed.addEventListener('input', () => { markDirty(tab); scheduleAutosave(tab); });

    pane.appendChild(bar);
    pane.appendChild(ed);

    tab.getPayload = () => ({ kind: 'docx', html: ed.innerHTML });
    if (data.messages && data.messages.length) {
      setStatus('Word-Dokument geöffnet (einige Stile wurden vereinfacht).');
    }
  }

  // ---------------------------------------------------------------------------
  // Ansicht: Excel (XLSX) - editierbares Raster
  // ---------------------------------------------------------------------------

  function colLetter(n) {
    let s = '';
    n += 1;
    while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  function buildXlsx(tab, pane, data, opts) {
    opts = opts || {};
    tab.isCsv = !!opts.csv;
    tab.delimiter = opts.delimiter || ',';
    tab.sheets = (data.sheets && data.sheets.length ? data.sheets : [{ name: 'Tabelle1', data: [['']] }])
      .map((s) => ({ name: s.name, data: s.data && s.data.length ? s.data.map((r) => r.slice()) : [['']] }));
    tab.activeSheet = 0;

    const toolbar = document.createElement('div');
    toolbar.className = 'xlsx-toolbar';
    const addRow = mkBtn('+ Zeile', () => { sheet().data.push(new Array(maxCols()).fill('')); renderGrid(); markDirty(tab); });
    const addCol = mkBtn('+ Spalte', () => { sheet().data.forEach((r) => r.push('')); renderGrid(); markDirty(tab); });
    toolbar.appendChild(addRow);
    toolbar.appendChild(addCol);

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
        htr.appendChild(th);
      }
      thead.appendChild(htr);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      s.data.forEach((row, r) => {
        const tr = document.createElement('tr');
        const rh = document.createElement('td');
        rh.className = 'rowhead';
        rh.textContent = r + 1;
        tr.appendChild(rh);
        for (let c = 0; c < cols; c++) {
          const td = document.createElement('td');
          td.className = 'cell';
          td.contentEditable = 'true';
          td.textContent = row[c] != null ? row[c] : '';
          td.dataset.r = r;
          td.dataset.c = c;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);

      table.addEventListener('input', (e) => {
        const td = e.target;
        if (td.classList && td.classList.contains('cell')) {
          s.data[+td.dataset.r][+td.dataset.c] = td.textContent;
          markDirty(tab);
          scheduleAutosave(tab);
        }
      });

      gridWrap.innerHTML = '';
      gridWrap.appendChild(table);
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
      : { kind: 'xlsx', sheets: tab.sheets.map((s) => ({ name: s.name, data: s.data })) });
  }

  // ---------------------------------------------------------------------------
  // Ansicht: PDF (nur Anzeige)
  // ---------------------------------------------------------------------------

  function buildPdf(tab, pane, data) {
    tab.readOnly = true;
    const toolbar = document.createElement('div');
    toolbar.className = 'pdf-toolbar';
    const info = document.createElement('span');
    info.textContent = 'Lade PDF ...';
    const spacer = document.createElement('span');
    spacer.style.flex = '1';
    const zoomOut = mkBtn('−', () => { scale = Math.max(0.4, scale - 0.2); renderAll(); });
    const zoomLabel = document.createElement('span');
    const zoomIn = mkBtn('+', () => { scale = Math.min(3, scale + 0.2); renderAll(); });
    const badge = document.createElement('span');
    badge.className = 'readonly-badge';
    badge.textContent = 'Ansicht';
    toolbar.append(info, spacer, zoomOut, zoomLabel, zoomIn, badge);

    const cont = document.createElement('div');
    cont.className = 'pdf-pages';
    pane.appendChild(toolbar);
    pane.appendChild(cont);

    let scale = 1.25;
    let pdfDoc = null;

    function mkBtn(label, fn) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = label;
      b.addEventListener('click', fn);
      return b;
    }

    function bytesFromBase64(b64) {
      const raw = atob(b64);
      const arr = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
      return arr;
    }

    async function renderAll() {
      if (!pdfDoc) return;
      zoomLabel.textContent = Math.round(scale * 100) + '%';
      cont.innerHTML = '';
      for (let n = 1; n <= pdfDoc.numPages; n++) {
        const page = await pdfDoc.getPage(n);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.className = 'pdf-page';
        const ctx = canvas.getContext('2d');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        cont.appendChild(canvas);
        await page.render({ canvasContext: ctx, viewport }).promise;
      }
    }

    (async () => {
      try {
        pdfDoc = await pdfjsLib.getDocument({ data: bytesFromBase64(data.base64) }).promise;
        info.textContent = pdfDoc.numPages + ' Seite(n)';
        await renderAll();
      } catch (err) {
        info.textContent = 'PDF konnte nicht geladen werden: ' + err.message;
      }
    })();

    tab.getPayload = () => null;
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

    const lines = [];
    for (let off = 0; off < bytes.length; off += 16) {
      const slice = bytes.subarray(off, off + 16);
      const hex = Array.from(slice).map((b) => b.toString(16).padStart(2, '0')).join(' ');
      const ascii = Array.from(slice).map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
      lines.push(off.toString(16).padStart(8, '0') + '  ' + hex.padEnd(48, ' ') + '  ' + ascii);
    }
    const pre = document.createElement('pre');
    pre.className = 'hex-view';
    pre.textContent = lines.join('\n');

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
    const def = tab.path || (tab.name.includes('.') ? tab.name : tab.name + (tab.kind === 'docx' ? '.docx' : tab.kind === 'xlsx' ? '.xlsx' : '.txt'));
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

  async function formatActive() {
    const tab = current();
    if (!tab || !tab.cm || tab.readOnly) return;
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
    const map = {
      open: openDialog, new: newDoc, save: saveActive, saveAs: saveAsActive,
      close: () => state.activeId && closeTab(state.activeId),
      reopen: reopenClosed, find: doFind, replace: doReplace, print: doPrint,
      format: formatActive, zen: toggleZen, cheatsheet: toggleCheatsheet, toggleTheme
    };
    if (map[action]) map[action]();
  });

  // Spickzettel-Overlay
  $('#cheat-close').addEventListener('click', () => { els.cheatsheet.hidden = true; });
  els.cheatsheet.addEventListener('click', (e) => { if (e.target === els.cheatsheet) els.cheatsheet.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !els.cheatsheet.hidden) els.cheatsheet.hidden = true; });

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
    format: formatActive, preview2: togglePreview, kind: () => { const t = current(); return t ? t.kind : null; }
  };
})();
