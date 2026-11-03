# Code-Review-Fixes und native UX — v0.1.0

Ausgangsstand: `29b0b786eb075c90938e5ce51eb859158569e0bf`, Branch `main`, Core v0.3.0. Die Umsetzung erfolgte lokal ohne Commits, Pushes, Tags, Releases oder Änderungen an Core/PhpStorm. Anschließend hat der Nutzer die lokalen Commits ausdrücklich beauftragt; Remote-Änderungen bleiben ausgeschlossen.

## Bestätigte Befunde und bereits vorhandene Korrekturen

Alle gemeldeten Probleme waren im Ausgangsstand nachvollziehbar: fehlende dauerhafte Quell-Evidenz für Originaltext, doppelte Originalmeldung im Hover, fehlende `.env`-Erfassung, ungeordnete Graph-Veröffentlichung, Cleanup-Lücken und veralteter Doctor-Erfolg. Die textlastigen Trees verwendeten dieselbe Play-Ikone für unterschiedliche Aktionen.

Bereits korrekt und erhalten: Before/After-Inhaltsvergleich beim JSON-Lauf, Generationen für Architekturprüfungen, serialisierte JSON-Prozesse, separate Cancellation von Originaltext, Streaming-UTF-8, sichere PHP-Argumente ohne Shell, Timeout/Ausgabegrenze, Workspace Trust, sicheres SVG-Bild mit CSP und `onSave=false`-Schutz. `CoreCliClient.ts`, `DiagnosticProvider.ts` und die Core-SVG-Validierung in `GraphView.ts` benötigten dafür keine Änderung.

## 1. Snapshot und Originaltext

`Snapshot.sourceFingerprint` enthält die SHA-256-Evidenz des tatsächlich geprüften Dateibestands. Dateinamen und einzelne Inhaltsdigests sind eindeutig eingerahmt; es wird nicht mit mehrdeutig zusammengehängten Pfaden/Inhalten oder Zeitstempeln gearbeitet. Der JSON-Bericht wird erst nach identischem Before/After-Fingerprint veröffentlicht.

Der Originaltextlauf prüft denselben Snapshot-Fingerprint vor und nach Core. Auch das Öffnen bereits gecachter Erklärungen prüft die Inhalte erneut. Nur Snapshot-Identität, aktive Anwendungsidentität, nicht abgebrochener aktueller Ladeversuch und passende Inhaltsevidenz erlauben Veröffentlichung. Bei abweichenden gespeicherten Quellen wird der Architektur-Snapshot entwertet; ein bloßer Textabbruch behält ihn dagegen bei.

Zusätzlich muss der Text-Exit zum gespeicherten Core-Status passen: valid→0, violations→1, unavailable→2. Exit-Gleichheit ist ausdrücklich nur ein weiterer Plausibilitätscheck; die eigentliche Bindung erfolgt durch Inhaltsevidenz. Der Text bleibt opak. Es gibt keinen Parser für fachliche Gruppen und keinen zusätzlichen JSON-Lauf zur Textzuordnung.

Ein laufender Textladeversuch wird zusammengefasst. Cancel plus sofortiger Retry wartet auf das beendete alte Prozesshandling und lädt erneut; alte Ergebnisse können den neuen Zustand nicht überschreiben. Neue Architekturprüfungen invalidieren ältere Texte.

## 2. Hover und Problems

Die unveränderte originale Core-Meldung bleibt in `Diagnostic.message` und damit in Problems und im nativen Diagnostic-Hover. Der eigene Hover wiederholt sie nicht. Er ergänzt ausschließlich Core-Kontext: Header, direkt gelieferte Modulbeziehung, vorhandene Suggestion, Regelkennung und vollständige Deskriptoren.

Kurze Beziehungstexte verwenden nur den exakten Core-Modulkatalog und nur bei eindeutigem FQCN **und** eindeutiger ID. Bei Mehrdeutigkeit bleibt der vollständige Originalwert stehen. Vollständige FQCNs bleiben als sekundärer Text erreichbar; es werden keine Namen aus Klassen heuristisch abgeleitet. Kleine Zeilenumbrüche ersetzen unnötige Absatzabstände. Keine eigene Scrollfläche, kein HTML, keine Kommandolinks, kein Core-Aufruf durch Hover.

