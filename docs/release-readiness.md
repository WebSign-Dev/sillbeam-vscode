# Sillbeam for VS Code v0.1.0 · Audit 3

**TECHNISCH RELEASE-FREIGABEREIF – NEIN**

Prüfdatum 17. November 2026. `main` steht auf `680a7b3fda810d3cfd94ce6c2eee41e648d56924`. Geprüft wurde der lokale Arbeitsbaum auf diesem Commit einschließlich der Nachbesserungen aus Audit 2 und der Änderungen aus Audit 3. Für diesen Stand liegt noch kein Release-Commit mit GitHub-Actions-Ergebnissen vor.

Die Prüfsummenliste der 94 Dateien des Kandidaten hat SHA-256 `53807da023a06e0d34268a949eaab042669da79e6202208978b1cc07be74878a`. Der vorliegende Abschlussbericht ist ausgenommen. [Quellstand-Prüfsummen](../artifacts/audit-3/source-files.sha256)

## GitHub-CI und Reproduzierbarkeit

Der Workflow hat je einen Job auf Ubuntu 24.04, Windows Server 2025 und macOS 15. GitHub Actions, Node 22.23.5, Composer 2.11.2, der VS-Code-Testhost 1.144.0 und die Core-Revisionsstände sind festgelegt. PHP bleibt auf der Wartungslinie 8.5. npm und Composer lesen die Lockfiles und überspringen Installationsskripte. Die Linux-CI prüft die npm-Runtime-Abhängigkeiten und führt die vollständige Release-Kette unter Xvfb aus. Windows und macOS bauen die Extension, führen die Unit-Tests aus und prüfen das installierte VSIX mit beiden Core-Ständen. Das öffentliche Core-Repository lässt sich für die Fixture ohne zusätzliches Repository-Secret beziehen. Der Workflow baut und prüft das Paket mit lesenden Repository-Berechtigungen. [Workflow](../.github/workflows/release-check.yml)

## Core-Kompatibilität

- **Core v0.3.0** wurde aus dem bestehenden Composer-Lockfile auf `5a6694c5a06fb78adc08ab61215922e953a9368d` installiert. Der Remote weist diesen Commit als `v0.3.0` aus.
- **Core v0.4.0** wurde über den auditierten `dev-v0.4.x`-Commit `522511fc4e68a6f163cca72a53c47f35cf3a493c` eingebunden. Die Live-Fixture installiert gesperrte Symfony- und Composer-Abhängigkeiten aus ihrem Lockfile. Der Core-Remote bot zum Prüfzeitpunkt keinen stabilen `v0.4.0`-Tag an.
- Die eingebundenen fünf Schemas für Architecture, Doctor, Capabilities, Common und Live stimmen bytegenau mit dem geprüften Core-Commit überein. Core blieb unverändert.

## Sicherheitsprüfung

