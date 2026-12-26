import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

test("raw VSIX archive validation and rejection cases", () => {
  const python = process.platform === "win32" ? "python" : "python3";
  const result = spawnSync(python, ["test/tooling/vsix-archive.test.py"], { encoding: "utf8" });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});
