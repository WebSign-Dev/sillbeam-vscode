import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { prepareComposerFixture } from "./composer-fixture.mjs";

const revision = "d6682ed0d5b867ea923eef14320d2a3bf6bc26fa";
const repository = process.env.SILLBEAM_CORE_REPOSITORY;
if (repository) {
  const commit = execFileSync("git", ["-C", repository, "rev-parse", "--verify", revision + "^{commit}"], {
    encoding: "utf8",
  }).trim();
  if (commit !== revision) throw new Error("Core checkout does not contain the Live reference revision.");
}

await prepareComposerFixture({
  name: "core-v0.4-release",
  fixture: path.resolve("test/fixture-live"),
  version: "0.4.0",
  revision,
  cache: process.env.SILLBEAM_LIVE_VENDOR_CACHE,
  async configure(app) {
    if (repository) {
      const expected = execFileSync("git", ["-C", repository, "show", revision + ":composer.json"]);
      const installed = await fs.readFile(path.join(app, "vendor/websign-dev/sillbeam-core/composer.json"));
      if (!installed.equals(expected)) throw new Error("Installed Core manifest differs from the Live reference revision.");
    }
    await fs.writeFile(path.join(app, "src/Module/A/Consumer.php"),
      "<?php\nnamespace App\\Module\\A;\nfinal class Consumer { public function useTarget(\\App\\Module\\B\\Target $target): void {} }\n");
    await fs.writeFile(path.join(app, "src/Module/B/BModule.php"),
      "<?php\nnamespace App\\Module\\B;\n#[\\Sillbeam\\Core\\Module\\Attribute\\SillbeamModule(dependencies: [\\App\\Module\\A\\AModule::class])]\nfinal class BModule {}\n");
    await fs.writeFile(path.join(app, "config/packages/sillbeam.yaml"),
      "sillbeam:\n    modules:\n        absent: { enabled: true }\n");
  },
});
