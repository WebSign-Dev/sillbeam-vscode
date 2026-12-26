import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import * as vscode from "vscode";
import { CoreCliClient } from "../../src/core/CoreCliClient";
import type { SillbeamController } from "../../src/extension";
import { ElectronCdp } from "./electron-cdp";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check: () => unknown | Promise<unknown>, label: string) {
  const deadline = Date.now() + 15000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(label);
    await pause(30);
  }
}

export async function run(): Promise<void> {
  const controller = await vscode.extensions
    .getExtension<SillbeamController>("WebSign-Dev.sillbeam-for-vs-code")!
    .activate();
  const config = vscode.workspace.getConfiguration("sillbeam");
  const setLanguage = (value: string) =>
    config.update("language", value, vscode.ConfigurationTarget.Workspace);
  const setAutomatic = (value: boolean) =>
    config.update("automatic", value, vscode.ConfigurationTarget.Workspace);
  const starts = async (): Promise<string[][]> =>
    (await readFile(process.env.SILLBEAM_TEST_CORE_START_LOG!, "utf8")).trim()
      .split("\n").map((line) => JSON.parse(line));
  const snapshots = controller.coordinator.snapshots;
  const live = () => snapshots.current?.report.coreData;
  const locale = () => live()?.i18n.included_locales[0];
  const ui = vscode.env.language;
  const german = ui === "de";
  const other = german ? "en" : "de";
  let cdp: ElectronCdp | undefined;
  try {
    assert.equal(ui, process.env.SILLBEAM_TEST_LOCALE);
    await until(() => locale() === ui, "Initial Live v1 snapshot using auto");
    let app = controller.coordinator.application!;
    const invalidRequest = await new CoreCliClient("php", 10000).run(
      app, ["sillbeam:api", "--profile=live", "--locale=zz", "--schema-version=1"],
      new AbortController().signal,
    );
    assert.equal(invalidRequest.exitCode, 4);
    assert.equal(invalidRequest.stdout.trim(), "");
    assert.equal(live()!.analysis.status, "violations");
    assert.equal(live()!.export.status, "complete");
    const beforeAutomaticChange = (await starts()).length;
    await setLanguage(other);
    await until(() => locale() === other, "Live snapshot after explicit language change");
    assert.equal(controller.coordinator.application, app);
    assert.deepEqual((await starts()).slice(beforeAutomaticChange).map(([command]) => command),
      ["sillbeam:api:capabilities", "sillbeam:api"]);
    await controller.runCheck();
    await until(() => controller.coordinator.phase === "running", "Live check in progress");
    await setLanguage(ui);
    await until(() => locale() === ui, "Replacement Live snapshot after running check");
    assert.equal(controller.coordinator.application, app);

    await setAutomatic(false);
    await until(() => controller.coordinator.phase === "idle" &&
      controller.coordinator.application?.root === app.root, "Application reloaded in manual mode");
    app = controller.coordinator.application!;
    await vscode.commands.executeCommand("sillbeam.runCheck");
    await until(() => locale() === ui, "Manual Live snapshot before language change");
    const beforeManualChange = (await starts()).length;
    await setLanguage(other);
    await until(() => controller.coordinator.phase === "stale", "Language change marked findings stale");
    assert.equal(Boolean(snapshots.current), false);
    assert.equal(controller.diagnostics.locations.length, 0);
    await pause(500);
    assert.equal((await starts()).length, beforeManualChange);
    await vscode.commands.executeCommand("sillbeam.runCheck");
    await until(() => locale() === other, "Manual Live check picks up the new language");
    assert.deepEqual((await starts()).slice(beforeManualChange).map(([command]) => command),
      ["sillbeam:api:capabilities", "sillbeam:api"]);
    console.log("PASS: language change started 0 Core processes in manual mode and 2 in automatic mode (capabilities and Live).");
    await setLanguage("auto");
    await setAutomatic(true);
    await until(() => locale() === ui, "Automatic Live snapshot after restoring settings");

    await vscode.commands.executeCommand("sillbeam.architecture.focus");
    await pause(500);
    cdp = await ElectronCdp.connect();
    const page = await cdp.attach();
    const frame = await cdp.architecture();
    const evaluate = <T>(expression: string) => cdp!.evaluate<T>(expression, frame.session, frame.id);
    await cdp.evaluate(
      "Array.from(document.querySelectorAll('.part.sidebar .pane-header')).slice(1).filter(e=>e.getAttribute('aria-expanded')==='true').forEach(e=>e.click())",
      page,
    );
    const evidence = path.resolve(__dirname, "../../../artifacts/core-live");
    await mkdir(evidence, { recursive: true });
    await until(() => live() && controller.architectureState().liveDiagnoses?.openableFiles.length, "Verified Live files");
    const data = live()!;
    const resolution = (diagnosis: typeof data.diagnostics.diagnoses[number]) =>
      diagnosis.resolutions.find((item) => item.translations[ui]?.steps.some((step) => step.trim()));
    const expected = data.diagnostics.diagnoses.map((diagnosis) => ({
      title: diagnosis.translations[ui].title,
      heading: resolution(diagnosis)?.kind === "technical"
        ? (german ? "Vorgehen" : "Procedure")
        : (german ? "Möglicher Lösungsweg" : "Possible resolution"),
      steps: resolution(diagnosis)?.translations[ui].steps,
      caution: diagnosis.translations[ui].caution,
      config: resolution(diagnosis)?.configuration ?? [],
    }));
    assert.ok(data.diagnostics.diagnoses.some((diagnosis) => resolution(diagnosis)?.kind === "technical"));
    assert.ok(data.diagnostics.diagnoses.some((diagnosis) => resolution(diagnosis)?.kind === "option"));
    assert.ok(expected.some((diagnosis) => diagnosis.caution));
    assert.ok(expected.some((diagnosis) => diagnosis.config.length));
    const inspect = () => evaluate<{
      width: number; scroll: number; run: string;
      cards: { title: string; heading: string; steps: string[]; caution: string | null; config: string[]; open: boolean }[];
    }>(`({
      width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,
      run:document.getElementById('run').textContent,
      cards:[...document.querySelectorAll('.diagnosis')].map(card=>{
        const steps=card.querySelector('.diagnosis-steps');
        const config=[...card.querySelectorAll(':scope > h4')].find(h=>h.textContent===document.getElementById('live-diagnoses').dataset.configuration);
        return {title:card.querySelector('h3').textContent,heading:steps?.previousElementSibling.textContent,
          steps:[...steps.querySelectorAll('li')].map(step=>step.textContent),
          caution:card.querySelector(':scope > .diagnosis-caution')?.textContent??null,
          config:config?[...config.nextElementSibling.querySelectorAll('li')].map(item=>item.textContent):[],
          open:card.querySelector('details').open};
      })
    })`);
    for (const [width, theme, name] of [
      [285, "Default Dark Modern", "dark-narrow"],
      [400, "Default Light Modern", "light-normal"],
    ] as const) {
      await vscode.workspace.getConfiguration("workbench").update("colorTheme", theme, vscode.ConfigurationTarget.Global);
      await pause(600);
      for (let attempt = 0; attempt < 3 && Math.abs((await inspect()).width - width) >= 30; attempt++) {
        const { from, left, y } = await cdp.evaluate<{ from: number; left: number; y: number }>(
          `(() => {
            const r = document.querySelector('.part.sidebar').getBoundingClientRect();
            const y = r.top + 100;
            const x = [0, 1, -1, 2, -2, 3, -3].map(offset => r.right + offset)
              .find(point => document.elementFromPoint(point, y)?.closest('.monaco-sash.vertical'));
            return { from: x ?? r.right + 2, left: r.left, y };
          })()`, page,
        );
        const to = left + width + 2;
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from, y }, page);
        await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: from, y, button: "left", buttons: 1, clickCount: 1 }, page);
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: to, y, button: "left", buttons: 1 }, page);
        await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to, y, button: "left", clickCount: 1 }, page);
        await pause(600);
      }
      const observed = await inspect();
      assert.ok(Math.abs(observed.width - width) < 30, `Sidebar width for ${theme}: expected ${width}, observed ${observed.width}`);
      assert.equal(observed.run, german ? "Architektur prüfen" : "Run Check");
      assert.ok(observed.scroll <= observed.width);
      assert.deepEqual(observed.cards, expected.map((card) => ({ ...card, open: false })));
      await evaluate("window.scrollTo(0,0)");
      const screenshot = await cdp.send("Page.captureScreenshot", { format: "png" }, page);
      await writeFile(path.join(evidence, `live-${ui}-${name}.png`), Buffer.from(String(screenshot.data), "base64"));
    }
    const index = data.diagnostics.findings.findIndex((finding) => finding.location?.path.endsWith("Consumer.php"));
    assert.ok(index >= 0);
    const finding = data.diagnostics.findings[index];
    const location = finding.location!;
    const groupIndex = data.diagnostics.diagnoses.findIndex((diagnosis) => diagnosis.id === finding.diagnosis_id);
    assert.ok(groupIndex >= 0);
    const uri = vscode.Uri.file(path.join(app.root, location.path));
    await until(() => vscode.languages.getDiagnostics(uri).some((item) => item.source === "Sillbeam"), "Live finding in Problems");
    const card = `document.querySelectorAll('.diagnosis')[${groupIndex}]`;
    const file = await evaluate<string>(`(()=>{const link=${card}.querySelector(':scope > ul button:not([hidden])');link.click();return link.textContent;})()`);
    await until(() => vscode.window.activeTextEditor?.document.uri.fsPath === path.join(app.root, file), "Descriptor opened");
    await evaluate(`${card}.querySelector('details summary').click()`);
    await evaluate(`${card}.querySelector('details button').click()`);
    await until(() => vscode.window.activeTextEditor?.document.uri.fsPath === uri.fsPath &&
      vscode.window.activeTextEditor.selection.start.line === location.line - 1, "Finding opened at verified line");

    // The real fixture emits one step per resolution. Exercise the remaining
    // renderer cases with a copy of its state, leaving the Core response intact.
    const edgeState = structuredClone(controller.architectureState());
    const edge = edgeState.liveDiagnoses!;
    edge.generation = Number.MAX_SAFE_INTEGER;
    edge.groups[0].resolution!.steps.push(edge.groups[1].resolution!.steps[0]);
    edge.groups[1].resolution = undefined;
    await evaluate(`window.dispatchEvent(new MessageEvent('message',{data:${JSON.stringify({
      type: "state", state: edgeState,
    })}}))`);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.diagnosis')].slice(0,2).map(card=>({
      steps:[...card.querySelectorAll('.diagnosis-steps li')].map(step=>step.textContent),
      missing:[...card.querySelectorAll(':scope > p')].some(p=>p.textContent===document.getElementById('live-diagnoses').dataset.noResolution)
    }))`), [
      { steps: edge.groups[0].resolution!.steps, missing: false },
      { steps: [], missing: true },
    ]);
    controller.architectureView.refresh();

    const saved = await readFile(uri.fsPath);
    const settingsFile = path.join(app.root, "config/packages/sillbeam.yaml");
    const savedSettings = await readFile(settingsFile);
    const consolePath = path.join(app.root, "bin/console");
    const savedConsole = await readFile(consolePath, "utf8");
    const external = await mkdtemp(path.join(path.dirname(app.root), "external-modules-"));
    const varDir = path.join(app.root, "var");
    const mode = path.join(varDir, "audit-live-mode");
    const started = path.join(varDir, "audit-live-started");
    const check = () => vscode.commands.executeCommand("sillbeam.runCheck");
    try {
      await writeFile(uri.fsPath, "<?php class {");
      await check();
      await until(() => live()?.analysis.status === "unavailable", "Incomplete Live analysis after a syntax error");
      assert.notEqual(live()!.export.status, "complete");
      await until(() => evaluate("document.getElementById('live-diagnoses').textContent.includes(document.getElementById('live-diagnoses').dataset.partial)"), "Partial export notice");
      await writeFile(uri.fsPath, "<?php namespace App\\Module\\A; final class Consumer {}\n");
      await writeFile(settingsFile, "sillbeam: {}\n");
      await check();
      await until(() => live()?.analysis.status === "valid" && live()?.export.status === "complete", "Valid Live architecture");
      await until(() => evaluate("document.getElementById('live-diagnoses').textContent.includes(document.getElementById('live-diagnoses').dataset.empty)"), "Empty diagnoses");

      await writeFile(settingsFile, "sillbeam: { audit_unknown: true }\n");
      await check();
      await until(() => live()?.errors.some((e) => e.code === "export.analysis_unavailable"), "Unavailable export with structured Core error");
      const message = live()!.errors[0].translations[ui].message;
      await until(() => evaluate(`document.getElementById('live-diagnoses').textContent.includes(${JSON.stringify(message)})`), "Localized structured Core error");

      const moduleA = path.join(external, "A");
      const moduleB = path.join(external, "B");
      await mkdir(moduleA);
      await mkdir(moduleB);
      for (const [letter, folder] of [["A", moduleA], ["B", moduleB]]) {
        await writeFile(path.join(folder, `${letter}Module.php`), `<?php namespace AuditExternal\\Module\\${letter};
