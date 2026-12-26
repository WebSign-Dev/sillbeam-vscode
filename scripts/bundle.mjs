import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
const dist = new URL("../dist/", import.meta.url);
const { imports } = JSON.parse(readFileSync(new URL("package.json", dist), "utf8"));
await build({
  entryPoints: ["src/extension.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["vscode"],
  alias: Object.fromEntries(Object.entries(imports).map(([name, target]) =>
    [name, fileURLToPath(new URL(target, dist))])),
  outfile: "dist/extension.js",
  sourcemap: "external",
});
