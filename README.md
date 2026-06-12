# Der alles Öffner

Ein Universal-Datei-Editor als Windows-Desktop-Programm (Electron). Öffnet,
bearbeitet und verwaltet Text, Code, Notizen, Word, Excel, PDF und mehr — alles
in einem Fenster mit Tabs wie im Browser.

## Was kann das Programm?

| Dateityp | Öffnen | Bearbeiten | Speichern |
|----------|:------:|:----------:|:---------:|
| Text (.txt, .md, .log, .ini …) | ✅ | ✅ voll | ✅ |
| Code (.js, .ts, .py, .html, .css, .json, .xml, .sql, .yaml …) | ✅ | ✅ voll + Syntax-Highlight | ✅ |
| Markdown (.md) | ✅ | ✅ + Live-Vorschau (nebeneinander) | ✅ |
| JSON | ✅ | ✅ + aufklappbare Baum-Ansicht | ✅ |
| CSV / TSV | ✅ | ✅ als Tabellen-Raster | ✅ |
| Word (.docx) | ✅ | ✅ Rich-Text (Schrift, Farbe, Ausrichtung, Tabelle, Bild) | ✅ |
| Excel (.xlsx, .xls) | ✅ | ✅ Zellen, Formeln, Sortieren, Diagramm | ✅ als .xlsx |
| PDF (.pdf) | ✅ | ✅ Seiten drehen/löschen/sortieren/extrahieren, zusammenführen, markieren | ✅ |
| Bilder (.png, .jpg, .gif, .webp, .svg) | ✅ | Ansicht | – |
| Audio / Video (.mp3, .wav, .mp4, .webm …) | ✅ | Player | – |
| Archive (.zip, .jar, .epub) | ✅ | Inhalt anzeigen, Einträge öffnen | – |
| RTF / ODT / ODS / PPTX | ✅ | Text-Auszug (schreibgeschützt) | – |
| Unbekannte/Binärdateien | ✅ | Hex-Viewer | – |

## Bedienung & Kürzel

- **Öffnen:** Button, `Strg+O`, Datei ins Fenster ziehen, oder Doppelklick im Explorer
- **Neu:** `Strg+N` · **Speichern:** `Strg+S` · **Speichern unter:** `Strg+Shift+S`
- **Drucken:** `Strg+P` · **Exportieren:** Menü Datei → Exportieren als (PDF/HTML/DOCX)
- **Suchen:** `Strg+F` · **Ersetzen:** `Strg+H` · **Code formatieren:** `Strg+Alt+F`
- **Befehlspalette:** `Strg+Shift+P` — jede Aktion per unscharfer Suche finden und ausführen
- **Tab schließen:** `Strg+W` · **Geschlossenen Tab öffnen:** `Strg+Shift+T`
- **Zoom:** `Strg +/−/0` · **Hell/Dunkel:** `Strg+Shift+L` · **Zen-Modus:** `Strg+Shift+Z`
- **Tastatur-Übersicht:** `Strg+/`
- **Tabs** lassen sich per Drag sortieren und anheften
- **Design:** 4 Themes (Dunkel/Hell/Mitternacht/Kontrast) + 5 Akzentfarben (Menü Ansicht → Design)
- **Auto-Speichern** und **Sitzung wiederherstellen** (offene Tabs nach Neustart)

## Highlights je Dateityp

- **Excel/CSV:** Formeln mit `=` (`=SUMME(A2:A9)`, `=MITTELWERT`, `MIN`, `MAX`,
  `ANZAHL` und `+ - * / ( )`), Spaltenkopf klicken zum Sortieren, Balkendiagramm.
- **PDF:** Miniaturen-Leiste, Seiten drehen/löschen/neu sortieren (Drag)/extrahieren,
  PDFs zusammenführen, Text suchen und exportieren, Bereiche gelb markieren,
  Freihand zeichnen, Formulare ausfüllen. **Text schreiben:** „Notiz" wählen →
  auf die Seite klicken → in einer schwebenden Box tippen (mehrzeilig, verschiebbar)
  mit wählbarer **Größe, Farbe und Schriftart** (Standard/Serif/Mono). **Rückgängig**
  nimmt die letzte Annotation zurück.
- **Word:** Fett/Kursiv/Unterstrichen, Schriftgröße, Textfarbe, Ausrichtung,
  Überschriften, Listen, Tabelle und Bild einfügen, Rechtschreibprüfung (de).
- **Markdown:** Editor links, gerenderte Vorschau rechts.
- **Werkzeuge (Text/Code):** Zeilen sortieren (A→Z, Z→A, numerisch), Duplikate &
  Leerzeilen entfernen, trimmen, umkehren, GROSS/klein/Titel; CSV↔JSON,
  JSON verschönern/minimieren/Schlüssel sortieren; Base64- und URL-Codierung;
  Textstatistik (Zeichen/Wörter/Sätze/Lesezeit). Wirkt auf die Auswahl oder das
  ganze Dokument. Alles auch über die **Befehlspalette** (`Strg+Shift+P`).

