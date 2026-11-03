import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fingerprint } from "../../src/analysis/Fingerprint";
test("saved source fingerprints detect edits and ignore generated cache", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "sillbeam-files-"));
  await writeFile(path.join(root, "file.php"), "one");
  const a = await fingerprint({ root, version: "0.3.0" });
  await writeFile(path.join(root, "file.php"), "two");
  assert.notEqual(await fingerprint({ root, version: "0.3.0" }), a);
  const b = await fingerprint({ root, version: "0.3.0" });
  await mkdir(path.join(root, "var/cache"), { recursive: true });
  await writeFile(path.join(root, "var/cache/a.php"), "cache");
  assert.equal(await fingerprint({ root, version: "0.3.0" }), b);
});
