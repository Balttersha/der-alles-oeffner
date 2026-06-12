# Learnings — AllesOeffner (Universal-Datei-Editor, Electron)

## Session 3 — 2026-06-12 (Restliche Features, test-driven mit superpowers)

superpowers installiert (manuell: skills/ nach ~/.claude/skills kopiert, da `/plugin`
in dieser Umgebung fehlt) und den TDD-Skill genutzt. Restliche Features gebaut: Excel-
Filter, PDF-Zeichnen/Notizen/Formulare, Excel-Zellformat (exceljs), XML-Format, Auto-
Update. Suite von 27 auf 41 Tests gewachsen.

### L12 — Fuer „ueberlebt X das Speichern/Laden?" den Round-Trip-Test ZUERST schreiben (GLOBAL)
**Erkenntnis:** SheetJS-CE kann Zellstile nicht schreiben (Pro-Feature). Statt das
spaet zu merken, habe ich den Round-Trip-Test (`writeXlsx`+`readXlsx`, Fett/Farbe/
Fuellung asserten) ZUERST geschrieben und damit gleich die richtige Bibliothek
(exceljs) als Vertrag festgenagelt. Der Test ist die Spezifikation UND der Beweis,
dass die Lib es kann.
**Globales Prinzip:** Bei jedem Persistenz-/Konvertierungs-Feature (Format ueberlebt
Save, Export-Import, Encoding) ist der erste Schritt ein Round-Trip-Test mit der
KONKRETEN Lib — er deckt Lib-Grenzen sofort auf und verhindert, dass man UI baut, die
am Ende nichts speichert. **Arbeitsweg:** 1) Round-Trip-Test (schreiben->lesen->
assert) gegen die Ziel-Lib, RED. 2) Lib waehlen/wechseln bis GREEN. 3) erst dann
Haupt-IO + UI verdrahten. 4) End-to-End in der App (setzen->speichern->neu oeffnen).
**Integration-Target:** CLAUDE.md Regel 2 (Test-Disziplin). **Status:** notiert.

### L13 — Interaktive Features am testbaren Kern aufhaengen (Arbeitsweg)
**Erkenntnis:** PDF-Zeichnen/Notizen sind grossteils Maus-UI (schwer testbar) — aber
der fehleranfaellige Kern ist die Koordinaten-Mathematik (Canvas<->PDF, Y-Spiegelung,
Skalierung). Diese in `pdfutil.js` ausgelagert und TDD (canvasToPdf/rectToPdf/
pathToPdf); die Interaktion nur visuell verifiziert.
**Globales Prinzip:** Bei interaktiven/grafischen Features die reine Berechnung
herausziehen und test-driven bauen; Maus/Render visuell pruefen. Nicht versuchen, die
Maus-Mechanik zu unit-testen — die Mathematik testen, die sie traegt. (vgl. L11)
**Status:** notiert.

---

## Session 2 — 2026-06-12 (Vollausbau: 5 Wellen + Installer)

Ausbau in 5 Wellen: Editor-Komfort/Themes, mehr Dateitypen (CSV-Raster, JSON-Baum,
Hex, Audio/Video, ZIP, RTF/ODT/PPTX, Prettier), PDF-Editor (pdf-lib), Office-Tiefe
(Word-Werkzeuge, Excel-Formeln/Diagramm, Export-Brücken), Windows-Integration
(Icon, Installer, Dateiverknüpfungen, argv, Encoding). NSIS-Installer gebaut + die
gepackte App verifiziert.

---

### L6 — CSP blockiert `Function()`/`eval` im Renderer: „läuft in Node, scheitert in der App" → Umgebung verdächtigen (GLOBAL)
**Erkenntnis:** Die Excel-Formel-Engine lieferte im App-Renderer `#FEHLER`, in einem
isolierten Node-Test mit identischen Daten aber das korrekte Ergebnis. Ursache: die
Content-Security-Policy (`script-src` ohne `'unsafe-eval'`) blockiert den `Function`-
Konstruktor; der Wurf landete im try/catch und wurde als `#FEHLER` getarnt.
**Globales Prinzip:** Wenn dieselbe Logik in Node funktioniert, aber im Electron-
Renderer (oder sandboxed iframe) fehlschlägt, ZUERST die Umgebung verdächtigen, nicht
die Logik — allen voran CSP-Verbote für `eval`/`Function`, `wasm-unsafe-eval`, inline.
**Arbeitsweg:** 1) Logik in Node isolieren (Daten 1:1 loggen + dort ausführen).
2) Läuft Node grün, App rot → Umgebungs-Sperre (CSP) annehmen. 3) Lösung bevorzugt
ohne CSP-Aufweichung: eval durch einen expliziten Parser ersetzen (hier: kleiner
rekursiver Arithmetik-Parser). `'unsafe-eval'` nur als letztes Mittel.
**Integration-Target:** globale CLAUDE.md Regel 2. **Status:** integriert.

