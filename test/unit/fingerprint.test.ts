import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fingerprint } from "../../src/analysis/Fingerprint";
test("saved source fingerprints detect edits and ignore generated cache and workspace settings", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "sillbeam-files-"));
  await writeFile(path.join(root, "file.php"), "one");
  const a = await fingerprint({ root, version: "0.3.0" });
  await writeFile(path.join(root, "file.php"), "two");
  assert.notEqual(await fingerprint({ root, version: "0.3.0" }), a);
  const b = await fingerprint({ root, version: "0.3.0" });
  await mkdir(path.join(root, "var/cache"), { recursive: true });
  await writeFile(path.join(root, "var/cache/a.php"), "cache");
  await mkdir(path.join(root, ".vscode"));
  await writeFile(path.join(root, ".vscode/settings.json"), '{"sillbeam.language":"de"}');
  assert.equal(await fingerprint({ root, version: "0.3.0" }), b);
});
test("Symfony environment variants share the exact watcher/fingerprint policy and use content evidence", async () => {
  const { isRelevantFile } = await import("../../src/analysis/SourceFiles");
  const { utimes, rm } = await import("node:fs/promises");
  const root = await mkdtemp(path.join(os.tmpdir(), "sillbeam-env-"));
  const app = { root, version: "0.3.0" };
  const empty = await fingerprint(app);
  for (const name of [
    ".env",
    ".env.local",
    ".env.dev",
    ".env.prod",
    ".env.test",
    ".env.staging.local",
    ".env.local.php",
  ]) {
    const file = path.join(root, name);
    assert.equal(isRelevantFile(app, file), true, name);
    await writeFile(file, "PRIVATE_TEST_VALUE=first");
    const before = await fingerprint(app);
    assert.notEqual(before, empty);
    await writeFile(file, "PRIVATE_TEST_VALUE=other");
    await utimes(file, 1, 1);
    assert.notEqual(await fingerprint(app), before);
    await writeFile(file, "PRIVATE_TEST_VALUE=first");
    assert.equal(
      await fingerprint(app),
      before,
      "restored contents match despite different timestamp",
    );
    await rm(file);
  }
  for (const name of [
    "notes.txt",
    "var/.env",
    "vendor/.env",
    "node_modules/.env",
  ])
    assert.equal(isRelevantFile(app, path.join(root, name)), false, name);
  await writeFile(path.join(root, "notes.txt"), "irrelevant");
  assert.equal(await fingerprint(app), empty);
});
test("fingerprints frame filenames and file content unambiguously", async () => {
  const { rm } = await import("node:fs/promises");
  const root = await mkdtemp(path.join(os.tmpdir(), "sillbeam-frame-"));
  const app = { root, version: "0.3.0" };
  await writeFile(path.join(root, "a.php"), "b.php");
  const single = await fingerprint(app);
  await writeFile(path.join(root, "a.php"), "");
  await writeFile(path.join(root, "b.php"), "");
  assert.notEqual(await fingerprint(app), single);
  await rm(root, { recursive: true });
});
