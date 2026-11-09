# Abschlussbericht — Sillbeam for VS Code v0.1.0

> Historischer Stand des Erstprototyps. Die späteren Korrekturen und aktuellen Nachweise stehen in [Code-Review-Fixes und UX](review-fixes.md).

Stand: 3. November 2026. Lokaler Prototyp, keine Veröffentlichung. Lizenz nach ausdrücklicher Nutzerentscheidung: MIT. Während der Implementierung wurden keine Commits, Pushes, Tags oder Releases erstellt und die Referenz-Repositories nicht bearbeitet. Anschließend hat der Nutzer die sinnvoll aufgeteilten lokalen Commits für VS Code und die vorhandenen PhpStorm-Änderungen ausdrücklich beauftragt. Pushes, Tags, Releases und Veröffentlichungen sind weiterhin nicht freigegeben.

## 1. Projektstruktur

- `src/extension.ts`: native VS-Code-Registrierung, aktive Anwendung, Ereignisse und Commands.
- `src/core/CoreDetector.ts`: Composer-Installation, Versionsuntergrenze, begrenzte rekursive Multi-Root-Suche und Root-Auflösung.
- `src/core/CoreCliClient.ts`: PHP-Prüfung, sichere Argumentübergabe, Ausgabegrenze, Timeout und Prozessabbruch.
- `src/analysis/`: offizielle Schema-Validierung, gespeicherte Dateifingerprints, generationsgebundene Snapshots und serialisierter Koordinator.
- `src/diagnostics/`: kanonische Fundstellen, DiagnosticCollection und sicherer nativer Hover.
- `src/views/`: native Trees, unveränderte Core-Textdokumente und sichere SVG-Ansicht.
- `src/configuration/`: wirksame, begrenzte Workspace-Einstellungen.
- `test/unit/`, `test/integration/`, `test/fixture/`: Unit-Tests, echter Extension Host und lockfile-fixierte Symfony/Core-Anwendung.
- `resources/`, `l10n/`, `package.nls*.json`: Icon, Activity-Bar-Symbol, offizielle deutsche/englische Lokalisierung.
- `docs/reference/`: unveränderte Core-v0.3.0-Schemas und zugehörige MIT-Lizenz.

Application Resolver und Detector sind bewusst eine kleine Einheit. Es gibt keine zweite Architektur-Engine und kein zusätzliches UI-Framework.

## 2. Implementierte Funktionen

Automatische Erkennung echter Composer-Installationen einschließlich `backend/`, `app/`, Monorepos, Multi-Root und abweichendem `vendor-dir`. Installation und Paketidentität werden über `installed.json`, den tatsächlichen Paketpfad, dessen `composer.json` und `bin/console` geprüft. Rekursive Verzeichnissymlinks werden nicht verfolgt; explizite Wurzeln werden kanonisch aufgelöst.

Eine aktive Anwendung bindet sämtliche CLI-Aufrufe, Snapshots, Diagnosen und Zusatzansichten. Explizite Root-Konfiguration und native Anwendungsauswahl; Wiederverwendung der zuletzt ausgewählten vorhandenen Anwendung. PHP 8.4+ wird geprüft.

Initiale und automatische Prüfungen gespeicherter Dateien, konfigurierbares Debouncing, optionale Schreibpause mit separat freizugebendem Speichern nur des bearbeiteten Dokuments. Keine unbegrenzte Warteschlange oder parallele Architekturprüfung. Dokumentänderungen entwerten Markierungen; veraltete Prozessantworten werden verworfen. Dateifingerprints vor/nach der Prüfung schützen zusätzlich gegen veränderten Platteninhalt.

Original-Findings bleiben in Anzahl und Reihenfolge erhalten. Editor-Zeilenmarkierungen, Problems, sicherer Hover mit Originalnachricht und `context.suggestion`, dateibasierte Fundstellen-Navigation. Fatal und Error werden als VS-Code-Error abgebildet: Core v0.3.0 definiert keine Warning-Severity. Fehlende Datei/Zeile bleibt im Tree sichtbar, ohne erfundene Editorposition.

Native Architecture-, Locations-, Doctor- und Graph-Trees sowie StatusBar. Vollständige Core-Erklärungen sind ein nur lesbares Textdokument: separate bedarfsgesteuerte CLI-Ausführung, kein Textparser und keine eigenen Diagnosegruppen. Cache pro Snapshot; optionales automatisches Aktualisieren zuvor geöffneter Erklärungen ohne Fokuswechsel. Abbrechen dieser Ausgabe erhält die fertige Architekturprüfung.

