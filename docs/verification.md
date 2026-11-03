# Verifikation — 3. November 2026

> Historischer Stand des Erstprototyps. Die späteren Korrekturen und aktuellen Nachweise stehen in [Code-Review-Fixes und UX](review-fixes.md).

## Umgebung und Herkunft

Linux x64; Node 22.22.1; npm 9.2.0; PHP 8.5.4; Symfony FrameworkBundle 7.4 mit exakten Composer-Versionen aus `test/fixture/composer.lock`; offizieller VS-Code-Stable-Download **1.144.0** und offizielle API-Typen derselben Version. Die Mindestversion `^1.144.0` entspricht der tatsächlich installierten, heruntergeladenen und getesteten stabilen API; ältere Hosts werden bewusst nicht ungeprüft zugesichert. Referenzen: [Extension Manifest](https://code.visualstudio.com/api/references/extension-manifest), [VS-Code-API](https://code.visualstudio.com/api/references/vscode-api).

Core wird exakt als **v0.3.0**, Commit **5a6694c5a06fb78adc08ab61215922e953a9368d**, ausgeführt. Die Testabhängigkeiten wurden aus der bestehenden, genau auf diesen Tag gelockten PhpStorm-Fixture kopiert; das Setup prüft den Composer-Commit vor dem Kopieren. Die Kopien liegen ausschließlich in `.test-workspace/backend` und `.test-workspace/app`; die Referenz-Repositories wurden nicht verändert. Die offizielle Composer-Installation aus demselben eingecheckten Lockfile ist als alternativer Setup-Weg vorhanden, wurde hier nicht als frischer Netzwerk-Download ausgeführt.

## Ausgeführte Befehle

```sh
npm install --cache /tmp/sillbeam-npm-cache --fetch-timeout=30000 --fetch-retries=1
SILLBEAM_VENDOR_CACHE=/home/oeffe/PhpstormProjects/websign/sillbeam-phpstorm/integration/app/vendor node scripts/prepare-fixture.mjs
npm ci --cache /tmp/sillbeam-npm-cache --prefer-offline
npm run compile
npm run lint
npm test
npm run package
```

`npm ci` wurde tatsächlich ausgeführt und erfolgreich abgeschlossen. Der erste Offline-Versuch in der Sandbox scheiterte am esbuild-Selbsttest mit `spawnSync ... EPERM`; der zugelassene Lauf außerhalb dieser Sandbox bestand. Normale Installationen benötigen diese Sandbox-Ausnahme nicht.

Der lokal installierte VS-Code-Snap scheiterte beim Host-Start an inkompatiblen GTK-/GLib-Bibliotheken. Daraufhin wurde über `@vscode/test-electron` die offizielle eigenständige Version 1.144.0 bezogen. Die eigentlichen Integrationstests laufen in dieser echten Desktop-Version mit eigenem Benutzer- und Erweiterungsprofil. Keine Browser-Demo und kein simulierter VS-Code-Ersatz.

## Ergebnisse

**13 Unit-Tests erfolgreich**, keine übersprungenen Tests:

- JSON-/Schemafehler und unbekannte Version, Status-/Exit-Konsistenz 0/1/2.
- Erhaltene Finding-Reihenfolge, doppelte Findings und Findings ohne Dateiposition.
- Doctor mit dreistufigem Status und doppelten Check-IDs.
- Stabile Core-Untergrenze, Root-/backend-/app-/tiefe Monorepo-/Mehrfach-/Multi-Root-Erkennung, benutzerdefiniertes Vendor-Verzeichnis, fehlender und alter Core sowie Zyklus-Symlink.
- Kanonische Dateifundstellen und 1→0-basierte Zeilen, Pfad-/Symlink-Escape-Ablehnung.
- Echte PHP-Prozesse: regulärer Exit 1, Timeout, Cancellation und Ausgabegrenze; fragmentiertes UTF-8 bleibt korrekt.
- Veraltete Snapshot-Generationen, schnelle Änderungen, keine überlappenden Architekturprozesse, Anwendungswechsel und Dispose.
- Graph-Exit-Codes, aktive/externe SVG-Inhalte und gespeicherte Dateifingerprints.

**11 echte VS-Code-/Symfony-/Core-Integrationstests erfolgreich**, keine übersprungenen Tests:

1. Installierter Core v0.3.0 wird unter `backend/` und `app/` erkannt; mehrere Suchwurzeln werden verarbeitet.
2. Öffnen einer echten PHP-Datei, Bearbeiten mit `WorkspaceEdit`, tatsächliches `TextDocument.save()`, automatischer Core-Aufruf und Finding `code.undeclared_dependency` auf Core-Zeile 3 / VS-Code-Zeile 2. Prüfung der echten Problems-Diagnosen, nativen Hover-Ausgabe, unveränderten vollständigen Erklärungen und Dateinavigation. Wiederherstellung und erneutes Speichern entfernen den Fehler.
3. Echter Doctor und Core-SVG über die registrierten Plugin-Commands; SVG-Ziel außerhalb der Anwendung, sichere Webview-Erstellung.
4. Originale Modulinspektion per FQCN, fokussierter Core-SVG-Export und reale Graph-Fehlercodes 3/4.
5. Zehn echte schnelle Editor-Saves, gezählt über einen lokalen PHP-Proxy, der die echten Befehle anschließend unverändert an PHP weitergibt: **genau ein Architektur-JSON-Prozess**. Keine simulierten Reports.
6. **102 echte Module, 100 echte Findings**; Event-Loop-Timer läuft während der Analyse weiter. Gemessener Referenzlauf: rund **1,04 s**, **91 Timer-Ticks**. Das ist ein lokaler Messwert, keine allgemeine Leistungszusage. Exakte Werte jedes Laufs stehen im Testlog.
7. Echte ungültige PHP-Syntax: Core-Exit 2, `complete=false`, diagnostischer Core-SVG-Export mit Exit 2; anschließende Wiederherstellung.
8. Wechsel der aktiven Anwendung `backend`→`app`→`backend`, Reload, Commands und Entwertung alter Ergebnisse.
9. Abbrechen laufender Originaltextausgabe erhält den vollständigen Architektur-Snapshot; Öffnen während eines Hintergrund-Ladevorgangs zeigt anschließend tatsächlich das Textdokument.
10. `onSave=false` wird auch durch Filesystem-Watcher nicht umgangen.
11. Deactivation räumt Snapshots, Diagnosen und ausstehende Arbeit auf.

**Separater echter Restricted-Mode-Host erfolgreich**: Die Tests behaupten nicht nur Trust, sondern prüfen zuerst `workspace.isTrusted === false`. Keine aktive Anwendung, kein Architektur-Snapshot, keine Diagnosen und Ablehnung manueller Ausführung. Das offizielle Testwerkzeug setzt von sich aus `--disable-workspace-trust`; der Testlauncher entfernt für diesen separaten Lauf genau dieses Argument. Der erste Versuch ohne diese Anpassung war tatsächlich trusted und wurde ausdrücklich als fehlgeschlagener Test erkannt.

Aktuelles vollständiges Protokoll: `artifacts/test-run.log`. Historische Review-Regressionen: `artifacts/review-red.log` und `artifacts/review-green.log`. Diese Artefakte sind lokal vorhanden und aus Git/VSIX ausgeschlossen.

## Unabhängige Code-Prüfung

Ein separater Read-only-Reviewer prüfte Produktionscode und Anforderungen. Vier wichtige Befunde wurden korrigiert:

- Abbrechen der Textausgabe entwertete zuvor fälschlich den fertigen Architektur-Snapshot.
- Der Filesystem-Watcher umging zuvor `onSave=false`.
- Separate Buffer-Dekodierung konnte UTF-8-Zeichen beschädigen.
- Ein explizites Öffnen während automatischer Textaktualisierung konnte wirkungslos bleiben.

Gezielte Regressionen schlugen vor den Korrekturen fehl und bestehen danach; der UTF-8-Test nutzt echte getrennte PHP-Ausgabefragmente. Frühe Integrationsläufe fanden außerdem einen Testfehler beim Lesen/Markdown-Escaping von Hover-Objekten sowie einen tatsächlichen Ereignisfehler bei externen sauberen Dokumentaktualisierungen. Beides wurde getrennt korrigiert. Fehlgeschlagene Zwischenläufe werden nicht als Produktnachweis gezählt.

Kleinere offene Befunde sind im [Abschlussbericht](abschlussbericht.md) und README genannt. Windows-Prozessbaumbeendigung und Kompatibilität mit zukünftigen Core-Versionen wurden vom Reviewer nicht als getestet bewertet und bleiben ausdrücklich offen.

## Paket und Installation

`npm run package` baut mit `@vscode/vsce` eine installierbare VSIX. Der Paketinhalt wurde geprüft: nur Manifest, gebündelte Erweiterung mit Sourcemap, Dokumentation/Lizenztexte, Sprachdateien und Icons; keine Test-Fixtures oder Entwicklungsabhängigkeiten.

Die lokale Installation in ein isoliertes Profil wurde erfolgreich ausgeführt:

```sh
.vscode-test/vscode-linux-x64-1.144.0/bin/code --no-sandbox \
  --user-data-dir .test-workspace/.install-user \
  --extensions-dir .test-workspace/.install-extensions \
  --install-extension /home/oeffe/PhpstormProjects/websign/sillbeam-for-vs-code/sillbeam-for-vs-code-0.1.0.vsix --force
```

Ergebnis: `Extension 'sillbeam-for-vs-code-0.1.0.vsix' was successfully installed.` Die normale Benutzerinstallation bleibt unberührt. Zusätzlich existiert ein Testmodus `node dist/test/integration/run.js --installed`, der die Erweiterung aus dem installierten Paket statt dem Entwicklungsverzeichnis lädt und Core, Doctor sowie Graph prüft. Der Test des tatsächlich installierten Pakets bestand mit Exit 0: Aktivierung, echte Core-Analyse, Doctor und Graph erfolgreich. Paketprüfsumme und Ergebnis stehen in `artifacts/package-verification.txt`.

Finale VSIX: **211.928 Bytes**, SHA-256 `557ebfa9e5ff3019c1ecc06ce7925b67500f4cc7a67ed5e8af623b4d212630bb`. Abschließender Performance-Lauf: 102 Module / 100 Findings in 1.024 ms mit 90 Event-Loop-Ticks; zehn Saves in 1.268 ms inklusive Wartezeit zu einem Architekturprozess zusammengefasst.

## Abnahmegrenzen

Nicht separat real getestet: optionaler Live-Modus einschließlich Autosave, dynamisches Hinzufügen/Entfernen echter Workspace-Folders und die manuelle mehrdeutige Quick-Pick-Auswahl. Deren Implementierung wird nicht als vollständig abgenommen ausgegeben.

Der verbindliche Kernablauf ist mit echten VS-Code-APIs und echtem Core nachgewiesen. Die sichtbare manuelle Bedienung des Install-from-VSIX-Dialogs, alle Themes/Fenstergrößen, Screenreader, alle Quick-Pick-Auswahlen sowie Windows/macOS/Remote-Hosts wurden nicht vollständig interaktiv geprüft. Es gibt keine Behauptung einer vollständigen visuellen oder plattformübergreifenden Abnahme.

`npm audit --omit=dev` meldete **0** bekannte Laufzeit-Advisories. Das Gesamt-Audit meldet **16** Entwicklungswerkzeug-Advisories (1 low, 14 moderate, 1 high), unter anderem über Mocha, ESLint und vsce. Ein kompatibler `npm audit fix` wurde versucht; die verbleibenden vorgeschlagenen Änderungen würden teilweise inkompatible Downgrades erfordern. Diese wurden nicht erzwungen. Vor einer Veröffentlichung sind diese Werkzeugketten erneut zu bewerten.
