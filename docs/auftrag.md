# Codex-Auftrag – Sillbeam for VS Code v0.1.0

## 1. Ziel und Aufgabenstellung

Entwickle eine eigenständige, vollständig funktionsfähige Visual-Studio-Code-Erweiterung für das Sillbeam-Ökosystem.

**Projektname:** Sillbeam for VS Code  
**Entwicklungssprache:** TypeScript  
**Plattform:** Visual Studio Code Extension API  
**Mindestversion von Sillbeam Core:** v0.3.0  
**Erste geplante öffentliche Version:** v0.1.0

Die Erweiterung integriert Sillbeam Core direkt in den Entwicklungsalltag von Symfony-Entwicklern.

Architekturverstöße sollen automatisch erkannt, direkt im Editor markiert und verständlich erklärt werden.

Der Entwickler soll Sillbeam verwenden können, ohne für jede Prüfung manuell die CLI auszuführen.

Das Projekt muss als installierbare `.vsix`-Datei gebaut werden können.

**Es ist ein funktionsfähiges Plugin zu entwickeln, keine reine UI-Demo oder Machbarkeitsstudie.**

## 2. Verbindliche technische Referenzen

### Sillbeam Core

Repository:

https://github.com/WebSign-Dev/sillbeam-core

Verbindliche Referenz: Tag `v0.3.0`

Untersuche die tatsächlich vorhandenen CLI-Befehle und JSON-Schemas, insbesondere:

- `docs/reference/cli.md`
- `docs/reference/architecture-report.schema.json`
- `docs/reference/doctor-report.schema.json`
- `docs/reference/mermaid-graph.md`
- `docs/reference/module-inspection.md`
- `ArchitectureReport`
- `ArchitecturePresentation`
- `DiagnosticCollection`

### Bestehendes PhpStorm-Plugin

Repository:

https://github.com/WebSign-Dev/sillbeam-for-phpstorm

Untersuche den aktuellen Branch `prototyp`.

Betrachte insbesondere:

- Core-Erkennung
- Analysekoordination
- Snapshot-Validierung
- Editor-Markierungen
- Hover-Diagnosen
- Original-Core-Diagnosen
- Fundstellen-Navigation
- UI-Zustandsverwaltung
- Abbrechen und erneutes Laden
- Einstellungen und Lokalisierung

Falls verfügbar, kann die vorhandene PhpStorm-Plugin-ZIP als zusätzliche Funktionsreferenz dienen.

Das Kotlin-Plugin darf nicht technisch portiert werden. Verwende die jeweiligen nativen VS-Code-APIs.

**Ziel ist dieselbe fachliche Funktionalität, nicht derselbe Quellcode oder eine pixelidentische Benutzeroberfläche.**

## 3. Zentrales Architekturprinzip

**Core owns the logic and meaning. Integrations own the experience.**

Sillbeam Core ist die einzige fachliche Instanz.

Core ist verantwortlich für:

- Architekturregeln
- Modulidentitäten und Abhängigkeiten
- Architekturprüfung
- Original-Findings
- Diagnosegruppierung
- Problemerklärungen
- Warnungen und Lösungshinweise
- Installationsprüfung
- Architekturgraphen

Das VS-Code-Plugin übernimmt ausschließlich:

- Erkennung einer vorhandenen Core-Installation
- Ausführung vorhandener Core-Befehle
- Verarbeitung dokumentierter Core-Ausgaben
- Anzeige und Navigation
- Editor-Diagnosen und Hover
- Lokale Einstellungen
- Zustands- und Prozessverwaltung

Es darf keine zweite Architektur-Engine in TypeScript entstehen.

Keine eigenen Modulregeln, Abhängigkeitsheuristiken oder fachlichen Lösungsempfehlungen implementieren.

## 4. Projektstruktur und Technologie

Erstelle ein separates VS-Code-Extension-Projekt.

Vorgesehene Technologien:

- TypeScript mit aktiviertem Strict Mode
- Node.js
- VS Code Extension API
- npm
- ESLint
- Offizielle VS-Code-Testwerkzeuge
- `@vscode/vsce` für den späteren VSIX-Build

