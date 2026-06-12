// AllesOeffner - Hauptprozess (Electron)
// Verantwortlich fuer: Fenster, Menue, Datei-Dialoge und alle Datei-I/O-Operationen.
// Das Frontend (Renderer) hat KEINEN direkten Node-Zugriff - alles laeuft ueber IPC.

const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

// ----------------------------------------------------------------------------
// Dateityp-Erkennung
// ----------------------------------------------------------------------------

// Endungen die als reiner Text/Code im Editor geoeffnet werden.
const TEXT_EXTS = new Set([
  'txt', 'text', 'md', 'markdown', 'log', 'ini', 'cfg', 'conf', 'env',
  'json', 'jsonc', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
  'html', 'htm', 'xml', 'svg', 'css', 'scss', 'sass', 'less',
  'csv', 'tsv', 'yml', 'yaml', 'toml',
  'py', 'rb', 'php', 'go', 'rs', 'java', 'kt', 'c', 'h', 'cpp', 'hpp', 'cc',
  'cs', 'swift', 'sh', 'bash', 'zsh', 'bat', 'cmd', 'ps1', 'sql', 'r',
  'gitignore', 'editorconfig', 'gradle', 'properties', 'dockerfile'
]);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'ogv', 'mov', 'm4v']);
const ARCHIVE_EXTS = new Set(['zip', 'jar', 'epub']);

// Reine Parser/Helfer ausgelagert nach lib/parsers.js (testbar mit Node).
const {
  extOf, mimeForImage, mimeForMedia, looksBinary,
  rtfToText, xmlToText, odtToText, pptxToText, listArchive
} = require('./lib/parsers');

// ----------------------------------------------------------------------------
// Datei lesen
// ----------------------------------------------------------------------------

async function readFile(filePath, encoding) {
  const ext = extOf(filePath);

  try {
    if (ext === 'docx') {
      const mammoth = require('mammoth');
      const result = await mammoth.convertToHtml({ path: filePath });
      return { kind: 'docx', html: result.value || '<p></p>', messages: result.messages || [] };
    }

    if (ext === 'xlsx') {
      const { readXlsx } = require('./lib/xlsxstyle');
      const res = await readXlsx(filePath); // { sheets: [{ name, data, styles }] }
      return { kind: 'xlsx', sheets: res.sheets };
    }

    if (ext === 'xls') {
      // Altes BIFF-Format: SheetJS lesen (ohne Stile)
      const XLSX = require('xlsx');
      const wb = XLSX.readFile(filePath, { cellDates: true });
      const sheets = wb.SheetNames.map((name) => {
        const ws = wb.Sheets[name];
        const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: true });
        return { name, data: data.length ? data : [['']], styles: {} };
      });
      return { kind: 'xlsx', sheets: sheets.length ? sheets : [{ name: 'Tabelle1', data: [['']], styles: {} }] };
    }

    if (ext === 'pdf') {
      const buf = fs.readFileSync(filePath);
      return { kind: 'pdf', base64: buf.toString('base64') };
    }

    if (IMAGE_EXTS.has(ext) && ext !== 'svg') {
      const buf = fs.readFileSync(filePath);
      return { kind: 'image', dataUrl: `data:${mimeForImage(ext)};base64,${buf.toString('base64')}` };
    }

    if (ext === 'csv' || ext === 'tsv') {
      const XLSX = require('xlsx');
      const wb = XLSX.readFile(filePath, { raw: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: true });
      return {
        kind: 'csv',
        sheets: [{ name: path.basename(filePath), data: data.length ? data : [['']] }],
        delimiter: ext === 'tsv' ? '\t' : ','
      };
    }

    if (AUDIO_EXTS.has(ext) || VIDEO_EXTS.has(ext)) {
      const buf = fs.readFileSync(filePath);
      return {
        kind: 'media',
        mediaType: AUDIO_EXTS.has(ext) ? 'audio' : 'video',
        dataUrl: `data:${mimeForMedia(ext)};base64,${buf.toString('base64')}`
      };
    }

    if (ARCHIVE_EXTS.has(ext)) {
      const buf = fs.readFileSync(filePath);
      return { kind: 'zip', entries: await listArchive(buf) };
    }

    if (ext === 'rtf') {
      const raw = fs.readFileSync(filePath, 'latin1');
      return { kind: 'text', text: rtfToText(raw), language: null, readOnly: true, note: 'RTF als Text (schreibgeschützt)' };
    }

    if (ext === 'odt' || ext === 'ods') {
      const buf = fs.readFileSync(filePath);
      return { kind: 'text', text: await odtToText(buf), language: null, readOnly: true, note: 'OpenDocument als Text (schreibgeschützt)' };
    }

    if (ext === 'pptx') {
      const buf = fs.readFileSync(filePath);
      return { kind: 'text', text: await pptxToText(buf), language: null, readOnly: true, note: 'PowerPoint-Text (schreibgeschützt)' };
    }

    // Text / Code (inkl. svg als Quelltext)
    const buf = fs.readFileSync(filePath);
    if (!TEXT_EXTS.has(ext) && looksBinary(buf)) {
      const MAX = 256 * 1024;
      const slice = buf.subarray(0, MAX);
      return { kind: 'hex', base64: slice.toString('base64'), size: buf.length, truncated: buf.length > MAX };
    }
    const enc = (encoding === 'latin1' || encoding === 'win1252') ? 'latin1' : 'utf8';
    const MAXTXT = 12 * 1024 * 1024; // 12 MB
    if (buf.length > MAXTXT) {
      return {
        kind: 'text', text: buf.subarray(0, MAXTXT).toString(enc), language: ext,
        readOnly: true, note: 'Große Datei – nur die ersten 12 MB werden angezeigt (schreibgeschützt).'
      };
    }
    return { kind: 'text', text: buf.toString(enc), language: ext, encoding: enc };
  } catch (err) {
    return { kind: 'error', error: err.message };
  }
}

