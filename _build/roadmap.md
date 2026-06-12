# Roadmap — Der alles Öffner (Vollausbau)

Status: [ ] offen · [~] in Arbeit · [x] fertig + verifiziert

## Welle 1 — Editor-Komfort & Politur  ✅ FERTIG
- [x] Statusleiste: Zeilen-/Wort-/Zeichenzähler
- [x] Suchen & Ersetzen (Strg+H)
- [x] Sitzung wiederherstellen (Tabs nach Neustart zurück) + zuletzt geschlossenen Tab erneut öffnen
- [x] Auto-Speichern (umschaltbar)
- [x] Tabs neu anordnen (Drag) + anheften
- [x] Tastatur-Spickzettel (Strg+/)
- [x] Drucken (Strg+P)
- [x] Zen-Modus (Seitenleiste aus)
- [x] Mehrere Themes (hell/dunkel/mitternacht/kontrast) + 5 Akzentfarben
- [x] Zoom pro Ansicht (Strg +/−/0, über Menü-Rollen)

## Welle 2 — Mehr Dateitypen  ✅ FERTIG
- [x] CSV als echtes Tabellen-Raster (speichert als CSV/TSV)
- [x] JSON-Baum-Ansicht (aufklappbar) + XML formatieren (eigener Indenter, test-driven)
- [x] Code formatieren (Prettier) für JS/TS/JSON/HTML/CSS/SCSS/MD/YAML
- [x] Hex-Viewer für Binärdateien (erste 256 KB)
- [x] Audio/Video-Player
- [x] ZIP/Archive: Inhalt anzeigen, Einträge per Doppelklick öffnen
- [x] RTF / ODT / ODS als Text (schreibgeschützt)
- [x] EPUB-Ansicht (über Archiv-Browser)
- [x] PowerPoint (.pptx) Text-Vorschau (schreibgeschützt)

## Welle 3 — PDF ausbauen  ✅ KERN FERTIG
- [x] Seiten-Miniaturen-Leiste (klickbar, Drag-Sortieren)
- [x] Text im PDF suchen (springt zur Seite)
- [x] Seiten verwalten: drehen, löschen, neu sortieren, extrahieren
- [x] PDFs zusammenführen + Seite herauslösen (Teilen)
- [x] PDF → Text exportieren (als neue Notiz)
- [x] Annotieren: Bereich gelb markieren (ins PDF gebacken)
- [x] PDF speicherbar (geänderte Seiten als .pdf schreiben)
- [x] Freihand-Zeichnen + Text-Notizen (ins PDF gebacken, Koordinaten test-driven)
- [x] Formulare ausfüllen (Textfelder + Checkboxen, Round-Trip getestet)

## Welle 4 — Office tiefer  ✅ KERN FERTIG
- [x] Word: Schriftgröße, Textfarbe, Ausrichtung, Tabelle/Bild einfügen, Rechtschreibung (de)
- [x] Excel: Formeln (=SUMME/MITTELWERT/MIN/MAX/ANZAHL + Arithmetik, sicher ohne eval)
- [x] Excel: Sortieren (Spaltenkopf klicken) + Balkendiagramm
- [x] Export-Brücken: Text/MD/Word → PDF + HTML + DOCX
- [x] Excel Filtern (Spaltenfilter: Text + numerisch >,<,>=,<=,= ) — test-driven
- [x] Excel Zellformat (Fett/Textfarbe/Füllung pro Zelle) — persistiert via exceljs, Round-Trip getestet

## Welle 5 — Windows-Integration  ✅ FERTIG
- [x] Eigenes App-Icon (Dokumentstapel, Markenverlauf)
- [x] .exe-Installer (electron-builder/NSIS, Desktop-Verknüpfung)
- [x] „Öffnen mit Der alles Öffner" (fileAssociations) + Doppelklick öffnet Datei (argv)
- [x] Single-Instance (zweite Instanz öffnet im selben Fenster)
- [x] Encoding-Wahl (UTF-8 / Latin-1 / Windows-1252) + Großdatei-Schutz (>12 MB)
- [x] Über-Dialog + Versions-/Update-Check
- [x] Auto-Update: electron-updater verdrahtet (Prüfen → Herunterladen → Installieren),
      Start-Check + Menü; braucht nur noch GitHub-Releases + owner/repo in package.json

## Welle 6 — Werkzeuge & Befehlspalette  ✅ FERTIG (test-driven)
- [x] Werkzeuge-Menü (Text/Code): Zeilen sortieren (A→Z/Z→A/numerisch), Duplikate/
      Leerzeilen entfernen, trimmen, umkehren, GROSS/klein/Titel — wirkt auf Auswahl
      oder ganzes Dokument
- [x] Konvertieren: CSV→JSON, JSON→CSV, JSON verschönern/minimieren/Schlüssel sortieren
- [x] Codieren: Base64 (UTF-8-sicher) + URL codieren/decodieren
- [x] Textstatistik (Zeichen/Wörter/Zeilen/Sätze/Lesezeit)
- [x] Befehlspalette (Strg+Shift+P) mit unscharfer Suche über alle Aktionen
- [x] 27 neue Tests in `src/lib/tools.js` (Summe 68), App-Pfad objektiv per
      Datei-Round-Trip verifiziert, Palette per Screenshot

## Welle 7 — PDF komfortabel beschriften  ✅ FERTIG (test-driven)
- [x] Text ins PDF schreiben mit wählbarer Größe, Farbe und Schriftart
      (Standard/Serif/Mono) — Stil-Leiste bei aktivem Notiz-Werkzeug
- [x] On-Page-Editor: auf die Seite klicken -> schwebende, verschiebbare Tipp-Box,
      mehrzeilig, Setzen per Button oder Strg+Enter, Abbrechen per Esc
- [x] Rückgängig (Undo-Stack, max 20) für Notiz/Zeichnung/Markierung
- [x] 10 neue Tests in `src/lib/pdftext.js` (Farbe-Parsing, Schrift-Mapping,
      mehrzeilige Platzierung) — Summe 78
- [x] Verifiziert: gestylter mehrzeiliger Text gebacken, Undo entfernt ihn,
      On-Page-Editor-UI per Screenshot (alles am echten PDF)
