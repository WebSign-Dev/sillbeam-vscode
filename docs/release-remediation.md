# Sillbeam for VS Code v0.1.0 · Audit 2

Die Prüfung basiert auf `main` bei `680a7b3` mit den lokalen Änderungen dieses Audits. Die Live-Fixture installiert Core aus dem archivierten Commit `522511fc4e68a6f163cca72a53c47f35cf3a493c` über Composer. Die Legacy-Fixtures verwenden Core `v0.3.0` bei `5a6694c5a06fb78adc08ab61215922e953a9368d`.

## Korrekturen und Regressionstests

| Audit 1 | Korrektur | Regression |
| --- | --- | --- |
| 1 · Veraltetes VSIX | Der Release-Lauf baut das Paket vor dem Smoke-Test. | Beide Core-Versionen durchlaufen die echte Installation, Aktivierung, Analyse und Deinstallation. Der Live-Smoke-Test verlangt Live v1 und einen Wechsel der Diagnosesprache. |
| 2 · Lizenzhinweise | Die Notice-Datei enthält `ajv-formats` und die beiden XML-Abhängigkeiten. | Der installierte Smoke-Test ermittelt die eingebundenen npm-Pakete aus den Modulpfaden im gebündelten JavaScript und verlangt ihre Lizenzhinweise. |
| 3 · Externe Core-Quellen | Bei `export.path_unavailable` ist das Urteil als Ergebnis der letzten Prüfung gekennzeichnet. Der Hinweis fordert nach Änderungen an diesen Quellen zur erneuten Prüfung auf. | Die Live-Fixture nutzt eine explizite externe Modulwurzel. Eine Änderung dort ändert beim nächsten manuellen Check das Core-Urteil. Bis dahin bleibt das vorherige Ergebnis als solches markiert. |
| 4 · Multi-Root | Jeder Ordner verwendet seine eigene explizite Wurzel oder die automatische Suche. | Ein echter Multi-Root-Host findet die unkonfigurierte Anwendung neben einer ungültigen Konfiguration und behält sie nach deren Korrektur beim Reload. |
| 5 · Strukturierte Exportfehler | Die vorhandene Architecture-Ansicht zeigt Übersetzungen und Domänen aus Core `errors` an. | Live prüft einen Konfigurationsfehler mit Exit 2 und externe Pfade mit Exit 3. |
| 6 · Ungespeicherter Editor | Externe Schreibereignisse invalidieren auch bei Dirty-Dokumenten. Positionssprünge erfordern den gespeicherten Text. | Der Legacy-Host prüft eine verschobene Fundstelle, ändert die Datei auf dem Datenträger und stellt dem Controller das Änderungsereignis gezielt zu. Das neue Ergebnis stammt aus einem echten Core-Lauf. |
| 7 · Rohdaten aus Prozessfehlern | Fehler für ungültiges JSON und unerwartete Exit-Codes zeigen die Operation und den Code. | Unit-Tests und ein Live-Host-Test speisen Platzhalter in Prozessausgaben ein und prüfen, dass diese aus dem Fehlertext fortbleiben. |
| 8 · POSIX-Prozessgruppe | Ein früher Exit des Gruppenleiters unterbindet die Eskalation für seine Nachkommen nicht. | Ein echter POSIX-Subprozess quittiert SIGTERM, bleibt zunächst aktiv und wird beim Abbruch vollständig beendet. Live prüft Abbruch und Wiederanlauf eines PHP-Prozesses. |
| 9 · Release-Prüfung | `npm run test:release` umfasst Legacy, Live, Restricted Mode und den installierten Pakettest. Der lokale Workflow definiert Linux, Windows und macOS. | Linux führt den vollständigen Release-Lauf aus. Die beiden anderen Matrix-Jobs sehen Prozess- und Pfadtests sowie installierte Smoke-Tests vor. |
| 10 · SVG-XML | Vor der Anzeige werden Wohlgeformtheit und SVG-Wurzelelement geprüft. | Unit-Tests für ungültiges XML und ein Host-Test für die Bereinigung des fehlgeschlagenen Exports prüfen, dass der aktive Graph erhalten bleibt. |

Der Solution-first-Test gleicht Reihenfolge, Überschrift, Schritte, Cautions und Konfigurationsangaben mit dem echten Core-Dokument ab. Ein ergänzender Renderertest prüft mehrere Schritte und fehlende Resolution; die verwendete Core-Fixture liefert pro Resolution einen Schritt.

## Abhängigkeiten

Der vollständige npm-Audit meldete ursprünglich 19 Einträge. Die gezielten Aktualisierungen für `diff`, `serialize-javascript`, `glob` und `minimatch` blieben auf transitive Build- oder Testabhängigkeiten begrenzt. TypeScript ESLint wurde innerhalb von Major 8 aktualisiert. Der finale Runtime-Audit meldet 0 Einträge. Die 14 verbleibenden Einträge des vollständigen Audits stammen aus einem ungepatchten `picomatch`-Advisory und dessen Abhängigkeitskette im Tooling. [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)

## Plattformen und Ergebnisse

| Plattform | Ausgeführt | Ergebnis |
| --- | --- | --- |
| Linux x64, VS Code 1.144.0, PHP 8.5.4, Node 22.22.1 | Build und ESLint, 32 Unit-Tests, 25 Legacy-Host-Tests, Multi-Root, Inline-Ausgabe, Restricted Mode, Live-Host EN und DE, installierte VSIX-Tests mit beiden Core-Versionen | Erfolgreich. Die UI-Tests deckten Dark und Light, etwa 285 und 400 Pixel Sidebar-Breite, Tastaturstart und Fundstellennavigation ab. Der Legacy-Lauf prüfte auch die Responsivität bei 102 Modulen. |
| Windows | In der lokalen Umgebung stand kein nativer Host zur Verfügung. Die CI-Matrix enthält PHP-Prozess-, Abbruch-, Pfad- und VSIX-Smoke-Tests. | Offen. Der Abbruch beendet direkt gestartetes PHP. Das Verhalten seiner Nachkommen ist nicht verifiziert. |
| macOS | In der lokalen Umgebung stand kein nativer Host zur Verfügung. Die CI-Matrix enthält POSIX-Prozessgruppen-, Pfad- und VSIX-Smoke-Tests. | Offen. |

Die fünf eingebundenen Schemas sind bytegleich mit der installierten Core-Revision. Der Live-Host hat Core-CLI-Ausgaben für Exit 0 bis 4 verarbeitet beziehungsweise Exit 4 als Ausführungsfehler behandelt. Für den deutschen UI-Lauf wurde die von VS Code erzeugte Sprachpaket-Registrierung in das frische Testprofil übernommen.

Lokale Belege liegen unter `artifacts/audit-2/` und die UI-Aufnahmen unter `artifacts/core-live/`. Das frisch erzeugte VSIX liegt als `sillbeam-for-vs-code-0.1.0.vsix` im Projektstamm. Seine SHA-256 steht in `artifacts/audit-2/vsix.sha256`. Es enthält den vorhandenen lokalen Stand der beiden Icons.

## Technischer Stand v0.1.0 · FREIGABEREIF – NEIN

Der lokale Linux-Kandidat ist geprüft. Für die plattformübergreifende Freigabe fehlen native Windows- und macOS-Nachweise. Der GitHub-Workflow liegt lokal vor. Der Zugriff auf den festgelegten Core-Commit und die Legacy-Composer-Distribution muss im CI-Kontext verfügbar sein. Bei einem privaten Core-Repository benötigt der Checkout dafür `SILLBEAM_CORE_READ_TOKEN`.
