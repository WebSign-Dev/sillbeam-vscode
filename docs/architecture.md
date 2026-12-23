# Plugin architecture — v0.1.1

The extension is a presentation and execution adapter for the application's installed Core. Core owns domain rules, findings, diagnosis prose, resolutions and graph generation. The plugin owns host integration, scheduling, validation and presentation.

## Extension host and application detection

`src/extension.ts` activates a `SillbeamController`, registers commands, status bar, diagnostics, hover, read-only text provider, filesystem/editor/configuration events and four sidebar views. Architecture uses a `WebviewViewProvider`; Locations, Doctor and Graph are native tree views. Disposal cancels work, disposes registrations and waits for tracked graph cleanup.

`CoreDetector` reads Composer metadata (including custom `vendor-dir` and package install paths), verifies package identity and resolves `bin/console` inside the canonical application. Discovery is breadth-first, excludes dependency/cache/editor directories, does not traverse directory symlinks, and is bounded at depth 8 / 5,000 directories. Explicit application roots must remain inside a canonical workspace folder. Multi-root candidates are deduplicated; the selected root is remembered in workspace state. [Version policy](reference/core-integration.md).

## Process and Core adapters

`CoreCliClient` spawns PHP with argument arrays, no shell, and the application's root as working directory. Every console call adds `--no-ansi --no-interaction`. The architecture flow verifies PHP 8.4+ before fingerprinting and checking. Each process has a timeout, AbortSignal, streaming UTF-8 decoding and a combined 16 MiB output bound.

`CoreData` routes Core v0.3.x to legacy JSON. Other accepted versions use capabilities and Live v1. Ajv validates bundled JSON schemas; additional checks reject status/exit, completeness, count, finding-index and locale mismatches. Live findings are adapted to the common report shape, retaining the original structured document. Invalid Live data fails explicitly; no silent legacy fallback occurs.

`ReportParser` validates architecture and Doctor reports. Legacy CLI explanations and module inspection remain opaque text; they are not parsed into invented domain suggestions.

## Analysis coordination, snapshots and invalidation

`AnalysisCoordinator` debounces requests and serializes architecture tasks. Each request invalidates the previous generation and aborts active analysis; a successor waits for the previous task. Publication requires the current application, non-aborted work and the current snapshot generation. Phases include idle, stale, queued, running, ready, error and cancelled. A complete report updates the last-success timestamp.

`SnapshotStore` retains the application, generation, normalized report, duration, finish time and saved-source fingerprint. It is an in-memory current result, not a persistent analysis database.

`SourceFiles` defines the common file policy for scheduling and fingerprints. `Fingerprint` hashes relevant saved contents and paths (including environment files), sorts entries, skips symlinks and dependencies, and fails beyond 10,000 directories / 100,000 files. Fingerprints before and after the architecture request detect changed disk evidence. This does not claim coverage of every possible external input to a Symfony application.

Relevant text edits invalidate results immediately. Save, live-mode and filesystem events schedule checks according to settings. Composer changes trigger rediscovery. Dedicated environment-file watching feeds the same invalidation path. A Live language change invalidates diagnoses without rediscovering the application. With automatic checks enabled it queues a refresh. In manual mode the next **Run Check** uses the new locale.

Legacy explanation loading uses a per-snapshot text cache, snapshot identity, generation/epoch checks, matching exit status and fingerprints before/after loading or reading cached text. A text error leaves the JSON summary available for retry. Auxiliary cancellation can preserve a completed architecture result. Doctor and graph requests have their own cancellation/generation guards. Source/application changes clear derived editor results, explanation text and graphs.

## Diagnosis presentation and navigation

`CoreDiagnosisPresentation` preserves Core diagnosis order. It selects the first resolution with a non-empty step in the included locale and retains all steps in that resolution. It does not merge alternatives or construct a repair. Core prose and resolution classification drive Solution First; the Architecture view renders status, completeness, cautions and expandable problem/finding details using VS Code theme tokens.

`DiagnosticProvider` creates whole-line error diagnostics only for canonical existing files, valid line positions and clean documents. Findings without a verified location remain in Locations. `HoverProvider` adds escaped Core relationship/hint/rule text; the native diagnostic hover supplies the original message. Dirty documents receive no custom hover.

`LocationResolver` resolves real paths and rejects files outside the canonical application, including symlink escapes. Controller navigation also checks snapshot identity, dirty state and line bounds. Diagnosis file actions revalidate the current generation.

## Localization

`package.nls.json` and `package.nls.de.json` localize manifest labels. `l10n/` supplies runtime UI translations via `vscode.l10n`. `Settings` normalizes `sillbeam.language`; Core capabilities select exact locale, base locale or advertised default. Only Live prose uses this setting. Legacy text remains Core's original output. Core translation lookup can use English when supplied; resolution steps are selected from the included locale.

## Security boundaries and storage

Workspace Trust gates discovery/execution and the manifest disables untrusted and virtual workspaces. This is not a sandbox for a malicious trusted application: running its console executes local PHP and dependencies.

Markdown in hover is untrusted with HTML disabled. Architecture prose uses safe DOM text rendering, constrained messages and CSP. Graph SVG is validated using `saxes`, rejects active/external content, and is embedded as an image in a script-free CSP-protected webview. Only regular, non-symlink graph files within an isolated global-storage directory are accepted, with a 16 MiB size bound. Superseded, cancelled and disposed graph requests clean up owned directories.

The extension has no telemetry, source upload or network client. Process error summaries omit raw CLI output, while explicitly displayed Core explanations/inspection can contain application details. See [SECURITY.md](../SECURITY.md) for reporting and [Core reference](reference/core-integration.md) for contracts.
