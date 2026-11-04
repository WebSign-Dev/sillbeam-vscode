import { checkInlineRenderer } from "./architecture-render";
import * as vscode from "vscode";
import assert from "node:assert/strict";
import path from "node:path";
import {
  mkdir,
  writeFile,
  readFile,
  readdir,
  rm,
  chmod,
} from "node:fs/promises";
import type { SillbeamController } from "../../src/extension";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(
  fn: () => boolean | Promise<boolean>,
  label: string,
  timeout = 12000,
) {
  const end = Date.now() + timeout;
  while (!(await fn())) {
    if (Date.now() > end) throw new Error(label);
    await pause(30);
  }
}
function output(c: SillbeamController): string | undefined {
  return Reflect.get(c.architectureState(), "explanationText") as
    string | undefined;
}
async function replace(document: vscode.TextDocument, text: string) {
  const edit = new vscode.WorkspaceEdit();
  edit.replace(
    document.uri,
    new vscode.Range(0, 0, document.lineCount, 0),
    text,
  );
  assert.ok(await vscode.workspace.applyEdit(edit));
  assert.ok(await document.save());
}

/** Focused real Core checks for prompt 2 only. Not the full regression suite. */
export async function run(): Promise<void> {
  const root = vscode.workspace.workspaceFolders![0].uri.fsPath;
  const state = path.join(root, "inline-output-gates");
  const proxy = path.join(root, "inline-output-php");
  await mkdir(state, { recursive: true });
  for (const f of await readdir(state))
    await rm(path.join(state, f), { force: true });
  await writeFile(
    proxy,
    `#!/usr/bin/env python3
import sys,os,pathlib,time,subprocess
state=pathlib.Path(${JSON.stringify(state)})
a=sys.argv[1:]
kind='text' if '--all' in a else 'json' if 'sillbeam:architecture' in a else 'php'
with (state/'calls').open('a') as f:f.write(f'{kind} {os.getpid()}\\n')
r=subprocess.run(['php']+a,capture_output=True)
(state/f'{kind}-{os.getpid()}.out').write_bytes(r.stdout)
(state/('ready-'+kind)).write_text(str(os.getpid()))
while (state/('hold-'+kind)).exists():time.sleep(.01)
sys.stdout.buffer.write(r.stdout);sys.stderr.buffer.write(r.stderr)
sys.exit(4 if kind=='text' and (state/'fail-text').exists() else r.returncode)
`,
  );
  await chmod(proxy, 0o700);
  const extension = vscode.extensions.getExtension<SillbeamController>(
    "WebSign-Dev.sillbeam-for-vs-code",
  )!;
  const c = await extension.activate();
  const config = vscode.workspace.getConfiguration("sillbeam");
  const uri = vscode.Uri.file(
    path.join(root, "backend/src/Module/A/Consumer.php"),
  );
  const document = await vscode.workspace.openTextDocument(uri);
  const original = document.getText();
  const count = async () => {
    try {
      return (await readFile(path.join(state, "calls"), "utf8"))
        .split("\n")
        .filter((x) => x.startsWith("text ")).length;
    } catch {
      return 0;
    }
  };
  const hold = () => writeFile(path.join(state, "hold-text"), "gate");
  const release = () => rm(path.join(state, "hold-text"), { force: true });
  const ready = async () => {
    await until(
      () => output(c) !== undefined,
      "Core text did not load automatically",
    );
    assert.equal(c.originalState, "Loaded");
  };
  const start = async () => {
    const previous = c.coordinator.snapshots.current;
    await c.runCheck();
    await until(
      () =>
        !!c.coordinator.snapshots.current &&
        c.coordinator.snapshots.current !== previous,
      "New JSON snapshot",
    );
    return c.coordinator.snapshots.current!;
  };
  try {
    await config.update(
      "automatic",
      false,
      vscode.ConfigurationTarget.Workspace,
    );
    await config.update(
      "phpExecutable",
      proxy,
      vscode.ConfigurationTarget.Workspace,
    );
    await pause(300);
    await until(() => !!c.coordinator.application, "Active application");
    await vscode.window.showTextDocument(document);
    await replace(
      document,
      "<?php\nnamespace App\\Module\\A;\nfinal class Consumer { public function run(\\App\\Module\\B\\Target $target): void {} }\n",
    );
    await pause(300);
    await hold();
    const editor = vscode.window.activeTextEditor;
    const snapshot = await start();
    assert.equal(snapshot.report.status, "violations");
    await until(
      async () => (await count()) >= 1,
      "Text process starts without a second click",
      4000,
    );
    assert.equal(c.coordinator.snapshots.current, snapshot);
    assert.equal(
      c.architectureState().findings,
      snapshot.report.findings.length,
    );
    assert.equal(c.originalState, "Loading");
    assert.equal(output(c), undefined);
    await release();
    await ready();
    assert.equal(
      vscode.window.activeTextEditor,
      editor,
      "Automatic text must not steal editor focus",
    );
    const pid = (await readFile(path.join(state, "ready-text"), "utf8")).trim();
    assert.equal(
      output(c),
      await readFile(path.join(state, `text-${pid}.out`), "utf8"),
      "Full original Core output remains byte-for-byte text",
    );
    checkInlineRenderer(c.architectureState());
    const cachedCount = await count();
    c.architectureView.refresh();
    await c.showDiagnostics(false);
    await vscode.commands.executeCommand("sillbeam.locations.focus");
    await vscode.commands.executeCommand("sillbeam.architecture.focus");
    c.architectureView.refresh();
    await pause(200);
    assert.equal(
      await count(),
      cachedCount,
      "View changes and cached reads never run Core again",
    );
    assert.ok(
      !vscode.workspace.textDocuments.some(
        (d) =>
          d.uri.scheme === "sillbeam" && d.uri.path === "/Architecture.txt",
      ),
    );
    console.log(
      "PASS: one Run Check publishes JSON then original inline text automatically; cache/view changes preserve focus and avoid extra Core calls.",
    );

    await writeFile(path.join(state, "fail-text"), "fail");
    const failed = await start();
    await until(
      () => c.originalState === "Execution error",
      "Text failure visible",
    );
    assert.equal(c.coordinator.snapshots.current, failed);
    assert.equal(output(c), undefined);
    assert.equal(
      Reflect.get(c.architectureState(), "canRetryExplanation"),
      true,
    );
    await rm(path.join(state, "fail-text"));
    await c.showDiagnostics(false);
    await ready();
    assert.equal(c.coordinator.snapshots.current, failed);
    console.log(
      "PASS: text errors preserve JSON; retry populates the same snapshot.",
    );

    await hold();
    const before = await count();
    const cancelled = await start();
    await until(
      async () => (await count()) > before,
      "Cancellable text starts",
    );
    c.cancel();
    await until(() => c.originalState === "Cancelled", "Text cancellation");
    assert.equal(c.coordinator.snapshots.current, cancelled);
    await release();
    await c.showDiagnostics(false);
    await ready();
    assert.equal(c.coordinator.snapshots.current, cancelled);
    console.log(
      "PASS: cancellation retains JSON and immediate retry succeeds.",
    );

    await hold();
    const oldCount = await count();
    const stale = await start();
    await until(async () => (await count()) > oldCount, "Held stale text");
    await replace(document, document.getText() + "// changed saved evidence\n");
    await until(
      () => !c.coordinator.snapshots.current,
      "Saved edit invalidates old snapshot",
    );
    await release();
    await pause(150);
    assert.equal(output(c), undefined);
    const fresh = await start();
    await ready();
    assert.notEqual(fresh, stale);
    assert.notEqual(fresh.sourceFingerprint, stale.sourceFingerprint);
    console.log(
      "PASS: changed sources discard old text; replacement snapshot loads only matching output.",
    );

    await config.update(
      "automatic",
      true,
      vscode.ConfigurationTarget.Workspace,
    );
    await pause(300);
    await ready();
    await vscode.window.showTextDocument(document);
    const active = vscode.window.activeTextEditor;
    const previous = c.coordinator.snapshots.current;
    await replace(document, document.getText() + "// automatic save\n");
    await until(
      () =>
        !!c.coordinator.snapshots.current &&
        c.coordinator.snapshots.current !== previous,
      "Automatic JSON update",
    );
    await ready();
    assert.equal(vscode.window.activeTextEditor, active);
    console.log(
      "PASS: automatic save checks also refresh inline output without stealing focus.",
    );
  } finally {
    await release();
    await config.update(
      "automatic",
      false,
      vscode.ConfigurationTarget.Workspace,
    );
    await replace(document, original);
    await config.update(
      "phpExecutable",
      "php",
      vscode.ConfigurationTarget.Workspace,
    );
    await config.update(
      "automatic",
      true,
      vscode.ConfigurationTarget.Workspace,
    );
    c.dispose();
    await c.settled();
    await rm(proxy, { force: true });
  }
}
