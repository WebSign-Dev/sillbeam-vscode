# Review fixes and native UX implementation plan

Scope: targeted fixes on main at 29b0b78; Core v0.3.0 only. No commits, no remote writes, no changes to Core/PhpStorm. Keep existing coordinator, native views and CLI adapter.

- [x] Persist SHA-256 source evidence in each snapshot; validate saved content before/after explanation loads and cached reads, plus expected Core exit. Preserve independent cancellation and retry. Test content restoration, mutation, replacement and stale completions.
- [x] Unify watched and fingerprinted source selection including root Symfony `.env` variants and compiled `.env.local.php`. Never expose file contents. Test exclusions and real watcher invalidation/debounce.
- [x] Retain original Problems message, make custom hover supplementary only; use exact module catalog IDs when unambiguous, keep exact FQCNs in compact secondary text (native safe Markdown has no collapsible section) and escape all untrusted Markdown. Test through real VS Code providers.
- [x] Add small request counters and AbortControllers for graph and Doctor. Every graph attempt owns one mkdtemp directory until publication; clean in finally if not transferred to active graph. Latest request wins; invalidate on app/source changes and disposal. Doctor drops old success at start and shows running/error/cancelled states.
- [x] Compact native TreeItems, semantic icons, secondary-action group and View actions. Show disabled action rows without commands when unavailable; localize all new plugin labels.
- [x] Run expanded unit/real Host/Restricted Mode suites, lint, compile, VSIX package and installed smoke. Record exact results and remaining manual visual limits in docs/review-fixes.md.

Existing fixes already present and retained: streaming UTF-8, serialized architecture runs, generation rejection, separate cancellation of original output, onSave watcher guard and no background-refresh focus stealing.

Review: independent read-only reviewer identified missing view/context refresh around auxiliary work. Real Host regression failed before correction and passed after refresh on add/remove. An additional real Quick Pick regression caught cancellation waiting on an open selector; graph AbortSignal now cancels its native CancellationToken too.
Ruling: retain full descriptor strings in small secondary hover text rather than simulate a collapsible control with HTML/command links. Dark/Light screenshots confirm compact rendering. Require both unique descriptor and unique Core ID before shortening a relationship label. No assumptions about catalog uniqueness.

Final verification: 15 unit + 25 real Host tests + actual Restricted Mode passed. Compile, ESLint, native Dark/Light rendered hover assertion, VSIX build, isolated installation and installed-package Core/Doctor/Graph smoke passed. Evidence: artifacts/review-fixes-tests.log and artifacts/review-fixes-package-verification.txt. HEAD remains 29b0b78; no commits or remote writes.

Subsequent user instruction: commit the completed review fixes locally. Group implementation/tests and documentation separately. No push, tag or release is authorized.
