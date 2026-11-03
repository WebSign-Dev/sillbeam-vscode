import * as vscode from "vscode";
import assert from "node:assert/strict";
import type { SillbeamController } from "../../src/extension";
export async function run(): Promise<void> {
  assert.equal(
    vscode.workspace.isTrusted,
    false,
    "Restricted host must actually be untrusted",
  );
  const extension = vscode.extensions.getExtension<SillbeamController>(
    "WebSign-Dev.sillbeam-for-vs-code",
  );
  if (extension) {
    try {
      const controller = await extension.activate();
      if (controller) {
        assert.equal(controller.coordinator.application, undefined);
        assert.equal(controller.coordinator.snapshots.current, undefined);
        assert.equal(controller.diagnostics.locations.length, 0);
        await assert.rejects(controller.runCheck(), /Trust/);
        controller.dispose();
      }
    } catch (e) {
      if (extension.isActive) throw e;
    }
  }
  console.log("PASS: real untrusted workspace runs no Core analysis.");
}
