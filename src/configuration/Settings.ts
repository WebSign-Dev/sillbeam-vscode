import * as vscode from "vscode";
export interface Settings {
  automatic: boolean;
  onSave: boolean;
  liveMode: boolean;
  saveAfterPause: boolean;
  debounceMs: number;
  phpExecutable: string;
  timeoutMs: number;
  applicationRoot: string;
  autoRefreshDiagnostics: boolean;
}
export function settings(root?: vscode.Uri): Settings {
  const c = vscode.workspace.getConfiguration("sillbeam", root);
  return {
    automatic: c.get("automatic", true),
    onSave: c.get("onSave", true),
    liveMode: c.get("liveMode", false),
    saveAfterPause: c.get("saveAfterPause", false),
    debounceMs: Math.max(100, Math.min(10000, c.get("debounceMs", 800))),
    phpExecutable: c.get("phpExecutable", "php"),
    timeoutMs: Math.max(1000, Math.min(600000, c.get("timeoutMs", 60000))),
    applicationRoot: c.get("applicationRoot", ""),
    autoRefreshDiagnostics: c.get("autoRefreshDiagnostics", true),
  };
}
