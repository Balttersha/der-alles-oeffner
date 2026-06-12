# Der alles Öffner

Ein Universal-Datei-Editor als Windows-Desktop-Programm (Electron). Oeffnet und
bearbeitet Text, Code, Notizen, Word- und Excel-Dateien und zeigt PDFs an.

## Was kann das Programm?

| Dateityp | Oeffnen | Bearbeiten | Speichern |
|----------|:------:|:----------:|:---------:|
| Text (.txt, .md, .log, .ini) | ✅ | ✅ voll | ✅ |
| Code (.js, .py, .html, .css, .json, .xml, .sql, .yaml, .csv ...) | ✅ | ✅ voll + Syntax-Highlight | ✅ |
| Markdown (.md) | ✅ | ✅ + Live-Vorschau | ✅ |
| Word (.docx) | ✅ | ✅ Rich-Text (fett/kursiv, Ueberschriften, Listen) | ✅ |
| Excel (.xlsx, .xls) | ✅ | ✅ Zellen bearbeiten, Zeilen/Spalten hinzufuegen | ✅ als .xlsx |
| PDF (.pdf) | ✅ | Ansicht + Zoom | – |
| Bilder (.png, .jpg, .gif, .webp, .svg) | ✅ | Ansicht | – |

## Bedienung

- **Oeffnen:** Button "Oeffnen", `Strg+O`, oder Datei ins Fenster ziehen
- **Neu:** Button "Neu" oder `Strg+N`
- **Speichern:** `Strg+S` · **Speichern unter:** `Strg+Shift+S`
- **Suchen:** `Strg+F` (in Text/Code)
- **Tab schliessen:** `Strg+W`
- **Hell/Dunkel:** `Strg+Shift+L`
- **Mehrere Tabs** gleichzeitig wie im Browser

## Starten

```bash
npm install
npm start
```

## Als .exe bauen (Installer)

```bash
npm run dist
```

Der fertige Installer liegt danach im Ordner `dist/`.

## Ehrliche Grenzen (bewusst so gebaut)

- **PDF** ist Ansicht-only: Anzeigen, Blaettern, Zoomen. Annotieren, Formulare
  ausfuellen und Seiten verwalten sind als Phase 3 geplant.
- **Word (.docx):** sehr komplexe Layouts (Spalten, Kopf-/Fusszeilen, eingebettete
  Objekte) werden beim Lesen vereinfacht. Fuer Text, Ueberschriften und Listen
  ist die Bearbeitung verlustarm.
- **Excel (.xlsx):** es werden Zellwerte bearbeitet und gespeichert. Formeln und
  Zellformatierung gehen beim Speichern verloren (nur Werte).

## Architektur

- `main.js` – Electron-Hauptprozess: Fenster, Menue, gesamte Datei-I/O
- `preload.js` – sichere Bruecke (contextBridge) zwischen Frontend und Node
- `src/index.html`, `src/styles.css`, `src/renderer.js` – Oberflaeche & Logik
- Bibliotheken: CodeMirror (Editor), mammoth + html-to-docx (Word),
  SheetJS/xlsx (Excel), pdf.js (PDF), marked (Markdown-Vorschau)
