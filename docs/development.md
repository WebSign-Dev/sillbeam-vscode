# Development, tests and packaging — v0.1.0

Use Node.js 22 (CI pins 22.23.5), npm and the committed `package-lock.json`. Runtime requirements for users are in the [README](../README.md). Fixture setup additionally needs Git, Composer, PHP >= 8.4.1 and access to locked Composer sources; CI uses PHP 8.5 and Composer 2.11.2. The Live setup uses `tar` and a local Core checkout containing the pinned revision.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/` | Extension host, Core adapters, analysis, diagnostics and views |
| `resources/` | Marketplace/README logo and activity-bar icon |
| `package.nls*.json`, `l10n/` | Manifest labels and runtime translations in English and German |
| `docs/` | User, architecture, development, release and Core contract documentation |
| `docs/reference/*.json`, `docs/reference/core-data/*.json` | Core schemas imported by the runtime parsers and bundled into the extension |
| `scripts/` | Build, fixture preparation, unit-test runner and VSIX verification |
| `test/unit/`, `test/integration/` | Unit checks and real VS Code host tests, including visual helpers |
| `test/fixture/`, `test/fixture-live/`, `test/install-harness/` | Locked Composer inputs and the installed-extension test harness |
| `.github/workflows/`, `.vscode/` | Release checks and local Extension Host debugging |

`dist/`, `node_modules/`, `.test-workspace/`, `.vscode-test/`, `artifacts/` and `*.vsix` are generated or downloaded and ignored by Git. Keep the fixture input files and lockfiles committed; generated workspaces are disposable. Licenses and third-party notices must remain in the repository and release package.

## Build and inspect without fixtures

```sh
npm ci --ignore-scripts
npm run compile
npm run package
npm run verify:vsix
```

`compile` typechecks/compiles TypeScript and bundles `src/extension.ts` with esbuild. `package` invokes `vsce package --no-dependencies` and automatically runs `vscode:prepublish` → `compile`. The output is `sillbeam-for-vs-code-0.1.0.vsix`. PHP with ZipArchive and SimpleXML is required by `verify:vsix`.

The bundle includes runtime dependencies and JSON schemas; `vscode` remains external. `.vscodeignore` is an allowlist: manifest, English README, changelog, license/notices, icon/SVG, localization and `dist/extension.js`. Sources, source maps, tests, fixtures, caches, local artifacts and historical docs are excluded. The German README and detailed docs remain repository documentation linked from the English README. `verify:vsix` requires the exact 14-entry archive (including two VSIX metadata entries), checks identity/engine, integrity, local file equality and license coverage for bundled dependencies.

## Fixtures

```sh
npm run fixture
SILLBEAM_CORE_REPOSITORY=/absolute/path/to/sillbeam-core npm run fixture:live
```

The legacy script creates ignored `.test-workspace/backend` and `.test-workspace/app` from `test/fixture` with the locked Core v0.3.0 revision. `SILLBEAM_VENDOR_CACHE=/absolute/path/to/vendor` can reuse installed dependencies after exact Core revision verification.

The Live script defaults to `../sillbeam-core`; set `SILLBEAM_CORE_REPOSITORY` to a checkout containing `522511fc4e68a6f163cca72a53c47f35cf3a493c`. It reads a Git archive into the disposable fixture, uses `test/fixture-live` lockfiles and runs Composer without scripts/plugins. It does not change the source Core checkout. Fixture scripts recreate their own target directories; do not put working files there.

## Verification commands

| Command | Scope |
| --- | --- |
| `npm run lint` | ESLint for source and tests |
| `npm run test:unit` | Unit contracts, process/path behavior, parsers, scheduling and graph safety; compile first |
| `npm test` | Compile, unit, legacy and multi-root host integration, architecture output, Restricted Mode |
| `npm run test:live` | Live v1 host acceptance; compile and prepare Live fixture first |
| `npm run test:visual` | Architecture view visual/interaction checks; compile and prepare legacy fixture first |
| `node dist/test/integration/run.js --architecture` | Optional Architecture webview registration/state smoke check |
| `npm run test:vsix` | Archive verification and installed-package legacy/Live smoke tests |
| `npm run test:release` | Lint, `npm test`, Live acceptance, package, installed VSIX checks |

Host tests use a real VS Code 1.144.0 download and isolated profiles. Linux desktop tests require a display; CI prefixes host commands with `xvfb-run -a`. Installed-package tests exercise installation, Core, Doctor, graph and removal in those isolated profiles.

The [release workflow](../.github/workflows/release-check.yml) defines Ubuntu, Windows and macOS jobs. Linux runs the broader host/visual suites; all platforms build, run unit tests, inspect and exercise installed packages with both Core baselines when setup succeeds. A configured job is not evidence that the final revision passed it. The workflow does not publish the extension.

## Release review

Check README/manifest versions, Marketplace/repository links, all settings and translations, Core provenance, license notices and actual package contents. Use `npm audit --omit=dev` and `npm audit --include=dev` for current dependency review. Record package hashes and test results from the build being reviewed.

Both READMEs use live Marketplace version/install badges and the `main` branch's release-check badge. Keep their static VS Code/PHP requirement badges aligned with the manifest and runtime requirements. Check that badge endpoints return real values before release; the former Shields.io `visual-studio-marketplace/*` endpoints return retired badges.

For documentation-only changes, check local Markdown links, settings and translations, then build and verify a fresh VSIX. Behavior changes also need the relevant unit and real-host tests. CI configuration alone does not establish a passing release.

Maintain commands and settings directly in `package.json`, with matching labels in `package.nls.json` and `package.nls.de.json`. Maintain runtime messages in `l10n/bundle.l10n.json` and `l10n/bundle.l10n.de.json`; keep both language key sets aligned with the source. These files are the maintained inputs, with no separate authoring generator.
