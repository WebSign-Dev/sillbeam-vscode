<a id="readme-top"></a>

<p align="center">
  <a href="https://www.sillbeam.dev/"><img src="resources/icon.png" width="128" height="128" alt="Sillbeam-Logo"></a>
</p>

<div align="center">

# Sillbeam for VS Code

[![Marketplace-Version][marketplace-shield]][marketplace-url]
[![Installationen][installs-shield]][marketplace-url]
[![CI][ci-shield]][ci-url]
[![VS Code][vscode-shield]](#voraussetzungen)
[![PHP][php-shield]](#voraussetzungen)
[![Lizenz][license-shield]][license-url]

**Die Symfony-Architektur verstehen, direkt im Editor.**

[**Visual Studio Marketplace**](https://marketplace.visualstudio.com/items?itemName=WebSign-Dev.sillbeam-for-vs-code) · [English](README.md) · [Dokumentation](docs/README.md) · [Sillbeam](https://www.sillbeam.dev/) · [Fehler melden](https://github.com/WebSign-Dev/sillbeam-vscode/issues)

</div>

Sillbeam bringt lokale Architekturprüfungen, konkrete Core-Erklärungen und Quellnavigation in VS Code. Die Erweiterung nutzt **Sillbeam Core aus deiner Anwendung**. Dein Quellcode bleibt auf deinem Rechner.

## Funktionen

- **Architektur beim Entwickeln prüfen.** Manuelle oder automatische Prüfungen nach dem Speichern, mit Debouncing und Abbruch.
- **Mit dem Lösungsweg beginnen.** Schritte und Warnhinweise von Core lesen; Problemkontext und Findings bei Bedarf aufklappen.
- **Zur Fundstelle springen.** Findings in Probleme und Fundstellen ansehen, verifizierte Quellpositionen öffnen und Core-Kontext im Hover lesen.
- **Module erkunden.** Doctor ausführen, SVG-Graphen von Core öffnen, auf Module fokussieren und ursprüngliche Core-Ausgaben inspizieren.
- **Mehrere Anwendungen nutzen.** Verschachtelte Symfony-Projekte und Multi-Root-Workspaces erkennen und die aktive Anwendung auswählen.
- **Deutsch oder Englisch verwenden.** Die Oberfläche folgt VS Code; die Sprache der Live-Diagnosen lässt sich unabhängig einstellen.

Core liefert die Architekturregeln und Erklärungen. Die Erweiterung stellt sie dar und erzeugt keine eigenen Reparaturvorschläge oder automatischen Fixes.

## Demo

Im Symfony-Beispiel greift **Billing** auf **Orders** zu, ohne die Abhängigkeit zu deklarieren. Die Demo zeigt, wie Sillbeam in VS Code den Fehler meldet, auf `BillingModule.php` verweist und nach dem Eintragen der Abhängigkeit die Korrektur bestätigt.

![VS Code meldet die fehlende Abhängigkeit von Billing und zeigt nach der Deklaration von Orders null Findings](docs/media/sillbeam-ide-demo.gif)

![Sillbeam meldet den Zugriff von Billing auf Orders ohne deklarierte Abhängigkeit und zeigt eine mögliche Lösung](docs/media/01-module-diagnosis.png)

![OrdersModule ist in BillingModule.php als Abhängigkeit eingetragen und die Änderung wartet auf die Prüfung](docs/media/02-declare-dependency.png)

![Nach der erneuten Prüfung meldet Sillbeam eine gültige Architektur mit null Befunden bei zwei Modulen](docs/media/03-architecture-valid.png)

Probiere das Beispiel selbst mit dem [Playground-Schnellstart (Englisch)](https://github.com/WebSign-Dev/sillbeam-core-playground#quick-start) aus.

## Installation

Die veröffentlichte Erweiterung gibt es im [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=WebSign-Dev.sillbeam-for-vs-code). Die Installation geht auch über die Erweiterungskennung:

```sh
code --install-extension WebSign-Dev.sillbeam-for-vs-code
```

[GitHub Releases](https://github.com/WebSign-Dev/sillbeam-vscode/releases) listet die auf GitHub veröffentlichten Versionen. Für den Checkout von 0.1.2 [lokal ein VSIX bauen](docs/development.md) und über **Erweiterungen → … → Aus VSIX installieren…** oder per Kommando installieren:

```sh
code --install-extension sillbeam-for-vs-code-0.1.2.vsix
```

### Voraussetzungen

- **VS Code 1.144.0 oder eine spätere 1.x-Version** (`^1.144.0`).
- **PHP 8.4+** und eine Symfony-Anwendung mit über Composer installiertem [Sillbeam Core](https://github.com/WebSign-Dev/sillbeam-core).
- Ein vertrauenswürdiger Workspace mit echtem Dateisystem. PHP und Anwendung müssen für denselben VS-Code-Extension-Host erreichbar sein.

Core v0.3.x verwendet Architektur-JSON und ursprüngliche CLI-Erklärungen. Core v0.4.0 liefert strukturierte **Core-Data-Live-v1**-Diagnosen. Dieser Entwicklungsbranch prüft die stabilen Core-Versionen v0.3.0 und v0.4.0. [Core-Kompatibilität und genaue Verträge](docs/reference/core-integration.md)

## Schnellstart

1. Symfony-Workspace mit installiertem Core öffnen und als vertrauenswürdig einstufen.
2. **Sillbeam** in der Activity Bar öffnen und bei mehreren Anwendungen eine auswählen.
3. **Architektur prüfen** wählen. Die Architekturansicht zeigt das Ergebnis und Core-Erklärungen; Probleme und Fundstellen zeigen die Findings.
4. Eine verifizierte Fundstelle öffnen, um zum Quellcode zu springen. Änderungen speichern, um mit den Standardeinstellungen erneut zu prüfen.

Core liest **ausschließlich gespeicherte Dateien**. Bearbeitungen entwerten bisherige Editordiagnosen. **Anwendung auswählen** wechselt das Projekt, **Doctor ausführen** prüft die Installation und **Graph erzeugen / aktualisieren** zeigt Modulbeziehungen. [Benutzerhandbuch und Fehlerbehebung](docs/user-guide.md).

## Einstellungen

Alle Einstellungen sind pro Workspace-Ordner konfigurierbar.

| Einstellung | Standard | Bedeutung |
| --- | --- | --- |
| `sillbeam.language` | `"auto"` | Live-Diagnosesprache: `auto` folgt VS Code; `de` oder `en` fordert Deutsch oder Englisch an. Nicht unterstützte Sprachen fallen auf den von Core angebotenen Standard zurück. |
| `sillbeam.automatic` | `true` | Initiale und ereignisgesteuerte Prüfungen. Manuelle Prüfungen bleiben möglich. |
| `sillbeam.onSave` | `true` | Bei aktivierter Automatik relevante gespeicherte Editordokumente prüfen. |
| `sillbeam.liveMode` | `false` | Bei aktivierter Automatik nach einer Schreibpause prüfen; liest gespeicherte Dateien. |
| `sillbeam.saveAfterPause` | `false` | Live-Modus darf nur das bearbeitete relevante Dokument nach der Pause speichern. |
| `sillbeam.debounceMs` | `800` | Wartezeit zum Zusammenfassen von Änderungen, 100–10.000 ms. |
| `sillbeam.phpExecutable` | `"php"` | PHP-Interpreter als Pfad oder Name im PATH, ohne Shell-Argumente. |
| `sillbeam.timeoutMs` | `60000` | Zeitlimit je Core-Prozess, 1.000–600.000 ms. |
| `sillbeam.applicationRoot` | `""` | Absolute oder ordnerrelative Anwendungswurzel innerhalb eines Workspace-Ordners; leer aktiviert die Suche. |

Die Oberfläche folgt der VS-Code-Anzeigesprache. `sillbeam.language` ändert nur den Live-Text von Core; ältere CLI-Texte werden nicht übersetzt. `onSave=false` schaltet externe Dateiänderungen nicht vollständig ab; für ausschließlich manuelle Prüfungen `automatic=false` verwenden. [Details und Fehlerbehebung (Englisch)](docs/user-guide.md).

## Datenschutz und Grenzen

Die Erweiterung sendet keine Telemetrie, stellt keine Netzwerkanfragen und lädt keinen Quellcode hoch. Sie führt die lokale Symfony-Console samt installierten Abhängigkeiten aus; Anwendung und Abhängigkeiten müssen vertrauenswürdig sein. Es gibt keine Core-Autoinstallation und keinen Hintergrundserver. Speichern nach einer Schreibpause muss ausdrücklich aktiviert werden. [Sicherheit und Datenverarbeitung](SECURITY.md).

- Ungespeicherte Puffer werden nicht analysiert. Findings ohne verifizierte Datei und Zeile bleiben unter Fundstellen sichtbar.
- Restricted Mode und virtuelle Workspaces deaktivieren die Erweiterung. SSH, WSL und Dev Containers sind nicht abgenommen.
- Die Anwendungssuche reicht bis Tiefe 8 und höchstens 5.000 Verzeichnisse. Bei Bedarf `sillbeam.applicationRoot` explizit setzen.
- Dokumentierte lokale Abnahme: Linux, PHP 8.5, Symfony 7.4 und VS Code 1.144.0. Windows-/macOS-CI ist konfiguriert; native Abnahme und vollständige Beendigung von PHP-Unterprozessen unter Windows sind nicht belegt.

## Dokumentation und Support

Die weiterführende Dokumentation ist auf Englisch.

| Für Anwender | Für Mitwirkende |
| --- | --- |
| [Benutzerhandbuch und Fehlerbehebung](docs/user-guide.md) | [Entwicklung, Tests und Paketierung](docs/development.md) |
| [Core-Dokumentation](https://docs.sillbeam.dev/) | [Architektur der Erweiterung](docs/architecture.md) |
| [Versionshinweise](docs/releases/v0.1.2.md#deutsch) · [Changelog](CHANGELOG.md) | [Core-Integration und Schemas](docs/reference/README.md) |
| [Fehler melden](https://github.com/WebSign-Dev/sillbeam-vscode/issues) | [Mitwirkung](CONTRIBUTING.md) · [Sicherheit](SECURITY.md) |

## Lizenz

[MIT](LICENSE) · Copyright 2026 Benjamin Oeffinger. Die Erweiterung enthält [Drittanbieterhinweise](THIRD_PARTY_NOTICES.md) für eingebundene Bibliotheken und Core-Schemas. Core bleibt eine separate Installation mit eigener Lizenz.

---

<div align="center">

[Dokumentation](docs/README.md) · [Changelog](CHANGELOG.md) · [Fehler melden][issues-url] · [Nach oben](#readme-top)

</div>

<!-- Navigation -->
[license-url]: https://github.com/WebSign-Dev/sillbeam-vscode/blob/HEAD/LICENSE
[marketplace-url]: https://marketplace.visualstudio.com/items?itemName=WebSign-Dev.sillbeam-for-vs-code
[issues-url]: https://github.com/WebSign-Dev/sillbeam-vscode/issues
[ci-url]: https://github.com/WebSign-Dev/sillbeam-vscode/actions/workflows/release-check.yml

<!-- Badges: published Marketplace data, main-branch CI and package requirements -->
[marketplace-shield]: https://vsmarketplacebadges.dev/version/WebSign-Dev.sillbeam-for-vs-code.svg?subject=Marketplace&color=ff4b0b
[installs-shield]: https://vsmarketplacebadges.dev/installs/WebSign-Dev.sillbeam-for-vs-code.svg?color=57606a
[ci-shield]: https://github.com/WebSign-Dev/sillbeam-vscode/actions/workflows/release-check.yml/badge.svg?branch=main
[vscode-shield]: https://img.shields.io/badge/VS_Code-%5E1.144.0-007acc
[php-shield]: https://img.shields.io/badge/PHP-%E2%89%A5%208.4-777bb4?logo=php&logoColor=white
[license-shield]: https://img.shields.io/badge/license-MIT-57606a
