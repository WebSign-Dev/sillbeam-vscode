import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { resolveCliArgsFromVSCodeExecutablePath, type TestOptions } from "@vscode/test-electron";

export function resolveTestHostExecutable(executable: string, platform = process.platform): string {
  if (platform !== "darwin" || existsSync(executable)) return executable;

  // test-electron 2.5.2 can return the former Electron path for current macOS bundles.
  const macos = path.dirname(executable);
  const plist = path.join(macos, "..", "Info.plist");
  const metadata = readFileSync(plist, "utf8");
  const name = /<key>CFBundleExecutable<\/key>\s*<string>([^<]+)<\/string>/.exec(metadata)?.[1].trim();
  if (!name || name === "." || name === ".." || /[\\/:]/.test(name)) {
    throw new Error(`Invalid CFBundleExecutable in ${plist}`);
  }
  const actualExecutable = path.join(macos, name);
  accessSync(actualExecutable, constants.X_OK);
  return actualExecutable;
}

export function vsCodeCliInvocation(
  executable: string,
  args: string[],
  platform?: TestOptions["platform"],
) {
  const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(executable, {
    reuseMachineInstall: true,
    platform,
  });
  const commandArgs = [...cliArgs, ...args];
  const windows = platform?.startsWith("win32-") ?? process.platform === "win32";
  if (!windows) return { command: cli, args: commandArgs, shell: false };

  // The SDK resolves a .cmd launcher on Windows. Quote each field for cmd.exe.
  const quoted = [cli, ...commandArgs].map((arg) => {
    if (/["%!\r\n]/.test(arg)) throw new Error("Unsupported character in Windows VS Code CLI argument");
    return `"${arg}"`;
  });
  return { command: quoted.join(" "), args: [], shell: true };
}
