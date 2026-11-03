import * as vscode from "vscode";
import assert from "node:assert/strict";
import type { SillbeamController } from "../../src/extension";
export async function run(): Promise<void> {
  const ext = vscode.extensions.getExtension<SillbeamController>(
    "WebSign-Dev.sillbeam-for-vs-code",
  );
  assert.ok(ext);
  assert.ok(
    ext.extensionPath.includes(".install-extensions"),
    "Must use the installed package, not development sources",
  );
  const controller = await ext.activate();
  const start = Date.now();
  while (!controller.coordinator.snapshots.current) {
    if (Date.now() - start > 15000)
      throw new Error(
        controller.coordinator.error ?? "Installed package did not analyze",
      );
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(
    controller.coordinator.snapshots.current.report.schema_version,
    1,
  );
  await vscode.commands.executeCommand("sillbeam.runDoctor");
  assert.ok(controller.doctor);
  await vscode.commands.executeCommand("sillbeam.generateGraph");
  assert.notEqual(controller.graphState, "Not loaded");
  console.log(
    "PASS: installed VSIX activated, analyzed real Core and ran Doctor / graph.",
  );
  controller.dispose();
}
