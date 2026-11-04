import * as vscode from "vscode";
import assert from "node:assert/strict";
import {
  mkdir,
  writeFile,
  readFile,
  rm,
  chmod,
  mkdtemp,
} from "node:fs/promises";
import path from "node:path";
import { ElectronCdp } from "./electron-cdp";
import type { SillbeamController } from "../../src/extension";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean | Promise<boolean>, label: string) {
  const end = Date.now() + 20000;
  while (!(await fn())) {
    if (Date.now() > end) throw new Error(label);
    await pause(40);
  }
}
interface DomState {
  status: string;
  text: string;
  run: string;
  retryHidden: boolean;
  cancelHidden: boolean;
  width: number;
  scrollWidth: number;
  scrollHeight: number;
  height: number;
  top: number;
  font: string;
  outputFont: string;
  whiteSpace: string;
  runBottom: number;
}
export async function run(): Promise<void> {
  const root = vscode.workspace.workspaceFolders![0].uri.fsPath,
    appRoot = path.join(root, "backend");
  const locale = process.env.SILLBEAM_TEST_LOCALE ?? "en";
  const directory = path.resolve(
    root,
    "../artifacts/architecture-final",
    locale,
  );
  await mkdir(directory, { recursive: true });
  const gates = await mkdtemp(path.join(root, "visual-gates-"));
  const proxy = path.join(gates, "php");
  await writeFile(
    proxy,
    `#!/usr/bin/env python3
import os,sys,time,pathlib,subprocess
base=pathlib.Path(${JSON.stringify(gates)})
a=sys.argv[1:];kind='text' if '--all' in a else 'json' if 'sillbeam:architecture' in a else 'php'
with (base/'calls').open('a') as f:f.write(kind+'\\n')
while (base/('before-'+kind)).exists():time.sleep(.01)
r=subprocess.run(['php']+a,capture_output=True)
(base/('ready-'+kind)).write_text('ready')
while (base/('after-'+kind)).exists():time.sleep(.01)
sys.stdout.buffer.write(r.stdout);sys.stderr.buffer.write(r.stderr)
sys.exit(4 if kind=='text' and (base/'fail-text').exists() else r.returncode)
`,
  );
  await chmod(proxy, 0o700);
  const c = await vscode.extensions
    .getExtension<SillbeamController>("WebSign-Dev.sillbeam-for-vs-code")!
    .activate();
  await until(
    () => c.architectureState().explanationPhase === "ready",
    "Initial inline output",
  );
  const configuration = vscode.workspace.getConfiguration("sillbeam");
  const workbench = vscode.workspace.getConfiguration("workbench");
  const oldTheme = workbench.get<string>("colorTheme");
  const document = await vscode.workspace.openTextDocument(
    vscode.Uri.file(path.join(appRoot, "src/Module/A/Consumer.php")),
  );
  const original = document.getText();
  let generated: string | undefined;
  let cdp: ElectronCdp | undefined;
  const metrics: Record<string, unknown>[] = [];
  const replace = async (text: string) => {
    const edit = new vscode.WorkspaceEdit();
    edit.replace(
      document.uri,
      new vscode.Range(0, 0, document.lineCount, 0),
      text,
    );
    assert.ok(await vscode.workspace.applyEdit(edit));
    assert.ok(await document.save());
    await pause(250);
  };
  const gate = (name: string) => writeFile(path.join(gates, name), "gate");
  const release = (name: string) => rm(path.join(gates, name), { force: true });
  const calls = async () => {
    try {
      return (await readFile(path.join(gates, "calls"), "utf8"))
        .trim()
        .split("\n");
    } catch {
      return [];
    }
  };
  try {
    await configuration.update(
      "automatic",
      false,
      vscode.ConfigurationTarget.Workspace,
    );
    await configuration.update(
      "phpExecutable",
      proxy,
      vscode.ConfigurationTarget.Workspace,
    );
    await pause(300);
    await until(() => !!c.coordinator.application, "Active application");
    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand("sillbeam.architecture.focus");
    await pause(300);
    cdp = await ElectronCdp.connect();
    const page = await cdp.attach();
    const context = await cdp.architecture();
    const evaluate = <T>(expression: string) =>
      cdp!.evaluate<T>(expression, context.session, context.id);
    const dom = () =>
      evaluate<DomState>(
        `(()=>{const d=document.documentElement,e=document.scrollingElement,b=document.getElementById('run');return {status:document.getElementById('status').textContent,text:document.getElementById('explanation-text').textContent,run:b.textContent,retryHidden:document.getElementById('retry').hidden,cancelHidden:document.getElementById('cancel').hidden,width:d.clientWidth,scrollWidth:d.scrollWidth,scrollHeight:e.scrollHeight,height:d.clientHeight,top:e.scrollTop,font:getComputedStyle(document.body).fontFamily,outputFont:getComputedStyle(document.getElementById('explanation-text')).fontFamily,whiteSpace:getComputedStyle(document.getElementById('explanation-text')).whiteSpace,runBottom:b.getBoundingClientRect().bottom};})()`,
      );
    const click = async (id: string) => {
      assert.equal(
        await evaluate<boolean>(
          `(()=>{const e=document.getElementById(${JSON.stringify(id)});return !!e&&!e.hidden&&!e.disabled})()`,
        ),
        true,
        "Available " + id,
      );
      await evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
    };
    const ready = async () => {
      await until(
        () => c.architectureState().explanationPhase === "ready",
        "Original Core text ready",
      );
      await until(
        async () =>
          (await dom()).text === c.architectureState().explanationText,
        "Rendered original text",
      );
    };
    const run = async () => {
      const beforeCalls = await calls();
      const before = c.coordinator.snapshots.current;
      await click("run");
      await until(() => {
        if (c.coordinator.phase === "error")
          throw new Error(c.coordinator.error);
        return (
          !!c.coordinator.snapshots.current &&
          c.coordinator.snapshots.current !== before
        );
      }, "JSON after button");
      await ready();
      const afterCalls = await calls();
      assert.equal(
        afterCalls.filter((x) => x === "json").length -
          beforeCalls.filter((x) => x === "json").length,
        1,
        "One JSON process per click",
      );
      assert.equal(
        afterCalls.filter((x) => x === "text").length -
          beforeCalls.filter((x) => x === "text").length,
        1,
        "One text process per click",
      );
    };
    const capture = async (name: string, top = true) => {
      if (top) await evaluate("window.scrollTo(0,0)");
      await pause(100);
      const observed = await dom();
      assert.ok(
        observed.scrollWidth <= observed.width + 1,
        "No horizontal overflow: " + name,
      );
      assert.equal(observed.whiteSpace, "pre-wrap");
      assert.equal(observed.font, observed.outputFont);
      assert.equal(observed.status, c.architectureState().status);
      if (c.architectureState().explanationPhase === "ready")
        assert.equal(observed.text, c.architectureState().explanationText);
      const screenshot = await cdp!.send(
        "Page.captureScreenshot",
        { format: "png" },
        page,
      );
      await writeFile(
        path.join(directory, name + ".png"),
        Buffer.from(String(screenshot.data), "base64"),
      );
      metrics.push({
        name,
        ...observed,
        text: undefined,
        textLength: observed.text.length,
      });
    };
    // Native neighbor panes may be collapsed by the user; this changes test-profile visibility only.
    await cdp.evaluate(
      "Array.from(document.querySelectorAll('.part.sidebar .pane-header')).slice(1).filter(e=>e.getAttribute('aria-expanded')==='true').forEach(e=>e.click())",
      page,
    );
    await pause(300);
    const resize = async (width: number) => {
      const bounds = await cdp!.evaluate<{
        left: number;
        right: number;
        y: number;
      }>(
        "(()=>{const r=document.querySelector('.part.sidebar').getBoundingClientRect();return{left:r.left,right:r.right,y:r.top+100}})()",
        page,
      );
      await cdp!.send(
        "Input.dispatchMouseEvent",
        { type: "mouseMoved", x: bounds.right + 2, y: bounds.y },
        page,
      );
      await cdp!.send(
        "Input.dispatchMouseEvent",
        {
          type: "mousePressed",
          x: bounds.right + 2,
          y: bounds.y,
          button: "left",
          clickCount: 1,
        },
        page,
      );
      await cdp!.send(
        "Input.dispatchMouseEvent",
        {
          type: "mouseMoved",
          x: bounds.left + width + 2,
          y: bounds.y,
          button: "left",
          buttons: 1,
        },
        page,
      );
      await cdp!.send(
        "Input.dispatchMouseEvent",
        {
          type: "mouseReleased",
          x: bounds.left + width + 2,
          y: bounds.y,
          button: "left",
          clickCount: 1,
        },
        page,
      );
      await pause(150);
    };
    await run();
    assert.equal(c.architectureState().tone, "valid");
    for (const [theme, label] of [
      ["Default Dark Modern", "dark"],
      ["Default Light Modern", "light"],
    ]) {
      await workbench.update(
        "colorTheme",
        theme,
        vscode.ConfigurationTarget.Workspace,
      );
      for (const [width, labelWidth] of [
        [360, "normal"],
        [220, "narrow"],
      ] as const) {
        await resize(width);
        await capture(`valid-${label}-${labelWidth}`);
      }
    }
    assert.equal(
      (await dom()).run,
      locale === "de" ? "Architektur prüfen" : "Run Check",
    );
    assert.equal(vscode.env.language, locale);
    await replace(
      "<?php\nnamespace App\\Module\\A;\nfinal class Consumer { public function run(\\App\\Module\\B\\Target $target): void {} }\n",
    );
    await run();
    assert.equal(c.architectureState().tone, "violations");
    for (const [theme, label] of [
      ["Default Dark Modern", "dark"],
      ["Default Light Modern", "light"],
    ]) {
      await workbench.update(
        "colorTheme",
        theme,
        vscode.ConfigurationTarget.Workspace,
      );
      for (const [width, labelWidth] of [
        [360, "normal"],
        [220, "narrow"],
      ] as const) {
        await resize(width);
        await capture(`violations-${label}-${labelWidth}`);
      }
    }
    await workbench.update(
      "colorTheme",
      "Default Dark Modern",
      vscode.ConfigurationTarget.Workspace,
    );
    await resize(360);
    await gate("before-json");
    await click("run");
    await until(() => c.coordinator.phase === "running", "Running JSON");
    await capture("running");
    assert.equal((await dom()).cancelHidden, false);
    await click("cancel");
    await until(() => c.coordinator.phase === "cancelled", "Cancelled JSON");
    await release("before-json");
    await run();
    await gate("after-text");
    await release("ready-text");
    const before = c.coordinator.snapshots.current;
    await click("run");
    await until(
      () =>
        !!c.coordinator.snapshots.current &&
        c.coordinator.snapshots.current !== before,
      "JSON visible before text",
    );
    await until(
      () => c.architectureState().explanationPhase === "loading",
      "Loading Core explanation",
    );
    await capture("text-loading");
    await gate("fail-text");
    await release("after-text");
    await until(
      () => c.architectureState().explanationPhase === "error",
      "Text error",
    );
    assert.ok(c.coordinator.snapshots.current);
    await capture("text-error");
    assert.equal((await dom()).retryHidden, false);
    await release("fail-text");
    const retrySnapshot = c.coordinator.snapshots.current;
    const beforeRetry = await calls();
    await click("retry");
    await ready();
    assert.equal(c.coordinator.snapshots.current, retrySnapshot);
    assert.equal(
      (await calls()).filter((x) => x === "json").length,
      beforeRetry.filter((x) => x === "json").length,
    );
    await capture("retry-success");
    await replace("<?php broken syntax !!!");
    await run();
    assert.equal(c.architectureState().tone, "incomplete");
    await capture("incomplete");
    await replace(original);
    generated = await mkdtemp(path.join(appRoot, "src/Module/VisualCases"));
    const namespace = path.basename(generated);
    for (let i = 0; i < 100; i++) {
      const dir = path.join(generated, `M${i}`);
      await mkdir(dir);
      await writeFile(
        path.join(dir, `M${i}Module.php`),
        `<?php\nnamespace App\\Module\\${namespace}\\M${i};\n#[\\Sillbeam\\Core\\Module\\Attribute\\SillbeamModule]\nfinal class M${i}Module {}\n`,
      );
      await writeFile(
        path.join(dir, "ConsumerWithLongDescriptiveName.php"),
        `<?php\nnamespace App\\Module\\${namespace}\\M${i};\nfinal class ConsumerWithLongDescriptiveName { public function run(\\App\\Module\\B\\Target $target): void {} }\n`,
      );
    }
    await pause(700);
    await run();
    assert.ok(c.architectureState().findings! >= 100);
    assert.ok(c.architectureState().explanationText!.length > 20000);
    await resize(220);
    await capture("many-findings-narrow");
    const cached = await calls();
    await evaluate("window.scrollTo(0,document.scrollingElement.scrollHeight)");
    const scrolled = (await dom()).top;
    assert.ok(scrolled > 0);
    c.architectureView.refresh();
    await pause(200);
    assert.equal(
      (await dom()).top,
      scrolled,
      "Refresh preserves output scrolling",
    );
    assert.deepEqual(
      await calls(),
      cached,
      "Scroll/refresh starts no extra Core",
    );
    await capture("many-findings-bottom", false);
    await rm(generated, { recursive: true });
    generated = undefined;
    await configuration.update(
      "automatic",
      true,
      vscode.ConfigurationTarget.Workspace,
    );
    await pause(300);
    await ready();
    await vscode.window.showTextDocument(document);
    const editor = vscode.window.activeTextEditor;
    const previous = c.coordinator.snapshots.current;
    await replace(original + "\n// auto-update visual test\n");
    await until(
      () =>
        !!c.coordinator.snapshots.current &&
        c.coordinator.snapshots.current !== previous,
      "Automatic save JSON",
    );
    await ready();
    assert.equal(vscode.window.activeTextEditor, editor);
    await capture("automatic-update");
    await writeFile(
      path.join(directory, "metrics.json"),
      JSON.stringify({ language: vscode.env.language, metrics }, null, 2),
    );
    console.log(
      `PASS: ${locale} visual matrix, actual button flow, error/retry, incomplete, 100 findings, wrapping, scrolling and automatic update.`,
    );
  } finally {
    if (generated) await rm(generated, { recursive: true });
    await configuration.update(
      "automatic",
      false,
      vscode.ConfigurationTarget.Workspace,
    );
    await replace(original);
    await configuration.update(
      "phpExecutable",
      "php",
      vscode.ConfigurationTarget.Workspace,
    );
    await workbench.update(
      "colorTheme",
      oldTheme,
      vscode.ConfigurationTarget.Workspace,
    );
    await configuration.update(
      "automatic",
      true,
      vscode.ConfigurationTarget.Workspace,
    );
    cdp?.close();
    c.dispose();
    await c.settled();
    await rm(gates, { recursive: true });
  }
}
