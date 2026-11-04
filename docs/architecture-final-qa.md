# Architecture: abschließende UX-Prüfung

Stand: 2026-11-04, VS Code 1.144.0 unter Linux, PHP 8.5.4, echte Symfony-Fixtures mit Sillbeam Core v0.3.0 (`5a6694c5a06fb78adc08ab61215922e953a9368d`). Keine Änderungen an Core oder PhpStorm. Keine Commits, Pushes oder Veröffentlichungen.

## Bestätigte Probleme und kleine Korrekturen

- Ein vorhandenes extern verändertes `.env.*` wurde vom rekursiven VS-Code-Watcher nicht zuverlässig gemeldet. Ein expliziter, nicht rekursiver Watcher der aktiven Anwendungswurzel verwendet jetzt dieselbe Relevanzprüfung, Invalidierung und Entprellung. Er wird bei Anwendungswechsel und Disposal entfernt. Der zuvor fehlgeschlagene Konsistenztest und der Ein-Prozess-Debounce-Test bestehen damit.
- Bei mehreren geöffneten Sidebar-Panes war die primäre Aktion unterhalb des sichtbaren Bereichs. Die Architecture-View erhält eine größere Anfangsgewichtung; gespeicherte Benutzergrößen bleiben erhalten. Kompaktere Abstände bei geringer Höhe.
- Sehr schmaler deutscher Status: kleinere Überschrift und geringerer Symbolabstand. HTML erhält die tatsächliche UI-Sprache.
- `1 Finding` statt `1 Findings`; lokalisierte Einzahl auch für Module. Textladefehler verweisen auf Erklärungs-Retry, statt eine neue Gesamtprüfung zu verlangen.

Keine zweite Layoutüberarbeitung. Locations, Doctor, Graph, Diagnostics und Hover behalten ihre Implementierung. Die Watcher-Korrektur ist für die geforderte automatische Aktualisierung und Snapshot-Invalidierung erforderlich.

## Tatsächliche GUI-Prüfung

`test/integration/architecture-visual.ts` bedient den echten Electron-Extension-Host samt Webview-Command-Brücke über dessen lokalen Debugger. Keine nachgebauten HTML-Screenshots und keine Demoberichte. Test-Gates verzögern echte PHP/Core-Prozesse oder simulieren deren Ausführungsfehler; gültig/Verstoß/unvollständig und lange Ausgabe stammen aus Core.

- Englisch und Deutsch, jeweils Dark/Light, normale Seitenleiste (357 Pixel) und schmale Seitenleiste (217 Pixel, bei sichtbarem Scrollbalken 202 Pixel nutzbar).
- Gültige Architektur, Verstoß, laufender JSON-Lauf, asynchroner Text, Textfehler und Retry, unvollständige Analyse durch PHP-Syntaxfehler.
- 100 echte zusätzliche Module/Findings, rund 205.000 Zeichen Originaltext, Scrollen bis zum Ende und Refresh bei erhaltener Scrollposition.
- Ein tatsächlicher Button-Klick startet genau einen JSON- und einen Textlauf. JSON wird vor dem verzögerten Text sichtbar. Retry erhält den Snapshot und startet keinen JSON-Lauf. Scrollen/Refresh starten keinen Prozess.
- Abbruch und erneute Prüfung sowie automatisches Speichern mit unverändert aktivem Editor geprüft.
- Kein gemessener horizontaler Überlauf; Ausgabe mit `pre-wrap` und geerbter VS-Code-Schrift. Ein gemeinsamer vertikaler Scrollbereich. Die unveränderten ASCII-Trennlinien und englischen CLI-Formulierungen gehören zur originalen Core-Ausgabe.

Die Screenshots zeigen den echten gesamten Workbench mit in diesem Testprofil eingeklappten Nachbar-Panes. Dateien und Messwerte liegen unter `artifacts/architecture-final/{en,de}/` (Git-ignoriert):

- [Deutsch, schmal, Verstöße](../artifacts/architecture-final/de/violations-dark-narrow.png)
- [Englisch, Light, gültig](../artifacts/architecture-final/en/valid-light-normal.png)
- [Textfehler und Retry](../artifacts/architecture-final/de/text-error.png)
- [Viele Findings, schmal](../artifacts/architecture-final/de/many-findings-narrow.png)
- [Scrollende](../artifacts/architecture-final/de/many-findings-bottom.png)

