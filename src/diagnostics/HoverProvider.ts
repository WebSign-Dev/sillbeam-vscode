import * as vscode from "vscode";
import { DiagnosticProvider } from "./DiagnosticProvider";
export class HoverProvider implements vscode.HoverProvider {
  constructor(private readonly diagnostics: DiagnosticProvider) {}
  provideHover(
    document: vscode.TextDocument,
    position: vscode.Position,
  ): vscode.Hover | undefined {
    if (document.isDirty) return;
    const matches = this.diagnostics.locations.filter(
      (l) =>
        l.uri.toString() === document.uri.toString() &&
        l.range.start.line === position.line,
    );
    if (!matches.length) return;
    const contents = matches.map(({ finding }) => {
      const md = new vscode.MarkdownString();
      md.isTrusted = false;
      md.supportHtml = false;
      md.appendMarkdown("**Sillbeam · Architecture**\n\n");
      md.appendText(finding.message);
      const { module, target, suggestion } = finding.context;
      if (typeof module === "string" && typeof target === "string") {
        md.appendMarkdown("\n\n");
        md.appendText(`${module} → ${target}`);
      }
      if (typeof suggestion === "string") {
        md.appendMarkdown("\n\n**Core hint**\n\n");
        md.appendText(suggestion);
      }
      md.appendMarkdown("\n\n");
      md.appendText(finding.rule);
      return md;
    });
    return new vscode.Hover(contents, matches[0].range);
  }
}
