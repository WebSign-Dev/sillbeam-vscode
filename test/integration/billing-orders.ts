import assert from "node:assert/strict";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import * as vscode from "vscode";
import { parseArchitecture } from "../../src/analysis/ReportParser";
import { parseCoreLive } from "../../src/core/CoreData";
import { CoreCliClient } from "../../src/core/CoreCliClient";
import type { Application } from "../../src/core/CoreDetector";
import type { SillbeamController } from "../../src/extension";

/** Replay the same Billing and Orders source files against both installed Core versions. */
export async function verifyBillingOrders(controller: SillbeamController, application: Application, live: boolean) {
  const root = application.root;
  const modules = path.join(root, "src", "Module");
  const billing = path.join(modules, "Billing");
  const orders = path.join(modules, "Orders");
  const billingModule = path.join(billing, "BillingModule.php");
  const invoice = vscode.Uri.file(path.join(billing, "Invoice.php"));
  const consumer = path.join(modules, "A", "Consumer.php");
  const settings = path.join(root, "config", "packages", "sillbeam.yaml");
  const originalConsumer = await readFile(consumer);
  const originalSettings = live ? await readFile(settings) : undefined;
  const config = vscode.workspace.getConfiguration("sillbeam");
  const target = vscode.ConfigurationTarget.Workspace;
  const automatic = config.inspect<boolean>("automatic")?.workspaceValue;
  const signal = new AbortController().signal;
  const client = new CoreCliClient("php", 15000);
  const check = () => vscode.commands.executeCommand("sillbeam.runCheck");
  const snapshot = () => controller.coordinator.snapshots.current;
  const pendingFiles = new Set<string>();
  const expectFileChange = (file: string) => pendingFiles.add(vscode.Uri.file(file).fsPath);
  const hasFinding = () => vscode.languages.getDiagnostics(invoice)
    .some((diagnostic) => diagnostic.source === "Sillbeam" && diagnostic.code === "code.undeclared_dependency");
  async function until(check: () => boolean, description: string) {
    const deadline = Date.now() + 15000;
    while (!check()) {
      if (Date.now() > deadline) {
        const { phase, error } = controller.coordinator;
        const report = snapshot()?.report;
        const pending = [...pendingFiles].map((file) => path.relative(root, file)).join(", ");
        throw new Error(`${description} (phase ${phase}, status ${report?.status ?? "none"}, ` +
          `findings ${report?.findings.length ?? "none"}, diagnostic ${hasFinding()}, ` +
          `pending files ${pending || "none"}, error ${error ?? "none"})`);
      }
      await pause(40);
    }
  }
  async function cliVerdict(expectedExit: number) {
    const result = await client.run(application, live
      ? ["sillbeam:api", "--profile=live", "--locale=en", "--schema-version=1"]
      : ["sillbeam:architecture", "--format=json"], signal);
    assert.equal(result.exitCode, expectedExit);
    const report = live ? parseCoreLive(result, "en") : parseArchitecture(result.stdout, result.exitCode);
    assert.equal(report.findings.length, expectedExit);
    if (expectedExit === 1) assert.equal(report.findings[0].rule, "code.undeclared_dependency");
  }
  function billingSource(dependency: string) {
    return `<?php
namespace App\\Module\\Billing;
#[\\Sillbeam\\Core\\Module\\Attribute\\SillbeamModule(id: 'billing'${dependency})]
final class BillingModule {}
`;
  }

  const sources = new Map([
    [consumer, "<?php namespace App\\Module\\A; final class Consumer {}\n"],
    [billingModule, billingSource("")],
    [path.join(orders, "OrdersModule.php"), `<?php
namespace App\\Module\\Orders;
#[\\Sillbeam\\Core\\Module\\Attribute\\SillbeamModule(id: 'orders')]
final class OrdersModule {}
`],
    [path.join(orders, "Order.php"), "<?php namespace App\\Module\\Orders; final class Order {}\n"],
    [invoice.fsPath, `<?php
namespace App\\Module\\Billing;
final class Invoice { public function fromOrder(\\App\\Module\\Orders\\Order $order): void {} }
`],
  ]);
  if (live) sources.set(settings, "sillbeam: {}\n");
  for (const file of sources.keys()) expectFileChange(file);
  const watcher = vscode.workspace.createFileSystemWatcher("**/*", false, false, true);
  const acknowledgeChange = (uri: vscode.Uri) => pendingFiles.delete(uri.fsPath);
  const subscriptions = vscode.Disposable.from(
    watcher.onDidCreate(acknowledgeChange), watcher.onDidChange(acknowledgeChange), watcher,
  );
  const createdDirectories: string[] = [];
  try {
    for (const directory of [billing, orders]) {
      await mkdir(directory);
      createdDirectories.push(directory);
    }
    await config.update("automatic", false, target);
    await until(() => controller.coordinator.phase === "idle" &&
      controller.coordinator.application?.root === root, "Installed application switched to manual mode");
    for (const [file, contents] of sources) await writeFile(file, contents);
    // Both watchers receive the workspace file events. Drain the setup events before Check.
    await until(() => pendingFiles.size === 0 && controller.coordinator.phase === "stale",
      "The installed extension observes the Billing fixture writes in manual mode");
    console.log("PASS: Billing fixture changes observed before the first manual check.");

    await cliVerdict(1);
    await check();
    await until(() => snapshot()?.report.status === "violations" && hasFinding(), "Installed extension reports Billing's undeclared dependency");
    await vscode.commands.executeCommand("workbench.actions.view.problems");
    assert.equal(snapshot()?.report.findings.length, 1);
    assert.equal(controller.architectureState().findings, 1);
    assert.equal(Boolean(snapshot()?.report.coreData), live);

    expectFileChange(billingModule);
    await writeFile(billingModule, billingSource(", dependencies: [\\App\\Module\\Orders\\OrdersModule::class]"));
    // Let the file watcher invalidate the previous report before starting the manual check.
    await until(() => pendingFiles.size === 0 && controller.coordinator.phase === "stale" && !snapshot(),
      "Saving BillingModule.php invalidates the previous report in manual mode");
    console.log("PASS: changing BillingModule.php invalidates the previous report in manual mode.");
    await cliVerdict(0);
    await check();
    await until(() => snapshot()?.report.status === "valid" && !hasFinding(), "Installed extension clears the corrected Billing finding");
    assert.equal(snapshot()?.report.findings.length, 0);
    assert.equal(controller.architectureState().tone, "valid");
    console.log(`PASS: Billing → Orders on Core ${application.version}: CLI exits 1 → 0 and installed VSIX findings 1 → 0.`);
  } finally {
    subscriptions.dispose();
    for (const directory of createdDirectories)
      await rm(directory, { recursive: true, force: true });
    await writeFile(consumer, originalConsumer);
    if (originalSettings) await writeFile(settings, originalSettings);
    await config.update("automatic", automatic, target);
  }
}