## Sicherheit und Snapshot-Zuordnung

Bestehende Inhaltsfingerprints vor/nach JSON und Text, Snapshot-Identität, erwartete Exit-Semantik, Cancellation und Cache bleiben maßgeblich. Regressionen prüfen auch zwischenzeitlich geänderte und anschließend bytegleich wiederhergestellte Quellen. Eine gleiche Exit-Nummer ersetzt keinen Inhaltsnachweis. Der Renderer verwendet ausschließlich `textContent`, eine Nonce-CSP ohne externe Ressourcen und eine feste Command-Liste. Ein inert ausgeführter Renderer-Test enthält Script-/Command-Link-Payloads; kein HTML wird ausgeführt.

## Geänderte Dateien

Produkt: `src/extension.ts`, `src/views/ArchitectureViewProvider.ts`, `scripts/manifest.mjs`, `package.json`, `scripts/localize.mjs`, beide `l10n/bundle.l10n*.json`.

Prüfung: `test/integration/architecture-visual.ts`, `electron-cdp.ts`, `architecture-render.ts`, `review.ts`, `run.ts`, `installed.ts`. Dokumentation: `README.md`, `DESIGN.md`, dieser Bericht.

## Grenzen

Windows, macOS, Remote-Hosts und Screenreader wurden nicht ausgeführt. Die thematischen Statussymbole sind zusätzlich textlich beschriftet; das ersetzt keinen Screenreader-Test. Keine Prüfung mit produktiven Kundenprojekten. Die lokale deutsche GUI-Prüfung benötigt ein registriertes Sprachpaket im isolierten Testprofil; das vorhandene Microsoft-Sprachpaket wurde ausschließlich dort installiert. Core-Text wird bewusst nicht semantisch neu gruppiert oder umgeschrieben.

## Qualitätssicherung

- `npm run lint`: erfolgreich, keine ESLint-Fehler.
- `npm test`: erfolgreich; TypeScript und Bundle, **15 Unit-Tests**, **25 Integrationstests** im echten Extension-Host, **6 Architecture-Abnahmeprüfungen** (Renderer-Sicherheit plus fünf Ablaufprüfungen) und der echte Restricted-Mode-Test. Logs: `artifacts/architecture-final-regression.log` und `architecture-final-lint.log`.
- Locations/Navigation, originale Diagnostics und ergänzender Hover, Doctor einschließlich erneuten Fehlers, konkurrierende Graphen/Abbruch/Cleanup, Anwendungswechsel, JSON-Exit 2 sowie Snapshot-Inhaltsnachweise sind in den 25 Integrationstests enthalten.
- `npm run package`: erfolgreich. Lokale VSIX: `sillbeam-for-vs-code-0.1.0.vsix`, 15 Archiveinträge. Keine Testdateien, Fixtures, Umgebungsdateien oder `node_modules` enthalten. Installation ausschließlich in `.test-workspace/.install-extensions` erfolgreich.
- Separate Registrierungsprüfung (`--architecture`): Architecture-Webview korrekt eingebunden, echte Snapshot-Kennzahlen, CSP und Hauptaktion vorhanden; die drei benachbarten TreeViews bleiben erhalten.
- Installierte VSIX (`--installed`): Aktivierung aus dem Paket, echte JSON-Analyse samt automatisch geladenem Inline-Text sowie Doctor und Graph erfolgreich.

Ein visueller Wiederholungslauf musste wegen eines nicht mehr auf Debugger-Kommandos reagierenden Electron-Testfensters nach einer nativen Resize-Aktion beendet werden. Der erneute deutsche Gesamtdurchlauf bestand; dafür wurde keine Produktkorrektur vorgenommen. Diese Testumgebungsstörung ist von den erfolgreichen Produktprüfungen zu unterscheiden.

Die finalen visuellen Matrizen bestehen auf Deutsch und Englisch mit jeweils 16 Aufnahmen/Messpunkten (32 Screenshots insgesamt); beide Logs enden mit Exit 0. Keine bestätigten offenen Produktfehler in den hier geprüften Abläufen. Die oben genannten Plattform- und Barrierefreiheitsgrenzen bleiben ungeprüft. Alle Änderungen bleiben lokal und uncommittet.