## Starten (Entwicklung)

```bash
npm install
npm start
```

## Tests

```bash
npm test
```

68 automatische Tests (Node-Test-Runner, ohne Extra-Abhängigkeit) sichern die
fehleranfälligen Teile ab: die Excel-Formel-Engine und die Werkzeuge
(`src/lib/formulas.js`, `src/lib/tools.js`: Zeilen-Ops, CSV↔JSON, Base64/URL,
Fuzzy-Suche, Statistik), die PDF-Koordinaten (`src/lib/pdfutil.js`), die
Datei-Parser (`lib/parsers.js`: RTF/XML/ODT/PPTX/ZIP) und die Datei-Round-Trips
(xlsx, csv, docx, pdf, prettier). Diese Logik liegt bewusst in geteilten Modulen,
die der Renderer/Hauptprozess **und** die Tests nutzen — keine Duplikate.

## Als `.exe` bauen (Installer)

```bash
npm run dist
```

Der Installer landet in `dist/`. Er registriert Dateiverknüpfungen
(„Öffnen mit Der alles Öffner") für txt, md, json, csv, log, xml, docx, xlsx, pdf
und legt eine Desktop-Verknüpfung an.

> **Hinweis Windows-Build:** electron-builder lädt das Paket `winCodeSign`, dessen
> Entpacken macOS-Symlinks anlegt und dafür Admin-/Entwicklermodus-Rechte braucht.
> Falls der Build mit „Cannot create symbolic link" abbricht: Windows-Entwicklermodus
> aktivieren (Einstellungen → Datenschutz & Sicherheit → Für Entwickler) **oder** das
> Cache-Archiv unter `%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\*.7z` einmal
> mit `7za x -snld` manuell entpacken; danach läuft der Build durch.

## Auto-Update

Auto-Update ist über `electron-updater` verdrahtet: Start-Check, Menü
„Hilfe → Nach Updates suchen", Herunterladen und Installieren. Damit es greift,
musst du nur:

1. In `package.json` unter `build.publish` `owner`/`repo` auf dein GitHub-Repo setzen.
2. Mit höherer `version` neu bauen (`npm run dist`) und das Ergebnis als
   **GitHub Release** veröffentlichen (die `*.exe`, `latest.yml`, `*.blockmap`).

Dann erkennt die installierte App neue Releases automatisch und bietet das Update an.
(Im Entwicklungsmodus meldet der Check nur die installierte Version.)

## Ehrliche Grenzen (bewusst so gebaut)

- **PDF:** Text hinzufügen (Notizen, mehrzeilig, mit Größe/Farbe/Schriftart),
  zeichnen, markieren, Formulare ausfüllen und Seiten verwalten funktioniert.
  Was bewusst NICHT geht: **vorhandenen Fließtext umschreiben** (bestehende Wörter
  im PDF ändern/löschen) — das kann kein Werkzeug verlustfrei, weil PDF-Text nicht
  als editierbarer Fließtext gespeichert ist. Workaround: alten Text mit „Markieren"
  verdecken und mit „Notiz" neuen Text daraufsetzen.
- **Word:** sehr komplexe Layouts (Spalten, Kopf-/Fußzeilen, eingebettete Objekte)
  werden beim Lesen vereinfacht; Text/Überschriften/Listen sind verlustarm.
- **Excel:** Werte, Formeln und Zellformat (Fett/Textfarbe/Füllung) werden via
  exceljs gespeichert. Sehr spezielle Stile (Rahmen, Zahlenformate, Diagramme der
  Originaldatei) werden nicht abgebildet. `.xls` (altes Format) wird ohne Stile gelesen.
- **RTF/ODT/ODS/PPTX:** Text-Auszug zum Lesen, keine Bearbeitung.
- **Große Textdateien (>12 MB):** werden gekürzt und schreibgeschützt angezeigt.

## Architektur

- `main.js` – Electron-Hauptprozess: Fenster, Menü, gesamte Datei-I/O, Export, Formeln-IPC
- `preload.js` – sichere Brücke (contextBridge) zwischen Frontend und Node
- `src/index.html`, `src/styles.css`, `src/renderer.js` – Oberfläche & Logik
- Bibliotheken: CodeMirror (Editor), mammoth + html-to-docx (Word), SheetJS/xlsx
  (Excel), pdf.js + pdf-lib (PDF), marked (Markdown), prettier (Formatieren),
  jszip (Archive/Office-Auszug)
- `_build/` – Roadmap, Learnings, Verifikations-Screenshots (nicht im Installer)
