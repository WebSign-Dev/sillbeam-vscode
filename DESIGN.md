# UI design contract — v0.1.0

The extension presents Core architecture results using VS Code theme tokens and native controls where possible. Architecture is a webview; Locations, Doctor and Graph use native trees. The status bar provides check status and access to Run Check. Commands have semantic icons and availability contexts.

Architecture orders status, counts, active application/check context and primary Run Check / conditional Cancel before secondary actions. Secondary actions stay collapsed. Live diagnoses lead with Core's first resolution containing steps in the selected locale, retain all its steps/cautions/files/configuration and put problem context/findings behind native disclosures. Missing resolutions and incomplete exports are explicit. No generated domain advice or repair guarantee is added.

UI labels follow VS Code's display language; Live Core prose follows `sillbeam.language`. Legacy explanations remain original Core text, rendered safely inline with retry on failure. View rendering does not start an analysis. Module inspection opens original text read-only.

Native diagnostic hover owns the original message; custom hover only adds escaped Core context. Doctor checks remain flat with complete details in tooltips. Graphs use validated SVG as an image in a script-free webview with keyboard-accessible zoom/scroll. Environment values do not appear in UI; only content hashes participate in snapshot evidence.

[Architecture](docs/architecture.md) · [Visual verification](docs/development.md).