### L7 — electron-builder/Windows: winCodeSign-Symlinks ohne Admin entpacken (REFERENCE/Workaround)
**Erkenntnis:** `npm run dist` brach ab mit „Cannot create symbolic link … Dem Client
fehlt ein erforderliches Recht" beim Entpacken von `winCodeSign` (enthält macOS-
`*.dylib`-Symlinks). Symlinks brauchen unter Windows Entwicklermodus/Admin. Den
Entwicklermodus zu setzen ist eine maschinenweite Sicherheits-Änderung (vom
Permission-Classifier zu Recht blockiert — NICHT umgehen).
**Arbeitsweg (ohne OS-Recht zu ändern):** Das Cache-Archiv
`%LOCALAPPDATA%\electron-builder\Cache\winCodeSign\*.7z` (winCodeSign-2.6.0) mit
`7za x <a>.7z -o<cache>\winCodeSign\winCodeSign-2.6.0 -x!darwin -y` in den ERWARTETEN
Endordner entpacken (`-x!darwin` schließt die Symlinks aus → exit 0). app-builder
findet den fertigen Ordner und überspringt die Extraktion → Build läuft durch.
Die übrigen Tools (nsis) haben keine Symlinks. Signieren wird mangels Zertifikat
übersprungen (ok für unsignierten Installer).
**Integration-Target:** Memory `reference-electron-builder-wincodesign-windows`.
**Status:** integriert.

### L8 — „Läuft in Dev" ≠ „läuft gepackt": asar-Pfade & Worker am gepackten Artefakt verifizieren (GLOBAL)
**Erkenntnis:** Der Renderer lädt Libs per `../node_modules/...` und den pdf.js-Worker
per Pfad. Im gepackten asar-Archiv können relative Asset-Pfade und vor allem Web-Worker
brechen. Hier ging es gut — aber nur durch Test bewiesen, nicht angenommen.
**Globales Prinzip:** Nach dem Packen IMMER das gepackte Binary über den ECHTEN
Render-Pfad smoke-testen (besonders Worker/relatives Asset-Laden), nicht nur die
Dev-Version. Der env-gatete Test-Hook funktioniert auch auf dem gepackten `.exe` →
gepacktes Binary genauso ansteuern.
**Arbeitsweg:** Nach `electron-builder`: `win-unpacked\App.exe` mit dem
Capture-/Test-Hook starten, ein riskantes Feature (PDF/Worker) rendern, Screenshot
prüfen. Erst dann gilt der Build als fertig.
**Integration-Target:** globale CLAUDE.md Regel 2. **Status:** integriert.

### L9 — Screenshot-Verifikation: capturePage-Größe prüfen, 0 Byte = GPU-Race, nicht Code-Bug (Arbeitsweg)
**Erkenntnis:** 8 schnelle Electron-Starts hintereinander erzeugten 8× 0-Byte-PNGs
(leeres capturePage, GPU-Compositor-Race), nicht weil der Code kaputt war. Mit
`-NoNewWindow` + längerem Settle (600 ms) und Einzel-Isolation kamen valide 160–290 KB.
**Arbeitsweg:** Capture-Dateien immer über die GRÖSSE prüfen (> Schwelle), nicht nur
Existenz. 0 Byte → Race annehmen (isoliert wiederholen), nicht den Renderer verdächtigen.
**Integration-Target:** Regel 2 (Mess-Hygiene). **Status:** notiert.

