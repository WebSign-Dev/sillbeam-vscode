# User guide — v0.1.x development branch

[Overview, installation and settings](../README.md) · [Core contracts](reference/core-integration.md)

## Select an application

Discovery reads Composer installation metadata for `websign-dev/sillbeam-core` and requires an in-application `bin/console`. A single application is selected automatically. Multiple applications use Quick Pick if no valid selection exists. Cancelling the picker retains a previous selection when it is still valid. Multi-root workspaces and nested `backend/` or `app/` directories are supported.

Use **Sillbeam: Select Application** to change applications and **Sillbeam: Reload** to rediscover them. `sillbeam.applicationRoot` accepts an absolute or folder-relative path inside a canonical workspace folder. Custom Composer vendor directories and installed-package symlinks are supported. Recursive discovery skips directory symlinks and reports when it stops at depth 8 or 5,000 directories. Set `sillbeam.applicationRoot` to select a deeper application directly.

## Checks and source changes

**Run Check** works independently of `sillbeam.automatic`. With automatic checks enabled, selection triggers an initial check, relevant saved editor documents use `onSave`, and external filesystem changes can schedule checks. Disabling `onSave` does not disable all external-change checks; use `automatic=false` for manual operation.

Relevant files are PHP, YAML/YML, XML, JSON and lock files, files named `console`, and root `.env` variants (including `.env.local.php`). `vendor`, the configured vendor directory, `.git`, `node_modules`, `var`, `dist` and `build` are excluded; `.vscode/settings.json` is handled through configuration events. Composer metadata and console changes also trigger rediscovery.

Editing relevant text invalidates the current source evidence and diagnostics. With `automatic` and `liveMode`, a typing pause can request a check of saved files. A dirty document blocks this request unless `saveAfterPause` is enabled; then only that edited relevant document is saved first. Core never receives an unsaved editor buffer.

**Cancel** stops queued/running architecture work and auxiliary processes. Cancelling an auxiliary explanation request preserves an already completed architecture snapshot. Application changes and reloads invalidate derived results.

## Architecture and Solution First

The Architecture view shows the active application, check status, counts and available Core explanations. A violation is a normal result, not a process failure. An unavailable or incomplete check is shown explicitly rather than presented as valid.

For Live v1, each diagnosis shows Core's first resolution with non-empty steps for the selected language, preserving every step in that resolution. Cautions, files and configuration remain visible. Expand **Problem and background** for explanation, impact and findings. File actions require a current snapshot and an existing canonical file inside the application. If a path cannot be verified, the verdict can be labeled as the last check's result. The extension does not generate repairs or expose all alternative resolutions as a selector.

For Core v0.3.x, JSON results are followed by the original `sillbeam:architecture --all -v` text, cached per saved-source snapshot. Failure to load text leaves the summary visible; **Retry Core explanations** retries it. **Full Core Explanations** reveals the Architecture view.

## Problems, hover and Locations

Verified findings become whole-line editor error diagnostics with source `Sillbeam` and Core's rule code. The native hover owns the original message; the extension adds escaped relationship context, a Core hint when present, and rule/descriptor information. Dirty documents do not receive these hover additions or new line diagnostics.

Locations retains findings even when no file/line can be verified. Navigation checks canonical path containment, line bounds, dirty state and snapshot identity. No finding is assigned a guessed source position. Save and rerun before navigating after an edit.

## Doctor, graphs and inspection

**Run Doctor** runs only on request and presents the Core installation checks and details. It is not a configuration repair action.

**Generate / Refresh Graph** requests SVG from Core. **Focus Graph on Module** selects a full descriptor identity; **Open Graph** reopens the current image. Graphs open in a script-free image webview with zoom and scrolling. Source changes discard the derived graph. Invalid or unsafe SVG is rejected. Core can return an SVG for valid, violating or incomplete architecture states.

**Inspect Module** and its verbose variant select the descriptor FQCN and open original Core text in a read-only document. The plugin does not parse that text into additional architecture rules.

## Languages

Buttons, commands and status labels use English or German through VS Code localization. `sillbeam.language` controls only Live diagnosis prose. `auto` uses the VS Code language. Locale selection tries the exact advertised locale, its base language, then Core's default. With automatic checks enabled, a language-only change refreshes Live results without rediscovery. In manual mode the status shows that a check is pending and the new locale takes effect when you choose **Run Check**. Legacy CLI explanations remain in the language supplied by that Core command.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Core listed in Composer but missing from the installation | Run `composer install` in the application directory, then choose **Reload**. |
| Missing `bin/console` | Check the Symfony application directory and its console entry point, then choose **Reload**. |
| No selection | Choose **Select Application**. If discovery reached a limit, set `applicationRoot` to the application directory. |
| PHP execution fails | Set `phpExecutable` to PHP 8.4+ in the extension host's environment, without arguments. |
| No line markers | Check Locations; the result may lack a verified file/line, the document may be dirty, or the snapshot may be stale. |
| CLI/schema/locale error | Confirm the Core revision and Live v1 capabilities; the extension does not silently reinterpret invalid Live output as legacy text. |
| Timeout | Review the application console and adjust `timeoutMs` within its allowed range if appropriate. |
| Snapshot limit or changed sources | Save, wait for disk writes to settle and rerun. Fingerprinting is bounded at 10,000 directories / 100,000 files. |

Core output can contain project-specific details. Redact secrets and personal paths before sharing reports. [Issue guidance](../CONTRIBUTING.md).
