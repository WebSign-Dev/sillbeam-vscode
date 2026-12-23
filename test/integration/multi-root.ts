import assert from "node:assert/strict";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import * as vscode from "vscode";
import type { SillbeamController } from "../../src/extension";
import { ElectronCdp } from "./electron-cdp";

async function until(check: () => unknown | Promise<unknown>, message: string) {
  const deadline = Date.now() + 10000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(message);
    await pause(30);
  }
}

export async function run(): Promise<void> {
  const [configured, discovered] = vscode.workspace.workspaceFolders ?? [];
  assert.ok(configured && discovered);
  const controller = await vscode.extensions
    .getExtension<SillbeamController>("WebSign-Dev.sillbeam-for-vs-code")!.activate();
  const config = vscode.workspace.getConfiguration("sillbeam", configured.uri);
  const otherConfig = vscode.workspace.getConfiguration("sillbeam", discovered.uri);
  const target = vscode.ConfigurationTarget.WorkspaceFolder;
  const depthEight = process.env.SILLBEAM_TEST_DEPTH_EIGHT!;
  const depthNine = path.join(depthEight, "depth-nine");
  const activeRoot = () => controller.coordinator.application?.root;
  const cdp = await ElectronCdp.connect();
  try {
    assert.equal(config.get("applicationRoot"), "missing-application");
    assert.equal(activeRoot(), discovered.uri.fsPath);
    await config.update("applicationRoot", undefined, target);
    await until(() => !!controller.architectureState().discoveryWarning, "Depth warning with a valid active application");
    assert.equal(activeRoot(), discovered.uri.fsPath);
    await vscode.commands.executeCommand("sillbeam.architecture.focus");
    await pause(500);
    const page = await cdp.attach();
    const frame = await cdp.architecture();
    const warning = () => cdp.evaluate<string>(
      "document.getElementById('discovery-warning').hidden ? '' : document.getElementById('discovery-warning').textContent",
      frame.session, frame.id,
    );
    await until(async () => (await warning()).includes("depth 8"), "Visible depth warning with a valid active application");

    const picker = () => cdp.evaluate<string>(`(() => {
      const widget = document.querySelector('.quick-input-widget');
      return widget?.getClientRects().length ? widget.innerText : '';
    })()`, page);
    const waitForCandidates = () => until(async () => (await picker()).includes("depth-eight"), "Application picker includes depth eight");
    const dismissPicker = () => vscode.commands.executeCommand("workbench.action.closeQuickOpen");
    const selection = vscode.commands.executeCommand("sillbeam.selectApplication");
    await waitForCandidates();
    assert.doesNotMatch(await picker(), /depth-nine/);
    await dismissPicker();
    await selection;
    assert.equal(activeRoot(), discovered.uri.fsPath);
    await until(async () => !(await picker()), "The first application picker has closed");

    await otherConfig.update("applicationRoot", "missing-application", target);
    await waitForCandidates();
    await dismissPicker();
    await until(() => controller.notice === "Select a Sillbeam application", "Cancelled selection without a valid previous application");
    assert.equal(activeRoot(), undefined);

    await config.update("applicationRoot", path.relative(configured.uri.fsPath, depthNine), target);
    await until(() => activeRoot() === depthNine, "Explicit path selects the application at depth nine");
    await until(async () => (await warning()) === "", "Explicitly configured root clears the depth warning");
    await controller.reload();
    assert.equal(activeRoot(), depthNine);
    assert.equal(controller.coordinator.snapshots.current, undefined);
    console.log("PASS: multi-root discovery, visible depth limit with partial results, first and repeated picker cancellation, and explicit depth-nine path.");
  } finally {
    cdp.close();
    controller.dispose();
    await controller.settled();
    await otherConfig.update("applicationRoot", undefined, target);
  }
}
