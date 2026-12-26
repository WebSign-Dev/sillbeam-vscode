import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDevToolsActivePort } from "../integration/electron-cdp";

const browserPath = "/devtools/browser/1a0ea0ee-118b-411a-8064-08dd1799cdc0";

test("the Electron port file resolves to the local browser endpoint", () => {
  for (const separator of ["\n", "\r\n"]) {
    assert.equal(
      parseDevToolsActivePort(`36147${separator}${browserPath}`),
      `ws://127.0.0.1:36147${browserPath}`,
    );
  }
});

test("the Electron port file rejects invalid ports and foreign endpoints", () => {
  for (const contents of [
    `0\n${browserPath}`,
    `65536\n${browserPath}`,
    `9239@192.0.2.1\n${browserPath}`,
    "9239\n//192.0.2.1/devtools/browser/foreign",
    `9239\n${browserPath}?redirect=foreign`,
    `9239\n${browserPath}\nforeign`,
    "9239",
  ]) {
    assert.throws(() => parseDevToolsActivePort(contents), /Invalid DevToolsActivePort/);
  }
});
