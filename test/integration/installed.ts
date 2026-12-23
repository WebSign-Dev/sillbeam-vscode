import * as vscode from "vscode";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SillbeamController } from "../../src/extension";
import { verifyBillingOrders } from "./billing-orders";
export async function run(): Promise<void> {
  const ext = vscode.extensions.getExtension<SillbeamController>(
    "WebSign-Dev.sillbeam-for-vs-code",
  );
  assert.ok(ext);
  assert.ok(
    ext.extensionPath.includes(".install-extensions"),
    "Must use the installed package, not development sources",
  );
  assert.equal(ext.id.toLowerCase(), "websign-dev.sillbeam-for-vs-code");
  const manifest = JSON.parse(await readFile(path.resolve(__dirname, "../../../package.json"), "utf8"));
  assert.equal(ext.packageJSON.version, manifest.version);
  assert.equal(ext.packageJSON.homepage, manifest.homepage);
  console.log(`PASS: installed extension homepage ${ext.packageJSON.homepage}`);
  const controller = await ext.activate();
  const application = controller.coordinator.application;
  assert.ok(application, "Installed extension must detect the Composer application");
  const live = process.env.SILLBEAM_INSTALLED_LIVE === "1";
  const developmentRevision = process.env.SILLBEAM_INSTALLED_DEVELOPMENT_REVISION;
  const expectedVersion = developmentRevision ? "dev-v0.4.x" : live ? "v0.4.0" : "v0.3.0";
  assert.equal(application.version, expectedVersion);
  const expectedRevision = developmentRevision ?? (live
    ? "d6682ed0d5b867ea923eef14320d2a3bf6bc26fa"
    : "5a6694c5a06fb78adc08ab61215922e953a9368d");
  assert.equal((await readFile(path.join(application.root, ".core-revision"), "utf8")).trim(), expectedRevision);
  if (developmentRevision) {
    assert.ok(live);
    const coreManifest = JSON.parse(await readFile(
      path.join(application.vendor ?? path.join(application.root, "vendor"), "websign-dev/sillbeam-core/composer.json"), "utf8",
    ));
    assert.equal(coreManifest.extra["branch-alias"][expectedVersion], "0.4.x-dev");
  }
  const consumer = vscode.Uri.file(path.join(application.root, "src/Module/A/Consumer.php"));
  let original: Buffer | undefined;
  try {
    await verifyApplication(controller, live);
    if (!live) {
      original = await readFile(consumer.fsPath);
      await writeFile(consumer.fsPath,
        "<?php\nnamespace App\\Module\\A;\nfinal class Consumer { public function run(\\App\\Module\\B\\Target $target): void {} }\n");
      await controller.runCheck();
    }
    const deadline = Date.now() + 15000;
    while (!vscode.languages.getDiagnostics(consumer).some((item) =>
      item.source === "Sillbeam" && item.code === "code.undeclared_dependency" && item.range.start.line === 2
    )) {
      if (Date.now() > deadline) throw new Error("Installed package did not publish the expected diagnostic");
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await vscode.commands.executeCommand("sillbeam.runDoctor");
    assert.ok(controller.doctor);
    await vscode.commands.executeCommand("sillbeam.generateGraph");
    const graph = controller.graphItems()[0].resourceUri;
    assert.ok(graph, "Installed package must export a graph");
    assert.ok((await readFile(graph.fsPath, "utf8")).includes("<svg"));
    await verifyBillingOrders(controller, application, live);
    console.log(`PASS: installed VSIX activated with Core ${application.version}@${expectedRevision}, ${live ? "Live v1" : "Legacy"}, diagnostics, Doctor and graph.`);
  } finally {
    controller.dispose();
    await controller.settled();
    if (original) await writeFile(consumer.fsPath, original);
  }
}

async function verifyApplication(controller: SillbeamController, live: boolean): Promise<void> {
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
  if (live) {
    const document = controller.coordinator.snapshots.current.report.coreData;
    assert.ok(document, "Installed VSIX must use Core Data Live v1");
    assert.equal(document.analysis.status, "violations");
    assert.ok(controller.architectureState().liveDiagnoses?.groups.some((d) => d.resolution?.steps.length));
    await vscode.workspace.getConfiguration("sillbeam").update("language", "de", vscode.ConfigurationTarget.Workspace);
    while (controller.coordinator.snapshots.current?.report.coreData?.i18n.included_locales[0] !== "de") {
      if (Date.now() - start > 20000) throw new Error("Installed Core language refresh failed");
      await new Promise((r) => setTimeout(r, 50));
    }
  } else {
    while (controller.architectureState().explanationPhase !== "ready") {
      if (controller.architectureState().explanationPhase === "error" || Date.now() - start > 20000)
        throw new Error(controller.architectureState().explanationError ?? "Installed inline explanation missing");
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(controller.architectureState().explanationText);
  }
}
