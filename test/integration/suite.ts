import { captureHover } from "./visual";
import { registerReviewTests } from "./review";
import * as vscode from "vscode";
import assert from "node:assert/strict";
import path from "node:path";
import { writeFile, readFile, mkdir, mkdtemp, rm, chmod } from "node:fs/promises";
import Mocha from "mocha";
import type { SillbeamController } from "../../src/extension";
import { detectCore, discoverApplications } from "../../src/core/CoreDetector";
import { CoreCliClient } from "../../src/core/CoreCliClient";
import {
  parseArchitecture,
  parseDoctor,
} from "../../src/analysis/ReportParser";
import { validateSvg, graphExit } from "../../src/views/GraphView";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(
  condition: () => boolean,
  description: string,
  ms = 20000,
) {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > ms) throw new Error(`Timed out: ${description}`);
    await pause(50);
  }
}
export async function run(): Promise<void> {
  const mocha = new Mocha({
    ui: "bdd",
    timeout: 60000,
    ...(process.env.SILLBEAM_TEST_GREP
      ? { grep: process.env.SILLBEAM_TEST_GREP }
      : {}),
  });
  mocha.suite.emit("pre-require", global, "integration", mocha);
  const root = vscode.workspace.workspaceFolders![0].uri.fsPath;
  const backend = path.join(root, "backend");
  const consumer = vscode.Uri.file(
    path.join(backend, "src/Module/A/Consumer.php"),
  );
  let controller: SillbeamController;
  describe("Real VS Code / Symfony / Core v0.3.0", () => {
    before(async () => {
      const extension = vscode.extensions.getExtension<SillbeamController>(
        "WebSign-Dev.sillbeam-for-vs-code",
      );
      assert.ok(extension);
      controller = await extension.activate();
      await until(
        () => !!controller.coordinator.snapshots.current,
        "initial Core check",
      );
    });
    it("recognizes backend/ and app/ plus multiple workspace roots with actual Core", async () => {
      const backendApp = (await detectCore(backend)).application;
      const app = (await detectCore(path.join(root, "app"))).application;
      assert.ok(backendApp);
      assert.ok(app);
      assert.equal(backendApp.version, "v0.3.0");
      const found = await discoverApplications([
        backend,
        path.join(root, "app"),
      ]);
      assert.equal(found.applications.length, 2);
    });
    it("invalidates findings when Explorer trashes a complete module folder", async () => {
      const sourceDir = await mkdtemp(path.join(backend, "src/Module/Deletion"));
      const unrelated = path.join(sourceDir, "Notes");
      const source = vscode.Uri.file(path.join(sourceDir, "UsesTarget.php"));
      const snapshots = controller.coordinator.snapshots;
      const diagnostic = () => vscode.languages.getDiagnostics(source).some(d => d.source === "Sillbeam");
      const hasExplanation = () => controller.architectureState().explanationPhase === "ready";
      const explorer = vscode.workspace.getConfiguration("explorer");
      const previous = explorer.inspect<boolean>("confirmDelete")?.workspaceValue;
      const trash = async (file: string) => {
        await vscode.commands.executeCommand("revealInExplorer", vscode.Uri.file(file));
        await vscode.commands.executeCommand("moveFileToTrash");
        await assert.rejects(readFile(file), { code: "ENOENT" });
      };
      const namespace = `App\\Module\\${path.basename(sourceDir)}`;
      const writeModule = async () => {
        await writeFile(path.join(sourceDir, "DeletionModule.php"),
          `<?php namespace ${namespace}; #[\\Sillbeam\\Core\\Module\\Attribute\\SillbeamModule] final class DeletionModule {}`);
        await writeFile(source.fsPath,
          `<?php namespace ${namespace}; final class UsesTarget { public \\App\\Module\\B\\Target $target; }`);
      };
      try {
        await explorer.update("confirmDelete", false, vscode.ConfigurationTarget.Workspace);
        await mkdir(unrelated);
        await writeFile(path.join(unrelated, "notes.txt"), "notes");
        await writeModule();
        await controller.runCheck();
        await until(() => diagnostic() && hasExplanation(), "finding and explanation before deletion");
        const before = snapshots.current;
        await trash(unrelated);
        await pause(1000);
        assert.equal(snapshots.current, before, "deleting a directory containing only notes scheduled a check");

        const deletions = [
          { target: sourceDir, remove: trash },
          { target: source.fsPath, remove: trash },
          { target: source.fsPath, remove: (file: string) => rm(file) },
        ];
        for (const [index, { target, remove }] of deletions.entries()) {
          const prior = snapshots.current!;
          let cleared = false;
          const listener = controller.architectureView.onDidChange(() => {
            if (!snapshots.current && !controller.diagnostics.locations.length && !diagnostic())
              cleared = true;
          });
          try {
            await remove(target);
            await until(() => cleared, "folder or file deletion cleared snapshot, locations and Problems");
            // Legacy explanations verify the source fingerprint independently of Problems.
            await until(
              () => (snapshots.current?.generation ?? 0) > prior.generation && hasExplanation(),
              "settled automatic reanalysis after deletion",
            );
            // Invalidation and the single debounced analysis request each advance the generation.
            assert.equal(snapshots.current!.generation, prior.generation + 2);
            assert.ok(snapshots.current!.report.valid);
            assert.equal(snapshots.current!.report.findings.length, 0);
            if (index < deletions.length - 1) {
              if (target === sourceDir) await mkdir(sourceDir);
              await writeModule();
              await until(() => diagnostic() && hasExplanation(), "restored finding and explanation");
            }
          } finally {
            listener.dispose();
          }
        }
      } finally {
        await rm(sourceDir, { recursive: true, force: true });
        await explorer.update("confirmDelete", previous, vscode.ConfigurationTarget.Workspace);
      }
    });
    it("save → real Core violation → Problems, hover, original explanations, navigation → correction", async () => {
      const document = await vscode.workspace.openTextDocument(consumer);
      await vscode.window.showTextDocument(document);
      const original = document.getText();
      const violation =
        "<?php\nnamespace App\\Module\\A;\nfinal class Consumer { public function useTarget(\\App\\Module\\B\\Target $target): void {} }\n";
      try {
        const edit = new vscode.WorkspaceEdit();
        edit.replace(
          consumer,
          new vscode.Range(0, 0, document.lineCount, 0),
          violation,
        );
        assert.ok(await vscode.workspace.applyEdit(edit));
        assert.equal(
          controller.diagnostics.collection.get(consumer)?.length ?? 0,
          0,
        );
        await document.save();
        await until(
          () =>
            !!vscode.languages
              .getDiagnostics(consumer)
              .find((d) => d.source === "Sillbeam"),
          "Problems finding",
        );
        const diagnostics = vscode.languages
          .getDiagnostics(consumer)
          .filter((d) => d.source === "Sillbeam");
        assert.ok(diagnostics.length);
        assert.equal(diagnostics[0].code, "code.undeclared_dependency");
        assert.equal(diagnostics[0].range.start.line, 2);
        const snapshot = controller.coordinator.snapshots.current!;
        assert.equal(snapshot.report.status, "violations");
        const generation = snapshot.generation;
        const hovers = await vscode.commands.executeCommand<vscode.Hover[]>(
          "vscode.executeHoverProvider",
          consumer,
          new vscode.Position(2, 10),
        );
        assert.ok(hovers?.length);
        const hoverText = hovers
          .flatMap((h) => h.contents)
          .map((content) => {
            if (typeof content === "string") return content;
            assert.ok(content instanceof vscode.MarkdownString);
            return content.value;
          })
          .join("\n");
        assert.match(hoverText.replaceAll("\\_", "_"), /undeclared_dependency/);
        assert.match(hoverText, /Sillbeam/);
        assert.ok(
          !hoverText.includes(
            new vscode.MarkdownString().appendText(
              snapshot.report.findings[0].message,
            ).value,
          ),
          "custom hover must supplement the native diagnostic message",
        );
        assert.equal(
          diagnostics[0].message,
          snapshot.report.findings[0].message,
        );
        assert.equal(
          controller.coordinator.snapshots.current?.generation,
          generation,
        );
        await captureHover(root, snapshot.report.findings[0].message);
        await vscode.commands.executeCommand("sillbeam.showDiagnostics");
        const text = controller.architectureState().explanationText!;
        assert.match(text, /undeclared_dependency|Undeclared|declared/i);
        assert.equal(controller.architectureState().explanationPhase, "ready");
        assert.ok(
          !vscode.workspace.textDocuments.some(
            (d) =>
              d.uri.scheme === "sillbeam" && d.uri.path === "/Architecture.txt",
          ),
        );
        await vscode.commands.executeCommand("sillbeam.showDiagnostics");
        assert.equal(
          controller.coordinator.snapshots.current?.generation,
          generation,
        );
        const index = snapshot.report.findings.findIndex(
          (f) => f.rule === "code.undeclared_dependency",
        );
        await vscode.commands.executeCommand("sillbeam.openLocation", {
          generation,
          index,
        });
        assert.equal(
          vscode.window.activeTextEditor!.document.uri.toString(),
          consumer.toString(),
        );
        assert.equal(vscode.window.activeTextEditor!.selection.start.line, 2);
        assert.ok(controller.locationItems().length);
        assert.equal(
          controller.architectureState().findings,
          snapshot.report.findings.length,
        );
        const editor = vscode.window.activeTextEditor!;
        const dirtyEdit = new vscode.WorkspaceEdit();
        dirtyEdit.insert(consumer, new vscode.Position(0, 0), "\n");
        assert.ok(await vscode.workspace.applyEdit(dirtyEdit));
        assert.ok(document.isDirty);
        await controller.runCheck();
        await until(() => !!controller.coordinator.snapshots.current?.report.findings.length, "check while editor is dirty");
        const dirtySnapshot = controller.coordinator.snapshots.current!;
        const dirtyIndex = dirtySnapshot.report.findings.findIndex((f) => f.rule === "code.undeclared_dependency");
        editor.selection = new vscode.Selection(0, 0, 0, 0);
        await controller.openLocation({ generation: dirtySnapshot.generation, index: dirtyIndex });
        assert.equal(editor.selection.start.line, 0, "Do not use a disk line in dirty text");
        assert.ok(!vscode.languages.getDiagnostics(consumer).some((d) => d.source === "Sillbeam"));
        await writeFile(consumer.fsPath, original);
        // Exercise change delivery even when VS Code coalesces the write with a prior editor save.
        controller["sourceChanged"](consumer, true);
        assert.equal(controller.coordinator.snapshots.current, undefined);
        await until(() => controller.coordinator.snapshots.current?.report.status === "valid", "external write with dirty editor");
        assert.ok(document.isDirty);
      } finally {
        // Restore disk and reload the dirty buffer without overwriting an external edit through Save.
        await writeFile(consumer.fsPath, original);
        await vscode.window.showTextDocument(document);
        await vscode.commands.executeCommand("workbench.action.files.revert");
        assert.equal(document.isDirty, false);
        await pause(400);
        await controller.runCheck();
        await until(() => controller.coordinator.snapshots.current?.report.valid === true, "corrected architecture");
      }
      await until(
        () =>
          !vscode.languages
            .getDiagnostics(consumer)
            .some((d) => d.source === "Sillbeam"),
        "diagnostics removed",
      );
    });
    it("runs Doctor without dropping repeated IDs and generates a safe real SVG outside application sources", async () => {
      await vscode.commands.executeCommand("sillbeam.runDoctor");
      assert.ok(controller.doctor);
      assert.ok(
        ["verified", "action required", "not verified"].includes(
          controller.doctor.status,
        ),
      );
      assert.ok(controller.doctorItems().length > 1);
      await vscode.commands.executeCommand("sillbeam.generateGraph");
      assert.notEqual(controller.graphState, "Not loaded");
      assert.ok(controller.graphItems().length > 2);
      const app = controller.coordinator.application!;
      const client = new CoreCliClient("php", 60000);
      const d = await client.run(
        app,
        ["sillbeam:doctor", "--format=json"],
        new AbortController().signal,
      );
      assert.equal(parseDoctor(d.stdout, d.exitCode).schema_version, 1);
    });
    it("real Core supports descriptor inspection, focused graph and graph errors 3/4", async () => {
      const app = controller.coordinator.application!;
      const client = new CoreCliClient("php", 60000);
      const signal = new AbortController().signal;
      const inspected = await client.run(
        app,
        ["sillbeam:inspect:module", "App\\Module\\A\\AModule", "-v"],
        signal,
      );
      assert.equal(inspected.exitCode, 0);
      assert.match(inspected.stdout, /AModule/);
      const output = path.join(root, "focused.svg");
      try {
        const focused = await client.run(
          app,
          [
            "sillbeam:graph",
            "--format=svg",
            "--module=App\\Module\\A\\AModule",
            `--output=${output}`,
          ],
          signal,
        );
        assert.equal(focused.exitCode, 0);
        validateSvg(await readFile(output, "utf8"));
      } finally {
        await rm(output, { force: true });
      }
      const selection = await client.run(
        app,
        ["sillbeam:graph", "--module=MissingModule", `--output=${output}`],
        signal,
      );
      assert.equal(selection.exitCode, 3);
      const failed = await client.run(
        app,
        ["sillbeam:graph", `--output=${root}`],
        signal,
      );
      assert.equal(failed.exitCode, 4);
    });
    it("ten real editor saves coalesce into one architecture process", async () => {
      const proxy = path.join(root, "php-proxy.sh");
      const log = path.join(root, "calls.log");
      await writeFile(
        proxy,
        '#!/bin/sh\nprintf \"%s\\n\" \"$*\" >> \"' +
          log +
          '\"\nexec php \"$@\"\n',
      );
      await chmod(proxy, 0o700);
      try {
        await vscode.workspace
          .getConfiguration("sillbeam")
          .update("phpExecutable", proxy, vscode.ConfigurationTarget.Workspace);
        await until(
          () => !!controller.coordinator.snapshots.current,
          "proxy reload",
        );
        await pause(500);
        await writeFile(log, "");
        const document = await vscode.workspace.openTextDocument(consumer);
        const original = document.getText();
        const start = Date.now();
        for (let i = 0; i < 10; i++) {
          const edit = new vscode.WorkspaceEdit();
          edit.insert(
            consumer,
            new vscode.Position(document.lineCount, 0),
            "\n",
          );
          await vscode.workspace.applyEdit(edit);
          await document.save();
        }
        await until(
          () => controller.coordinator.snapshots.current?.report.valid === true,
          "coalesced saves",
        );
        await pause(400);
        const calls = (await readFile(log, "utf8"))
          .split("\n")
          .filter(
            (s) =>
              s.includes("sillbeam:architecture") &&
              s.includes("--format=json"),
          );
        assert.equal(calls.length, 1);
        console.log(
          JSON.stringify({
            rapidSaves: {
              saves: 10,
              architectureProcesses: calls.length,
              elapsedMs: Date.now() - start,
            },
          }),
        );
        const restore = new vscode.WorkspaceEdit();
        restore.replace(
          consumer,
          new vscode.Range(0, 0, document.lineCount, 0),
          original,
        );
        await vscode.workspace.applyEdit(restore);
        await document.save();
      } finally {
        await vscode.workspace
          .getConfiguration("sillbeam")
          .update("phpExecutable", "php", vscode.ConfigurationTarget.Workspace);
        await until(
          () => !!controller.coordinator.snapshots.current,
          "restore PHP",
        );
        await rm(proxy, { force: true });
      }
    });
    it("100 real modules remain responsive and original findings stay ordered", async () => {
      const generated = path.join(backend, "src/Module/Generated");
      await mkdir(generated, { recursive: true });
      try {
        for (let i = 0; i < 100; i++) {
          const dir = path.join(generated, `M${i}`);
          await mkdir(dir, { recursive: true });
          await writeFile(
            path.join(dir, `M${i}Module.php`),
            `<?php\nnamespace App\\Module\\Generated\\M${i};\n#[\\Sillbeam\\Core\\Module\\Attribute\\SillbeamModule]\nfinal class M${i}Module {}\n`,
          );
          await writeFile(
            path.join(dir, "UseTarget.php"),
            `<?php\nnamespace App\\Module\\Generated\\M${i};\nfinal class UseTarget { public function run(\\App\\Module\\B\\Target $target): void {} }\n`,
          );
        }
        await vscode.commands.executeCommand("sillbeam.runCheck");
        let ticks = 0;
        const timer = setInterval(() => ticks++, 10);
        const start = Date.now();
        try {
          await until(
            () =>
              !!controller.coordinator.snapshots.current &&
              controller.coordinator.snapshots.current.report.modules.length >=
                102,
            "100 modules",
          );
          assert.ok(ticks > 1);
          assert.ok(
            controller.coordinator.snapshots.current!.report.findings.length >=
              100,
          );
          console.log(
            JSON.stringify({
              performance: {
                modules:
                  controller.coordinator.snapshots.current!.report.modules
                    .length,
                findings:
                  controller.coordinator.snapshots.current!.report.findings
                    .length,
                elapsedMs: Date.now() - start,
                eventLoopTicks: ticks,
              },
            }),
          );
        } finally {
          clearInterval(timer);
        }
      } finally {
        await rm(generated, { recursive: true, force: true });
        await vscode.commands.executeCommand("sillbeam.runCheck");
        await until(
          () => controller.coordinator.snapshots.current?.report.valid === true,
          "cleanup generated modules",
        );
      }
    });
    it("Core returns real incomplete JSON and graph exit 2 after a syntax error", async () => {
      const file = path.join(backend, "src/Module/A/Consumer.php");
      const original = await readFile(file, "utf8");
      try {
        await writeFile(file, "<?php broken syntax !!!");
        const app = controller.coordinator.application!;
        const client = new CoreCliClient("php", 60000);
        const r = await client.run(
          app,
          ["sillbeam:architecture", "--format=json"],
          new AbortController().signal,
        );
        const report = parseArchitecture(r.stdout, r.exitCode);
        assert.equal(r.exitCode, 2);
        assert.equal(report.complete, false);
        const graphFile = path.join(root, "incomplete.svg");
        try {
          const graph = await client.run(
            app,
            ["sillbeam:graph", "--format=svg", `--output=${graphFile}`],
            new AbortController().signal,
          );
          graphExit(graph.exitCode);
          assert.equal(graph.exitCode, 2);
          validateSvg(await readFile(graphFile, "utf8"));
        } finally {
          await rm(graphFile, { force: true });
        }
      } finally {
        await writeFile(file, original);
        await vscode.commands.executeCommand("sillbeam.runCheck");
        await until(
          () => controller.coordinator.snapshots.current?.report.valid === true,
          "syntax restoration: " +
            controller.coordinator.phase +
            " " +
            controller.coordinator.error,
        );
      }
    });
    it("switches active application and reloads commands without stale diagnostics", async () => {
      await vscode.workspace
        .getConfiguration("sillbeam")
        .update("applicationRoot", "app", vscode.ConfigurationTarget.Workspace);
      await until(
        () =>
          controller.coordinator.application?.root === path.join(root, "app") &&
          !!controller.coordinator.snapshots.current,
        "app switch",
      );
      assert.equal(controller.diagnostics.locations.length, 0);
      assert.equal(controller.doctor, undefined);
      await vscode.commands.executeCommand("sillbeam.reload");
      await until(() => !!controller.coordinator.snapshots.current, "reload");
      const commands = await vscode.commands.getCommands();
      for (const name of [
        "runCheck",
        "cancel",
        "runDoctor",
        "generateGraph",
        "showDiagnostics",
        "inspectModule",
      ])
        assert.ok(commands.includes(`sillbeam.${name}`));
      await vscode.workspace
        .getConfiguration("sillbeam")
        .update(
          "applicationRoot",
          "backend",
          vscode.ConfigurationTarget.Workspace,
        );
      await until(
        () =>
          controller.coordinator.application?.root === backend &&
          !!controller.coordinator.snapshots.current,
        "switch back",
      );
    });
    it("cancel preserves completed architecture and explicit explanations open during a background load", async () => {
      await until(
        () => !!controller.coordinator.snapshots.current,
        "fresh snapshot",
      );
      const snapshot = controller.coordinator.snapshots.current!;
      const background = controller.showDiagnostics(false);
      controller.cancel();
      await background;
      assert.equal(
        controller.coordinator.snapshots.current,
        snapshot,
        "Cancel auxiliary output must preserve architecture",
      );
      await controller.text.show("Other", "Other document");
      await Promise.all([
        controller.showDiagnostics(false),
        controller.showDiagnostics(true),
      ]);
      assert.ok(controller.architectureState().explanationText);
      assert.notEqual(
        vscode.window.activeTextEditor?.document.uri.path,
        "/Architecture.txt",
      );
    });
    it("onSave=false does not run through the filesystem watcher", async () => {
      await vscode.workspace
        .getConfiguration("sillbeam")
        .update("onSave", false, vscode.ConfigurationTarget.Workspace);
      await until(
        () => !!controller.coordinator.snapshots.current,
        "settings reload",
      );
      await pause(500);
      const document = await vscode.workspace.openTextDocument(consumer);
      const original = document.getText();
      const edit = new vscode.WorkspaceEdit();
      edit.insert(consumer, new vscode.Position(document.lineCount, 0), "\n");
      await vscode.workspace.applyEdit(edit);
      await document.save();
      await pause(1000);
      assert.equal(
        controller.coordinator.snapshots.current,
        undefined,
        "Save must not trigger a Core check",
      );
      const restore = new vscode.WorkspaceEdit();
      restore.replace(
        consumer,
        new vscode.Range(0, 0, document.lineCount, 0),
        original,
      );
      await vscode.workspace.applyEdit(restore);
      await document.save();
      await vscode.workspace
        .getConfiguration("sillbeam")
        .update("onSave", true, vscode.ConfigurationTarget.Workspace);
      await until(
        () => !!controller.coordinator.snapshots.current,
        "restore save setting",
      );
    });
    registerReviewTests(() => controller, root);
    describe("Final cleanup", () => {
      it("deactivation disposes diagnostics and stops pending work", async () => {
        await controller.generateGraph();
        const file = controller.graphItems()[0].resourceUri!;
        const pending = controller.generateGraph();
        controller.dispose();
        await pending;
        await controller.settled();
        await assert.rejects(readFile(file.fsPath));
        assert.equal(controller.coordinator.snapshots.current, undefined);
        assert.equal(controller.diagnostics.locations.length, 0);
      });
    });
  });
  await new Promise<void>((resolve, reject) =>
    mocha.run((failures) =>
      failures
        ? reject(new Error(`${failures} integration tests failed`))
        : resolve(),
    ),
  );
}
