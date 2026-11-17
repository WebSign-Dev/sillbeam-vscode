import { spawn } from "node:child_process";
import { Application } from "./CoreDetector";
export interface ProcessResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
}
export function runProcess(
  executable: string,
  args: readonly string[],
  cwd: string,
  timeoutMs: number,
  signal: AbortSignal,
  maxBytes = 16 * 1024 * 1024,
): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("Process cancelled"));
      return;
    }
    const start = Date.now();
    let stdout = "";
    let stderr = "";
    let bytes = 0;
    let failure: Error | undefined;
    let killTimer: NodeJS.Timeout | undefined;
    let closed = false;
    const child = spawn(executable, [...args], {
      cwd,
      shell: false,
      windowsHide: true,
      detached: process.platform !== "win32",
      env: { ...process.env, NO_COLOR: "1" },
    });
    function kill(force = false) {
      try {
        if (process.platform !== "win32" && child.pid)
          process.kill(-child.pid, force ? "SIGKILL" : "SIGTERM");
        else child.kill(force ? "SIGKILL" : "SIGTERM");
      } catch {
        /* already closed */
      }
    }
    function stop(message: string) {
      if (failure) return;
      failure = new Error(message);
      kill();
      if (process.platform !== "win32" && child.pid) {
        killTimer = setTimeout(() => {
          killTimer = undefined;
          kill(true);
          if (closed) reject(failure);
        }, 300);
      }
    }
    const cancel = () => stop("Process cancelled");
    signal.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(() => stop("Process timed out"), timeoutMs);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (b: string) => {
      bytes += Buffer.byteLength(b);
      if (bytes > maxBytes) stop("Process output limit exceeded");
      else stdout += b;
    });
    child.stderr.on("data", (b: string) => {
      bytes += Buffer.byteLength(b);
      if (bytes > maxBytes) stop("Process output limit exceeded");
      else stderr += b;
    });
    child.on("error", (e) => {
      failure = e;
    });
    child.on("close", (code) => {
      closed = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      if (killTimer && child.pid) {
        // A descendant may outlive the group leader and its output streams.
        try {
          process.kill(-child.pid, 0);
          return;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ESRCH") return;
          clearTimeout(killTimer);
        }
      }
      if (failure) reject(failure);
      else if (code === null)
        reject(new Error("Process terminated without exit code"));
      else
        resolve({
          stdout,
          stderr,
          exitCode: code,
          durationMs: Date.now() - start,
        });
    });
  });
}
export class CoreCliClient {
  constructor(
    readonly php: string,
    readonly timeoutMs: number,
  ) {}
  run(
    app: Application,
    args: readonly string[],
    signal: AbortSignal,
  ): Promise<ProcessResult> {
    return runProcess(
      this.php,
      ["bin/console", ...args, "--no-ansi", "--no-interaction"],
      app.root,
      this.timeoutMs,
      signal,
    );
  }
  async verifyPhp(app: Application, signal: AbortSignal): Promise<void> {
    const r = await runProcess(
      this.php,
      ["-r", "echo PHP_VERSION_ID;"],
      app.root,
      5000,
      signal,
    );
    if (r.exitCode !== 0 || !/^\d+$/.test(r.stdout) || Number(r.stdout) < 80400)
      throw new Error(
        "Sillbeam Core requires local PHP 8.4 or later. Configure sillbeam.phpExecutable.",
      );
  }
}
