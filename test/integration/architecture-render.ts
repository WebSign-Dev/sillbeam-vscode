import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import {
  architectureHtml,
  ArchitectureViewState,
} from "../../src/views/ArchitectureViewProvider";

/** Execute only the shipped webview script against a small, inert DOM boundary. */
export function checkInlineRenderer(state: ArchitectureViewState): void {
  const html = architectureHtml();
  assert.match(html, /default-src 'none'/);
  assert.match(html, /white-space:pre-wrap/);
  assert.ok(!html.includes("innerHTML"));
  const script = /<script nonce="[^"]+">([\s\S]*?)<\/script>/.exec(html)![1];
  const nodes = new Map<
    string,
    {
      textContent: string;
      hidden: boolean;
      disabled: boolean;
      dataset: Record<string, string>;
      title: string;
      addEventListener: (type: string, fn: () => void) => void;
    }
  >();
  const writes = new Map<string, number>();
  const clicks = new Map<string, () => void>();
  const messages: unknown[] = [];
  const element = (id: string) => {
    if (!nodes.has(id)) {
      let text = "";
      const node = {
        get textContent() {
          return text;
        },
        set textContent(value: string) {
          text = value;
          writes.set(id, (writes.get(id) ?? 0) + 1);
        },
        hidden: false,
        disabled: false,
        dataset: {},
        title: "",
        addEventListener: (type: string, fn: () => void) => {
          if (type === "click") clicks.set(id, fn);
        },
      };
      Object.defineProperty(node, "innerHTML", {
        set() {
          throw new Error("Unsafe HTML assignment");
        },
      });
      nodes.set(id, node);
    }
    return nodes.get(id)!;
  };
  element("findings-label").dataset = {
    singular: "Finding",
    plural: "Findings",
  };
  element("modules-label").dataset = { singular: "Module", plural: "Modules" };
  const retry = element("retry");
  retry.dataset.command = "sillbeam.showDiagnostics";
  let receive: (event: { data: unknown }) => void = () => {
    throw new Error("Missing state receiver");
  };
  runInNewContext(
    script,
    {
      acquireVsCodeApi: () => ({
        postMessage: (message: unknown) => messages.push(message),
      }),
      document: {
        documentElement: { lang: "en" },
        getElementById: element,
        querySelectorAll: () => [retry],
      },
      window: {
        addEventListener: (type: string, fn: typeof receive) => {
          if (type === "message") receive = fn;
        },
      },
      Intl,
    },
    { timeout: 1000 },
  );
  receive({ data: { type: "state", state } });
  assert.equal(element("explanation-text").textContent, state.explanationText);
  assert.equal(
    element("findings-label").textContent,
    state.findings === 1 ? "Finding" : "Findings",
  );
  assert.equal(element("result-state").hidden, true);
  assert.equal(element("retry").hidden, true);
  receive({ data: { type: "state", state } });
  assert.equal(
    writes.get("explanation-text"),
    1,
    "Unchanged text refresh must preserve the DOM/scroll selection",
  );
  const payload =
    '<script>throw new Error("active")</script>\r\n[unsafe](command:evil)';
  receive({
    data: {
      type: "state",
      state: {
        ...state,
        explanationPhase: "error",
        explanationText: payload,
        explanationError: payload,
        canRetryExplanation: true,
      },
    },
  });
  assert.equal(element("explanation-text").textContent, payload);
  assert.equal(element("explanation-error").textContent, payload);
  assert.equal(retry.hidden, false);
  clicks.get("retry")!();
  assert.deepEqual(JSON.parse(JSON.stringify(messages.at(-1))), {
    type: "command",
    command: "sillbeam.showDiagnostics",
  });
  console.log(
    "PASS: original output renders unchanged as inert text, wraps lines, preserves unchanged DOM and exposes the retry command safely.",
  );
}
