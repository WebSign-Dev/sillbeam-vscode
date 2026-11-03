import * as vscode from "vscode";
import { DiagnosticProvider } from "./DiagnosticProvider";
import { Snapshot } from "../analysis/SnapshotStore";
/** Native diagnostic hover owns the original message. This provider only adds Core context. */
export class HoverProvider implements vscode.HoverProvider {
  constructor(
    private readonly diagnostics: DiagnosticProvider,
    private readonly snapshot: () => Snapshot | undefined = () => undefined,
  ) {}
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
    const modules = this.snapshot()?.report.modules ?? [];
    const label = (fqcn: string) => {
      const matches = modules.filter((m) => m.class === fqcn);
      const module = matches.length === 1 ? matches[0] : undefined;
      return module && modules.filter((m) => m.id === module.id).length === 1
        ? module.id
        : fqcn;
    };
    const contents = matches.map(({ finding }) => {
      const md = new vscode.MarkdownString();
      md.isTrusted = false;
      md.supportHtml = false;
      md.appendMarkdown("**" + vscode.l10n.t("Sillbeam · Architecture") + "**");
      const { module, target, suggestion } = finding.context;
      if (typeof module === "string" && typeof target === "string") {
        md.appendMarkdown("  \n");
        md.appendText(`${label(module)} → ${label(target)}`);
      }
      if (typeof suggestion === "string") {
        md.appendMarkdown("\n\n**" + vscode.l10n.t("Core hint") + "**  \n");
        md.appendText(suggestion);
      }
      md.appendMarkdown("\n\n");
      md.appendText(vscode.l10n.t("Rule: {0}", finding.rule));
      if (
        typeof module === "string" &&
        typeof target === "string" &&
        (label(module) !== module || label(target) !== target)
      ) {
        md.appendMarkdown("  \n");
        md.appendText(`${module} → ${target}`);
      }
      return md;
    });
    return new vscode.Hover(contents, matches[0].range);
  }
}