Die öffentliche Diagnostic-API bietet keine frei formatierbaren Markdown-Suggestions; deshalb bleibt der ergänzende native HoverProvider erforderlich. Alle Finding-Texte laufen durch `appendText`, `isTrusted=false`, `supportHtml=false`. Quelle: [offizielle VS-Code-API](https://code.visualstudio.com/api/references/vscode-api).

Die reale gerenderte Kombination wurde mit `editor.action.showHover` in Dark und Light Theme geprüft: Die vollständige Originalmeldung kommt im DOM genau einmal vor. Screenshot-Evidenz stammt aus dem echten Electron-Workbench, nicht aus einer UI-Nachbildung:

- [Dark Theme](../artifacts/hover-dark.png)
- [Light Theme](../artifacts/hover-light.png)

Der optionale Testmodus `SILLBEAM_VISUAL_QA=1` öffnet ausschließlich während des Tests einen lokalen Electron-Debug-Port auf `127.0.0.1:9239`; das Plugin enthält keinen Debug-Server oder Netzwerkzugriff. Der Port endet mit dem Test-Host.

## 3. Symfony-Konfiguration und Datenschutz

`SourceFiles.ts` definiert dieselbe Auswahl für Watcher und Fingerprints: PHP, YAML/YML, XML, JSON/Lock-Dateien, Console sowie an der aktiven Anwendungswurzel `.env`, `.env.local`, beliebige `.env.<environment>`- und `.env.<environment>.local`-Varianten. `.env.local.php` ist als kompilierte PHP-Konfiguration ebenfalls enthalten. Ausgeschlossene Cache-/Vendor-/Build-Verzeichnisse bleiben ausgeschlossen.

Dies entspricht den [dokumentierten Symfony-Umgebungsdateien einschließlich des kompilierten Dumps](https://symfony.com/doc/current/configuration.html#overriding-environment-values-via-env-local). Es werden keine Env-Inhalte geparst, in UI übernommen, protokolliert, verändert oder automatisch geöffnet. Lediglich Inhaltsdigests gehen in flüchtige Snapshot-Evidenz ein. Die Tests erzeugen ausschließlich synthetische Dateien in der ignorierten `.test-workspace`; keine `.env`-Datei wird in Git aufgenommen.

Wie zuvor bleiben beliebige dynamisch aus PHP oder außerhalb der Anwendung geladene Dateien sowie abweichende frei programmierte Dotenv-Pfade außerhalb der Standard-Dateiregel keine vollständig ermittelte Eingabemenge. Dafür müsste Core künftig explizite Dateievidenz bereitstellen; die Integration implementiert keinen eigenen Symfony-Konfigurationsresolver. Symlink-Verzeichnisse werden weiterhin nicht rekursiv verfolgt.

Debouncing bleibt erhalten: zehn schnelle `.env`-Änderungen erzeugen im echten Host genau einen Architekturprozess. Irrelevante Textdateien entwerten den Snapshot nicht.

## 4. Graph-Anfragen und Dateilebenszyklus

Eine kleine Generationsnummer plus AbortController identifiziert jeden Auftrag. Eine neue Anfrage invalidiert/abbricht die vorherige. Nur die jüngste Anfrage derselben aktiven Anwendung darf Graph oder Status veröffentlichen. Reines Öffnen verwendet den vorhandenen SVG-Inhalt und startet keinen Prozess.

Jeder Export besitzt genau sein eigenes mit `mkdtemp` erzeugtes Verzeichnis. Ein `finally` entfernt es bei Abbruch, Fehler, ungültigem SVG oder verworfenem Ergebnis — auch wenn Core die Datei bereits erfolgreich geschrieben hat. Erst die erfolgreiche aktuelle Veröffentlichung überträgt die Eigentümerschaft an den aktiven Graphen. Dieser bleibt bei fehlgeschlagener/abgebrochener Aktualisierung erhalten; bei erfolgreichem Ersatz wird zuerst die neue Ansicht geöffnet und danach der alte Cache freigegeben.

Anwendungs-/Quellwechsel und Dispose invalidieren Anfragen und räumen aktive Graph-Dateien auf. Deactivation wartet mit `settled()` zusätzlich auf ausstehende Exporte und Löschoperationen. Gelöscht werden ausschließlich die explizit vom jeweiligen Plugin-Auftrag erzeugten Verzeichnisse, keine per Glob gefundenen fremden Ordner. Vorhandene SVG-/Pfad-/CSP-Prüfungen bleiben erhalten.

Cancellation reicht bis zum nativen Modul-Quick-Pick: Der Graph-AbortSignal löst dessen CancellationToken aus. Damit wartet Deactivation nicht auf eine noch offene Auswahl.

## 5. Doctor und native UX

Doctor hat eigene Request-Identitäten und die Plugin-Zustände idle/loading/ready/error/cancelled. Beim Start wird der vorige Bericht entfernt. Ein Ausführungsfehler zeigt keinen alten Erfolg. Die eigentlichen Core-Zustände `verified`, `action required`, `not verified`, Check-Reihenfolge und wiederholte IDs bleiben unverändert. Es gibt keine Reparaturfunktion.

Architecture zeigt Status, Findings/Module, kompakten Anwendungsnamen und letzte Prüfung/Laufzeit, danach Run Check und vollständige Erklärungen. Weitere Aktionen liegen in einer eingeklappten Gruppe. Vollständige Pfade und Core-Version sind über Tooltips erreichbar. Locations behält ausschließlich dateibasierte Gruppen, zeigt Zeile plus Originalregel und vollständige Pfade/Meldungen im Tooltip.

Doctor-Checks sind flache Zeilen mit Statussymbolen und vollständigem Originaldetail im Tooltip. Graph-Erzeugen, Fokussieren und Öffnen haben unterschiedliche Symbole; nicht verfügbare Aktionen besitzen keinen TreeItem-Command und sind entsprechend beschriftet. Zusätzliche View-Title-Actions und Command-Enablement-Kontexte verwenden native VS-Code-APIs. Neue Labels sind Englisch/Deutsch lokalisiert.

Die unabhängige Prüfung identifizierte einen fehlenden Refresh der Cancel-Verfügbarkeit beim Start/Ende von Zusatzarbeit. Dieser wurde mit einem zunächst fehlgeschlagenen echten Host-Test korrigiert. Ein separater Test reproduzierte den offenen Graph-Modul-Picker beim Abbruch und bestätigt die CancellationToken-Korrektur. Für vollständige Deskriptoren wurde bewusst kompakter Sekundärtext statt simulierter klappbarer HTML-/Kommandolink-Elemente verwendet.

## 6. Geänderte Dateien

Produktionscode: `src/extension.ts`, `src/analysis/{AnalysisCoordinator,Fingerprint,SnapshotStore,SourceFiles}.ts`, `src/diagnostics/HoverProvider.ts`, `src/views/SillbeamViewProvider.ts`. Die bestehende Klassen-/Prozessarchitektur bleibt erhalten; nur eine gemeinsame Dateiauswahl ist hinzugekommen.

Integration/Build/Labels: `package.json`, `scripts/{manifest,localize}.mjs`, `l10n/bundle.l10n*.json`. Tests: `test/unit/{contracts,coordinator,fingerprint}.test.ts`, `test/integration/{suite,run,review,visual}.ts`. Dokumentation: README, CHANGELOG, dieser Bericht und lokaler Umsetzungsplan.

## 7. Verifikation und offene manuelle Prüfungen

Befehle: `npm run compile`, `npm run lint`, `SILLBEAM_VISUAL_QA=1 npm test`, `npm run package`. Die vollständige Suite erhält sämtliche alten Fälle und erweitert sie um Quell-Evidenz/Restoration, Exit-Mismatch, alten Text, sicheren echten Hover, native UI-Zustände, Env-Varianten/-Debouncing, konkurrierende Graphen, Cancel nach SVG-Erzeugung, ungültiges SVG, Cleanup, Anwendungswechsel, Deactivation, offenen Modul-Picker und Doctor-Fehler.

Finale Ergebnisse: **15 Unit-Tests**, **25 echte Host-Integrationstests**, separater echter **Restricted-Mode-Test**, jeweils ohne Fehler. Compile und ESLint erfolgreich. Der Kernablauf mit tatsächlichem Core sowie alle vorhandenen Regressionen bleiben grün. Zehn Editor-Saves ergeben einen Architekturprozess; der abschließende 102-Modul-/100-Finding-Lauf benötigte 1.429 ms bei 84 weiterlaufenden Event-Loop-Ticks (lokaler Messwert, keine allgemeine Garantie).

VSIX erfolgreich gebaut und im isolierten Profil installiert. Das tatsächlich installierte Paket aktivierte anschließend erfolgreich echte Core-Analyse, Doctor und SVG; Smoke-Test Exit 0. Paket: **218.166 Bytes**, SHA-256 `50d44a6081373a78d4f7f1a9a05a3e7e7269212abd4b5cab065c569821544285`. Version bleibt 0.1.0, keine Veröffentlichung.

Exakte finale Ergebnisse und Paketprüfsumme: siehe `artifacts/review-fixes-tests.log`, `artifacts/review-fixes-package.log` und `artifacts/review-fixes-package-verification.txt`.

Weiterhin nicht vollständig manuell geprüft: Screenreader, sämtliche schmalen Fenster-/Theme-Kombinationen, extrem lange Core-Hinweise, echte beliebige Benutzerprojekte, Windows/macOS und Windows-Prozessbaumbeendigung. Die neue deutsche Oberfläche ist durch vollständige Lokalisierungsdateien abgedeckt, aber nicht als separate deutsche grafische Sitzung geprüft. Dark/Light-Sichtprüfung und gerenderte Hover-Eindeutigkeit wurden tatsächlich ausgeführt. Testwerte aus `.env` erscheinen weder im Testlog noch im Plugin-UI.

## Scope

Core bleibt v0.3.0 und einzige fachliche Instanz. Keine neuen Architekturregeln, Diagnosegruppen, Core-Lokalisierung, `diagnostics-json`, Quick Fixes, Hub-Anbindung, globale Sidebar-Webview oder zusätzliche Runtime-Abhängigkeit. Während der Implementierung kein Commit/Push/Tag/Release. Der anschließende Nutzerauftrag erlaubt die lokalen Commits, weiterhin ohne Push/Tag/Release. Core und PhpStorm wurden nicht verändert.