Verwende eine aktuelle stabile und offiziell unterstützte VS-Code-API-Version. Lege die Mindestversion in `engines.vscode` nachvollziehbar fest.

Eine sinnvolle interne Struktur wäre:

```text
src/
├── extension.ts
├── core/
│   ├── CoreDetector.ts
│   ├── ApplicationResolver.ts
│   ├── CoreCliClient.ts
│   └── CoreCapabilities.ts
├── analysis/
│   ├── AnalysisCoordinator.ts
│   ├── SnapshotStore.ts
│   └── ArchitectureReportParser.ts
├── diagnostics/
│   ├── DiagnosticProvider.ts
│   ├── HoverProvider.ts
│   └── LocationResolver.ts
├── views/
│   ├── SillbeamViewProvider.ts
│   ├── ArchitectureView.ts
│   ├── LocationsView.ts
│   ├── DoctorView.ts
│   └── GraphView.ts
├── configuration/
│   └── Settings.ts
└── test/
```

Diese Struktur ist ein Vorschlag.

Prüfe sie gegen die tatsächlichen Anforderungen und vermeide unnötige Abstraktionsschichten.

## 5. Sillbeam Core automatisch erkennen

Das Plugin funktioniert ausschließlich zusammen mit einer bestehenden Sillbeam-Core-Installation.

Es darf Core nicht eigenständig installieren oder verändern.

### Rekursive Anwendungserkennung

Die Erkennung muss auch innerhalb verschachtelter Symfony-Anwendungen funktionieren.

Beispiele:

```text
project/
├── backend/
│   ├── composer.json
│   ├── vendor/
│   ├── bin/console
│   └── src/
└── frontend/
```

```text
workspace/
├── apps/
│   ├── api/
│   │   ├── composer.json
│   │   ├── vendor/
│   │   └── bin/console
│   └── admin/
│       ├── composer.json
│       ├── vendor/
│       └── bin/console
└── packages/
```

Berücksichtige normale Symfony-Projekte, Roof-Projektstrukturen und Monorepos.

### Erkennungsschritte

1. Workspace-Folder bestimmen.
2. Mögliche Composer-Anwendungswurzeln suchen.
3. Tatsächliche Composer-Installationsinformationen prüfen.
4. Installation von `websign-dev/sillbeam-core` bestätigen.
5. Core-Version verifizieren.
6. Symfony-Console-Einstiegspunkt prüfen.
7. Lokalen PHP-Interpreter ermitteln beziehungsweise konfigurieren.

Unterstütze abweichende Composer-`vendor-dir`-Konfigurationen und prüfe Symlinks sicher.

Die Suche muss begrenzt und effizient bleiben.

Verzeichnisse wie `.git`, `node_modules`, `vendor`, `var/cache`, `dist` und `build` dürfen nicht unnötig rekursiv durchsucht werden.

### Mehrere Anwendungen

Wenn genau eine gültige Sillbeam-Anwendung gefunden wird, verwende sie automatisch.

Wenn mehrere gefunden werden, biete eine eindeutige Auswahl an.

Unterstütze außerdem VS-Code-Multi-Root-Workspaces.

Für den ersten Prototypen genügt eine aktive Sillbeam-Anwendung zur selben Zeit. Die Struktur sollte spätere parallele Unterstützung nicht verhindern.

Die gewählte Anwendungswurzel ist verbindlich für:

- CLI-Ausführung
- Working Directory
- Fundstellen
- Snapshots
- Editor-Diagnosen
- Doctor
- Graph-Ausgabe

## 6. Architekturprüfung über Core

Verwende ausschließlich die dokumentierte Core-CLI:

```bash
php bin/console sillbeam:architecture --format=json
```

Die JSON-Ausgabe von Core v0.3.0 verwendet Schema-Version 1 mit:

- `schema_version`
- `status`
- `valid`
- `complete`
- `findings`
- `modules`
- `projects`

Verarbeite diese Felder entsprechend dem offiziellen JSON-Schema.

Die Exit-Codes bedeuten:

