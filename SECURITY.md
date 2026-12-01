# Security

## Scope and trust boundary

Version 0.1.0 executes the selected application's local PHP/Symfony console and installed Core. Use trusted applications and dependencies only. Workspace Trust disables execution in Restricted Mode; virtual workspaces are unsupported. Trusting an application permits execution of its local code; process controls are not a PHP sandbox.

The extension has no telemetry, source uploads or network requests. Executed application code may have its own behavior. Source fingerprints hash saved file contents, including environment files, without displaying environment values. Original Core explanations, inspection output and findings can contain project-specific details. Redact secrets before sharing any output.

The plugin uses no-shell argument arrays, process timeouts/output bounds and cancellation, canonical application-contained file navigation, escaped UI text and constrained webviews. Graphs are validated and stored temporarily outside the application in VS Code global storage. The last selected application root is stored in workspace state. Analysis snapshots and text caches are in memory. Remote hosts and Windows descendant-process termination have not been established by the retained acceptance evidence.

## Reporting a vulnerability

Use the repository's [Security page](https://github.com/WebSign-Dev/sillbeam-vscode/security) to check whether private vulnerability reporting is enabled. If it is available, submit the reproduction there. Do not put credentials, private source or exploit details into a public issue. If private reporting is unavailable, open a minimal issue asking the maintainer for a private reporting channel without disclosing sensitive details.

Include the affected extension/Core versions, host environment, trust state, minimal reproduction and impact. No response-time or older-version support commitment is asserted here. See [architecture](docs/architecture.md) for the implemented boundaries.
