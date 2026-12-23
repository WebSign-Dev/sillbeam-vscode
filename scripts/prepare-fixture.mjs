import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
const workspace = path.resolve(".test-workspace");
const fixture = path.resolve("test/fixture");
const cache = process.env.SILLBEAM_VENDOR_CACHE;
const coreRevision = "5a6694c5a06fb78adc08ab61215922e953a9368d";

async function verifyCore(vendor) {
  const data = JSON.parse(
    await fs.readFile(path.join(vendor, "composer/installed.json"), "utf8"),
  );
  const core = data.packages.find((pkg) => pkg.name === "websign-dev/sillbeam-core");
  if (core?.version_normalized !== "0.3.0.0" ||
      core.source?.reference !== coreRevision ||
      (core.dist && core.dist.reference !== coreRevision)) {
    throw new Error(`${vendor} must contain exact Core v0.3.0 (${coreRevision}).`);
  }
}

if (cache) await verifyCore(cache);
await fs.mkdir(workspace, { recursive: true });
for (const name of ["backend", "app"]) {
  const root = path.join(workspace, name);
  await fs.rm(root, { recursive: true, force: true });
  await fs.cp(fixture, root, { recursive: true });
  if (cache) {
    await fs.cp(cache, path.join(root, "vendor"), {
      recursive: true,
      dereference: true,
    });
  } else {
    const result = spawnSync(
      "composer",
      ["install", "--no-interaction", "--no-dev", "--no-plugins", "--no-scripts", "--prefer-dist"],
      { cwd: root, stdio: "inherit", shell: process.platform === "win32" },
    );
    if (result.status !== 0) throw result.error ?? new Error("Composer installation failed");
  }
  await verifyCore(path.join(root, "vendor"));
}
console.log(`Real Symfony/Core v0.3.0 (${coreRevision}) applications prepared at ${workspace}`);