- `0`: Architektur gültig
- `1`: Architekturverstöße vorhanden
- `2`: Analyse unvollständig beziehungsweise nicht ausführbar

**Exit-Code 1 ist ein reguläres Analyseergebnis und kein Prozessfehler.**

Unvollständige Analysen dürfen nicht als gültige Architektur dargestellt werden.

Original-Findings müssen in ihrer Reihenfolge und Anzahl erhalten bleiben.

Keine eigene Deduplizierung der Core-Findings.

## 7. Automatische Analyse während der Entwicklung

Implementiere eine ereignisgesteuerte, nicht blockierende Architekturprüfung.

### Standardverhalten

- Prüfung nach dem Speichern relevanter Dateien.
- Zusammenfassen mehrerer Änderungen.
- Konfigurierbares Debouncing.
- Keine unbegrenzte Warteschlange.
- Veraltete Ergebnisse verwerfen.
- Maximal eine aktive Architekturprüfung pro Anwendung.
- Kontrolliertes Abbrechen laufender Prozesse.

### Optionaler Live-Modus

Zusätzlich kann ein Modus angeboten werden, der nach einer Schreibpause automatisch prüft.

**Wichtige Einschränkung:** Core v0.3.0 analysiert gespeicherte Dateien, keine ungespeicherten VS-Code-Dokumentinhalte.

Wenn dieser Modus automatisch speichert, muss das explizit aktiviert werden.

Keine stillschweigende Speicherung aller Dateien.

Keine Aussage über ungespeicherte Codeänderungen als tatsächlich geprüfte Architektur.

### Änderungsüberwachung

Berücksichtige unter anderem:

- PHP-Dateien
- Symfony-Konfigurationsdateien
- YAML und YML
- XML, soweit für die Anwendung relevant
- composer.json und composer.lock
- Modul-Descriptoren
- relevante Symfony-Konfigurationsimporte

Die Projektstruktur darf nicht bei jeder Tastatureingabe erneut vollständig durchsucht werden.

## 8. Editor-Diagnosen

Die wichtigste Funktion des Plugins ist die direkte Anzeige von Architekturverstößen im VS-Code-Editor.

Verwende:

`vscode.languages.createDiagnosticCollection('Sillbeam')`

Für jedes vom Core gelieferte Finding mit gültigem Dateipfad und Zeileninformation:

- Betroffene Datei ermitteln.
- Richtige Zeile markieren.
- Originalregelcode übernehmen.
- Originalfehlermeldung anzeigen.
- Severity entsprechend dem Core-Ergebnis zuordnen.
- Sillbeam als Quelle kennzeichnen.

VS Code muss die Findings auch in der integrierten Problems-Ansicht anzeigen.

### Fehlerpositionen

Core liefert Dateipfade und Zeilen, aber nicht grundsätzlich exakte Token-Spalten.

Daher:

- Keine Zeichenpositionen erfinden.
- Wenn keine präzise Spalte existiert, eine sinnvolle Zeilenmarkierung verwenden.
- 1-basierte Core-Zeilennummern korrekt in 0-basierte VS-Code-Positionen umrechnen.
- Veraltete Fundstellen entfernen.
- Dateien außerhalb der erkannten Anwendung nur mit verifizierter Pfadauflösung behandeln.

### Nach Fehlerkorrekturen

Nach einer erfolgreichen erneuten Prüfung müssen behobene Fehler automatisch verschwinden.

Die DiagnosticCollection muss immer dem aktuellen gültigen Analyse-Snapshot entsprechen.

## 9. Hover-Diagnosen

Verwende einen nativen VS-Code-`HoverProvider`.

Der Hover soll verständlich und kompakt sein.

Gewünschte Informationshierarchie:

**Sillbeam · Architecture**

Original-Core-Fehlermeldung

`Portrait → Statistics`, sofern diese Beziehung eindeutig aus dem Finding hervorgeht.

**Core hint**

Tatsächlich vorhandener Core-Hinweis.

Technische Angaben:

`code.undeclared_dependency`

Weitere Kontextinformationen bei Bedarf.

