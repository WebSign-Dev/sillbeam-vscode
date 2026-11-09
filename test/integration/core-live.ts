import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import * as vscode from "vscode";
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
    const app = controller.coordinator.application!;
    assert.equal(live()!.analysis.status, "violations");
    assert.equal(live()!.export.status, "complete");
    await setLanguage(other);
    await until(() => locale() === other, "Live snapshot after explicit language change");
    assert.equal(controller.coordinator.application, app);
    await controller.runCheck();
    await until(() => controller.coordinator.phase === "running", "Live check in progress");
    await setLanguage(ui);
    await until(() => locale() === ui, "Replacement Live snapshot after running check");
    assert.equal(controller.coordinator.application, app);
    await setLanguage("auto");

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
    const evidence = path.resolve(__dirname, "../../../artifacts/final-v0.1.0");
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
      const bounds = await cdp.evaluate<{ left: number; right: number; y: number }>(
        "(()=>{const r=document.querySelector('.part.sidebar').getBoundingClientRect();return{left:r.left,right:r.right,y:r.top+100}})()", page,
      );
      const from = bounds.right + 2, to = bounds.left + width + 2, y = bounds.y;
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: from, y }, page);
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: from, y, button: "left", clickCount: 1 }, page);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: to, y, button: "left", buttons: 1 }, page);
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: to, y, button: "left", clickCount: 1 }, page);
      await until(async () => Math.abs((await inspect()).width - width) < 30, "Sidebar resized");
      const observed = await inspect();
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
    try {
      await writeFile(uri.fsPath, "<?php class {");
      await controller.runCheck();
      await until(() => live()?.analysis.status === "unavailable", "Incomplete Live analysis after a syntax error");
      assert.notEqual(live()!.export.status, "complete");
      await until(() => evaluate("document.getElementById('live-diagnoses').textContent.includes(document.getElementById('live-diagnoses').dataset.partial)"), "Partial export notice");
    } finally {
      await writeFile(uri.fsPath, saved);
    }
    console.log(`PASS: real Live v1 in ${ui}, both resolution kinds, cautions, configuration, navigation, partial export and language changes.`);
  } finally {
    cdp?.close();
    controller.dispose();
    await controller.settled();
  }
}
