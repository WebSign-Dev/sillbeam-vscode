# Development, tests and packaging — v0.1.1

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

`compile` typechecks/compiles TypeScript and bundles `src/extension.ts` with esbuild. `package` invokes `vsce package --no-dependencies` and automatically runs `vscode:prepublish` → `compile`. The output is `sillbeam-for-vs-code-0.1.1.vsix`. PHP with ZipArchive and SimpleXML is required by `verify:vsix`.

The bundle includes runtime dependencies and JSON schemas; `vscode` remains external. `.vscodeignore` is an allowlist: manifest, English README, changelog, license/notices, icon/SVG, localization and `dist/extension.js`. Sources, source maps, tests, fixtures, caches, local artifacts and historical docs are excluded. The German README and detailed docs remain repository documentation linked from the English README. `verify:vsix` requires the exact 14-entry archive (including two VSIX metadata entries), checks identity/engine, integrity, local file equality and license coverage for bundled dependencies.

## Fixtures

```sh
npm run fixture
SILLBEAM_CORE_REPOSITORY=/absolute/path/to/sillbeam-core npm run fixture:live
```

The legacy script creates ignored `.test-workspace/backend` and `.test-workspace/app` from `test/fixture`. It verifies Core v0.3.0 at revision `5a6694c5a06fb78adc08ab61215922e953a9368d` after Composer installation. Set `SILLBEAM_VENDOR_CACHE=/absolute/path/to/vendor` to reuse installed dependencies with the same verification.

The Live script defaults to `../sillbeam-core`; set `SILLBEAM_CORE_REPOSITORY` to a checkout containing `522511fc4e68a6f163cca72a53c47f35cf3a493c`. It reads a Git archive into the disposable fixture, uses `test/fixture-live` lockfiles and runs Composer without scripts/plugins. It does not change the source Core checkout. Fixture scripts recreate their own target directories; do not put working files there.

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

The main stage builds **one** VSIX on Ubuntu after functional checks succeed, verifies packaged documentation, runs package regression tests and records SHA-256. All three operating systems download that exact `candidate-vsix` artifact (retained for seven days), verify its digest against the build job output, and install/exercise/uninstall it against both Core baselines. Compiling the test harness does not rebuild the VSIX.

Only a successful **push to `main`** reaches the final artifact job. It verifies the digest again, requires successful `dev` push CI for the commit being merged, and preserves the package and checksum as `release-vsix-<commit>` for 90 days. All jobs have read-only repository access. The CI creates no tags, releases or publications.

The dev evidence must match the main commit itself (fast-forward) or the second parent of a normal two-parent merge. Use a merge or fast-forward preserving the tested dev SHA. Squash/rebase/cherry-pick merges without a matching dev CI commit fail the final artifact gate. The main tree can include merge resolutions; its complete fresh CI must still pass. Branch protection and review rules should require successful dev/main checks; the workflow does not change repository protection settings.

Tag and release creation are **manual**. After successful dev and main CI, download the matching `release-vsix-<commit>` artifact from the main run. Create the intended version tag at that tested main commit, write the release description and attach the already tested VSIX and checksum. Do not rebuild the package for publication. Update the manifest version, lockfile, changelog and release notes before testing a new version. Existing tags must not be moved. No push to any branch automatically creates a tag, GitHub Release or Marketplace publication.

A configured workflow is not evidence that a revision passed hosted CI. Local checks cannot establish Windows/macOS acceptance or exercise hosted artifact permissions or repository protection rules.

## Release review

Check README/manifest versions, Marketplace/repository links, all settings and translations, Core provenance, license notices and actual package contents. Use `npm audit --omit=dev` and `npm audit --include=dev` for current dependency review. Record package hashes and test results from the build being reviewed.

Both READMEs use live Marketplace version/install badges and the `main` branch's release-check badge. Keep their static VS Code/PHP requirement badges aligned with the manifest and runtime requirements. Check that badge endpoints return real values before release; the former Shields.io `visual-studio-marketplace/*` endpoints return retired badges.

For documentation-only changes, check local Markdown links, settings and translations, then build and verify a fresh VSIX. Behavior changes also need the relevant unit and real-host tests. CI configuration alone does not establish a passing release.

Maintain commands and settings directly in `package.json`, with matching labels in `package.nls.json` and `package.nls.de.json`. Maintain runtime messages in `l10n/bundle.l10n.json` and `l10n/bundle.l10n.de.json`; keep both language key sets aligned with the source. These files are the maintained inputs, with no separate authoring generator.
