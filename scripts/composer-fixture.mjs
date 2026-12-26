import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { composerCommand } from "./composer-command.mjs";

const baseFixture = path.resolve("test/fixture");
const workspace = path.resolve(".test-workspace");
const corePackage = "websign-dev/sillbeam-core";

export async function prepareComposerFixture({ name, fixture = baseFixture, version, revision, cache, configure }) {
  const { packages } = JSON.parse(await fs.readFile(path.join(fixture, "composer.lock"), "utf8"));
  const core = packages.find((pkg) => pkg.name === corePackage);
  if (core?.version !== `v${version}` ||
      core.source?.reference !== revision || core.dist?.reference !== revision) {
    throw new Error(`Fixture must lock Core v${version} at ${revision}.`);
  }

  async function verifyInstallation(vendor) {
    const { packages: installed } = JSON.parse(await fs.readFile(path.join(vendor, "composer/installed.json"), "utf8"));
    const installedByName = new Map(installed.map((pkg) => [pkg.name, pkg]));
    for (const pkg of packages) {
      const actual = installedByName.get(pkg.name);
      if (actual?.version !== pkg.version || actual?.source?.reference !== pkg.source?.reference ||
          actual?.dist?.reference !== pkg.dist?.reference) {
        throw new Error(`${vendor} does not match the fixture lock for ${pkg.name} ${pkg.version}.`);
      }
    }
    if (installed.length !== packages.length)
      throw new Error(`${vendor} contains packages outside the fixture runtime lock.`);
    const manifest = JSON.parse(await fs.readFile(path.join(vendor, corePackage, "composer.json"), "utf8"));
    if (manifest.name !== corePackage) throw new Error(`${vendor} has an unexpected Core package identity.`);
  }

  if (cache) await verifyInstallation(cache);
  await fs.mkdir(workspace, { recursive: true });
  const scratch = await fs.mkdtemp(path.join(workspace, ".prepare-"));
  const application = path.join(workspace, name);
  try {
    await fs.cp(baseFixture, scratch, { recursive: true });
    if (fixture !== baseFixture) {
      for (const file of ["composer.json", "composer.lock"])
        await fs.copyFile(path.join(fixture, file), path.join(scratch, file));
    }
    const vendor = path.join(scratch, "vendor");
    if (cache) {
      await fs.cp(cache, vendor, { recursive: true, dereference: true });
    } else {
      const { executable, args } = composerCommand(["install", "--no-interaction", "--no-dev", "--no-scripts", "--no-plugins", "--prefer-dist"]);
      execFileSync(executable, args, {
        cwd: scratch,
        stdio: "inherit",
        shell: false,
      });
    }
    await verifyInstallation(vendor);
    if (configure) await configure(scratch);
    await fs.writeFile(path.join(scratch, ".core-revision"), revision + "\n");
    await fs.rm(application, { recursive: true, force: true });
    await fs.rename(scratch, application);
    console.log(`Core v${version} (${revision}) prepared at ${application}`);
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}
