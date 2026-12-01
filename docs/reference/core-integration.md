# Core integration and CLI reference — v0.1.0

Core is installed by the application, not bundled or installed by this extension. Composer package identity is `websign-dev/sillbeam-core`. All commands run through the configured PHP executable with application-root working directory; console commands append `--no-ansi --no-interaction`.

## Version acceptance and evidence

`supportsCore` accepts stable semantic versions at or above 0.3.0 (including later major versions) and the literal branch metadata names `dev-v0.4.x` / `dev-dev-v0.4.x`. Other prereleases and arbitrary development branches are rejected. This permissive detector is not a tested compatibility promise.

- Core v0.3.x takes the legacy architecture path. Recorded acceptance: v0.3.0, `5a6694c5a06fb78adc08ab61215922e953a9368d`.
- Every other accepted version takes the Live path and must advertise Live schema version 1, locale selection, and architecture/diagnostics/references domains. Recorded acceptance: v0.4.x development revision `522511fc4e68a6f163cca72a53c47f35cf3a493c`.
- A stable Core v0.4.0 tag was not available at recorded acceptance. Compatibility with an untested newer Core depends on its contracts, not only its version string.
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

Legacy architecture uses [schema v1](architecture-report.schema.json): status `valid` / `violations` / `unavailable` must agree with exits 0 / 1 / 2 and with `valid` / `complete`. A valid report cannot contain findings. Original explanations must be non-empty, have the same expected exit and match the saved-source fingerprint.

Capabilities must exit 0. Live accepts exits 0–3 and validates [Live v1](core-data/core-data-live.v1.schema.json) plus semantic consistency. Expected exit is 2 for unavailable analysis, otherwise 3 for a partial export, otherwise 1 for violations, otherwise 0. Export status, domain completeness, counts, finding indexes and exactly one requested/included locale must agree. Exit 1 is a normal violation result; exit 3 can represent a usable but explicitly partial export. Schema-invalid or inconsistent results are not published as successful snapshots.

Doctor validates its [schema](doctor-report.schema.json) and matching `exit_code`; `verified`, `action required` and `not verified` are preserved.

Graph exits 0/1/2 may yield SVG for valid/violating/incomplete analysis. Exit 3 indicates usage/module-selection failure, exit 4 renderer/output failure; the adapter rejects other codes. Accepted exit status alone is insufficient: file containment, regular-file status, size and SVG safety must also pass.

## Locale and presentation contract

Capabilities advertise available/default locales. Selection tries case-insensitive exact match, base language, then default. Live must return the selected locale alone. Core supplies diagnosis titles, descriptions, hints, cautions, resolution classification and ordered steps. The extension selects the first resolution containing non-empty steps in that locale and preserves the whole step array. Missing resolutions remain explicit; it does not fabricate a solution.

The [schema provenance](core-data/README.md) records revision `93ba4a4811f6ad128683eaa7d929c4bc3e0c140a`, distinct from the later acceptance baseline. Keep schema updates explicit and verify them against the matching Core output.
