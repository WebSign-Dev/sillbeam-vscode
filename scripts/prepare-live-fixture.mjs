import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";

const revision = "522511fc4e68a6f163cca72a53c47f35cf3a493c";
const repository = path.resolve(process.env.SILLBEAM_CORE_REPOSITORY ?? "../sillbeam-core");
const fixtures = path.resolve(".test-workspace");
const app = path.join(fixtures, "core-v0.4-release");
const source = path.join(app, ".core-source");
await fs.mkdir(fixtures, { recursive: true });
const scratch = await fs.mkdtemp(path.join(fixtures, "core-source-"));
try {
  await fs.rm(app, { recursive: true, force: true });
  await fs.cp("test/fixture", app, { recursive: true });
  for (const file of ["composer.json", "composer.lock"])
    await fs.copyFile(path.join("test/fixture-live", file), path.join(app, file));

  const archive = path.join(scratch, "core.tar");
  await fs.mkdir(source);
  execFileSync("git", ["-C", repository, "archive", `--output=${archive}`, revision]);
  execFileSync("tar", ["-xf", archive, "-C", source]);
  execFileSync("composer", ["install", "--no-interaction", "--no-dev", "--no-scripts", "--no-plugins", "--prefer-dist"], {
    cwd: app,
    stdio: "inherit",
    // Composer on Windows is invoked via its command launcher.
    shell: process.platform === "win32",
  });
  await fs.writeFile(path.join(app, "src/Module/A/Consumer.php"),
    "<?php\nnamespace App\\Module\\A;\nfinal class Consumer { public function useTarget(\\App\\Module\\B\\Target $target): void {} }\n");
  await fs.writeFile(path.join(app, "src/Module/B/BModule.php"),
    "<?php\nnamespace App\\Module\\B;\n#[\\Sillbeam\\Core\\Module\\Attribute\\SillbeamModule(dependencies: [\\App\\Module\\A\\AModule::class])]\nfinal class BModule {}\n");
  await fs.writeFile(path.join(app, "config/packages/sillbeam.yaml"),
    "sillbeam:\n    modules:\n        absent: { enabled: true }\n");
  await fs.writeFile(path.join(app, ".core-revision"), revision + "\n");
  console.log(`Core Live fixture prepared from ${revision} at ${app}`);
} finally {
  await fs.rm(source, { recursive: true, force: true });
  await fs.rm(scratch, { recursive: true, force: true });
}
