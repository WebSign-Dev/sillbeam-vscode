import type * as vscode from "vscode";
export type DiagnosisLanguage = "auto" | "de" | "en";

export interface Settings {
  language: DiagnosisLanguage;
  automatic: boolean;
  onSave: boolean;
  liveMode: boolean;
  saveAfterPause: boolean;
  debounceMs: number;
  phpExecutable: string;
  timeoutMs: number;
  applicationRoot: string;
}
export function settings(c: vscode.WorkspaceConfiguration): Settings {
  const language = c.get<string>("language", "auto");
  return {
    language: language === "de" || language === "en" ? language : "auto",
    automatic: c.get("automatic", true),
    onSave: c.get("onSave", true),
    liveMode: c.get("liveMode", false),
    saveAfterPause: c.get("saveAfterPause", false),
    debounceMs: Math.max(100, Math.min(10000, c.get("debounceMs", 800))),
    phpExecutable: c.get("phpExecutable", "php"),
    timeoutMs: Math.max(1000, Math.min(600000, c.get("timeoutMs", 60000))),
    applicationRoot: c.get("applicationRoot", ""),
  };
}

// These settings retain the existing reload behavior, including combined changes.
const reloadSettings = [
  "automatic", "onSave", "liveMode", "saveAfterPause", "debounceMs",
  "phpExecutable", "timeoutMs", "applicationRoot",
] as const satisfies readonly (keyof Settings)[];

export function configurationChange(
  event: vscode.ConfigurationChangeEvent,
  root?: vscode.Uri,
): "reload" | "language" | undefined {
  if (reloadSettings.some((key) => event.affectsConfiguration(`sillbeam.${key}`))) {
    return "reload";
  }
  if (root && event.affectsConfiguration("sillbeam.language", root)) return "language";
}

export function diagnosisLocale(language: DiagnosisLanguage, editorLanguage: string): string {
  return language === "auto" ? editorLanguage : language;
}
