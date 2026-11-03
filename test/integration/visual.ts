import * as vscode from "vscode";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
/** Optional visual evidence from the actual Electron workbench, only on localhost in tests. */
export async function captureHover(
  root: string,
  message: string,
): Promise<void> {
  if (process.env.SILLBEAM_VISUAL_QA !== "1") return;
  const targets = (await (
    await fetch("http://127.0.0.1:9239/json")
  ).json()) as { type: string; url: string; webSocketDebuggerUrl: string }[];
  const target = targets.find(
    (t) => t.type === "page" && t.url.includes("workbench"),
  );
  assert.ok(target, "Actual workbench CDP page");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve(), { once: true });
    socket.addEventListener(
      "error",
      () => reject(new Error("CDP connection failed")),
      { once: true },
    );
  });
  let id = 0;
  const pending = new Map<
    number,
    {
      resolve: (value: Record<string, unknown>) => void;
      reject: (e: Error) => void;
    }
  >();
  socket.addEventListener("message", (event) => {
    const data = JSON.parse(String(event.data)) as {
      id?: number;
      result: Record<string, unknown>;
      error?: { message: string };
    };
    if (data.id) {
      const p = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) p?.reject(new Error(data.error.message));
      else p?.resolve(data.result);
    }
  });
  const send = (method: string, params: Record<string, unknown> = {}) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const n = ++id;
      pending.set(n, { resolve, reject });
      socket.send(JSON.stringify({ id: n, method, params }));
    });
  const config = vscode.workspace.getConfiguration("workbench");
  const original = config.get<string>("colorTheme");
  try {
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
        const result = await send("Runtime.evaluate", {
          expression:
            "Array.from(document.querySelectorAll('.monaco-hover')).map(e=>e.innerText).join('\\n')",
          returnByValue: true,
        });
        text = String((result.result as { value?: string })?.value ?? "");
        if (text.includes("Core hint")) break;
      }
      const normalize = (s: string) => s.replace(/\s+/g, " ").trim();
      assert.equal(
        normalize(text).split(normalize(message)).length - 1,
        1,
        "Rendered native/custom hover shows the original message once",
      );
      assert.match(text, /Core hint/);
      const screenshot = await send("Page.captureScreenshot", {
        format: "png",
      });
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
    await config.update(
      "colorTheme",
      original,
      vscode.ConfigurationTarget.Workspace,
    );
    socket.close();
  }
}
