# Learnings — AllesOeffner (Universal-Datei-Editor, Electron)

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