### Verbindliche Regeln

- Keine erfundenen Diagnosegruppen.
- Keine eigenen Reparaturanweisungen.
- Keine unsicheren Codekorrekturen.
- Keine neue Core-Ausführung beim Hover.
- Ausschließlich Ergebnisse des aktuellen Snapshots verwenden.
- Markdown-Inhalte sicher aufbereiten.
- Keine ungeprüften HTML-Inhalte oder ausführbaren Kommandolinks zulassen.

Die Hover-Darstellung darf keine normalen VS-Code-Funktionen beschädigen.

## 10. Zentrale Sillbeam-Oberfläche

Erstelle eine eigene integrierte Sillbeam-Ansicht.

Die Oberfläche soll sich natürlich in VS Code einfügen, aber die klare Informationshierarchie der PhpStorm-Integration übernehmen.

### Grundstruktur

**Sillbeam**

- Architecture
- Locations
- Installation / Doctor
- Graph

Die Darstellung soll kompakt sein und sich an unterschiedliche Fenstergrößen anpassen.

### Architecture

Zeige:

- Architekturstatus
- Anzahl Findings
- Anzahl Module und Projects
- Dauer der letzten Prüfung
- letzte erfolgreiche Prüfung
- aktuelle Core-Version
- aktive Anwendung
- Run Check

Die vollständigen Core-Diagnosen müssen lesbar sein.

Core v0.3.0 liefert die vollständigen gruppierten Diagnosen über die originale CLI-Ausgabe:

```bash
php bin/console sillbeam:architecture --all --no-ansi -v
```

Verwende diese Ausgabe als fachliche Referenz.

Die Darstellung soll gut lesbar sein und die vorhandenen Core-Abschnitte beibehalten.

**Keine eigene Interpretation der CLI-Texte als strukturierte Diagnoseobjekte.**

Der zusätzliche Core-Aufruf erfolgt nur bei Bedarf und wird für den aktuellen Snapshot zwischengespeichert.

### Locations

Zeige einzelne Original-Findings.

Dateibasierte Gruppen sind erlaubt, beispielsweise:

```text
PortraitController.php (4)
  Line 51 – code.undeclared_dependency
  Line 88 – code.undeclared_dependency

PortraitRuntime.php (3)
  Line 27 – code.undeclared_dependency
```

Das ist eine reine Navigationsgruppierung, keine fachliche Diagnosegruppierung.

Ein Klick beziehungsweise eine eindeutige Navigationsaktion öffnet die jeweilige Datei und Zeile.

Technische Details können bei Bedarf eingeblendet werden.

### UI-Technologie

Nutze bevorzugt native VS-Code-Komponenten:

- TreeView / TreeDataProvider
- Commands
- StatusBarItem
- DiagnosticCollection
- HoverProvider
- geeignete View-Container

Für die formatierte ausführliche Diagnose- oder Graph-Ansicht darf eine Webview verwendet werden, wenn dies einen tatsächlichen Mehrwert liefert.

Deren Oberfläche muss VS-Code-Theme-Farben, Tastaturbedienung und Content Security Policy berücksichtigen.

Keine unnötige eigenständige Frontend-Anwendung oder zusätzliche große UI-Framework-Abhängigkeit einführen.

## 11. Doctor-Integration

Core v0.3.0 stellt bereits Folgendes bereit:

```bash
php bin/console sillbeam:doctor --format=json
```

Implementiere eine eigene, kompakte Installationsansicht.

Berücksichtige die drei Zustände:

- `verified`
- `action required`
- `not verified`

`not verified` darf niemals als erfolgreich geprüft interpretiert werden.

Zeige ausschließlich die von Core gelieferten Informationen.

Mehrere Doctor-Checks mit derselben Check-ID müssen erhalten bleiben.

Der Doctor wird auf Benutzeraktion ausgeführt.

Keine automatische Konfigurationsreparatur.

Bei nicht vorhandenem Core oder fehlerhaftem Console-Einstiegspunkt einen verständlichen lokalen Hinweis anzeigen.

## 12. SVG-Architekturgraph