- `npm audit --omit=dev` meldete null Advisories. `npm audit` endete mit Exit 1 und meldete 14 hohe transitive Einträge im Build- und Test-Baum. Sie gehen auf ein einziges `picomatch`-Advisory zurück, für das GitHub am Prüfdatum keine korrigierte Version aufführte. Das geprüfte VSIX-Bundle enthält kein `picomatch`. [Advisory GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
- Der Erweiterungscode lädt Core und andere Programme nicht herunter. Er startet das vorhandene PHP mit Argumentlisten ohne Shell. Workspace Trust, deaktivierte virtuelle Workspaces und die SVG-Schutzmaßnahmen wurden anhand der ausgelieferten Manifest- und Host-Pfade geprüft. Der separate Testrunner verwendet den festgelegten VS-Code-Host und prüft die vom Downloadserver gelieferte Prüfsumme, sofern vorhanden.
- Die VSIX-Inhaltskontrolle prüft Identität, Engine, Hauptdatei, Workspace-Capabilities, ZIP-Integrität, jeden Dateinamen und die Hinweise zu gebündelten npm-Abhängigkeiten. Die Allowlist umfasst Manifest, Bundle, UI-Übersetzungen, zwei Ressourcen, README, Changelog, MIT-Lizenz und Drittanbieterhinweise. Sie schließt Source Maps, Test-Fixtures, `node_modules` und lokale Audit-Dateien aus. Sowohl das alte Audit-2-VSIX mit Source Map als auch eine Kopie mit einer zusätzlich eingefügten Test-Fixture wurden wie erwartet abgewiesen.

## Plattformen und Testnachweise

| Plattform | Ergebnis |
| --- | --- |
| Linux x64 | Bestanden. Echter VS-Code-Host 1.144.0 am lokalen Display. Node 22.23.5, npm 10.9.9, PHP 8.5.4 und Composer 2.11.2. |
| Windows Server 2025 | CI-Schritte für TypeScript, Prozess- und Pfadtests sowie installierte VSIX-Smokes mit beiden Core-Ständen vorbereitet. Kein Windows-Host verfügbar. |
| macOS 15 | CI-Schritte für TypeScript, Prozess- und Pfadtests sowie installierte VSIX-Smokes mit beiden Core-Ständen vorbereitet. Kein macOS-Host verfügbar. |

- Frischer npm-Install mit Lockfile, TypeScript-Build, ESLint, 32 Unit-Tests, beide Composer-Fixtures und `actionlint` 1.7.12 bestanden.
- Die komplette Linux-Kette `npm run test:release` endete mit Exit 0. [Gesamtlauf](../artifacts/audit-3/release-linux.log)
- Das native Core-v0.3.0-Paket mit 25 Host-Tests, der echte Multi-Root-Fall, die eingebetteten CLI-Erklärungen und Restricted Mode bestanden. Restricted Mode führte keine Core-Analyse aus.
- Die Live-v1-Abnahme bestand in englischer und deutscher VS-Code-UI. Geprüft wurden unter anderem die erste Core-Resolution mit allen Schritten und Hinweisen, der Sprachwechsel, gültige und unvollständige Ergebnisse, Dateinavigation, CLI-Fehler und Prozessabbruch. [Separater deutscher Hostlauf](../artifacts/audit-3/live-de-linux.log)
- Die Linux-Smokes installierten das VSIX in isolierten Profilen mit beiden Core-Revisionsständen. Der Host bestätigte die aktivierte Extension-ID und Version, Core-Erkennung, eine zeilengenaue Sillbeam-Diagnose, Doctor und einen lesbaren SVG-Graphen. Beide Profile bestätigten nach der Deinstallation die Abwesenheit der Extension.
- Frühe Durchläufe scheiterten an der lokalen `/tmp`-Quota, ausbleibenden Dateiereignissen und einem falschen SimpleXML-Parameternamen im neuen Prüfskript. Die Wiederholung nutzt ein separates temporäres Verzeichnis. Der bestehende VS-Code-Watcher bleibt bei Reloads derselben Anwendung registriert. Der Regressionstest prüft eine externe Änderung einer bestehenden `.env` im Host und ein separater Test erzwingt die Prüfung des gespeicherten Snapshots über seinen Fingerprint.

## Geprüftes Paket

`WebSign-Dev.sillbeam-for-vs-code` v0.1.0, Mindestversion VS Code 1.144.0 und Engine `^1.144.0`. Das tatsächlich installierte Archiv hat 14 Einträge, 159.234 Bytes und SHA-256 `e8d9552bebb10058aa9239bbe63c9915e59727eca93d3dbc0a5cf1cdcb6b0229`. [VSIX](../sillbeam-for-vs-code-0.1.0.vsix), [Inhaltsprüfung](../artifacts/audit-3/vsix-content.log), [Release Notes](releases/v0.1.0.md)

## Grenzen der Freigabe

Für den finalen Release-Commit fehlen ein GitHub-Actions-Lauf und native Host-Ergebnisse unter Windows und macOS. Der Abgleich mit einem stabilen Core-v0.4.0-Tag steht ebenfalls aus. Remote Extension Hosts und die Terminierung von PHP-Kindprozessen unter Windows liegen außerhalb der belegten Plattformabdeckung.
