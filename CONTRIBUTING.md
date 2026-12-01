# Contributing

Sillbeam for VS Code presents the results of the application's installed Sillbeam Core. Keep domain architecture rules and repair suggestions in Core. Do not introduce inferred findings, AI claims or automatic repairs through documentation or presentation changes.

For a bug report, include extension/VS Code/Core/PHP versions, operating system, relevant settings, expected behavior, reproduction steps and a minimal anonymized example. Distinguish saved-source results from unsaved edits. Remove secrets and personal paths from CLI output and screenshots. Use [GitHub Issues](https://github.com/WebSign-Dev/sillbeam-vscode/issues); security reports follow [SECURITY.md](SECURITY.md).

See [development and verification](docs/development.md) before changing code. Keep English and German UI resources aligned and document every public setting. Preserve copied Core schemas, provenance and licenses. Run checks appropriate to the change; a documentation-only change needs link/settings/version review and a fresh package inspection, while behavior changes need relevant unit and real-host coverage.

Use real extension captures for product screenshots. Do not commit `.env` files, fixtures generated under `.test-workspace`, VSIX files, caches or local test artifacts. Do not publish, tag or push changes without the repository owner's explicit instruction.
