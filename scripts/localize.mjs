import fs from "node:fs";
const de = {
  "Partial Core export. Counts reflect available evidence.": "Unvollständiger Core-Export. Die Zahlen geben den verfügbaren Stand wieder.",
  "Core diagnoses": "Core-Diagnosen",
  "No Core diagnoses": "Keine Core-Diagnosen",
  "Core diagnostics are incomplete": "Die Core-Diagnosen sind unvollständig",
  "Affected modules": "Betroffene Module",
  "Problem": "Problem",
  "Impact": "Auswirkungen",
  "Caution": "Warnhinweis",
  "Resolution steps": "Lösungsschritte",
  "Core did not provide a concrete resolution.": "Core hat keinen konkreten Lösungsweg geliefert.",
  Finding: "Finding",
  Module: "Modul",
  "Core explanation could not be loaded (exit {0}, expected {1}). Retry the explanation.":
    "Core-Erklärung konnte nicht geladen werden (Exit {0}, erwartet {1}). Erklärungen erneut laden.",
  "Retry Core explanations": "Core-Erklärungen erneut laden",
  Architecture: "Architektur",
  Findings: "Findings",
  Modules: "Module",
  Details: "Details",
  "Core explanations": "Core-Erklärungen",
  "Sillbeam · Architecture": "Sillbeam · Architektur",
  "Core reported no modules.": "Core hat keine Module gemeldet.",
  "Rule: {0}": "Regel: {0}",
  "Core hint": "Core-Hinweis",
  Unavailable: "Nicht verfügbar",
  "Findings / Modules": "Findings / Module",
  "{0} projects": "{0} Projekte",
  "Last check": "Letzte Prüfung",
  "More actions": "Weitere Aktionen",
  "Saved sources differ from this snapshot. Run Check again.":
    "Gespeicherte Quellen passen nicht mehr zu diesem Snapshot. Architektur erneut prüfen.",
  "Core text does not match this snapshot (exit {0}, expected {1}). Run Check again.":
    "Core-Text passt nicht zu diesem Snapshot (Exit {0}, erwartet {1}). Architektur erneut prüfen.",

  "Saved files only": "Nur gespeicherte Dateien",
  "{0} unsaved relevant documents": "{0} ungespeicherte relevante Dokumente",
  "Inspect module (verbose)": "Modul ausführlich inspizieren",
  "Source files changed during the check. Run Check again.":
    "Quelldateien wurden während der Prüfung geändert. Architektur erneut prüfen.",
  "No current Core output. Run the check again.":
    "Keine aktuelle Core-Ausgabe. Prüfung erneut ausführen.",
  "Stale output. Run the check again.":
    "Veraltete Ausgabe. Prüfung erneut ausführen.",
  "Select a Sillbeam application": "Sillbeam-Anwendung auswählen",
  "Not loaded": "Nicht geladen",
  "Trust this workspace before running Core.":
    "Diesem Workspace vor der Core-Ausführung vertrauen.",
  "Looking for Sillbeam applications…": "Sillbeam-Anwendungen werden gesucht…",
  "Configured application root must be inside a workspace folder.":
    "Die konfigurierte Anwendungswurzel muss innerhalb eines Workspace-Ordners liegen.",
  "Previously selected": "Zuletzt ausgewählt",
  Ready: "Bereit",
  "No installed Sillbeam Core found. Install Core in your Symfony application and reload.":
    "Kein installiertes Sillbeam Core gefunden. Core in der Symfony-Anwendung installieren und neu laden.",
  "Unsaved changes: Core checks saved files only.":
    "Ungespeicherte Änderungen: Core prüft nur gespeicherte Dateien.",
  "Checking…": "Wird geprüft…",
  "Waiting for changes": "Wartet auf Änderungen",
  "Changes pending check": "Änderungen noch nicht geprüft",
  "Execution error": "Ausführungsfehler",
  Cancelled: "Abgebrochen",
  "Incomplete analysis": "Unvollständige Analyse",
  "Architecture valid": "Architektur gültig",
  "Architecture violations": "Architekturverstöße",
  "Active application": "Aktive Anwendung",
  None: "Keine",
  "Core version": "Core-Version",
  "Findings / Modules / Projects": "Findings / Module / Projekte",
  Duration: "Dauer",
  "Last completed check": "Letzte vollständige Prüfung",
  "Run Check": "Architektur prüfen",
  "Full Core explanations": "Vollständige Core-Erklärungen",
  Explanations: "Erklärungen",
  "Select application": "Anwendung auswählen",
  Reload: "Neu laden",
  Cancel: "Abbrechen",
  Settings: "Einstellungen",
  "No current findings": "Keine aktuellen Findings",
  "No file location": "Keine Dateiposition",
  "Line {0}": "Zeile {0}",
  "Open location": "Fundstelle öffnen",
  "Run Doctor": "Doctor ausführen",
  "Not verified": "Nicht geprüft",
  "Generate graph": "Graph erzeugen",
  "Focus on module": "Auf Modul fokussieren",
  "Open graph": "Graph öffnen",
  "This finding has no verified file and line.":
    "Dieses Finding hat keine verifizierte Datei und Zeile.",
  "Run Check before loading explanations.":
    "Vor dem Laden der Erklärungen Architektur prüfen.",
  Loading: "Wird geladen",
  Loaded: "Geladen",
  "Run Check before selecting a module.":
    "Vor der Modulauswahl Architektur prüfen.",
  "Select module descriptor": "Modul-Deskriptor auswählen",
  "Inspect module": "Modul inspizieren",
  "Sillbeam Graph": "Sillbeam-Graph",
  "Generate a graph first.": "Zuerst einen Graph erzeugen.",
};
fs.writeFileSync(
  "l10n/bundle.l10n.json",
  JSON.stringify(
    Object.fromEntries(Object.keys(de).map((s) => [s, s])),
    null,
    2,
  ) + "\n",
);
fs.writeFileSync(
  "l10n/bundle.l10n.de.json",
  JSON.stringify(de, null, 2) + "\n",
);
