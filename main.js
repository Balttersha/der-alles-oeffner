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

function extOf(p) {
  const base = path.basename(p).toLowerCase();
  const i = base.lastIndexOf('.');
  return i >= 0 ? base.slice(i + 1) : '';
}

function mimeForImage(ext) {
  const map = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml'
  };
  return map[ext] || 'application/octet-stream';
}

// Grobe Heuristik: enthaelt der Anfang ein Null-Byte, ist es vermutlich binaer.
function looksBinary(buffer) {
  const n = Math.min(buffer.length, 8000);
  for (let i = 0; i < n; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

// ----------------------------------------------------------------------------
// Datei lesen
// ----------------------------------------------------------------------------

async function readFile(filePath) {
  const ext = extOf(filePath);

  try {
    if (ext === 'docx') {
      const mammoth = require('mammoth');
      const result = await mammoth.convertToHtml({ path: filePath });
      return { kind: 'docx', html: result.value || '<p></p>', messages: result.messages || [] };
    }

    if (ext === 'xlsx' || ext === 'xls') {
      const XLSX = require('xlsx');
      const wb = XLSX.readFile(filePath, { cellDates: true });
      const sheets = wb.SheetNames.map((name) => {
        const ws = wb.Sheets[name];
        const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: true });
        return { name, data: data.length ? data : [['']] };
      });
      return { kind: 'xlsx', sheets: sheets.length ? sheets : [{ name: 'Tabelle1', data: [['']] }] };
    }

    if (ext === 'pdf') {
      const buf = fs.readFileSync(filePath);
      return { kind: 'pdf', base64: buf.toString('base64') };
    }

    if (IMAGE_EXTS.has(ext) && ext !== 'svg') {
      const buf = fs.readFileSync(filePath);
      return { kind: 'image', dataUrl: `data:${mimeForImage(ext)};base64,${buf.toString('base64')}` };
    }

    // Text / Code (inkl. svg als Quelltext, csv als Text)
    const buf = fs.readFileSync(filePath);
    if (!TEXT_EXTS.has(ext) && looksBinary(buf)) {
      return { kind: 'unknown', error: `Dateityp ".${ext}" wird noch nicht unterstuetzt (binaere Datei).` };
    }
    return { kind: 'text', text: buf.toString('utf8'), language: ext };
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
      const XLSX = require('xlsx');
      const wb = XLSX.utils.book_new();
      const sheets = args.sheets && args.sheets.length ? args.sheets : [{ name: 'Tabelle1', data: [['']] }];
      sheets.forEach((s, idx) => {
        const ws = XLSX.utils.aoa_to_sheet(s.data && s.data.length ? s.data : [['']]);
        let name = (s.name || `Tabelle${idx + 1}`).slice(0, 31).replace(/[\\/?*\[\]:]/g, '_');
        XLSX.utils.book_append_sheet(wb, ws, name);
      });
      XLSX.writeFile(wb, filePath);
      return { ok: true };
    }

    return { ok: false, error: 'Dieser Dateityp ist schreibgeschuetzt (nur Ansicht).' };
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
      { name: 'Alle unterstuetzten', extensions: ['txt', 'md', 'json', 'js', 'ts', 'html', 'css', 'xml', 'csv', 'yml', 'yaml', 'py', 'docx', 'xlsx', 'xls', 'pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] },
      { name: 'Office', extensions: ['docx', 'xlsx', 'xls'] },
      { name: 'PDF', extensions: ['pdf'] },
      { name: 'Text & Code', extensions: ['txt', 'md', 'json', 'js', 'ts', 'html', 'css', 'xml', 'csv', 'yml', 'yaml', 'py', 'java', 'c', 'cpp', 'cs', 'go', 'rs', 'php', 'sql', 'sh'] },
      { name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'] },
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

ipcMain.handle('file:read', async (_e, filePath) => readFile(filePath));
ipcMain.handle('file:write', async (_e, args) => writeFile(args));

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
        { label: 'Ersetzen...', accelerator: 'CmdOrCtrl+H', click: send('replace') }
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
          await wait(500);
        }
        const img = await mainWindow.webContents.capturePage();
        fs.writeFileSync(process.env.AO_CAPTURE, img.toPNG());
      } catch (e) {
        console.error('Capture-Fehler:', e.message);
      } finally {
        app.quit();
      }
    });
  }
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
