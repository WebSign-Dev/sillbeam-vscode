import * as vscode from "vscode";
export class Item extends vscode.TreeItem {
  constructor(
    label: string,
    readonly children: Item[] = [],
    command?: vscode.Command,
    description?: string,
  ) {
    super(
      label,
      children.length
        ? vscode.TreeItemCollapsibleState.Collapsed
        : vscode.TreeItemCollapsibleState.None,
    );
    this.command = command;
    this.description = description;
    this.tooltip = description ? `${label}\n${description}` : label;
  }
}
export class SillbeamViewProvider
  implements vscode.TreeDataProvider<Item>, vscode.Disposable
{
  private readonly emitter = new vscode.EventEmitter<Item | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  constructor(private readonly items: () => Item[]) {}
  refresh(): void {
    this.emitter.fire(undefined);
  }
  getTreeItem(item: Item): vscode.TreeItem {
    return item;
  }
  getChildren(item?: Item): Item[] {
    return item?.children ?? this.items();
  }
  dispose(): void {
    this.emitter.dispose();
  }
}
export function action(
  label: string,
  command: string,
  icon = "play",
  enabled = true,
  reason?: string,
): Item {
  const item = new Item(
    label,
    [],
    enabled ? { command, title: label } : undefined,
    enabled ? undefined : vscode.l10n.t("Unavailable"),
  );
  item.contextValue = "sillbeamAction";
  item.iconPath = new vscode.ThemeIcon(icon);
  if (!enabled)
    item.tooltip = reason ?? vscode.l10n.t("Select a Sillbeam application");
  return item;
}
export function row(
  label: string,
  description: string | undefined,
  icon: string,
  tooltip?: string,
): Item {
  const item = new Item(label, [], undefined, description);
  item.iconPath = new vscode.ThemeIcon(icon);
  if (tooltip) item.tooltip = tooltip;
  return item;
}
