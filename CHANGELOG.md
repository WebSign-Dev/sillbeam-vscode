# Changelog

## 0.1.3

- Link directly to the canonical homepage at `https://www.sillbeam.dev/` from the extension metadata and packaged README.

[Release notes for v0.1.3](docs/releases/v0.1.3.md)

## 0.1.2

### Fixed

- Changing the diagnosis language in manual mode waits for the next **Run Check**. Cancelling application selection keeps the previous application, and automatic discovery preserves it while it remains available.
- Show when workspace discovery hits a search limit, even if an application was found. Offer a specific `composer install` hint when Core is declared or locked and its installation is missing.
- Reject inconsistent Legacy architecture, Live and Doctor results. Show partial Live results as incomplete, including any findings that Core could not assign to a diagnosis group.
- Clear stale findings and source locations when Explorer deletes an analyzed file or folder. When automatic checks are enabled, refresh the results once for the deletion.

### Packaging and verification

- Verify the shared VSIX and its checksum before extracting it in CI. Refresh locked packaging dependencies and ship precompiled schema validators with their runtime helpers.
- Exercise the installed VSIX with stable Core 0.3.0 and 0.4.0, including the Billing → Orders diagnosis and correction. Prepare Windows Composer fixtures without a command shell.

[Release notes for v0.1.2](docs/releases/v0.1.2.md)

## 0.1.1

- Add an animated VS Code demo and three screenshots to the English and German READMEs. The demo shows how to diagnose and declare a missing Symfony module dependency, then verify the result.
- Link both READMEs to the Sillbeam Core Playground quick start.

[Release notes for v0.1.1](docs/releases/v0.1.1.md)

## 0.1.0

### Fixed

- Validate successful dev CI locally instead of relying on the GitHub API success filter, which could omit the matching run and block main artifact retention.

### Changed

- Update artifact upload/download actions to Node.js 24 and refresh the development-only cross-spawn dependency to a patched version.

- Add permanent documentation and packaging regression checks, one shared VSIX for cross-platform acceptance, and a main-only verified artifact stage requiring successful dev and main CI. Tags and releases remain manual.

- Refresh the English and German READMEs with the Sillbeam logo, live Marketplace version/install and CI badges, compatibility/license badges, Marketplace installation and a shorter getting-started guide.
- Consolidate user and contributor documentation; remove superseded development reports, plans and duplicate manifest/localization generators.

### Features

- Discover Composer applications in trusted single-root and multi-root Symfony workspaces. Support custom vendor directories and explicit application selection.
- Run cancellable checks on saved sources. Show findings in Problems, add Core context to hover and navigate to verified source locations.
- Use Core Data Live v1 with the Core v0.4.0 line. Show the first Core resolution containing steps in the selected language, with every step and its cautions. Surface incomplete exports and missing resolutions.
- Preserve Core v0.3.0 CLI explanations. Bind explanations, diagnostics and graph results to saved-source checks.
- Provide Doctor, Core-rendered SVG graphs and read-only module inspection.
- Localize the UI in English and German. Configure the Live v1 diagnosis language independently.
- Include Core fixtures, real VS Code host tests, Restricted Mode checks and installed VSIX smoke tests in the verification infrastructure. Package the MIT license and bundled dependency notices.

[Release notes for v0.1.0](docs/releases/v0.1.0.md)
