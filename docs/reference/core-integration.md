# Core integration and CLI reference — v0.1.x development branch

Core is installed by the application, not bundled or installed by this extension. Composer package identity is `websign-dev/sillbeam-core`. All commands run through the configured PHP executable with application-root working directory; console commands append `--no-ansi --no-interaction`.

## Version acceptance and evidence

`supportsCore` accepts stable semantic versions at or above 0.3.0 (including later major versions) and the literal branch metadata names `dev-v0.4.x` / `dev-dev-v0.4.x`. Other prereleases and arbitrary development branches are rejected. This permissive detector is not a tested compatibility promise.

- Core v0.3.x takes the legacy architecture path. Recorded acceptance: v0.3.0, `5a6694c5a06fb78adc08ab61215922e953a9368d`.
- Every other accepted version takes the Live path and must advertise Live schema version 1, locale selection, and architecture/diagnostics/references domains. The current Live fixture uses stable v0.4.0, `d6682ed0d5b867ea923eef14320d2a3bf6bc26fa`. The [v0.1.0 release notes](../releases/v0.1.0.md) record the earlier development-revision acceptance.
- The extension checks PHP >= 8.4.0 for architecture runs. The committed fixture lockfiles require >= 8.4.1; CI uses PHP 8.5 and Symfony 7.4. No general Symfony version range is independently guaranteed here.

## Commands actually used

The examples use the default `php` executable. They document the adapter, not additional user-facing CLI features.

| Purpose | Command arguments after `php bin/console` |
| --- | --- |
| Legacy architecture | `sillbeam:architecture --format=json` |
| Legacy original explanation | `sillbeam:architecture --all -v` |
| Discover Live capabilities | `sillbeam:api:capabilities --format=json` |
| Structured diagnoses | `sillbeam:api --profile=live --locale=<selected-locale> --schema-version=1` |
| Installation checks | `sillbeam:doctor --format=json` |
| SVG graph | `sillbeam:graph --format=svg --output=<isolated-cache-file>` |
| Focused SVG graph | Same graph arguments plus `--module=<descriptor-fqcn>` |
| Module text | `sillbeam:inspect:module <descriptor-fqcn>`; optionally `-v` |

Core v0.3.x is never probed with the capabilities command. Unknown commands could bootstrap Symfony before that Core's diagnostic bypass. A failed Live negotiation is reported as an error rather than retried using an unrelated contract.

## Validation and exits

Legacy architecture uses [schema v1](architecture-report.schema.json). Status `valid` / `violations` / `unavailable` must agree with exits 0 / 1 / 2 and with `valid` / `complete`. A valid report has no findings. A complete report cannot contain fatal findings. A violation verdict contains at least one finding. Original explanations must be non-empty, have the same expected exit and match the saved-source fingerprint.

Capabilities must exit 0. Live accepts exits 0–3 and validates [Live v1](core-data/core-data-live.v1.schema.json) plus semantic consistency. Expected exit is 2 for unavailable analysis, then 3 for a partial export, then 1 for violations, then 0 for validity. The extension verifies export completeness, verdict, counts, catalog identities, finding indexes, diagnosis relationships, and the requested locale. Every emitted diagnosis group must have reciprocal findings with matching rule codes and severity. Complete diagnostics always assign each finding to a group. Partial diagnostics may leave findings unassigned and show them separately. A partial export remains visibly incomplete even when the architecture verdict is valid. Inconsistent results are reported as execution errors.

Doctor validates its [schema](doctor-report.schema.json), counts every check including repeated IDs, and verifies the aggregate status and both exit codes. A command error can have zero checks, zero counts and exit 2. A verified report requires at least one verified check.

Graph exits 0/1/2 may yield SVG for valid/violating/incomplete analysis. Exit 3 indicates usage/module-selection failure, exit 4 renderer/output failure; the adapter rejects other codes. Accepted exit status alone is insufficient: file containment, regular-file status, size and SVG safety must also pass.

## Locale and presentation contract

Capabilities advertise available/default locales. Selection tries case-insensitive exact match, base language, then default. Live must return the selected locale alone. Core supplies diagnosis titles, descriptions, hints, cautions, resolution classification and ordered steps. The extension selects the first resolution containing non-empty steps in that locale and preserves the whole step array. Missing resolutions remain explicit; it does not fabricate a solution.

The [schema provenance](core-data/README.md) records revision `93ba4a4811f6ad128683eaa7d929c4bc3e0c140a`, distinct from the later acceptance baseline. Keep schema updates explicit and verify them against the matching Core output.
