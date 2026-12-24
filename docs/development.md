# Development, tests and packaging — v0.1.2

Use Node.js 22.13 or later in the Node 22 line (CI pins 22.23.5), npm and the committed `package-lock.json`. The tooling checks and CI artifact extraction also use Python 3. Runtime requirements for users are in the [README](../README.md). Fixture setup additionally needs Git, Composer, PHP >= 8.4.1 and access to locked Composer sources; CI uses PHP 8.5 and Composer 2.11.2. The Live setup accepts a local Core checkout containing the pinned revision.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/` | Extension host, Core adapters, analysis, diagnostics and views |
| `resources/` | Marketplace/README logo and activity-bar icon |
| `package.nls*.json`, `l10n/` | Manifest labels and runtime translations in English and German |
| `docs/` | User, architecture, development, release and Core contract documentation |
| `docs/reference/*.json`, `docs/reference/core-data/*.json` | Core schemas used to generate standalone validators for the runtime parsers |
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

`compile` generates Ajv standalone validators from the committed Core schemas in `dist/validators/`, typechecks/compiles TypeScript, and bundles `src/extension.ts` with esbuild. The extension ships the generated validators and their runtime helpers. The Ajv compiler and its URI resolver are build-time code. `package` invokes `vsce package --no-dependencies` and automatically runs `vscode:prepublish` → `compile`. The output is `sillbeam-for-vs-code-0.1.2.vsix`. PHP with ZipArchive and SimpleXML is required by `verify:vsix`.

The bundle includes runtime dependencies and generated validators. The VS Code host provides the `vscode` module. `.vscodeignore` is an allowlist: manifest, English README, changelog, license/notices, icon/SVG, localization and `dist/extension.js`. Sources, source maps, tests, fixtures, caches, local artifacts and historical docs are excluded. The German README and detailed docs remain repository documentation linked from the English README. `verify:vsix` requires the exact 14-entry archive (including two VSIX metadata entries), checks identity/engine, integrity, local file equality and license coverage for bundled dependencies.

## Fixtures

```sh
npm run fixture
npm run fixture:live
```

The legacy script creates ignored `.test-workspace/backend` and `.test-workspace/app` from `test/fixture` with Core v0.3.0 at revision `5a6694c5a06fb78adc08ab61215922e953a9368d`. The Live script creates `.test-workspace/core-v0.4-release` using `test/fixture-live` with published Core v0.4.0 at `d6682ed0d5b867ea923eef14320d2a3bf6bc26fa`.

Both scripts install from their own lockfile with Composer, with scripts and plugins disabled. They verify installed package versions and references against the whole runtime lock and write the accepted revision to `.core-revision`. To reuse a vendor directory, set `SILLBEAM_VENDOR_CACHE` for Legacy or `SILLBEAM_LIVE_VENDOR_CACHE` for Live to the relevant vendor path. If `SILLBEAM_CORE_REPOSITORY` is set, the Live script also compares the installed package manifest to the pinned revision in that checkout. Keep working files outside these disposable fixture directories.

On Windows, the fixture runner starts `composer.exe` directly or passes a `composer.phar` found on `PATH` to `php.exe`. Composer-Setup and setup-php place the PHAR beside their batch wrapper. For a PHAR elsewhere, set `SILLBEAM_COMPOSER_PHAR` to its absolute path and make `php.exe` available on `PATH`. The fixture runner passes arguments without a command shell.

The fixture lockfiles use FrameworkBundle and HTTP Kernel 7.4. The patched HTTP Kernel 8.1 line requires FrameworkBundle 8.1, so HTTP Kernel follows FrameworkBundle on 7.4. Other previously mixed Symfony component lines are retained.

For a separate local development rehearsal, prepare a distinct application below `.test-workspace` with Composer metadata for Core's `0.4.x-dev` branch alias. Set `SILLBEAM_LIVE_WORKSPACE` to that directory. To test the existing VSIX, set `SILLBEAM_INSTALLED_DEVELOPMENT_REVISION` to the verified revision in the application's `.core-revision` marker and run `npm run test:vsix:live`. Keep the stable fixtures available for `test:vsix`.

The [historical and final shared consumer reports](../test/core-contracts/README.md) are exercised by `npm run test:unit`. The installed-package tests run the same Billing and Orders sources against each fixture and verify the CLI and IDE transition after adding the dependency.

## Verification commands

| Command | Scope |
| --- | --- |
| `npm run check:docs` | Local Markdown targets, README settings/defaults, manifest labels, runtime translations and lockfile consistency; no network |
| `npm run test:tooling` | Negative tests for documentation, dev release evidence and artifact integrity |
| `npm run test:package` | Reject damaged packaged logos and unrewritten documentation links; build a VSIX first |
| `npm run lint` | ESLint for source and tests |
| `npm run test:unit` | Unit contracts, process/path behavior, parsers, scheduling and graph safety; compile first |
| `npm test` | Compile, unit, legacy and multi-root host integration, architecture output, Restricted Mode |
| `npm run test:live` | Live v1 host acceptance; compile and prepare Live fixture first |
| `npm run test:visual` | Architecture view visual/interaction checks; compile and prepare legacy fixture first |
| `node dist/test/integration/run.js --architecture` | Optional Architecture webview registration/state smoke check |
| `npm run test:vsix` | Archive verification and installed-package legacy/Live smoke tests |
| `npm run test:release` | Documentation/tooling checks, lint, `npm test`, Live acceptance, package and installed VSIX checks |

Host tests use a real VS Code 1.144.0 download and isolated profiles. Linux desktop tests require a display; CI prefixes host commands with `xvfb-run -a`. Installed-package tests exercise installation, Core, Doctor, graph and removal in those isolated profiles.

Tests that drive the workbench through Chromium DevTools configure `remote-debugging-port` in the test host's isolated `argv.json`. Electron chooses a free loopback port. The test reads the browser endpoint from its own profile's `DevToolsActivePort` file. Restricted Mode tests leave the debugger disabled.

## CI and release flow

The [release workflow](../.github/workflows/release-check.yml) runs only for pushes to `dev`/`main` and pull requests targeting those branches. Version branches and tag pushes do not start CI.

| Event | Required checks |
| --- | --- |
| Push to another branch | No automatic workflow |
| Push to `dev`, or PR targeting `dev` | Documentation, translations, tooling, lint, dependency audit, build, unit tests and Linux Core integration, multi-root, explanations and Workspace Trust |
| Push to `main`, or PR targeting `main` | Repeat the dev baseline, add Windows/macOS build and unit tests, Linux visual acceptance, and the shared VSIX build/verification plus installed-package tests on all three platforms |
| Successful push to `main` | Also verify successful dev CI evidence and retain the tested VSIX/checksum for manual release |
| Tag push | No automatic workflow or publication |

A fast documentation/metadata job runs `check:docs` and tooling regression tests without Core fixtures or required network-dependent link checks. Badge availability is checked separately in a non-blocking step. Runtime dependency audits are required; the full development audit is informational.

The main stage builds **one** VSIX on Ubuntu after functional checks succeed, verifies packaged documentation, runs package regression tests and records SHA-256. All three operating systems download the digest-verified `candidate-vsix` archive (retained for seven days) into an empty directory. Extraction accepts only the expected regular VSIX and checksum files and checks them against the build job's SHA-256. Each platform installs, exercises and uninstalls the same VSIX against both Core baselines. Compiling the test harness does not rebuild the VSIX.

Only a successful **push to `main`** reaches the final artifact job. It verifies the digest again, requires successful `dev` push CI for the commit being merged, and preserves the package and checksum as `release-vsix-<commit>` for 90 days. All jobs have read-only repository access. The CI creates no tags, releases or publications.

The dev evidence must match the main commit itself (fast-forward) or the second parent of a normal two-parent merge. Use a merge or fast-forward preserving the tested dev SHA. Squash/rebase/cherry-pick merges without a matching dev CI commit fail the final artifact gate. The main tree can include merge resolutions; its complete fresh CI must still pass. Branch protection and review rules should require successful dev/main checks; the workflow does not change repository protection settings.

Tag and release creation are **manual**. After successful dev and main CI, download the matching `release-vsix-<commit>` artifact from the main run. Create the intended version tag at that tested main commit, write the release description and attach the already tested VSIX and checksum. Do not rebuild the package for publication. Update the manifest version, lockfile, changelog and release notes before testing a new version. Existing tags must not be moved. No push to any branch automatically creates a tag, GitHub Release or Marketplace publication.

A configured workflow is not evidence that a revision passed hosted CI. Local checks cannot establish Windows/macOS acceptance or exercise hosted artifact permissions or repository protection rules.

### Native Windows and macOS package checks

Use the candidate's source revision, the same VSIX and its recorded SHA-256 on each native host. Use Windows PowerShell with `Get-FileHash -Algorithm SHA256` or macOS with `shasum -a 256` to verify the VSIX before running the harness. Keep the candidate in the checkout root under the filename produced by `npm run package`.

```sh
npm ci --ignore-scripts --no-audit
npm run compile
npm run fixture
npm run fixture:live
npm run test:vsix
```

The harness uses isolated VS Code profiles for Legacy and Live. Record the OS, VS Code version, fixture revisions, candidate SHA-256 and each result. The current workflow runs the Windows and macOS jobs for `main` pushes and PRs targeting `main`. Pushes and PRs targeting `dev` run the Ubuntu checks.

## Release review

Check README/manifest versions, Marketplace/repository links, all settings and translations, Core provenance, license notices and actual package contents. Use `npm audit --omit=dev` and `npm audit --include=dev` for current dependency review. Record package hashes and test results from the build being reviewed.

Both READMEs use live Marketplace version/install badges and the `main` branch's release-check badge. Keep their static VS Code/PHP requirement badges aligned with the manifest and runtime requirements. Check that badge endpoints return real values before release; the former Shields.io `visual-studio-marketplace/*` endpoints return retired badges.

For documentation-only changes, check local Markdown links, settings and translations, then build and verify a fresh VSIX. Behavior changes also need the relevant unit and real-host tests. CI configuration alone does not establish a passing release.

Maintain commands and settings directly in `package.json`, with matching labels in `package.nls.json` and `package.nls.de.json`. Maintain runtime messages in `l10n/bundle.l10n.json` and `l10n/bundle.l10n.de.json`; keep both language key sets aligned with the source. These files are the maintained inputs, with no separate authoring generator.
