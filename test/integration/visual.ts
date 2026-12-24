import * as vscode from "vscode";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { ElectronCdp } from "./electron-cdp";
/** Optional visual evidence from the actual Electron workbench, only on localhost in tests. */
export async function captureHover(
  root: string,
  message: string,
): Promise<void> {
  if (process.env.SILLBEAM_VISUAL_QA !== "1") return;
  const config = vscode.workspace.getConfiguration("workbench");
  const original = config.get<string>("colorTheme");
  const cdp = await ElectronCdp.connect();
  try {
    const page = await cdp.attach();
    await mkdir(path.resolve(root, "../artifacts"), { recursive: true });
    for (const [name, theme] of [
      ["dark", "Default Dark Modern"],
      ["light", "Default Light Modern"],
    ]) {
      await config.update(
        "colorTheme",
        theme,
        vscode.ConfigurationTarget.Workspace,
      );
      await vscode.commands.executeCommand("workbench.view.extension.sillbeam");
      await vscode.commands.executeCommand(
        "workbench.action.focusActiveEditorGroup",
      );
      const editor = vscode.window.activeTextEditor!;
      editor.selection = new vscode.Selection(2, 10, 2, 10);
      editor.revealRange(new vscode.Range(2, 0, 2, 20));
      await vscode.commands.executeCommand("editor.action.showHover");
      let text = "";
      for (let attempt = 0; attempt < 30; attempt++) {
        await new Promise((r) => setTimeout(r, 100));
        text = await cdp.evaluate<string>(
          "Array.from(document.querySelectorAll('.monaco-hover')).map(e=>e.innerText).join('\\n')",
          page,
        );
        if (text.includes("Core hint")) break;
      }
      const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
      assert.equal(
        normalize(text).split(normalize(message)).length - 1,
        1,
        "Rendered native/custom hover shows the original message once",
      );
      assert.match(text, /Core hint/);
      const screenshot = await cdp.send("Page.captureScreenshot", {
        format: "png",
      }, page);
      await writeFile(
        path.resolve(root, `../artifacts/hover-${name}.png`),
        Buffer.from(String(screenshot.data), "base64"),
      );
      await writeFile(
        path.resolve(root, `../artifacts/hover-${name}.txt`),
        text,
      );
    }
  } finally {
    cdp.close();
    await config.update(
      "colorTheme",
      original,
      vscode.ConfigurationTarget.Workspace,
    );
  }
}