### L11 — Reine Logik in geteilte UMD/CommonJS-Module auslagern macht sie testbar — danach BEIDES verifizieren (GLOBAL)
**Erkenntnis:** Die fehleranfällige Logik (Formel-Engine, Datei-Parser) lag im
Renderer-IIFE / Main-Scope und war so nicht unit-testbar. Auslagern in `src/lib/
formulas.js` (UMD: `window.AOLib` + `module.exports`) und `lib/parsers.js` (CommonJS)
→ App lädt es per `<script>`/`require`, Node-Tests per `require` — EINE Quelle, keine
Duplikate. Ergebnis: 27 Tests mit Node's eingebautem Runner, ohne Extra-Abhängigkeit.
**Globales Prinzip:** Testbarkeit kommt von der Modul-Grenze, nicht vom Test-Framework.
Reine Logik aus UI-/Framework-Scopes in geteilte Module ziehen (UMD, wenn Browser+Node
sie brauchen). Nach so einem Refactor IMMER beides prüfen: Tests grün UND App läuft
weiter (gleicher echter Pfad), denn das Verschieben kann den App-Pfad brechen
(Lade-Reihenfolge, fehlende Datei im Paket). Und: ausgelagerte Dateien außerhalb von
`src/` in `build.files` aufnehmen, sonst fehlen sie im Installer.
**Arbeitsweg:** 1) reine Funktionen identifizieren, 2) in UMD/CJS-Modul ziehen,
3) App auf das Modul umstellen (Alias/`require`), 4) `npm test` (node --test, eingebaut),
5) App am echten Pfad nachverifizieren, 6) bei Packaging: Modulpfad in `build.files` +
gepacktes Artefakt smoke-testen (Modul im asar?). **Integration-Target:** CLAUDE.md
Regel 2 (Test-Disziplin). **Status:** notiert.

### L10 — PowerShell-Commit-Messages ohne doppelte Anführungszeichen (Arbeitsweg)
**Erkenntnis:** Mehrere Commits scheiterten, weil die here-string-Commit-Nachricht
`"…"` enthielt → git zerlegte die Nachricht in Pathspecs. **Arbeitsweg:** Commit-
Messages in PowerShell-here-strings ASCII und OHNE `"` halten. **Status:** notiert.

---

## Session 1 — 2026-06-12

Erster Build: Electron-Desktop-App für Text/Code, Word (.docx), Excel (.xlsx),
PDF-Ansicht, Bilder. Stack: Electron + CodeMirror + mammoth/html-to-docx +
SheetJS + pdf.js + marked. Kontextisolierter Renderer, gesamte Datei-I/O im
Hauptprozess über IPC.

---

### L1 — Install/Build-Erfolg am Artefakt prüfen, nicht am Exit-Code (global)
**Erkenntnis:** `npm install` lief mit Exit 0 durch, aber `electron/dist` enthielt
nur `LICENSES.chromium.html`, kein `electron.exe`, keine `path.txt`. Ursache war
NICHT Defender: `@electron/get`/`extract-zip` brach beim Entpacken still ab und
meldete bei jedem Retry „Cache hit" auf dem unvollständigen Stand. Das Zip selbst
war vollständig (enthielt `electron.exe`, 73 Einträge) — manuelles Entpacken
funktionierte sofort.
**Globales Prinzip:** „Exit 0 / Cache hit ≠ vollständiges Artefakt." Nach jedem
Installer/Entpacker/Builder das konkrete Endprodukt prüfen, das man danach
ausführt — nicht den Statuscode. Bei „scheinbar OK, aber leer/unvollständig"
zuerst den Cache als Quelle verdächtigen.
**Arbeitsweg:** 1) install/build, 2) `Test-Path` auf das Schlüssel-Artefakt
(`electron.exe` + `path.txt`), 3) fehlt es trotz Exit 0 → Cache-Eintrag finden
(`%LOCALAPPDATA%\electron\Cache\<hash>\*.zip`) + löschen ODER Zip manuell per
`System.IO.Compression.ZipFile` nach `dist` entpacken und `path.txt` =
`electron.exe` schreiben, 4) erneut prüfen, dann erst starten.
**Integration-Target:** globale CLAUDE.md Regel 2 (Pkt. 19) + Memory
`reference-electron-install-windows`. **Status:** integriert.

---

