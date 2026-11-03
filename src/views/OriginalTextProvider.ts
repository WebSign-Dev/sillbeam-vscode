import * as vscode from "vscode";
export class OriginalTextProvider
  implements vscode.TextDocumentContentProvider, vscode.Disposable
{
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.emitter.event;
  private readonly documents = new Map<string, string>();
  provideTextDocumentContent(uri: vscode.Uri): string {
    return (
      this.documents.get(uri.toString()) ??
      vscode.l10n.t("No current Core output. Run the check again.")
    );
  }
  update(name: string, text: string): vscode.Uri {
    const uri = vscode.Uri.from({ scheme: "sillbeam", path: `/${name}.txt` });
    this.documents.set(uri.toString(), text);
    this.emitter.fire(uri);
    return uri;
  }
  async show(name: string, text: string): Promise<void> {
    const uri = this.update(name, text);
    await vscode.window.showTextDocument(
      await vscode.workspace.openTextDocument(uri),
      { preview: true },
    );
  }
  clear(): void {
    for (const key of this.documents.keys()) {
      this.documents.set(
        key,
        vscode.l10n.t("Stale output. Run the check again."),
      );
      this.emitter.fire(vscode.Uri.parse(key));
    }
  }
  dispose(): void {
    this.emitter.dispose();
    this.documents.clear();
  }
}
