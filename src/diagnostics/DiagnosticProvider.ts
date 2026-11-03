import * as vscode from "vscode";
import { readFile } from "node:fs/promises";
import { Snapshot } from "../analysis/SnapshotStore";
import { Finding } from "../analysis/ReportParser";
import { resolveLocation } from "./LocationResolver";
export interface LocatedFinding {
  finding: Finding;
  uri: vscode.Uri;
  range: vscode.Range;
}
export class DiagnosticProvider implements vscode.Disposable {
  readonly collection = vscode.languages.createDiagnosticCollection("Sillbeam");
  locations: LocatedFinding[] = [];
  private revision = 0;
  clear(): void {
    this.revision++;
    this.locations = [];
    this.collection.clear();
  }
  async update(snapshot: Snapshot, isCurrent: () => boolean): Promise<void> {
    this.clear();
    const revision = this.revision;
    const locations: LocatedFinding[] = [];
    const files = new Map<
      string,
      { lines: string[]; diagnostics: vscode.Diagnostic[] }
    >();
    for (const finding of snapshot.report.findings) {
      const location = await resolveLocation(
        snapshot.application.root,
        finding.context,
      );
      if (!location) continue;
      let data = files.get(location.file);
      if (!data) {
        try {
          data = {
            lines: (await readFile(location.file, "utf8")).split(/\r?\n/),
            diagnostics: [],
          };
          files.set(location.file, data);
        } catch {
          continue;
        }
      }
      if (location.line >= data.lines.length) continue;
      const uri = vscode.Uri.file(location.file);
      if (
        vscode.workspace.textDocuments.some(
          (d) => d.uri.toString() === uri.toString() && d.isDirty,
        )
      )
        continue;
      const range = new vscode.Range(
        location.line,
        0,
        location.line,
        data.lines[location.line].length,
      );
      const diagnostic = new vscode.Diagnostic(
        range,
        finding.message,
        vscode.DiagnosticSeverity.Error,
      );
      diagnostic.source = "Sillbeam";
      diagnostic.code = finding.rule;
      data.diagnostics.push(diagnostic);
      locations.push({ finding, uri, range });
    }
    if (revision !== this.revision || !isCurrent()) return;
    this.locations = locations;
    this.collection.set(
      [...files].map(([file, data]) => [
        vscode.Uri.file(file),
        data.diagnostics,
      ]),
    );
  }
  dispose(): void {
    this.clear();
    this.collection.dispose();
  }
}
