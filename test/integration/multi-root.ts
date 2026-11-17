import assert from "node:assert/strict";
import * as vscode from "vscode";
import type { SillbeamController } from "../../src/extension";

export async function run(): Promise<void> {
  const [configured, discovered] = vscode.workspace.workspaceFolders ?? [];
  assert.ok(configured && discovered);
  const controller = await vscode.extensions
    .getExtension<SillbeamController>("WebSign-Dev.sillbeam-for-vs-code")!.activate();
  const config = () => vscode.workspace.getConfiguration("sillbeam", configured.uri);
  try {
    assert.equal(config().get("applicationRoot"), "missing-application");
    assert.equal(controller.coordinator.application?.root, discovered.uri.fsPath);
    await config().update("applicationRoot", ".", vscode.ConfigurationTarget.WorkspaceFolder);
    assert.equal(config().get("applicationRoot"), ".");
    await controller.reload();
    assert.equal(controller.coordinator.application?.root, discovered.uri.fsPath);
    console.log("PASS: real multi-root host discovers an unconfigured folder and retains it on reload.");
  } finally {
    controller.dispose();
    await controller.settled();
  }
}
