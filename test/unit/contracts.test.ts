import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, readFile, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  discoverApplications,
  detectCore,
  supportsCore,
} from "../../src/core/CoreDetector";
import {
  parseArchitecture,
  parseDoctor,
} from "../../src/analysis/ReportParser";
import { runProcess } from "../../src/core/CoreCliClient";
import { SnapshotStore } from "../../src/analysis/SnapshotStore";
import { resolveApplicationFile, resolveLocation } from "../../src/diagnostics/LocationResolver";
import { setTimeout as pause } from "node:timers/promises";
const report = {
  schema_version: 1,
  status: "valid",
  valid: true,
  complete: true,
  findings: [],
  modules: [],
  projects: [],
};
test("architecture keeps duplicates/order and handles all three exit statuses", () => {
  for (const exit of [0, 1, 2]) {
    const f = {
      rule: "code.test",
      message: "original",
      context: {},
      severity: "error",
    };
    const data = {
      ...report,
      status: ["valid", "violations", "unavailable"][exit],
      valid: exit === 0,
      complete: exit !== 2,
      findings: exit ? [f, f] : [],
    };
    assert.deepEqual(parseArchitecture(JSON.stringify(data), exit), data);
  }
  assert.throws(() => parseArchitecture("garbage", 0));
  assert.throws(() =>
    parseArchitecture(JSON.stringify({ ...report, schema_version: 2 }), 0),
  );
  assert.throws(() => parseArchitecture(JSON.stringify(report), 2));
  assert.throws(() =>
    parseArchitecture(JSON.stringify({ ...report, complete: false }), 0),
  );
});
test("doctor preserves repeated IDs and never promotes not verified", () => {
  for (const [exit, status] of [
    "verified",
    "action required",
    "not verified",
  ].entries()) {
    const check = {
      id: "console.adapter",
      status,
      description: "Original",
      detail: "detail",
    };
    const data = {
      schema_version: 1,
      status,
      exit_code: exit,
      summary: {
        verified: exit === 0 ? 2 : 0,
        "action required": exit === 1 ? 2 : 0,
        "not verified": exit === 2 ? 2 : 0,
      },
      checks: [check, check],
      errors: [],
    };
    assert.equal(parseDoctor(JSON.stringify(data), exit).checks.length, 2);
  }
});
test("version floor rejects missing, prerelease and old Core", () => {
  for (const v of ["0.2.9", "0.3.0-beta.1", "dev-main", ""])
    assert.equal(supportsCore(v), false);
  for (const v of ["v0.3.0", "0.3.1", "0.4.0", "1.0.0+build"])
    assert.equal(supportsCore(v), true);
});
async function app(root: string, vendor = "vendor", version = "v0.3.0") {
  await mkdir(path.join(root, vendor, "composer"), { recursive: true });
  await mkdir(path.join(root, vendor, "websign-dev/sillbeam-core"), {
    recursive: true,
  });
  await mkdir(path.join(root, "bin"), { recursive: true });
  await writeFile(
    path.join(root, "composer.json"),
    JSON.stringify({ config: { "vendor-dir": vendor } }),
  );
  await writeFile(path.join(root, "bin/console"), "<?php");
  await writeFile(
    path.join(root, vendor, "websign-dev/sillbeam-core/composer.json"),
    JSON.stringify({ name: "websign-dev/sillbeam-core" }),
  );
  await writeFile(
    path.join(root, vendor, "composer/installed.json"),
    JSON.stringify({
      packages: [
        {
          name: "websign-dev/sillbeam-core",
          version,
          "install-path": "../websign-dev/sillbeam-core",
        },
      ],
    }),
  );
}
test("bounded recursive multi-root discovery with custom vendor and ignored dirs", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "sillbeam-discovery-")));
  for (const name of ["root", "backend", "app", "apps/deep/api", "other"])
    await app(path.join(root, name), name === "app" ? "deps" : "vendor");
  await app(path.join(root, "node_modules/ignored"));
  const results = await discoverApplications([root]);
  assert.equal(results.applications.length, 5);
  assert.ok(
    results.applications.some((a) => a.root === path.join(root, "app")),
  );
  assert.equal(
    (
      await discoverApplications([
        path.join(root, "root"),
        path.join(root, "other"),
      ])
    ).applications.length,
    2,
  );
  assert.equal(
    (await detectCore(path.join(root, "absent"))).application,
    undefined,
  );
  await app(path.join(root, "old"), "vendor", "v0.2.0");
  assert.match((await detectCore(path.join(root, "old"))).reason!, /0.3.0/);
  await symlink(root, path.join(root, "cycle"), process.platform === "win32" ? "junction" : "dir");
  assert.equal((await discoverApplications([root])).applications.length, 5);
});
test("discovery visits depth eight and reports omitted children at depth nine", async (t) => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "sillbeam-depth-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const depthEight = path.join(root, "1/2/3/4/5/6/7/8");
  const depthNine = path.join(depthEight, "9");
  await app(depthNine);
  const truncated = await discoverApplications([root]);
  assert.deepEqual(truncated.applications, []);
  assert.match(truncated.limits.join("\n"), /depth 8.*applicationRoot/);
  await app(depthEight);
  assert.deepEqual((await discoverApplications([root])).applications.map(({ root }) => root), [depthEight]);
  assert.equal((await detectCore(depthNine)).application?.root, depthNine);
});
test("detection distinguishes missing dependencies, invalid metadata and missing console", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "sillbeam-installation-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manifest = path.join(root, "composer.json");
  await writeFile(manifest, JSON.stringify({ require: { "websign-dev/sillbeam-core": "0.3.0" } }));
  assert.match((await detectCore(root)).reason!, /composer install/);
  await writeFile(manifest, "{}");
  await writeFile(path.join(root, "composer.lock"), JSON.stringify({
    packages: [{ name: "websign-dev/sillbeam-core", version: "v0.3.0" }],
  }));
  assert.match((await detectCore(root)).reason!, /composer install/);
  await app(root);
  await rm(path.join(root, "bin", "console"));
  assert.match((await detectCore(root)).reason!, /bin\/console is missing/);
  await writeFile(path.join(root, "vendor", "composer", "installed.json"), "{");
  assert.match((await detectCore(root)).reason!, /Composer installation metadata/);
});
test("locations verify canonical paths, reject escapes and preserve 1-based lines", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "sillbeam-location-"));
  await writeFile(path.join(root, "a.php"), "one\ntwo\n");
  assert.equal(
    (await resolveLocation(root, { file: "a.php", line: 2 }))?.line,
    1,
  );
  assert.equal(
    await resolveLocation(root, { file: "a.php", line: 0 }),
    undefined,
  );
  assert.equal(await resolveApplicationFile(root, "missing.php"), undefined);
  assert.equal(await resolveApplicationFile(root, "."), undefined);
  assert.equal(await resolveApplicationFile(root, "a.php"), (await resolveLocation(root, { file: "a.php", line: 1 }))?.file);
  const outside = await mkdtemp(path.join(os.tmpdir(), "sillbeam-outside-"));
  try {
    await writeFile(path.join(outside, "external.php"), "outside");
    await symlink(outside, path.join(root, "escape"), process.platform === "win32" ? "junction" : "dir");
    assert.equal(await resolveApplicationFile(root, "escape/external.php"), undefined);
    assert.equal(await resolveLocation(root, { file: "escape/external.php", line: 1 }), undefined);
  } finally {
    await rm(outside, { recursive: true, force: true });
  }
  assert.equal(
    await resolveLocation(root, { file: "../outside.php", line: 1 }),
    undefined,
  );
});
test("process runner accepts exit 1, bounds output, times out and cancels real processes", async () => {
  const r = await runProcess(
    "php",
    ["-r", 'echo "ok";exit(1);'],
    os.tmpdir(),
    2000,
    new AbortController().signal,
  );
  assert.equal(r.exitCode, 1);
  assert.equal(r.stdout.trim(), "ok");
  await assert.rejects(
    runProcess(
      "php",
      ["-r", "sleep(10);"],
      os.tmpdir(),
      20,
      new AbortController().signal,
    ),
    /timed out/,
  );
  const c = new AbortController();
  const running = runProcess(
    "php",
    ["-r", "sleep(10);"],
    os.tmpdir(),
    2000,
    c.signal,
  );
  c.abort();
  await assert.rejects(running, /cancelled/);
  await assert.rejects(
    runProcess(
      "php",
      ["-r", 'echo str_repeat("x",100000);'],
      os.tmpdir(),
      2000,
      new AbortController().signal,
      1000,
    ),
    /output limit/,
  );
});
test("POSIX cancellation cleans up subprocesses after the group leader closes", {
  skip: process.platform === "win32",
  timeout: 6000,
}, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "sillbeam-cancel-"));
  const signal = new AbortController();
  const subprocess = path.join(root, "worker.cjs");
  const leader = path.join(root, "leader.cjs");
  try {
    await writeFile(subprocess, `
      const fs = require("node:fs");
      process.on("SIGTERM", () => {
        fs.writeFileSync("terminated", "signal received");
        setTimeout(() => fs.writeFileSync("survived", "worker still active"), 600);
      });
      setTimeout(() => {}, 2000);
      fs.writeFileSync("ready", "worker started");
    `);
    await writeFile(leader, `
      require("node:child_process").spawn(process.execPath, [process.argv[2]], { stdio: "ignore" });
      setTimeout(() => {}, 3000);
    `);
    const run = runProcess(process.execPath, [leader, subprocess], root, 3500, signal.signal);
    const rejected = assert.rejects(run, /Process cancelled/);
    const ready = path.join(root, "ready");
    for (let attempts = 0; attempts < 100; attempts++) {
      if (await readFile(ready).catch(() => undefined)) break;
      await pause(20);
    }
    assert.ok(await readFile(ready));
    signal.abort();
    await rejected;
    assert.ok(await readFile(path.join(root, "terminated")));
    await pause(750);
    await assert.rejects(readFile(path.join(root, "survived")), { code: "ENOENT" });
  } finally {
    signal.abort();
    await rm(root, { recursive: true, force: true });
  }
});
test("PHP receives a working directory and arguments with spaces without a shell", async () => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "sillbeam path ")));
  try {
    const argument = "source file.php";
    const result = await runProcess("php", ["-r", "echo json_encode([getcwd(), $argv[1]]);", "--", argument],
      root, 5000, new AbortController().signal);
    const [workingDirectory, value] = JSON.parse(result.stdout);
    assert.equal(path.relative(root, workingDirectory), "");
    assert.equal(value, argument);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("snapshot generation rejects obsolete reports and clears current data", () => {
  const store = new SnapshotStore();
  const old = store.invalidate();
  const current = store.invalidate();
  assert.equal(
    store.publish(
      old,
      { root: "/a", version: "0.3.0" },
      report as ReturnType<typeof parseArchitecture>,
      1,
      "evidence",
    ),
    undefined,
  );
  assert.ok(
    store.publish(
      current,
      { root: "/a", version: "0.3.0" },
      report as ReturnType<typeof parseArchitecture>,
      1,
      "evidence",
    ),
  );
  store.invalidate();
  assert.equal(store.current, undefined);
});
test("process output preserves UTF-8 characters split across real pipe chunks", async () => {
  const r = await runProcess(
    "php",
    ["-r", "echo chr(0xc3);usleep(30000);echo chr(0xa4);"],
    os.tmpdir(),
    2000,
    new AbortController().signal,
  );
  assert.equal(r.stdout, "ä");
});
