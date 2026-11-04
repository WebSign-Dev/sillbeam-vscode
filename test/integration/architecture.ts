import * as vscode from "vscode";
import assert from "node:assert/strict";
import type { SillbeamController } from "../../src/extension";

/** Short registration/state smoke only; no full regression suite or package build. */
export async function run(): Promise<void> {
  const extension = vscode.extensions.getExtension<SillbeamController>(
    "WebSign-Dev.sillbeam-for-vs-code",
  )!;
  const controller = await extension.activate();
  const end = Date.now() + 15000;
  while (!controller.coordinator.snapshots.current) {
    if (Date.now() > end)
      throw new Error(controller.coordinator.error ?? "No real Core snapshot");
    await new Promise((r) => setTimeout(r, 50));
  }
  while (controller.architectureState().explanationPhase !== "ready") {
    if (Date.now() > end) throw new Error("Inline Core output not ready");
    await new Promise((r) => setTimeout(r, 50));
  }
  const snapshot = controller.coordinator.snapshots.current!;
  const views = extension.packageJSON.contributes.views.sillbeam as {
    id: string;
    type?: string;
  }[];
  assert.equal(
    views.find((v) => v.id === "sillbeam.architecture")?.type,
    "webview",
  );
  for (const id of ["locations", "doctor", "graph"]) {
    assert.equal(views.find((v) => v.id === `sillbeam.${id}`)?.type, undefined);
    assert.ok(controller.views.has(`sillbeam.${id}`));
  }
  assert.equal(controller.views.has("sillbeam.architecture"), false);
  await vscode.commands.executeCommand("sillbeam.architecture.focus");
  let view: vscode.WebviewView | undefined;
  while (
    !(view = Reflect.get(controller.architectureView, "view") as
      vscode.WebviewView | undefined)?.visible
  ) {
    if (Date.now() > end)
      throw new Error("Architecture webview did not resolve");
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(view.webview.options.enableScripts);
  assert.match(view.webview.html, /default-src 'none'/);
  assert.match(view.webview.html, /id="core-results"/);
  assert.match(view.webview.html, /data-command="sillbeam.runCheck"/);
  assert.match(view.webview.html, /textContent/);
  const state = controller.architectureState();
  assert.equal(state.findings, snapshot.report.findings.length);
  assert.equal(state.modules, snapshot.report.modules.length);
  assert.equal(state.coreVersion, snapshot.application.version);
  assert.equal(state.busy, false);
  assert.equal(state.canRun, true);
  controller.architectureView.refresh();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(
    controller.coordinator.snapshots.current,
    snapshot,
    "Opening/refreshing the view must not launch another check",
  );
  console.log(
    "PASS: Architecture WebviewView resolved; real snapshot metrics, CSP and primary command wired; sibling TreeViews retained.",
  );
  controller.dispose();
  await controller.settled();
}
