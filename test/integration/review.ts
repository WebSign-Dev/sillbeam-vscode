import * as vscode from "vscode";
import assert from "node:assert/strict";
import path from "node:path";
import {
  mkdir,
  writeFile,
  readFile,
  rm,
  readdir,
  chmod,
} from "node:fs/promises";
import { HoverProvider } from "../../src/diagnostics/HoverProvider";
import type { SillbeamController } from "../../src/extension";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(
  fn: () => boolean | Promise<boolean>,
  label: string,
  timeout = 15000,
) {
  const end = Date.now() + timeout;
  while (!(await fn())) {
    if (Date.now() > end) throw new Error(label);
    await pause(30);
  }
}
export function registerReviewTests(
  get: () => SillbeamController,
  root: string,
): void {
  describe("Review fixes with real Core processes", () => {
    const state = path.join(process.env.SILLBEAM_TEST_USER_DATA!, "review-gates");
    const proxy = path.join(state, "review-php");
    const appRoot = path.join(root, "backend");
    const config = () => vscode.workspace.getConfiguration("sillbeam");
    const c = () => get();
    const gate = (name: string) => writeFile(path.join(state, name), "gate");
    const release = (name: string) =>
      rm(path.join(state, name), { force: true });
    async function calls(kind: string) {
      try {
        return (await readFile(path.join(state, "calls"), "utf8"))
          .split("\n")
          .filter((x) => x.startsWith(kind + " "));
      } catch {
        return [];
      }
    }
    async function fresh(waitForText = true) {
      await pause(300);
      await c().runCheck();
      await until(() => {
        if (c().coordinator.phase === "error")
          throw new Error("fresh snapshot failed: " + c().coordinator.error);
        return !!c().coordinator.snapshots.current;
      }, "fresh snapshot: " + c().coordinator.phase);
      if (waitForText)
        await until(() => {
          if (c().originalState === "Execution error")
            throw new Error(
              c().architectureState().explanationError ?? "Core text error",
            );
          return c().originalState === "Loaded";
        }, "automatic Core text");
    }
    async function directories() {
      try {
        return (
          await readdir(
            path.join(
              process.env.SILLBEAM_TEST_USER_DATA!,
              "User/globalStorage/websign-dev.sillbeam-for-vs-code",
            ),
          )
        ).filter((x) => x.startsWith("graph-"));
      } catch {
        return [];
      }
    }
    before(async () => {
      await mkdir(state, { recursive: true });
      await writeFile(
        proxy,
        `#!/usr/bin/env python3
import os, sys, pathlib, time, subprocess
state=pathlib.Path(${JSON.stringify(state)})
args=sys.argv[1:]
kind='text' if '--all' in args else 'json' if '--format=json' in args and 'sillbeam:architecture' in args else 'doctor' if 'sillbeam:doctor' in args else 'graph' if 'sillbeam:graph' in args else 'php'
with (state/'calls').open('a') as f: f.write(f'{kind} {os.getpid()}\\n')
while (state/('before-'+kind)).exists(): time.sleep(.01)
r=subprocess.run(['php']+args,capture_output=True)
if kind=='graph' and r.returncode in (0,1,2):
 p=pathlib.Path(next(a.split('=',1)[1] for a in args if a.startswith('--output=')))
 p.write_text('<svg xmlns="http://www.w3.org/2000/svg"><g></svg>' if (state/'invalid-graph').exists() else p.read_text().replace('</svg>',f'<title>request {os.getpid()}</title></svg>'))
(state/('ready-'+kind)).write_text(str(os.getpid()))
while (state/('after-'+kind)).exists(): time.sleep(.01)
if (state/('exit-'+kind)).exists(): sys.exit(int((state/('exit-'+kind)).read_text()))
sys.stdout.buffer.write(r.stdout);sys.stderr.buffer.write(r.stderr);sys.exit(r.returncode)
`,
      );
      await chmod(proxy, 0o700);
      await config().update(
        "automatic",
        false,
        vscode.ConfigurationTarget.Workspace,
      );
      await config().update(
        "phpExecutable",
        proxy,
        vscode.ConfigurationTarget.Workspace,
      );
      await pause(200);
      await fresh();
    });
    afterEach(async () => {
      for (const file of await readdir(state))
        if (/^(before-|after-|exit-|invalid-)/.test(file)) await release(file);
    });
    after(async () => {
      await c().reload();
      await config().update(
        "phpExecutable",
        "php",
        vscode.ConfigurationTarget.Workspace,
      );
      await config().update(
        "automatic",
        true,
        vscode.ConfigurationTarget.Workspace,
      );
      await pause(200);
      await until(
        () => !!c().coordinator.snapshots.current,
        "restore baseline",
      );
      await rm(proxy, { force: true });
    });
    it("native Problems owns the message; hover keeps safe supplementary Core context without starting PHP", async () => {
      await fresh();
      const snapshot = c().coordinator.snapshots.current!;
      const uri = vscode.Uri.file(
        path.join(appRoot, "src/Module/A/Consumer.php"),
      );
      const document = await vscode.workspace.openTextDocument(uri);
      const source = snapshot.report.modules.find((m) => m.id === "a")!;
      const target = snapshot.report.modules.find((m) => m.id === "b")!;
      const finding = {
        rule: "code.undeclared_dependency",
        message: "Original Core message only in native diagnostic",
        severity: "error" as const,
        context: {
          file: uri.fsPath,
          line: 3,
          module: source.class,
          target: target.class,
          suggestion: "[run](command:evil) <img src=x onerror=evil()>",
        },
      };
      await c().diagnostics.update(
        { ...snapshot, report: { ...snapshot.report, findings: [finding] } },
        () => true,
      );
      const before = await readFile(path.join(state, "calls"), "utf8");
      const provider = new HoverProvider(c().diagnostics, () => snapshot);
      const hover = provider.provideHover(document, new vscode.Position(2, 0))!;
      for (const content of hover.contents) {
        assert.ok(content instanceof vscode.MarkdownString);
        const md = content;
        assert.equal(md.isTrusted, false);
        assert.equal(md.supportHtml, false);
        assert.ok(!md.value.includes(finding.message));
        assert.ok(!md.value.includes("[run](command:evil)"));
        assert.match(md.value, /Core hint/);
        assert.ok(
          md.value.includes("a → b") || md.value.includes("a&nbsp;→&nbsp;b"),
        );
      }
      const ambiguous = new HoverProvider(c().diagnostics, () => ({
        ...snapshot,
        report: {
          ...snapshot.report,
          modules: [...snapshot.report.modules, { ...source, id: "other" }],
        },
      })).provideHover(document, new vscode.Position(2, 0))!;
      const ambiguousText = (
        ambiguous.contents[0] as vscode.MarkdownString
      ).value.split("**Core hint**")[0];
      assert.ok(
        !ambiguousText.includes("a&nbsp;→&nbsp;b"),
        "ambiguous descriptor identity must not pick an arbitrary module ID",
      );
      const actual = await vscode.commands.executeCommand<vscode.Hover[]>(
        "vscode.executeHoverProvider",
        uri,
        new vscode.Position(2, 0),
      );
      const values = actual
        .flatMap((h) => h.contents)
        .map((content) => {
          if (typeof content === "string") return content;
          assert.ok(content instanceof vscode.MarkdownString);
          return content.value;
        })
        .join("");
      assert.ok(!values.includes(finding.message));
      assert.ok(values.includes("AModule"));
      assert.ok(values.includes("BModule"));
      assert.equal(
        vscode.languages
          .getDiagnostics(uri)
          .find((d) => d.source === "Sillbeam")!.message,
        finding.message,
      );
      assert.equal(await readFile(path.join(state, "calls"), "utf8"), before);
      await fresh();
    });
    it("native views keep hierarchy, compact paths, semantic action icons and disabled unavailable actions", async () => {
      const state = c().architectureState();
      assert.equal(state.application, "backend");
      assert.equal(state.applicationPath, appRoot);
      assert.equal(state.canRun, true);
      assert.equal(state.canInspect, true);
      assert.ok(!c().views.has("sillbeam.architecture"));
      assert.ok(c().architectureView);
      await c().reload();
      assert.equal(c().graphItems().at(-1)!.command, undefined);
      assert.equal(c().graphItems().at(-1)!.description, "Unavailable");
      await fresh();
    });
    it("snapshot stores content evidence; matching text and cancellation/retry stay consistent", async () => {
      await gate("before-text");
      const count = (await calls("text")).length;
      await fresh(false);
      const snapshot = c().coordinator.snapshots.current!;
      assert.match(snapshot.sourceFingerprint, /^[a-f0-9]{64}$/);
      const old = c().showDiagnostics(false);
      await until(
        async () => (await calls("text")).length > count,
        "text starts",
      );
      c().cancel();
      const retry = c().showDiagnostics(false);
      await release("before-text");
      await Promise.all([old, retry]);
      assert.equal(c().coordinator.snapshots.current, snapshot);
      assert.equal(c().originalState, "Loaded");
    });
    it("changed saved evidence cannot publish text; restored identical bytes can load again", async () => {
      const file = path.join(appRoot, ".env.review.local");
      const controller = c();
      const sourceChanged = controller["sourceChanged"];
      // Exercise the post-process fingerprint even if the host delivers a file event.
      controller["sourceChanged"] = (uri, changed) => {
        if (uri.fsPath !== file) sourceChanged.call(controller, uri, changed);
      };
      try {
        await writeFile(file, "REVIEW_PRIVATE_VALUE=original");
        await gate("after-text");
        await release("ready-text");
        await fresh(false);
        const snapshot = controller.coordinator.snapshots.current!;
        const loading = c().showDiagnostics(false);
        await until(async () => {
          try {
            await readFile(path.join(state, "ready-text"));
            return true;
          } catch {
            return false;
          }
        }, "text finished Core");
        await writeFile(file, "REVIEW_PRIVATE_VALUE=changed");
        assert.equal(controller.coordinator.snapshots.current, snapshot);
        await release("after-text");
        await loading;
        assert.equal(controller.coordinator.snapshots.current, undefined);
        assert.notEqual(c().originalState, "Loaded");
        await writeFile(file, "REVIEW_PRIVATE_VALUE=original");
        await fresh();
        assert.equal(
          c().coordinator.snapshots.current!.sourceFingerprint,
          snapshot.sourceFingerprint,
        );
        await c().showDiagnostics(false);
        assert.equal(c().originalState, "Loaded");
        assert.ok(
          !JSON.stringify(c().architectureState()).includes(
            "REVIEW_PRIVATE_VALUE",
          ),
        );
      } finally {
        await release("after-text");
        await rm(file, { force: true });
        await pause(300);
        controller["sourceChanged"] = sourceChanged;
      }
    });
    it("Core text exit must agree with the JSON snapshot", async () => {
      await writeFile(path.join(state, "exit-text"), "1");
      await fresh(false);
      await until(
        () => c().originalState === "Execution error",
        "Automatic text exit mismatch",
      );
      assert.ok(c().coordinator.snapshots.current);
      assert.notEqual(c().originalState, "Loaded");
    });
    it("new architecture snapshot invalidates a pending original text request", async () => {
      await gate("before-text");
      const count = (await calls("text")).length;
      await fresh(false);
      const old = c().coordinator.snapshots.current!;
      const text = c().showDiagnostics(false);
      await until(
        async () => (await calls("text")).length > count,
        "old text starts",
      );
      await fresh(false);
      await release("before-text");
      await text;
      await until(
        () => c().originalState === "Loaded",
        "Replacement automatic text",
      );
      assert.notEqual(c().coordinator.snapshots.current, old);
    });
    it("env variants invalidate snapshots while irrelevant files do not", async () => {
      for (const name of [
        ".env",
        ".env.local",
        ".env.dev",
        ".env.prod",
        ".env.test",
        ".env.custom.local",
        ".env.local.php",
      ]) {
        const file = path.join(appRoot, name);
        try {
          await fresh();
          await writeFile(
            file,
            name.endsWith(".php")
              ? "<?php return [];"
              : "REVIEW_PRIVATE_VALUE=sensitive",
          );
          await until(
            () => !c().coordinator.snapshots.current,
            name + " invalidates",
          );
          if (name === ".env") {
            await fresh();
            await writeFile(file, "REVIEW_PRIVATE_VALUE=updated");
            await until(
              () => !c().coordinator.snapshots.current,
              "updating an existing closed .env invalidates",
            );
          }
        } finally {
          await rm(file, { force: true });
          await pause(80);
        }
      }
      await fresh();
      const snapshot = c().coordinator.snapshots.current;
      const irrelevant = path.join(appRoot, "review-notes.txt");
      await writeFile(irrelevant, "unrelated");
      await pause(300);
      assert.equal(c().coordinator.snapshots.current, snapshot);
      await rm(irrelevant);
    });
    it("rapid env changes debounce to one real architecture run without exposing values", async () => {
      const file = path.join(appRoot, ".env.debounce.local");
      try {
        await config().update(
          "automatic",
          true,
          vscode.ConfigurationTarget.Workspace,
        );
        await pause(300);
        await until(
          () => !!c().coordinator.snapshots.current,
          "automatic baseline",
        );
        const before = c().coordinator.snapshots.current;
        const count = (await calls("json")).length;
        for (let i = 0; i < 10; i++)
          await writeFile(file, "REVIEW_PRIVATE_VALUE=" + i);
        await until(
          () =>
            !!c().coordinator.snapshots.current &&
            c().coordinator.snapshots.current !== before,
          "env check",
        );
        await pause(400);
        assert.equal((await calls("json")).length - count, 1);
        assert.ok(
          !JSON.stringify(c().architectureState()).includes(
            "REVIEW_PRIVATE_VALUE",
          ),
        );
      } finally {
        await config().update(
          "automatic",
          false,
          vscode.ConfigurationTarget.Workspace,
        );
        await rm(file, { force: true });
        await fresh();
      }
    });
    it("native Cancel action refreshes during auxiliary work", async () => {
      await fresh();
      const observed: boolean[] = [];
      const listener = c().architectureView.onDidChange(() =>
        observed.push(c().architectureState().busy),
      );
      await gate("before-graph");
      const count = (await calls("graph")).length;
      const task = c().generateGraph();
      try {
        await until(
          async () => (await calls("graph")).length > count,
          "graph running",
        );
        assert.equal(
          observed.at(-1),
          true,
          "Cancel must be re-rendered as available",
        );
      } finally {
        c().cancel();
        await release("before-graph");
        await task;
        listener.dispose();
      }
      assert.equal(
        observed.at(-1),
        false,
        "Cancel must be re-rendered as unavailable after completion",
      );
    });
    it("cancelling module selection closes the native picker without starting a graph", async () => {
      await fresh();
      const before = (await calls("graph")).length;
      const selection = c().generateGraph(true);
      await pause(150);
      c().cancel();
      try {
        await Promise.race([
          selection,
          pause(1200).then(() => {
            throw new Error("Cancelled graph picker did not settle");
          }),
        ]);
        assert.equal((await calls("graph")).length, before);
        assert.equal(c().graphState, "Cancelled");
      } finally {
        await vscode.commands.executeCommand("workbench.action.closeQuickOpen");
        await selection;
      }
    });
    it("latest graph wins and opening never starts a graph process", async () => {
      await fresh();
      await gate("before-graph");
      const count = (await calls("graph")).length;
      const first = c().generateGraph();
      await until(
        async () => (await calls("graph")).length === count + 1,
        "first graph",
      );
      const second = c().generateGraph();
      await until(
        async () => (await calls("graph")).length === count + 2,
        "second graph",
      );
      const latest = (await calls("graph")).at(-1)!.split(" ")[1];
      await release("before-graph");
      await Promise.all([first, second]);
      const uri = c().graphItems()[0].resourceUri;
      assert.ok(uri);
      assert.match(
        await readFile(uri.fsPath, "utf8"),
        new RegExp("request " + latest),
      );
      const before = (await calls("graph")).length;
      c().openGraph();
      assert.equal((await calls("graph")).length, before);
      await until(
        async () => (await directories()).length === 1,
        "only active graph directory",
      );
    });
    it("cancelled and invalid graph attempts clean their directories and retain the active SVG", async () => {
      const active = c().graphItems()[0].resourceUri!;
      assert.ok(active);
      await gate("after-graph");
      await release("ready-graph");
      const pending = c().generateGraph();
      await until(async () => {
        try {
          await readFile(path.join(state, "ready-graph"));
          return true;
        } catch {
          return false;
        }
      }, "SVG created");
      c().cancel();
      await release("after-graph");
      await pending;
      assert.equal(c().graphItems()[0].resourceUri?.fsPath, active.fsPath);
      await readFile(active.fsPath);
      await until(
        async () => (await directories()).length === 1,
        "cancel cleanup",
      );
      await gate("invalid-graph");
      await assert.rejects(c().generateGraph(), /SVG/);
      assert.equal(c().graphItems()[0].resourceUri?.fsPath, active.fsPath);
      await until(
        async () => (await directories()).length === 1,
        "validation cleanup",
      );
    });
    it("application reload invalidates pending graphs and cleans all managed files", async () => {
      await gate("before-graph");
      const count = (await calls("graph")).length;
      const pending = c().generateGraph();
      await until(
        async () => (await calls("graph")).length > count,
        "pending graph",
      );
      await c().reload();
      await release("before-graph");
      await pending;
      await until(
        async () => (await directories()).length === 0,
        "reload cleanup",
      );
      assert.equal(c().graphItems()[0].resourceUri, undefined);
      await fresh();
    });
    it("Doctor clears previous results while running and after an execution failure", async () => {
      await c().runDoctor();
      assert.ok(c().doctor);
      await gate("before-doctor");
      const count = (await calls("doctor")).length;
      const pending = c().runDoctor();
      await until(
        async () => (await calls("doctor")).length > count,
        "doctor starts",
      );
      assert.equal(c().doctor, undefined);
      assert.ok(
        c()
          .doctorItems()
          .some((x) => x.label === "Loading"),
      );
      await writeFile(path.join(state, "exit-doctor"), "4");
      await release("before-doctor");
      await assert.rejects(pending);
      assert.equal(c().doctor, undefined);
      assert.ok(
        c()
          .doctorItems()
          .some((x) => x.label === "Execution error"),
      );
    });
  });
}
