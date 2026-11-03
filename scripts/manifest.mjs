import fs from "node:fs";
const p = JSON.parse(fs.readFileSync("package.json", "utf8"));
const commands = {
  runCheck: ["Run Check", "Architektur prüfen"],
  reload: ["Reload", "Neu laden"],
  selectApplication: ["Select Application", "Anwendung auswählen"],
  cancel: ["Cancel", "Abbrechen"],
  showDiagnostics: ["Full Core Explanations", "Vollständige Core-Erklärungen"],
  runDoctor: ["Run Doctor", "Doctor ausführen"],
  generateGraph: ["Generate / Refresh Graph", "Graph erzeugen / aktualisieren"],
  focusGraph: ["Focus Graph on Module", "Graph auf Modul fokussieren"],
  openGraph: ["Open Graph", "Graph öffnen"],
  inspectModule: ["Inspect Module", "Modul inspizieren"],
  inspectModuleVerbose: [
    "Inspect Module (Verbose)",
    "Modul ausführlich inspizieren",
  ],
  settings: ["Settings", "Einstellungen"],
  openLocation: ["Open Location", "Fundstelle öffnen"],
};
const en = {
  "extension.description":
    "Architecture diagnostics for Symfony applications using Sillbeam Core.",
  "trust.description":
    "Sillbeam executes the existing local Symfony console and requires a trusted workspace.",
};
const de = {
  "extension.description":
    "Architekturdiagnosen für Symfony-Anwendungen mit Sillbeam Core.",
  "trust.description":
    "Sillbeam führt die vorhandene lokale Symfony-Console aus und benötigt einen vertrauenswürdigen Workspace.",
};
for (const [key, [a, b]] of Object.entries(commands)) {
  en[`command.${key}`] = a;
  de[`command.${key}`] = b;
}
const views = {
  architecture: ["Architecture", "Architektur"],
  locations: ["Locations", "Fundstellen"],
  doctor: ["Installation / Doctor", "Installation / Doctor"],
  graph: ["Graph", "Graph"],
};
for (const [key, [a, b]] of Object.entries(views)) {
  en[`view.${key}`] = a;
  de[`view.${key}`] = b;
}
const properties = {
  automatic: [
    "boolean",
    true,
    "Enable automatic checks of saved files.",
    "Automatische Prüfung gespeicherter Dateien aktivieren.",
  ],
  onSave: [
    "boolean",
    true,
    "Check relevant files after saving.",
    "Relevante Dateien nach dem Speichern prüfen.",
  ],
  liveMode: [
    "boolean",
    false,
    "Check after a typing pause. Core only reads saved files.",
    "Nach einer Schreibpause prüfen. Core liest nur gespeicherte Dateien.",
  ],
  saveAfterPause: [
    "boolean",
    false,
    "Explicitly allow live mode to save the edited relevant document after a pause. Other documents are never saved.",
    "Live-Modus darf das bearbeitete relevante Dokument nach einer Pause speichern. Andere Dokumente werden niemals gespeichert.",
  ],
  debounceMs: [
    "number",
    800,
    "Debounce delay in milliseconds (100–10000).",
    "Wartezeit zum Zusammenfassen von Änderungen in Millisekunden (100–10000).",
  ],
  phpExecutable: [
    "string",
    "php",
    "Local PHP 8.4+ executable path or executable name on PATH. No shell arguments.",
    "Lokaler PHP-8.4+-Interpreter: Pfad oder Name im PATH. Keine Shell-Argumente.",
  ],
  timeoutMs: [
    "number",
    60000,
    "Core process timeout in milliseconds (1000–600000).",
    "Zeitlimit für Core-Prozesse in Millisekunden (1000–600000).",
  ],
  applicationRoot: [
    "string",
    "",
    "Symfony application root, absolute or relative to the workspace folder. Empty enables bounded recursive discovery.",
    "Symfony-Anwendungswurzel, absolut oder relativ zum Workspace-Ordner. Leer aktiviert die begrenzte rekursive Suche.",
  ],
  autoRefreshDiagnostics: [
    "boolean",
    true,
    "Reload previously opened full Core explanations after each completed check.",
    "Zuvor geöffnete vollständige Core-Erklärungen nach jeder abgeschlossenen Prüfung neu laden.",
  ],
};
const configuration = { title: "Sillbeam", properties: {} };
for (const [name, [type, value, a, b]] of Object.entries(properties)) {
  en[`setting.${name}`] = a;
  de[`setting.${name}`] = b;
  configuration.properties[`sillbeam.${name}`] = {
    type,
    default: value,
    description: `%setting.${name}%`,
    scope: "resource",
    ...(name === "debounceMs"
      ? { minimum: 100, maximum: 10000 }
      : name === "timeoutMs"
        ? { minimum: 1000, maximum: 600000 }
        : {}),
  };
}
p.contributes = {
  commands: Object.entries(commands).map(([key]) => ({
    command: `sillbeam.${key}`,
    title: `%command.${key}%`,
    category: "Sillbeam",
  })),
  configuration,
  viewsContainers: {
    activitybar: [
      { id: "sillbeam", title: "Sillbeam", icon: "resources/sillbeam.svg" },
    ],
  },
  views: {
    sillbeam: Object.entries(views).map(([id]) => ({
      id: `sillbeam.${id}`,
      name: `%view.${id}%`,
    })),
  },
  menus: {
    "view/title": [
      {
        command: "sillbeam.runCheck",
        when: "view == sillbeam.architecture",
        group: "navigation",
      },
      {
        command: "sillbeam.cancel",
        when: "view == sillbeam.architecture",
        group: "navigation",
      },
    ],
  },
};
p.contributes.commands.find((c) => c.command === "sillbeam.runCheck").icon =
  "$(play)";
p.contributes.commands.find((c) => c.command === "sillbeam.cancel").icon =
  "$(debug-stop)";
p.license = "MIT";
fs.writeFileSync("package.json", JSON.stringify(p, null, 2) + "\n");
fs.writeFileSync("package.nls.json", JSON.stringify(en, null, 2) + "\n");
fs.writeFileSync("package.nls.de.json", JSON.stringify(de, null, 2) + "\n");