#[\\Sillbeam\\Core\\Module\\Attribute\\SillbeamModule]
final class ${letter}Module {}
`);
      }
      await writeFile(path.join(moduleB, "Target.php"), "<?php namespace AuditExternal\\Module\\B; final class Target {}");
      await writeFile(consolePath, savedConsole.replace(
        "require dirname(__DIR__).'/vendor/autoload.php';",
        `$loader = require dirname(__DIR__).'/vendor/autoload.php';
$loader->addPsr4('AuditExternal\\\\Module\\\\', ${JSON.stringify(external.replaceAll("\\", "/"))}, true);`,
      ));
      await writeFile(settingsFile, JSON.stringify({ sillbeam: { discovery: {
        excludes: ["Module/**"],
        modules: [{ path: external, namespace: "AuditExternal\\Module" }],
      } } }));
      // The console change schedules a rediscovery in addition to the source check.
      await pause(1000);
      await check();
      await until(() => live()?.analysis.status === "valid" && live()?.export.status === "partial", "Valid partial Live result outside app");
      const partialExport = german ? "unvollständiger Export" : "incomplete export";
      assert.equal(controller.architectureState().tone, "incomplete");
      assert.ok(controller.architectureState().status.includes(partialExport));
      await until(() => evaluate("document.getElementById('assessment').dataset.tone === 'incomplete'"), "Partial valid result is visibly incomplete");
      console.log("PASS: valid architecture with a partial export has an incomplete assessment in the webview.");
      const savedGeneration = snapshots.current!.generation;
      await writeFile(path.join(moduleA, "Consumer.php"), "<?php namespace AuditExternal\\Module\\A; final class Consumer { public \\AuditExternal\\Module\\B\\Target $target; }");
      await pause(300);
      assert.equal(snapshots.current?.generation, savedGeneration);
      assert.ok(controller.architectureState().liveDiagnoses?.pathsUnavailable);
      await check();
      await until(() => live()?.analysis.status === "violations" && live()?.export.status === "partial", "External edit changes explicitly refreshed verdict");
      assert.ok(controller.architectureState().status.includes(partialExport));
      assert.ok(live()?.diagnostics.findings.every((f) => f.location === null));

      await writeFile(uri.fsPath, saved);
      await writeFile(settingsFile, savedSettings);
      await writeFile(consolePath, savedConsole.replace("<?php", `<?php