// ----------------------------------------------------------------------------
// Datei schreiben
// ----------------------------------------------------------------------------

async function writeFile(args) {
  const { filePath, kind } = args;
  try {
    if (kind === 'text') {
      fs.writeFileSync(filePath, args.text != null ? args.text : '', 'utf8');
      return { ok: true };
    }

    if (kind === 'docx') {
      const HTMLtoDOCX = require('html-to-docx');
      const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${args.html || ''}</body></html>`;
      const fileBuffer = await HTMLtoDOCX(fullHtml, null, {
        table: { row: { cantSplit: true } },
        footer: false,
        pageNumber: false
      });
      const buf = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer);
      fs.writeFileSync(filePath, buf);
      return { ok: true };
    }

    if (kind === 'xlsx') {
      const { writeXlsx } = require('./lib/xlsxstyle');
      await writeXlsx(filePath, args.sheets);
      return { ok: true };
    }

    if (kind === 'pdf') {
      fs.writeFileSync(filePath, Buffer.from(args.base64, 'base64'));
      return { ok: true };
    }

    if (kind === 'csv') {
      const XLSX = require('xlsx');
      const ws = XLSX.utils.aoa_to_sheet((args.sheets && args.sheets[0] && args.sheets[0].data) || [['']]);
      const csv = XLSX.utils.sheet_to_csv(ws, { FS: args.delimiter === '\t' ? '\t' : ',' });
      fs.writeFileSync(filePath, csv, 'utf8');
      return { ok: true };
    }

    return { ok: false, error: 'Dieser Dateityp ist schreibgeschützt (nur Ansicht).' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// ----------------------------------------------------------------------------
// IPC
// ----------------------------------------------------------------------------

ipcMain.handle('dialog:open', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Datei öffnen',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Alle unterstuetzten', extensions: ['txt', 'md', 'json', 'js', 'ts', 'html', 'css', 'xml', 'csv', 'tsv', 'yml', 'yaml', 'py', 'docx', 'xlsx', 'xls', 'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'rtf', 'odt', 'ods', 'pptx', 'zip', 'epub', 'mp3', 'wav', 'mp4', 'webm'] },
      { name: 'Office & Dokumente', extensions: ['docx', 'xlsx', 'xls', 'pptx', 'odt', 'ods', 'rtf'] },
      { name: 'PDF', extensions: ['pdf'] },
      { name: 'Text & Code', extensions: ['txt', 'md', 'json', 'js', 'ts', 'html', 'css', 'xml', 'csv', 'tsv', 'yml', 'yaml', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'php', 'sql', 'sh'] },
      { name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'] },
      { name: 'Audio & Video', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'mp4', 'webm', 'mov', 'm4v'] },
      { name: 'Archive', extensions: ['zip', 'jar', 'epub'] },
      { name: 'Alle Dateien', extensions: ['*'] }
    ]
  });
  if (res.canceled) return null;
  return res.filePaths;
});

ipcMain.handle('dialog:save', async (_e, opts = {}) => {
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Speichern unter',
    defaultPath: opts.defaultPath || 'unbenannt.txt',
    filters: opts.filters || [{ name: 'Alle Dateien', extensions: ['*'] }]
  });
  if (res.canceled) return null;
  return res.filePath;
});

ipcMain.handle('file:read', async (_e, filePath, encoding) => readFile(filePath, encoding));
ipcMain.handle('file:write', async (_e, args) => writeFile(args));
ipcMain.handle('app:info', async () => ({
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node
}));

// ---- Auto-Update (electron-updater) ----
let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* optional */ }

ipcMain.handle('app:checkUpdate', async () => {
  if (!autoUpdater) return { ok: false, error: 'electron-updater nicht verfügbar' };
  if (!app.isPackaged) return { ok: true, status: 'dev', current: app.getVersion() };
  if (!isUpdateConfigured()) {
    return { ok: false, status: 'unconfigured', current: app.getVersion(), error: 'Es ist noch kein GitHub-Repo hinterlegt (package.json -> build.publish).' };
  }
  try {
    autoUpdater.autoDownload = false;
    const res = await autoUpdater.checkForUpdates();
    const v = res && res.updateInfo && res.updateInfo.version;
    return { ok: true, status: (v && v !== app.getVersion()) ? 'available' : 'current', version: v, current: app.getVersion() };
  } catch (e) {
    return { ok: false, error: e.message, current: app.getVersion() };
  }
});

ipcMain.handle('app:downloadUpdate', async () => {
  if (!autoUpdater) return { ok: false, error: 'nicht verfügbar' };
  try {
    autoUpdater.removeAllListeners('update-downloaded');
    autoUpdater.once('update-downloaded', () => { try { autoUpdater.quitAndInstall(); } catch (e) {} });
    await autoUpdater.downloadUpdate();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// Ist ein echtes Release-Repo hinterlegt (nicht der Platzhalter)?
function isUpdateConfigured() {
  try {
    const yml = fs.readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8');
    return !/DEIN-GITHUB-NAME/.test(yml);
  } catch (e) { return false; }
}

function setupAutoUpdate() {
  if (!autoUpdater || !app.isPackaged) return;
  try { autoUpdater.logger = null; } catch (e) { /* still */ }
  autoUpdater.autoDownload = false;
  autoUpdater.on('update-available', (info) => {
    if (mainWindow) mainWindow.webContents.send('update-available', info && info.version);
  });
  autoUpdater.on('error', () => { /* still: noch kein Release-Server o.ae. */ });
  if (isUpdateConfigured()) autoUpdater.checkForUpdates().catch(() => {});
}

// Code formatieren (Prettier laeuft im Hauptprozess)
ipcMain.handle('code:format', async (_e, { text, parser }) => {
  try {
    const prettier = require('prettier');
    const out = await prettier.format(text, {
      parser, printWidth: 100, tabWidth: 2, semi: true, singleQuote: true
    });
    return { ok: true, text: out };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Export-Bruecken: HTML-Inhalt einer Notiz/eines Dokuments als PDF/HTML/DOCX speichern
ipcMain.handle('export:as', async (_e, { format, html, filePath }) => {
  try {
    const css = 'body{font-family:Segoe UI,Arial,sans-serif;max-width:820px;margin:40px auto;padding:0 24px;line-height:1.6;color:#111}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #999;padding:6px 10px}';
    if (format === 'html') {
      fs.writeFileSync(filePath, `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`, 'utf8');
      return { ok: true };
    }
    if (format === 'docx') {
      const HTMLtoDOCX = require('html-to-docx');
      const buf = await HTMLtoDOCX(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`, null, {});
      fs.writeFileSync(filePath, Buffer.isBuffer(buf) ? buf : Buffer.from(buf));
      return { ok: true };
    }
    if (format === 'pdf') {
      const win = new BrowserWindow({ show: false });
      const full = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>${css}</style></head><body>${html}</body></html>`;
      await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(full));
      const pdf = await win.webContents.printToPDF({ printBackground: true });
      fs.writeFileSync(filePath, pdf);
      win.destroy();
      return { ok: true };
    }
    return { ok: false, error: 'Unbekanntes Format' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// Einzelnen Archiv-Eintrag in eine temporaere Datei entpacken und Pfad zurueckgeben
ipcMain.handle('zip:extract', async (_e, { zipPath, entryName }) => {
  try {
    const JSZip = require('jszip');
    const os = require('os');
    const buf = fs.readFileSync(zipPath);
    const zip = await JSZip.loadAsync(buf);
    const file = zip.file(entryName);
    if (!file) return { ok: false, error: 'Eintrag nicht gefunden' };
    const data = await file.async('nodebuffer');
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dao-zip-'));
    const outPath = path.join(outDir, path.basename(entryName));
    fs.writeFileSync(outPath, data);
    return { ok: true, path: outPath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

// ----------------------------------------------------------------------------
// Menue
// ----------------------------------------------------------------------------

function send(action) {
  return () => {
    const win = BrowserWindow.getFocusedWindow() || mainWindow;
    if (win) win.webContents.send('menu', action);
  };
}

function buildMenu() {
  const template = [
    {
      label: 'Datei',
      submenu: [
        { label: 'Neu', accelerator: 'CmdOrCtrl+N', click: send('new') },
        { label: 'Öffnen...', accelerator: 'CmdOrCtrl+O', click: send('open') },
        { type: 'separator' },
        { label: 'Speichern', accelerator: 'CmdOrCtrl+S', click: send('save') },
        { label: 'Speichern unter...', accelerator: 'CmdOrCtrl+Shift+S', click: send('saveAs') },
        { type: 'separator' },
        { label: 'Drucken...', accelerator: 'CmdOrCtrl+P', click: send('print') },
        {
          label: 'Exportieren als',
          submenu: [
            { label: 'PDF', click: send('export:pdf') },
            { label: 'HTML', click: send('export:html') },
            { label: 'Word (DOCX)', click: send('export:docx') }
          ]
        },
        { type: 'separator' },
        { label: 'Tab schliessen', accelerator: 'CmdOrCtrl+W', click: send('close') },
        { label: 'Geschlossenen Tab öffnen', accelerator: 'CmdOrCtrl+Shift+T', click: send('reopen') },
        { type: 'separator' },
        { role: 'quit', label: 'Beenden' }
      ]
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { role: 'undo', label: 'Rueckgaengig' },
        { role: 'redo', label: 'Wiederholen' },
        { type: 'separator' },
        { role: 'cut', label: 'Ausschneiden' },
        { role: 'copy', label: 'Kopieren' },
        { role: 'paste', label: 'Einfuegen' },
        { role: 'selectAll', label: 'Alles auswaehlen' },
        { type: 'separator' },
        { label: 'Suchen...', accelerator: 'CmdOrCtrl+F', click: send('find') },
        { label: 'Ersetzen...', accelerator: 'CmdOrCtrl+H', click: send('replace') },
        { type: 'separator' },
        { label: 'Code formatieren', accelerator: 'CmdOrCtrl+Alt+F', click: send('format') }
      ]
    },
    {
      label: 'Ansicht',
      submenu: [
        {
          label: 'Design',
          submenu: [
            { label: 'Dunkel', click: send('theme:dunkel') },
            { label: 'Hell', click: send('theme:hell') },
            { label: 'Mitternacht', click: send('theme:mitternacht') },
            { label: 'Hoher Kontrast', click: send('theme:kontrast') },
            { type: 'separator' },
            { label: 'Akzent: Blau', click: send('accent:blau') },
            { label: 'Akzent: Violett', click: send('accent:violett') },
            { label: 'Akzent: Grün', click: send('accent:gruen') },
            { label: 'Akzent: Orange', click: send('accent:orange') },
            { label: 'Akzent: Rot', click: send('accent:rot') }
          ]
        },
        { label: 'Hell / Dunkel umschalten', accelerator: 'CmdOrCtrl+Shift+L', click: send('toggleTheme') },
        { label: 'Zen-Modus', accelerator: 'CmdOrCtrl+Shift+Z', click: send('zen') },
        { label: 'Tastatur-Kürzel', accelerator: 'CmdOrCtrl+/', click: send('cheatsheet') },
        {
          label: 'Auto-Speichern',
          type: 'checkbox',
          checked: false,
          click: (mi) => {
            const w = BrowserWindow.getFocusedWindow() || mainWindow;
            if (w) w.webContents.send('menu', 'autosave:' + (mi.checked ? 'on' : 'off'));
          }
        },
        {
          label: 'Zeichensatz (Text neu laden)',
          submenu: [
            { label: 'UTF-8', click: send('encoding:utf8') },
            { label: 'Latin-1 (ISO-8859-1)', click: send('encoding:latin1') },
            { label: 'Windows-1252', click: send('encoding:win1252') }
          ]
        },
        { type: 'separator' },
        { role: 'reload', label: 'Neu laden' },
        { role: 'toggleDevTools', label: 'Entwicklertools' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Zoom zuruecksetzen' },
        { role: 'zoomIn', label: 'Vergroessern' },
        { role: 'zoomOut', label: 'Verkleinern' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Vollbild' }
      ]
    },
    {
      label: 'Werkzeuge',
      submenu: [
        { label: 'Befehlspalette...', accelerator: 'CmdOrCtrl+Shift+P', click: send('palette') },
        { type: 'separator' },
        {
          label: 'Zeilen',
          submenu: [
            { label: 'Sortieren A→Z', click: send('tool:sortAsc') },
            { label: 'Sortieren Z→A', click: send('tool:sortDesc') },
            { label: 'Numerisch sortieren', click: send('tool:sortNum') },
            { label: 'Duplikate entfernen', click: send('tool:dedupe') },
            { label: 'Leerzeilen entfernen', click: send('tool:noEmpty') },
            { label: 'Zeilen trimmen', click: send('tool:trim') },
            { label: 'Reihenfolge umkehren', click: send('tool:reverse') }
          ]
        },
        {
          label: 'Gross-/Kleinschreibung',
          submenu: [
            { label: 'GROSSBUCHSTABEN', click: send('tool:upper') },
            { label: 'kleinbuchstaben', click: send('tool:lower') },
            { label: 'Titel-Schreibweise', click: send('tool:title') }
          ]
        },
        {
          label: 'Konvertieren',
          submenu: [
            { label: 'CSV zu JSON', click: send('tool:csv2json') },
            { label: 'JSON zu CSV', click: send('tool:json2csv') },
            { label: 'JSON verschönern', click: send('tool:jsonPretty') },
            { label: 'JSON minimieren', click: send('tool:jsonMin') },
            { label: 'JSON-Schlüssel sortieren', click: send('tool:jsonSort') }
          ]
        },
        {
          label: 'Codieren',
          submenu: [
            { label: 'Base64 codieren', click: send('tool:b64enc') },
            { label: 'Base64 decodieren', click: send('tool:b64dec') },
            { label: 'URL codieren', click: send('tool:urlenc') },
            { label: 'URL decodieren', click: send('tool:urldec') }
          ]
        },
        { type: 'separator' },
        { label: 'Textstatistik', click: send('tool:stats') }
      ]
    },
    {
      label: 'Hilfe',
      submenu: [
        { label: 'Tastatur-Kürzel', accelerator: 'CmdOrCtrl+/', click: send('cheatsheet') },
        { type: 'separator' },
        { label: 'Nach Updates suchen', click: send('checkUpdate') },
        { label: 'Über Der alles Öffner', click: send('about') }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ----------------------------------------------------------------------------
// Fenster
// ----------------------------------------------------------------------------

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#15171c',
    title: 'Der alles Öffner',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  const testMode = process.env.AO_CAPTURE || process.env.AO_SAVETEST;
  mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'), testMode ? { search: 'test=1' } : undefined);
  mainWindow.on('closed', () => { mainWindow = null; });

  // End-to-End-Speicher-Test: oeffnet Dateien, aendert sie im UI-Modell,
  // speichert ueber den ECHTEN Pfad (Renderer -> preload -> IPC -> writeFile)
  // und liest sie zurueck. Nur aktiv, wenn AO_SAVETEST gesetzt ist.
  if (process.env.AO_SAVETEST) {
    mainWindow.webContents.on('did-finish-load', async () => {
      const exec = (code) => mainWindow.webContents.executeJavaScript(code);
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const T = process.env.AO_SAVETEST;
      const j = JSON.stringify;
      const results = [];
      try {
        // TEXT
        await exec(`window.__test.open(${j(path.join(T, 'beispiel.md'))})`); await wait(800);
        await exec('window.__test.setCM(window.__test.getCM() + "\\nMARKER-12345")');
        await exec(`window.__test.saveTo(${j(path.join(T, '_out.md'))})`); await wait(400);
        results.push(['text', fs.readFileSync(path.join(T, '_out.md'), 'utf8').includes('MARKER-12345')]);

        // XLSX
        await exec(`window.__test.open(${j(path.join(T, 'tabelle.xlsx'))})`); await wait(800);
        await exec("window.__test.setCell(1,0,'GEAENDERT-XYZ')");
        await exec(`window.__test.saveTo(${j(path.join(T, '_out.xlsx'))})`); await wait(500);
        const XLSX = require('xlsx');
        const wb = XLSX.readFile(path.join(T, '_out.xlsx'));
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1 });
        results.push(['xlsx', aoa[1][0] === 'GEAENDERT-XYZ']);

        // DOCX
        await exec(`window.__test.open(${j(path.join(T, 'bericht.docx'))})`); await wait(800);
        await exec(`window.__test.saveTo(${j(path.join(T, '_out.docx'))})`); await wait(700);
        const mammoth = require('mammoth');
        const r = await mammoth.convertToHtml({ path: path.join(T, '_out.docx') });
        results.push(['docx', /Testbericht/.test(r.value) && /Punkt A/.test(r.value)]);
      } catch (e) {
        results.push(['ERROR', e.message]);
      }
      console.log('SAVETEST_RESULT ' + JSON.stringify(results));
      app.quit();
    });
  }

  // Versteckter Screenshot-Modus fuer die interne Verifikation.
  // Nur aktiv, wenn AO_CAPTURE gesetzt ist - im Normalbetrieb passiert hier nichts.
  if (process.env.AO_CAPTURE) {
    mainWindow.webContents.on('console-message', (_e, _lvl, message) => console.log('RENDERER:', message));
    mainWindow.webContents.on('render-process-gone', (_e, d) => console.log('RENDER-GONE:', JSON.stringify(d)));
    mainWindow.webContents.on('did-finish-load', async () => {
      try {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        await wait(700);
        if (process.env.AO_OPEN) {
          await mainWindow.webContents.executeJavaScript(`window.__test && window.__test.open(${JSON.stringify(process.env.AO_OPEN)})`);
          await wait(1300);
          if (process.env.AO_PREVIEW) {
            await mainWindow.webContents.executeJavaScript('window.__test && window.__test.preview()');
            await wait(700);
          }
        }
        if (process.env.AO_EVAL) {
          await mainWindow.webContents.executeJavaScript(process.env.AO_EVAL);
          await wait(Number(process.env.AO_EVALWAIT) || 600);
        }
        const img = await mainWindow.webContents.capturePage();
        const png = img.toPNG();
        console.log('CAPTURE-SIZE:', png.length);
        fs.writeFileSync(process.env.AO_CAPTURE, png);
      } catch (e) {
        console.error('Capture-Fehler:', e.message);
      } finally {
        app.quit();
      }
    });
  }
}

// Datei-Pfad aus den Programmargumenten (Doppelklick / "Öffnen mit")
function fileFromArgv(argv) {
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    try {
      if (a && !a.startsWith('-') && a !== '.' && fs.existsSync(a) && fs.statSync(a).isFile()) return a;
    } catch (e) { /* ignorieren */ }
  }
  return null;
}
let pendingFile = null;
function openFromArgv(argv) {
  const f = fileFromArgv(argv);
  if (f && mainWindow) mainWindow.webContents.send('open-file', f);
}

// In Test-Modi (Screenshots) das Single-Instance-Lock NICHT erzwingen.
const testRun = process.env.AO_CAPTURE || process.env.AO_SAVETEST;
const gotLock = testRun ? true : app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      openFromArgv(argv);
    }
  });
  app.on('open-file', (e, p) => {
    e.preventDefault();
    if (mainWindow) mainWindow.webContents.send('open-file', p);
    else pendingFile = p;
  });

  app.whenReady().then(() => {
    buildMenu();
    createWindow();
    mainWindow.webContents.once('did-finish-load', () => {
      openFromArgv(process.argv);
      if (pendingFile) { mainWindow.webContents.send('open-file', pendingFile); pendingFile = null; }
    });
    setupAutoUpdate();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