### L2 — Nicht-Browser-Apps über einen env-gateten Selbst-Mess-Hook am echten Pfad verifizieren (global)
**Erkenntnis:** Die Preview-/Browser-Tools greifen bei einer Electron-App nicht.
Lösung: (a) `window.__test`-Hook im Renderer (open/getCM/setCM/setCell/saveTo),
(b) in `main` env-gateter Modus: `did-finish-load` → `executeJavaScript` treibt
den Renderer → `webContents.capturePage` schreibt je Zustand ein PNG. Zusätzlich
ein `AO_SAVETEST`-Modus, der Dateien öffnet, im Modell ändert, über die ECHTE
Kette speichert (Renderer → preload → IPC → `writeFile`) und zurückliest.
Ergebnis war `[["text",true],["xlsx",true],["docx",true]]` — Save-Pfad real
bewiesen, nicht nur die Bibliothek isoliert.
**Globales Prinzip:** Für jede Render-Umgebung ohne Browser-Preview (Electron,
Canvas, nativ) baut man einen schmalen, env-gateten Selbst-Mess-Hook IN die App
und misst über den echten Pfad — statt aus Prozess-Status/Screenshot zu raten
(Regel 2.12).
**Arbeitsweg:** 1) Renderer-Hook `window.__test`, 2) main-Modi `AO_CAPTURE`
(Screenshot je Zustand) + `AO_SAVETEST` (open→mutate→save→readback), beide
env-gated, 3) je Zustand 1 Lauf, PNGs/Resultate lesen, 4) Hooks bleiben harmlos
hinter der env-Variable für künftige Verifikation.
**Integration-Target:** globale CLAUDE.md Regel 2 (Pkt. 19). **Status:** integriert.

---

### L3 — No-Bundler-Setup: Lib-Dateipfade vor Start statisch prüfen + Versionen pinnen (global)
**Erkenntnis:** Bibliotheken direkt aus `node_modules` per `<script src>` geladen
(kein Bundler). Dateinamen variieren je Version: `pdfjs-dist@3` liefert UMD
`build/pdf.js` (v4 wäre `.mjs`), `marked@4` liefert `marked.min.js` (neuere nicht).
Ein `Test-Path` über alle referenzierten Dateien VOR dem Start fängt die
wahrscheinlichste Bruchstelle billig ab — hier waren alle 15 Pfade korrekt.
**Globales Prinzip:** Ohne Bundler ist die Datei-Existenz (nicht die API) die
erste Fehlerquelle. Vor dem Start statisch verifizieren; Versionen pinnen, deren
Auslieferungs-Dateinamen man kennt.
**Arbeitsweg:** 1) alle `<script src>`/`<link href>` auf node_modules sammeln,
2) `Test-Path`-Schleife, 3) Lücke → Version pinnen / Pfad fixen, 4) starten.
**Integration-Target:** globale CLAUDE.md Regel 2 (Pkt. 19). **Status:** integriert.

---

### L4 — Layout-Achse kommt vom Eltern-Container (flex-direction), nicht von den Kindern (GP1-Quelle)
**Erkenntnis:** Markdown-Editor und -Vorschau standen übereinander statt
nebeneinander. Quelle war NICHT die Kind-Eigenschaft (`flex: 1 1 50%`), sondern
`.pane { flex-direction: column }` des Elterns. Fix: `.pane.split { flex-direction: row }`.
**Globales Prinzip:** Variante der „erst die Quelle beweisen"-Regel (Regel 2 GP1):
Bei falscher Anordnung zweier Flex-Kinder zuerst `getComputedStyle(parent).flexDirection`
lesen, nicht an den Kindern drehen.
**Arbeitsweg:** Kinder in falscher Achse → flex-direction des Eltern-Containers
messen und dort korrigieren.
**Integration-Target:** Skill `frontend-design` (Layout-Debugging). **Status:** offen.

---

### L5 — Electron-/Node-Build-Projekte in leerzeichenfreien Pfad anlegen (Workflow)
**Erkenntnis:** Projekt bewusst nach `C:\Users\kevin\Desktop\AllesOeffner` gelegt
statt in den cwd `…\Website erstellung` (Leerzeichen) — `electron-builder` und
diverses Tooling stolpern über Leerzeichen im Pfad.
**Arbeitsweg:** Electron/Node-Build-Projekte grundsätzlich in einen Pfad ohne
Leerzeichen anlegen.
**Integration-Target:** CLAUDE.md „Studio & Projekt-Ablage" (Notiz).
**Status:** offen (niedrige Priorität, projektspezifisch genug).

---

### Regel-2-Selbstcheck dieser Session
- Anzeige aller 5 Ansichten: per `capturePage`-PNG am gerenderten Output gemessen
  (Layout/Position → Screenshot ist hier das richtige Werkzeug, Regel 2.2).
- Datenebene: Office-Libs per Schreib-+Zurücklese-Round-Trip geprüft (nicht geraten).
- Speichern: zunächst NUR auf Bibliotheksebene geprüft → Lücke erkannt (Regel 2.12,
  echter Pfad) → mit `AO_SAVETEST` end-to-end durch die echte UI-Kette nachgeholt
  und zurückgelesen. Lücke geschlossen.