Doctor auf Benutzeraktion mit drei unveränderten Core-Zuständen und erhaltenen wiederholten Check-IDs. SVG wird nur von Core erzeugt, außerhalb der Quellordner gespeichert, geprüft und als Bild in einer skriptlosen CSP-Webview angezeigt. Gesamtgraph, Aktualisierung und Fokus per eindeutigem Deskriptor. Modulinspektion mit FQCN-Quick-Pick und Originaltext, wahlweise `-v`.

## 3. Fachliche Parität zur PhpStorm-Integration

Referenz: lokaler Branch `prototyp` des vorhandenen PhpStorm-Projekts; gelesen wurden Detector, Analysekoordination, Snapshot-/Textcache, Editorintegration, Settings/Lokalisierung und Verifikationsdokumente. Keine Kotlin-Portierung.

| Funktion | VS-Code-Stand |
| --- | --- |
| Core-Erkennung und sichere Prozessausführung | Implementiert; zusätzlich rekursiv und Multi-Root |
| Koordination, Entwertung, Cancellation | Implementiert; generationsgebundene Snapshots und Dateifingerprints |
| Editor-Markierung und Original-Hover | Implementiert mit nativer DiagnosticCollection/HoverProvider |
| Originale ausführliche Core-Diagnosen | Implementiert als unverändertes Textdokument |
| Fundstellen und Zustandsanzeige | Native Trees, Commands, StatusBar |
| Deutsch/Englisch | Offizielle VS-Code-Lokalisierung |
| Doctor, SVG und Modulinspektion | Angebunden über die vorhandenen Core-Befehle |
| Pixelidentische Oberfläche | Nicht Ziel; VS-Code-eigene Darstellung |

## 4. Verwendete Core-Schnittstellen

Verbindlicher Tag `v0.3.0`, Commit `5a6694c5a06fb78adc08ab61215922e953a9368d`. Lokale Arbeitskopie des Core wird nicht als ungeprüfter Ersatz für den Tag verwendet. Die installierte Testabhängigkeit und ihr Composer-Lockfile weisen genau diesen Commit aus.

- `sillbeam:architecture --format=json`: vollständige Validierung gegen das mitgelieferte offizielle Schema 1; zusätzliche Konsistenzprüfung von Status, `valid`, `complete` und Exit 0/1/2.
- `sillbeam:architecture --all --no-ansi -v`: opake vollständige Originalerklärungen.
- `sillbeam:doctor --format=json`: offizielles Schema 1 und Exit-/Statuskonsistenz.
- `sillbeam:graph --format=svg --output=<isolierter Cache>` und optional `--module=<FQCN>`: Core-SVG, Exit 0/1/2 mit Ausgabe sowie getrennte Fehler 3/4.
- `sillbeam:inspect:module <FQCN>` mit optionalem `-v`: keine Text-zu-Domänenobjekt-Interpretation.

Zusätzlich wurden `ArchitectureReport`, `ArchitecturePresentation`, die interne `DiagnosticCollection` sowie CLI-, Graph- und Modulinspektionsreferenzen im tatsächlichen Tag untersucht. Die interne DiagnosticCollection wird nicht als öffentliches JSON nachgebaut.

## 5. Tatsächliche Testergebnisse

Siehe [Verifikationsprotokoll](verification.md) für Befehle, Umgebung, Messwerte und Grenzen. Der reale Kernablauf wurde über echte VS-Code-API-Ereignisse und echte PHP/Core-Prozesse geprüft, ohne Analyseergebnisse zu simulieren. Die Suite umfasst reguläre Verletzung und Korrektur, Problems, Hover, Originaltexte, Navigation, Doctor/SVG, Modulinspektion, unvollständige Analyse, schnelle Saves, Anwendungstausch, Reload und Deactivation.

## 6. VSIX-Build

`npm run package` verwendet `@vscode/vsce package --no-dependencies` nach TypeScript-Compile und esbuild-Bundling. Das Paket enthält die gebündelte Laufzeit, beide Sprachdateisätze, Icons, README, CHANGELOG sowie MIT-/Drittanbieter-Lizenztexte. Keine Fixtures, Testabhängigkeiten, Quellprojekte oder lokalen Cache-Dateien sind enthalten.

Artefakt: `sillbeam-for-vs-code-0.1.0.vsix` im Projektwurzelverzeichnis. Installation in ein isoliertes VS-Code-Profil per CLI und Aktivierung des tatsächlich installierten Pakets mit echter Core-/Doctor-/Graph-Ausführung wurden erfolgreich geprüft; die Benutzerinstallation bleibt unberührt.

