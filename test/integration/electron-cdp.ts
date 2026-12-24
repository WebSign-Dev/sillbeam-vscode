import { readFile } from "node:fs/promises";
import path from "node:path";

export function parseDevToolsActivePort(contents: string): string {
  const [port, browserPath, ...remainingLines] = contents.replace(/\r?\n$/, "").split(/\r?\n/);
  if (
    remainingLines.length || !/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535 ||
    !/^\/devtools\/browser\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(browserPath)
  ) {
    throw new Error("Invalid DevToolsActivePort in the isolated VS Code profile");
  }
  return `ws://127.0.0.1:${port}${browserPath}`;
}

/** Test-only localhost connection to the actual Electron workbench. */
export class ElectronCdp {
  private sequence = 0;
  private readonly pending = new Map<
    number,
    {
      resolve: (v: Record<string, unknown>) => void;
      reject: (e: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();
  readonly contexts: { session: string; id: number }[] = [];
  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        sessionId?: string;
        method?: string;
        params?: { context: { id: number; auxData?: { isDefault?: boolean } } };
        result: Record<string, unknown>;
        error?: { message: string };
      };
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (pending) {
          clearTimeout(pending.timer);
          this.pending.delete(message.id);
          if (message.error) pending.reject(new Error(message.error.message));
          else pending.resolve(message.result);
        }
      }
      if (
        message.method === "Runtime.executionContextCreated" &&
        message.params?.context.auxData?.isDefault &&
        message.sessionId
      )
        this.contexts.push({
          session: message.sessionId,
          id: message.params.context.id,
        });
    });
  }
  static async connect(): Promise<ElectronCdp> {
    const userData = process.env.SILLBEAM_TEST_USER_DATA;
    if (!userData) throw new Error("Missing isolated VS Code profile for Electron CDP");
    const activePort = await readFile(path.join(userData, "DevToolsActivePort"), "utf8");
    const socket = new WebSocket(parseDevToolsActivePort(activePort));
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener(
        "error",
        () => reject(new Error("Electron CDP unavailable")),
        { once: true },
      );
    });
    return new ElectronCdp(socket);
  }
  send(
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
  ): Promise<Record<string, unknown>> {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("CDP timeout: " + method));
      }, 10000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(
        JSON.stringify({
          id,
          method,
          params,
          ...(sessionId ? { sessionId } : {}),
        }),
      );
    });
  }
  async attach(): Promise<string> {
    const { targetInfos } = (await this.send("Target.getTargets")) as {
      targetInfos: { targetId: string; type: string; url: string }[];
    };
    let page = "";
    for (const target of targetInfos.filter((t) =>
      ["page", "iframe"].includes(t.type),
    )) {
      const { sessionId } = (await this.send("Target.attachToTarget", {
        targetId: target.targetId,
        flatten: true,
      })) as { sessionId: string };
      await this.send("Runtime.enable", {}, sessionId);
      if (target.type === "page" && target.url.includes("workbench"))
        page = sessionId;
    }
    if (!page) throw new Error("Actual workbench target missing");
    return page;
  }
  async evaluate<T>(
    expression: string,
    session: string,
    contextId?: number,
  ): Promise<T> {
    const r = await this.send(
      "Runtime.evaluate",
      {
        expression,
        returnByValue: true,
        awaitPromise: true,
        ...(contextId ? { contextId } : {}),
      },
      session,
    );
    if (r.exceptionDetails)
      throw new Error(
        "Renderer evaluation failed: " + JSON.stringify(r.exceptionDetails),
      );
    return (r.result as { value: T }).value;
  }
  async architecture(): Promise<{ session: string; id: number }> {
    for (const context of this.contexts) {
      try {
        if (
          await this.evaluate<boolean>(
            "!!document.getElementById('explanation-text')",
            context.session,
            context.id,
          )
        )
          return context;
      } catch {
        /* Context belonged to a disposed/reloaded iframe. */
      }
    }
    throw new Error("Architecture DOM execution context not found");
  }
  close(): void {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error("CDP closed"));
    }
    this.pending.clear();
    this.socket.close();
  }
}