Core v0.3.0 erzeugt SVG-Diagramme direkt.

Verwende:

```bash
php bin/console sillbeam:graph --format=svg --output=<plugin-cache-path>
```

Der Ausgabeort muss kontrolliert und außerhalb der Anwendungsquellen liegen.

Keine ungefragten Änderungen an Projektdateien.

### Funktionen

- Gesamtgraph erzeugen.
- Graph öffnen.
- Auf ein bestimmtes Modul fokussieren.
- Graph aktualisieren.
- SVG in einer geeigneten VS-Code-Ansicht darstellen.

Falls eine Webview verwendet wird:

- Content Security Policy setzen.
- SVG sicher behandeln.
- Keine externen Ressourcen oder aktive Skripte zulassen.
- Zoom und Scrolling ermöglichen.
- Kein neues fachliches Graphmodell implementieren.

Ein erfolgreich erzeugtes SVG kann trotz Architekturverstößen einen Exit-Code 1 liefern. Auch eine unvollständige Analyse mit Exit-Code 2 kann ein diagnostisches SVG erzeugen.

Die Fehlercodes 3 und 4 müssen gesondert behandelt werden.

**Core bleibt der einzige Graph-Renderer.**

## 13. Modulinspektion

Prüfe zusätzlich eine einfache Anbindung von:

```bash
php bin/console sillbeam:inspect:module <descriptor-fqcn>
```

Für den ersten Prototypen genügt:

- Ein Modul eindeutig auswählen.
- Core-Befehl ausführen.
- Originale Inspektionsausgabe anzeigen.
- Optionale ausführliche Ausgabe über `-v`.

Bei mehrdeutigen Modul-IDs keine willkürliche Auswahl treffen.

Core v0.3.0 liefert dafür noch kein dokumentiertes JSON. Keine eigene fachliche Struktur aus dem Text parsen.

Die vollständige native Modulansicht ist nicht Teil dieses Auftrags.

## 14. Deutsche und englische Oberfläche

Die Plugin-eigenen Bedienelemente sollen Deutsch und Englisch unterstützen.

Beispiele:

- Run Check / Architektur prüfen
- Locations / Fundstellen
- Installation / Installation
- Graph / Graph
- Settings / Einstellungen
- Loading / Wird geladen
- Cancel / Abbrechen

Verwende die offiziellen Lokalisierungsmechanismen von VS Code.

Englisch ist die Standardsprache.

Die Sprachwahl kann sich zunächst an der VS-Code-Oberflächensprache orientieren.

**Fachliche Core-Diagnosen dürfen nicht innerhalb des Plugins übersetzt werden.**

Core v0.3.0 liefert diese derzeit auf Englisch.

Die spätere Mehrsprachigkeit soll zentral von Core bereitgestellt werden.

## 15. Vorbereitung auf Core v0.4.0

Für Core v0.4.0 ist eine strukturierte Diagnostic-API geplant.

Vorgesehener zukünftiger Aufruf:

```bash
php bin/console sillbeam:architecture --format=diagnostics-json
```

Diese Schnittstelle ist in Core v0.3.0 nicht vorhanden.

Die Plugin-Architektur muss später einen entsprechenden Adapter aufnehmen können.

Dann können native Diagnosekarten vollständige Core-Gruppen mit:

- Diagnosetitel
- Modulbeziehung
- Problem
- Auswirkungen
- Warnungen
- Lösungsschritten
- exakten Finding-Indizes

darstellen.

Bis dahin wird ausschließlich mit den tatsächlich vorhandenen Core-v0.3.0-Verträgen gearbeitet.

**Keine Simulation oder eigene Vorwegnahme der geplanten API.**

Die Benutzeroberfläche soll für einen späteren Wechsel der Datenquelle möglichst unverändert bleiben können.

## 16. Sicherheit und Prozessverwaltung

Besonders wichtig:

- Workspace Trust respektieren.
- Keine automatische Codeausführung in nicht vertrauenswürdigen Workspaces.
- PHP-Prozesse ohne Shell-Interpolation starten.
- Argumente sicher übergeben.
- Konfigurierbare Timeouts.
- Laufende Prozesse abbrechen können.
- Prozess- und Event-Listener beim Deaktivieren freigeben.
- Keine Endlosschleifen.
- Keine unbegrenzten Hintergrundanalysen.
- Keine Netzwerkübertragung von Quellcode oder Diagnosen.
- Keine Telemetrie.
- Keine automatische Installation weiterer Werkzeuge.

Das Plugin muss sauber zwischen Architekturprüfung und dem optionalen Laden ausführlicher Diagnosen unterscheiden.

Das Abbrechen der Textausgabe darf ein bereits gültiges Architekturergebnis nicht löschen.

## 17. VS-Code-Einstellungen

Implementiere nachvollziehbare Workspace-Einstellungen:

- Automatische Prüfung ein/aus.
- Prüfung beim Speichern.
- Optionaler Modus nach Schreibpause.
- Debounce-Zeit.
- Lokaler PHP-Interpreter.
- Analyse-Timeout.
- Ausgewählte Symfony-Anwendungswurzel.
- Anzeige und Aktualisierung der Diagnoseansicht.

Geeignete Standardwerte festlegen und dokumentieren.

Keine unnötigen Einstellungen anbieten, die noch keine Funktion besitzen.

## 18. Tests

Erstelle eine sinnvolle Kombination aus Unit-Tests und VS-Code-Integrationstests.

### Pflichtbereiche

**Core-Erkennung**

- Root-Installation
- `backend/`
- `app/`
- tiefer verschachtelte Monorepos
- mehrere Composer-Anwendungen
- mehrere Workspace-Folder
- benutzerdefiniertes vendor-dir
- fehlende Core-Installation
- nicht unterstützte Version

**Analyse**

- Exit-Code 0
- Exit-Code 1
- Exit-Code 2
- ungültiges JSON
- unbekannte Schema-Version
- Findings ohne Datei
- mehrere Findings derselben Zeile
- unveränderte Original-Finding-Reihenfolge
- veralteter Snapshot
- wiederholte schnelle Änderungen
- Cancellation und Timeout

**VS-Code-Integration**

- DiagnosticCollection
- HoverProvider
- Fehler verschwinden nach Korrektur
- Dateinavigation
- Commands
- Tool-View-Zustände
- Reload und Deactivation
- Wechsel des aktiven Workspace
- keine Analyse in untrusted Workspaces

**Doctor und Graph**

- Doctor-JSON korrekt verarbeitet
- dreistufige Statussemantik
- wiederholte Check-IDs
- SVG-Ausgabe und Dateisicherheit
- Graph-Exit-Codes
- fehlgeschlagene Graph-Erzeugung

**Performance**

- Mehrere schnelle Speicherereignisse
- große Workspaces
- mindestens 100 Module mit realistischen Findings
- keine Blockierung des VS-Code-Extension-Hosts
- keine unnötigen Core-Aufrufe durch UI-Interaktionen

Verwende nach Möglichkeit eine reale Symfony-Testanwendung mit Core v0.3.0.

Mocks allein sind kein ausreichender Nachweis der tatsächlichen Integration.

## 19. Installation und Build

Das Projekt muss die notwendigen Dateien enthalten:

- `package.json`
- `tsconfig.json`
- Extension Entry Point
- Build-Konfiguration
- Tests
- README
- CHANGELOG
- Lizenzdatei nach Klärung der Projektlizenz
- Lokalisierungsdateien
- Extension-Icon
- Dokumentation der unterstützten Core-Versionen

Prüfe die notwendigen npm-Skripte, beispielsweise:

```bash
npm ci
npm run compile
npm run lint
npm test
npx @vscode/vsce package
```

Erstelle eine installierbare `.vsix`-Datei.

Die Installation muss lokal über **Install from VSIX** möglich sein.

Führe das Plugin nach Möglichkeit im VS Code Extension Development Host aus und prüfe die tatsächliche Integration.

Keine simulierte Testansicht als Nachweis einer funktionierenden Core-Anbindung verwenden.