## 7. Installation

VS Code 1.144.0+ → Erweiterungen → Drei-Punkte-Menü → **Aus VSIX installieren…** → Paket auswählen. Symfony-Projekt mit installiertem Core öffnen, Workspace vertrauen, gegebenenfalls `sillbeam.phpExecutable` und `sillbeam.applicationRoot` setzen. Sillbeam öffnen und Architektur prüfen. Die spätere manuelle Deinstallation erfolgt über die normale Erweiterungsverwaltung.

## 8. Technische Grenzen und ausdrücklich nicht geprüfte Bereiche

- Linux, PHP 8.5.4, Symfony 7.4 und VS Code 1.144.0 wurden real ausgeführt. Windows/macOS und Remote-Hosts wurden nicht ausgeführt; Windows-Unterprozesse können derzeit nur direkt beendet werden. Vollständige plattformübergreifende Prozessbaum-Cancellation bleibt offen.
- Ein aktives Symfony-Projekt zur selben Zeit. Rekursive Erkennung ist absichtlich begrenzt; tiefere Anwendungen benötigen eine explizite Wurzel. Symlink-Quellverzeichnisse werden nicht für Fingerprints verfolgt. Dateien außerhalb der kanonischen Anwendung werden nicht navigiert; manche externen Composer-Quellpakete besitzen daher keine Editor-Markierung.
- Der optionale Live-Modus mit Autosave wurde implementiert, aber nicht als eigener realer Host-Ablauf getestet. Multi-Root-Erkennung wurde mit mehreren echten Suchwurzeln geprüft; Hinzufügen/Entfernen von Workspace-Folders während einer Sitzung wurde nicht separat automatisiert. Vollständige manuelle Sichtprüfung aller Themes, Fenstergrößen, Screenreader-Interaktionen, Modul-Quick-Picks und Install-from-VSIX-GUI erfolgte nicht. Reale API-Integration und CLI-Installation sind nachgewiesen; daraus wird keine vollständige visuelle Abnahme abgeleitet.
- Kein Live-Parsing ungespeicherter Texte, kein Remote-PHP, keine Quick Fixes, keine Core-Installation, keine Cloud-/Hub-Anbindung, keine Telemetrie, keine Marketplace-Veröffentlichung.
- Die Legacy-Ausgabe von Core v0.3.0 bleibt im Original. Plugin-Bedienelemente und Einstellungen sind Deutsch/Englisch lokalisiert.
- Bekannte kleine Review-Folgepunkte: konkurrierende manuelle Graph-Anfragen können in Fertigstellungsreihenfolge erscheinen; beim Verwerfen unmittelbar nach erfolgreichem Export kann ein Cache-Unterordner übrigbleiben; nach einem Doctor-Ausführungsfehler bleibt das vorherige Ergebnis sichtbar; die reine Rekursionstiefengrenze zeigt noch keinen eigenen Hinweis. Keine dieser Grenzen wird als getestet behoben bezeichnet.
- Laufzeitabhängigkeiten ohne Audit-Befund; npm meldet weiterhin bekannte Upstream-Advisories in Entwicklungswerkzeugen. Keine erzwungenen inkompatiblen Downgrades oder ungeprüften Overrides vorgenommen.

## 9. Ergänzung zur Live-Integration mit Core v0.4.0

Core v0.4.0 verwendet Capabilities und das Live-v1-Schema. Die Architekturansicht zeigt pro Diagnose zuerst den ersten von Core gelieferten Lösungsweg mit Schritten. Findings und verifizierte Fundstellen bleiben unter den Hintergründen zugänglich. `sillbeam.language` wählt die Core-Sprache mit `auto`, `de` oder `en`. Die Oberfläche folgt weiter VS Code. Core v0.3.0 bleibt auf dem ursprünglichen CLI-Pfad. Einrichtung und Host-Test sind im [README](../README.md) beschrieben.

## 10. Vor Marketplace-Veröffentlichung

Publisher-/Repository-Identität und Branding bestätigen, unterstützte Plattformen tatsächlich prüfen, Prozessbaumbeendigung unter Windows verbessern, kleine Review-Folgepunkte schließen, vollständige visuelle/A11y-/Lokalisierungsabnahme durchführen, Testmatrix erweitern und Entwicklungswerkzeug-Advisories bewerten/aktualisieren. MIT wurde geklärt; Drittanbieterhinweise liegen bei. Eine Veröffentlichung ist durch diesen Arbeitsauftrag ausdrücklich nicht freigegeben.