$modeFile = dirname(__DIR__).'/var/audit-live-mode';
if (in_array('sillbeam:api', $argv, true) && is_file($modeFile)) {
    $mode = file_get_contents($modeFile);
    if (str_starts_with($mode, 'report:')) {
        readfile(dirname(__DIR__).'/var/audit-live-response.json');
        exit((int) substr($mode, 7));
    }
    if ($mode === 'fail') {
        fwrite(STDERR, 'PRIVATE_TEST_VALUE');
        exit(4);
    }
    file_put_contents(dirname(__DIR__).'/var/audit-live-started', 'ready');
    sleep(30);
}
`));
      await pause(1000);
      await check();
      await until(() => live()?.export.status === "complete", "Restored fixture before process failures");
      await mkdir(varDir, { recursive: true });
      const response = path.join(varDir, "audit-live-response.json");
      const actual = live()!;
      const invalid = { ...actual, analysis: { status: "valid", complete: true, valid: true } };
      await writeFile(response, JSON.stringify(invalid));
      await writeFile(mode, "report:0");
      await check();
      await until(() => controller.coordinator.phase === "error", "Contradictory Core success rejected in the host");
      assert.match(controller.architectureState().detail ?? "", /verdict/);
      assert.equal(live(), undefined);
      await until(() => evaluate("document.getElementById('assessment').dataset.tone === 'error'"), "Rejected report is visibly an execution error");

      const partial = structuredClone(actual);
      partial.export.status = "partial";
      partial.completeness.diagnostics = "partial";
      partial.diagnostics.diagnoses = [];
      partial.summary.diagnosis_count = 0;
      for (const finding of partial.diagnostics.findings) finding.diagnosis_id = null;
      await writeFile(response, JSON.stringify(partial));
      await writeFile(mode, "report:3");
      await check();
      await until(() => !!live()?.diagnostics.findings.length, "Partial report with ungrouped findings accepted in the host");
      const ungrouped = controller.architectureState().liveDiagnoses?.ungroupedFindings;
      assert.equal(ungrouped?.length, partial.summary.finding_count);
      assert.equal(controller.architectureState().tone, "incomplete");
      await until(() => evaluate(`document.querySelector('#ungrouped-findings')?.textContent.includes(${JSON.stringify(ungrouped![0].message)})`), "Ungrouped finding is visibly reported");
      console.log("PASS: contradictory success is rejected and ungrouped partial findings remain visible in the webview.");
      await rm(response);
      await writeFile(mode, "fail");
      await check();
      await until(() => controller.coordinator.phase === "error", "Live CLI failure");
      assert.match(controller.architectureState().detail ?? "", /exit 4/);
      assert.ok(!controller.architectureState().detail?.includes("PRIVATE_TEST_VALUE"));
      assert.equal(live(), undefined);
      await writeFile(mode, "hold");
      await check();
      await until(async () => await readFile(started).catch(() => undefined), "Real PHP Live process started");
      await vscode.commands.executeCommand("sillbeam.cancel");
      assert.equal(controller.coordinator.phase, "cancelled");
      await rm(mode);
      await check();
      await until(() => live()?.analysis.status === "violations", "New Core check after cancellation");

      await vscode.commands.executeCommand("sillbeam.architecture.focus");
      await cdp.send("Page.bringToFront", {}, page);
      const beforeKeyboardCheck = snapshots.current!.generation;
      assert.ok(await evaluate("document.getElementById('run').focus(); document.activeElement.id === 'run'"));
      const space = { key: " ", code: "Space", windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 };
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...space, text: " " }, frame.session);
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...space }, frame.session);
      await until(() => (snapshots.current?.generation ?? 0) > beforeKeyboardCheck, "keyboard Run Check refreshed Live");
    } finally {
      await rm(mode, { force: true });
      await rm(started, { force: true });
      await rm(path.join(varDir, "audit-live-response.json"), { force: true });
      await writeFile(uri.fsPath, saved);
      await writeFile(settingsFile, savedSettings);
      await writeFile(consolePath, savedConsole);
      await rm(external, { recursive: true, force: true });
    }
    console.log(`PASS: real Live v1 in ${ui}, keyboard, resolutions, cautions, navigation, validity, incomplete and external exports, CLI failure and cancellation.`);
  } finally {
    cdp?.close();
    controller.dispose();
    await controller.settled();
  }
}
