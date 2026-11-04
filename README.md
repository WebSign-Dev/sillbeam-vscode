# Sillbeam for VS Code

Local architecture diagnostics for Symfony applications with an existing [Sillbeam Core](https://github.com/WebSign-Dev/sillbeam-core) installation. Core owns every architecture rule, finding, suggestion and graph. This extension runs Core and presents its original results; it never installs or changes Core.

## Install and use

1. Use VS Code **1.144.0 or later**, local PHP **8.4+**, and a Symfony application with installed **Core v0.3.0 or later**. The verified contract is Core **v0.3.0**, architecture/Doctor schema **1**; future versions must retain these contracts.
2. Choose **Extensions → … → Install from VSIX…** and select `sillbeam-for-vs-code-0.1.0.vsix`. Reload VS Code if requested.
3. Open and trust the workspace. Sillbeam searches Composer applications up to eight directory levels and 5,000 directories, including `backend/`, `app/` and monorepos. Multiple applications are selected through Quick Pick; multi-root workspaces are supported. The last chosen application is reused when still present.
4. Open the **Sillbeam** activity-bar container. Use **Run Check** or save a relevant source/configuration file. Findings appear as line diagnostics and in Problems. The native diagnostic hover shows the original message once; Sillbeam adds the Core relationship, hint and rule without repeating that message; Locations opens the verified file/line.
5. **Run Check** immediately updates the Architecture summary from JSON, then asynchronously displays the complete original output of `sillbeam:architecture --all --no-ansi -v` in the same view. No extra click or text document is needed. The output is cached for the matching saved-source snapshot; text errors keep the JSON summary and offer **Retry Core explanations**. The existing **Full Core Explanations** command reveals this view instead of opening a file. Doctor runs only on request. Generate or focus a graph and open its SVG image in a script-free webview; keyboard-accessible zoom and scrolling are available. Module inspection selects the full descriptor identity and displays Core's original text, optionally verbose.

**Deutsch:** Über **Erweiterungen → … → Aus VSIX installieren…** installieren. In einem vertrauenswürdigen Symfony-Workspace den Sillbeam-Bereich öffnen und **Architektur prüfen** wählen. Die Bedienelemente folgen der VS-Code-Sprache (Deutsch/Englisch); Core-Diagnosen bleiben unverändert auf Englisch.

Core checks **saved files only**. Editing invalidates editor diagnostics immediately. Dirty documents never receive diagnostics for their unsaved text. Incomplete analyses remain explicitly incomplete; exit 1 is a normal violation result. Findings without a verified path and line remain visible in Locations, without an invented editor position. Locations outside the canonical active application are not opened.

## Settings

All settings use the `sillbeam.` prefix and can be configured per workspace folder.

| Setting | Default | Meaning |
| --- | --- | --- |
| `automatic` | `true` | Initial and event-driven checks |
| `onSave` | `true` | Check relevant saved editor documents |
| `liveMode` | `false` | Check following a typing pause; reads saved files only |
| `saveAfterPause` | `false` | Explicitly permit live mode to save **the edited relevant document**; never saves all documents |
| `debounceMs` | `800` | Coalescing delay, 100–10,000 ms |
| `phpExecutable` | `php` | Local executable path or PATH name, without shell arguments |
| `timeoutMs` | `60000` | Per-process timeout, 1,000–600,000 ms |
| `applicationRoot` | empty | Absolute or folder-relative Symfony root inside a workspace folder; empty enables discovery |

PHP, YAML/YML, XML, JSON/lock files, `bin/console`, and root Symfony `.env`, `.env.local`, `.env.<environment>`, `.env.<environment>.local` and compiled `.env.local.php` are relevant. Watchers and source fingerprints use the same file policy. Environment contents are hashed only; no environment values enter logs or plugin UI. Changes to open documents are handled through editor events; external filesystem events handle closed files. Composer changes also trigger rediscovery. Vendor paths, `.git`, `node_modules`, `var`, `dist` and `build` are excluded from source analysis scheduling. Custom Composer `vendor-dir` and installed-package symlinks are supported; discovery does not follow directory symlinks recursively. For deeper applications set `applicationRoot` explicitly. Content fingerprints are stored in each snapshot and checked before/after both JSON analysis and original-text loading, including cached text reads. Text exits must also agree with the snapshot. Source fingerprints before/after checks guard against changed disk evidence; snapshot collection is bounded at 10,000 directories and 100,000 files and fails explicitly when exceeded.

## Safety and cancellation

No telemetry, network requests, source uploads, background server, auto-installation, quick fixes or configuration repairs. Workspace Trust gates discovery/execution and the manifest disables the extension in untrusted and virtual workspaces. PHP uses `spawn` with argument arrays and no shell. Output is bounded at 16 MiB, decoded as a stream, and processes time out or can be cancelled. Architecture runs are serialized and generation-bound. Cancelling auxiliary text output preserves a completed architecture snapshot. Changes invalidate all derived editor locations/text/graphs.

Graph files go into an isolated directory in VS Code global storage outside the application. Only regular files within that directory are accepted. SVG is checked for active/external content, embedded as an image rather than inline DOM, and protected by CSP with scripts disabled. Exit 0/1/2 may contain an SVG; 3 and 4 are distinct errors.

## Development and verification

```sh
npm ci
npm run compile
npm run lint
npm run fixture
npm test
npm run package
```

`npm run fixture` installs the lockfile-pinned real Symfony/Core v0.3.0 applications under ignored `.test-workspace/backend` and `.test-workspace/app`. Requires Composer, PHP 8.4+, and access to the locked Composer repositories. Alternatively provide `SILLBEAM_VENDOR_CACHE=/absolute/path/to/vendor` to reuse already installed dependencies; the script verifies the exact Core tag commit before copying them. Reference repositories are never modified.

`npm test` runs unit tests, the inline Architecture acceptance tests, the official `@vscode/test-electron` Extension Development Host suite, and a separate real untrusted-workspace suite. First execution downloads VS Code 1.144.0 unless `VSCODE_EXECUTABLE_PATH` identifies a compatible executable. A graphical display is required (on headless Linux use Xvfb). The trust test removes the runner's default `--disable-workspace-trust` argument through a test-only launcher. It asserts the workspace really is untrusted.

`npm run test:visual` additionally exercises the actual Architecture webview through the local Electron debugger (port 9239), saving screenshots and layout metrics under ignored `artifacts/architecture-final/en`. Run after compiling; requires the real fixtures and a graphical display. For German, use `SILLBEAM_TEST_LOCALE=de npm run test:visual` with a German language pack installed in the isolated `.test-workspace/.extensions` profile. Do not run fixture-mutating suites concurrently. See [final Architecture QA](docs/architecture-final-qa.md).

For manual debugging, open this repository in VS Code and press F5. Build before launching. The test suite mutates only its disposable fixtures. See [review-fix evidence and screenshots](docs/review-fixes.md), [verification and acceptance evidence](docs/verification.md) and the [German completion report](docs/abschlussbericht.md).

## Compatibility and current limits

Linux/PHP 8.5/Symfony 7.4/Core v0.3.0 and VS Code 1.144.0 are the tested combination. Windows/macOS and remote extension hosts have not been runtime-tested. PHP must run in the same filesystem environment as the extension host; remote PHP and virtual workspaces are unsupported. Windows cancellation uses Node's direct child termination; descendant termination is not verified. Symlinked source directories are excluded from fingerprints/discovery; choose their canonical application root instead. Core module IDs are display labels; commands select FQCNs.

Original explanations require a separate Core process and refer to the current saved-source snapshot; there is no structured diagnostic API in v0.3.0. A future adapter can replace that data source after Core officially provides it. No `diagnostics-json` command is invoked or simulated.

Graph requests now publish only the latest valid result; each attempt cleans its own directory unless ownership transfers to the active graph. Cancellation also closes an outstanding module picker. Deactivation waits for graph cleanup. Doctor clears an earlier result when a new check starts and exposes loading/error/cancelled states. Remaining initial follow-up: discovery does not currently warn when only its depth limit is reached.

This is a local prototype, not a Marketplace publication. Before public distribution: review publisher/branding, icons, cross-platform process behavior, all known minor follow-ups, dependency advisories in development tooling, accessibility/theme visual QA and the intended support matrix. Runtime dependency audit is clean; build/test tooling still reports upstream advisories. License: MIT, as selected by the project owner.

Architecture explanations always follow completed manual/automatic checks. The former `autoRefreshDiagnostics` opt-in setting has been removed. Module inspection still uses its original read-only text document.