## 20. Scope und Arbeitsregeln

- Eigenständiges VS-Code-Projekt entwickeln.
- Sillbeam Core nicht verändern.
- PhpStorm-Repository nicht verändern.
- Keine Architekturregeln duplizieren.
- Keine eigenen Diagnosegruppen erfinden.
- Keine automatischen Quick Fixes.
- Keine neue Core-API implementieren.
- Keine Hub-Anbindung.
- Keine Cloud-Dienste.
- Keine zusätzlichen Hintergrundserver.
- Keine Veröffentlichung im VS Code Marketplace.
- Keine Commits, Pushes, Tags oder Releases ohne ausdrückliche Freigabe.

Arbeite in sinnvollen zusammenhängenden Entwicklungsschritten.

Keine unnötige Micro-Aufteilung.

Wenn eine Anforderung aufgrund tatsächlicher Grenzen der VS-Code-API oder Core v0.3.0 nicht vollständig umsetzbar ist, dokumentiere die Einschränkung.

Implementiere keine Scheinlösung, die nur in Tests funktioniert.

## 21. Reihenfolge der Umsetzung

**Phase A – Technische Grundlage**

Projektstruktur, Core-Erkennung, Application Resolver, CLI-Prozessverwaltung, JSON-Parser, Snapshot-Verwaltung.

**Phase B – Entwicklungsintegration**

Automatische Prüfungen, DiagnosticCollection, Editor-Hover, Fehlernavigation und Cancellation.

**Phase C – Benutzeroberfläche**

Kompakte Sillbeam-Ansicht, Core-Diagnosen, Fundstellen, Statusanzeige, Einstellungen und Lokalisierung.

**Phase D – Core-Funktionen**

Doctor-Integration, SVG-Graph und einfache Modulinspektion.

**Phase E – Qualitätssicherung**

Unit-Tests, echte VS-Code-Integrationstests, Performanceprüfungen, VSIX-Build und Installationsprüfung.

Jede Phase muss auf den tatsächlich vorhandenen Funktionen aufbauen.

## 22. Abschlussbericht

Nach der Implementierung liefere:

1. Projektstruktur.
2. Implementierte Funktionen.
3. Vergleich der funktionalen Parität zu PhpStorm.
4. Verwendete Core-v0.3.0-Schnittstellen.
5. Testergebnisse mit tatsächlich ausgeführten Befehlen.
6. Ergebnis des VSIX-Builds.
7. Installationsanleitung.
8. Bekannte technische Einschränkungen.
9. Offene Punkte für spätere Core-v0.4.0-Integration.
10. Hinweise auf notwendige Änderungen vor einer Marketplace-Veröffentlichung.

Nicht implementierte oder nicht geprüfte Funktionen ausdrücklich kennzeichnen.

## Verbindliches Abnahmekriterium

Der Prototyp gilt erst als technisch erfolgreich, wenn folgende Anwendung nachgewiesen ist:

Ein Entwickler öffnet ein Symfony-Projekt mit installiertem Sillbeam Core v0.3.0 in Visual Studio Code.

Er verändert eine PHP-Datei so, dass ein tatsächlicher Architekturverstoß entsteht.

Nach dem Speichern:

1. Core wird automatisch ausgeführt.
2. VS Code zeigt den Architekturverstoß im Editor.
3. Die Problems-Ansicht enthält den Fehler.
4. Beim Hover erscheint die originale Sillbeam-Diagnose zum Finding.
5. Die Sillbeam-Ansicht zeigt die verfügbaren vollständigen Core-Erklärungen.
6. Die Fundstelle kann geöffnet werden.
7. Nach der Korrektur und erneuten Prüfung verschwindet der Verstoß.

Zusätzlich müssen die Anwendungserkennung in `backend/` und `app/`, die Doctor-Ausgabe und der sichere SVG-Export nachgewiesen sein.

**Das Ziel ist Sillbeam for VS Code als echte, eigenständige IDE-Integration – mit derselben fachlichen Grundlage wie Sillbeam for PhpStorm.**

Core bleibt die einzige fachliche Wahrheit.