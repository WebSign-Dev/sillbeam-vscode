<a id="readme-top"></a>

<p align="center">
  <a href="https://www.sillbeam.dev/"><img src="resources/icon.png" width="128" height="128" alt="Sillbeam logo"></a>
</p>

<div align="center">

# Sillbeam for VS Code

[![Marketplace version][marketplace-shield]][marketplace-url]
[![Installs][installs-shield]][marketplace-url]
[![CI][ci-shield]][ci-url]
[![VS Code][vscode-shield]](#requirements)
[![PHP][php-shield]](#requirements)
[![License][license-shield]][license-url]

**Understand your Symfony architecture without leaving the editor.**

[**Visual Studio Marketplace**](https://marketplace.visualstudio.com/items?itemName=WebSign-Dev.sillbeam-for-vs-code) · [Deutsch](README.de.md) · [Documentation](docs/README.md) · [Sillbeam](https://www.sillbeam.dev/) · [Report an issue](https://github.com/WebSign-Dev/sillbeam-vscode/issues)

</div>

Sillbeam brings local architecture checks, actionable Core explanations and source navigation into VS Code. It uses the **Sillbeam Core already installed in your application** and keeps your source code on your machine.

## What you can do

- **Check architecture as you work.** Run checks manually or automatically after saving, with debounce and cancellation.
- **Start with a solution.** Read Core's resolution steps and cautions, then expand the problem and findings for context.
- **Jump to the source.** Review findings in Problems and Locations, with verified file navigation and additional Core context in hover.
- **Explore your modules.** Run Doctor, open Core-generated SVG graphs, focus on a module and inspect its original Core output.
- **Work across applications.** Discover nested Symfony projects and multi-root workspaces, then select the active application.
- **Use English or German.** UI localization follows VS Code; Live diagnosis language can be selected independently.

Core supplies the architecture rules and explanations. The extension presents them without generating its own repair advice or applying automatic fixes.

## Demo

In the Symfony example, **Billing** uses **Orders** without declaring it as a dependency. See how Sillbeam reports the issue in VS Code, points to `BillingModule.php` and confirms the fix after the dependency is declared.

![VS Code shows the missing Billing dependency, then reports zero findings after Orders is declared](docs/media/sillbeam-ide-demo.gif)

![Sillbeam reports that Billing uses Orders without declaring the dependency and shows a possible resolution](docs/media/01-module-diagnosis.png)

![OrdersModule is declared as a dependency in BillingModule.php and the change is pending a check](docs/media/02-declare-dependency.png)

![After checking again, Sillbeam reports a valid architecture with zero findings across two modules](docs/media/03-architecture-valid.png)

Try the example yourself with the [Playground quick start](https://github.com/WebSign-Dev/sillbeam-core-playground#quick-start).

## Install

Install the published version (0.1.1) from the [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=WebSign-Dev.sillbeam-for-vs-code) or by extension ID:

```sh
code --install-extension WebSign-Dev.sillbeam-for-vs-code
```

[GitHub Releases](https://github.com/WebSign-Dev/sillbeam-vscode/releases) provides release notes through v0.1.0. To install this checkout, [build a local VSIX](docs/development.md) and open **Extensions → … → Install from VSIX…**, or run:

```sh
code --install-extension sillbeam-for-vs-code-0.1.1.vsix
```

### Requirements

- **VS Code 1.144.0 or a later 1.x version** (`^1.144.0`).
- **PHP 8.4+** and a Symfony application with [Sillbeam Core](https://github.com/WebSign-Dev/sillbeam-core) installed through Composer.
- A trusted workspace on a real filesystem. PHP and the application must be accessible to the same VS Code extension host.

Core v0.3.x uses architecture JSON and original CLI explanations. The Core v0.4.0 line uses structured **Core Data Live v1** diagnoses. Verification baselines are Core v0.3.0 and a pinned v0.4.x development revision; see [Core compatibility and exact contracts](docs/reference/core-integration.md).

## Get started

1. Open and trust your Symfony workspace with Core installed.
2. Open **Sillbeam** in the activity bar. If several applications are found, select one.
3. Choose **Run Check**. Architecture shows the result and Core explanations; Problems and Locations show the findings.
4. Open a verified finding to navigate to its source. Save your changes to trigger another check with the default settings.

Core reads **saved files only**. Editing invalidates previous editor diagnostics. Use **Select Application** to switch projects, **Run Doctor** to check the installation, or **Generate / Refresh Graph** to explore module relationships. [Full user guide and troubleshooting](docs/user-guide.md).

## Settings

All settings are resource-scoped and can be configured per workspace folder.

| Setting | Default | Meaning |
| --- | --- | --- |
| `sillbeam.language` | `"auto"` | Live diagnosis language: `auto` follows VS Code; `de` or `en` requests German or English. Unsupported locales fall back to Core's advertised default. |
| `sillbeam.automatic` | `true` | Enable initial and event-driven checks. Manual checks remain available. |
| `sillbeam.onSave` | `true` | Check relevant saved editor documents when automatic checks are enabled. |
| `sillbeam.liveMode` | `false` | Check after a typing pause when automatic checks are enabled; reads saved files. |
| `sillbeam.saveAfterPause` | `false` | Allow live mode to save the edited relevant document after the pause. Other documents are never saved. |
| `sillbeam.debounceMs` | `800` | Delay for coalescing changes, 100–10,000 ms. |
| `sillbeam.phpExecutable` | `"php"` | PHP executable path or name on PATH, without shell arguments. |
| `sillbeam.timeoutMs` | `60000` | Timeout per Core process, 1,000–600,000 ms. |
| `sillbeam.applicationRoot` | `""` | Absolute or workspace-folder-relative application root inside a workspace folder; empty enables discovery. |

UI labels follow the VS Code display language. `sillbeam.language` changes Core Live text only; it does not translate legacy CLI output. [Event and language behavior](docs/user-guide.md).

## Privacy and limitations

The extension sends no telemetry, makes no network requests and uploads no source code. It executes your application's local Symfony console and installed dependencies, which must be trusted. It does not install Core or run a background server. Saving after a typing pause requires explicit opt-in. [Security and data handling](SECURITY.md).

- Unsaved buffers are not analyzed. Findings without verified files and lines remain in Locations.
- Restricted Mode and virtual workspaces disable the extension. Remote hosts (SSH, WSL, Dev Containers) remain unverified.
- Discovery is bounded at depth 8 and 5,000 directories. Use `sillbeam.applicationRoot` for an explicit application root when necessary.
- Recorded local acceptance covers Linux, PHP 8.5, Symfony 7.4 and VS Code 1.144.0. Windows/macOS CI is configured; native acceptance and Windows descendant-process termination remain unverified.

## Documentation and support

| For users | For contributors |
| --- | --- |
| [User guide and troubleshooting](docs/user-guide.md) | [Development, tests and packaging](docs/development.md) |
| [Core documentation](https://docs.sillbeam.dev/) | [Extension architecture](docs/architecture.md) |
| [Release notes](docs/releases/v0.1.1.md) · [Changelog](CHANGELOG.md) | [Core integration and schemas](docs/reference/README.md) |
| [Report an issue](https://github.com/WebSign-Dev/sillbeam-vscode/issues) | [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) |

## License

[MIT](LICENSE) · Copyright 2026 Benjamin Oeffinger. The extension includes [third-party notices](THIRD_PARTY_NOTICES.md) for bundled libraries and Core schemas. Core remains a separate installation with its own license.

---

<div align="center">

[Documentation](docs/README.md) · [Changelog](CHANGELOG.md) · [Report an issue][issues-url] · [Back to top](#readme-top)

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
