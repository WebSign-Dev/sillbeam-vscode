import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { resolveTestHostExecutable, vsCodeCliInvocation } from "../integration/vscode-launch";

test("the macOS fallback resolves the executable named by the VS Code bundle", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "sillbeam-vscode-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const contents = path.join(root, "Visual Studio Code.app", "Contents");
  const macos = path.join(contents, "MacOS");
  mkdirSync(macos, { recursive: true });
  const plist = path.join(contents, "Info.plist");
  const executable = path.join(macos, "Code");
  writeFileSync(executable, "");
  chmodSync(executable, 0o700);
  writeFileSync(plist, "<plist><dict><key>CFBundleExecutable</key><string>Code</string></dict></plist>");
  const legacy = path.join(macos, "Electron");
  assert.equal(resolveTestHostExecutable(legacy, "darwin"), executable);
  assert.equal(resolveTestHostExecutable(legacy, "linux"), legacy);
  writeFileSync(plist, "<plist><dict><key>CFBundleExecutable</key><string>../Code</string></dict></plist>");
  assert.throws(() => resolveTestHostExecutable(legacy, "darwin"), /CFBundleExecutable/);
});

test("the Windows VSIX command uses the SDK batch launcher and preserves paths with spaces", () => {
  const install = path.resolve("VS Code Fixture");
  const executable = path.join(install, "Code.exe");
  const profile = path.join(install, "Test Profile");
  const vsix = path.join(install, "extension.vsix");
  const args = ["--user-data-dir", profile, "--install-extension", vsix];
  const cli = path.join(install, "bin", "code.cmd");
  assert.deepEqual(vsCodeCliInvocation(executable, args, "win32-x64-archive"), {
    command: `"${cli}" "--user-data-dir" "${profile}" "--install-extension" "${vsix}"`,
    args: [],
    shell: true,
  });
  assert.throws(() => vsCodeCliInvocation(executable, ["%PATH%"], "win32-x64-archive"));
});

test("the Linux VSIX command uses a direct spawn and keeps the CLI arguments intact", () => {
  const install = path.resolve("VS Code Fixture");
  const args = ["--extensions-dir", path.join(install, "Test Extensions"), "--list-extensions"];
  assert.deepEqual(vsCodeCliInvocation(path.join(install, "code"), args, "linux-x64"), {
    command: path.join(install, "bin", "code"),
    args,
    shell: false,
  });
});
