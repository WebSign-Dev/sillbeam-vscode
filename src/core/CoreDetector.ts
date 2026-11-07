import { readFile, realpath, stat, readdir } from "node:fs/promises";
import path from "node:path";
export interface Application {
  root: string;
  version: string;
  vendor?: string;
}
export interface Detection {
  application?: Application;
  reason?: string;
}
export function inside(root: string, file: string): boolean {
  const rel = path.relative(root, file);
  return (
    rel === "" ||
    (!rel.startsWith(`..${path.sep}`) && rel !== ".." && !path.isAbsolute(rel))
  );
}
export function supportsCore(version: string): boolean {
  // Composer can prefix the literal Git branch name with its own dev- marker.
  if (version === "dev-v0.4.x" || version === "dev-dev-v0.4.x") return true;
  const m =
    /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\w.-]+))?(?:\+[\w.-]+)?$/.exec(
      version,
    );
  return !!m && !m[4] && (Number(m[1]) > 0 || Number(m[2]) >= 3);
}
async function json(file: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(file, "utf8"));
}
export async function detectCore(candidate: string): Promise<Detection> {
  try {
    const root = await realpath(candidate);
    const composer = await json(path.join(root, "composer.json"));
    const config = composer.config as Record<string, unknown> | undefined;
    const vendor = await realpath(
      path.resolve(
        root,
        typeof config?.["vendor-dir"] === "string"
          ? config["vendor-dir"]
          : "vendor",
      ),
    );
    const metadata = path.join(vendor, "composer/installed.json");
    const data: unknown = JSON.parse(await readFile(metadata, "utf8"));
    const packages = Array.isArray(data)
      ? data
      : (data as { packages?: unknown })?.packages;
    if (!Array.isArray(packages))
      return { reason: "Invalid Composer installation metadata" };
    const pkg = packages.find(
      (p: Record<string, unknown>) => p.name === "websign-dev/sillbeam-core",
    ) as Record<string, unknown> | undefined;
    if (!pkg) return { reason: "Core not installed" };
    const version = String(pkg.version ?? "");
    if (!supportsCore(version))
      return {
        reason: `Unsupported Core version ${version}; expected stable 0.3.0 or higher or dev-v0.4.x`,
      };
    const install = await realpath(
      path.resolve(
        path.dirname(metadata),
        typeof pkg["install-path"] === "string"
          ? pkg["install-path"]
          : "../websign-dev/sillbeam-core",
      ),
    );
    if (
      (await json(path.join(install, "composer.json"))).name !==
      "websign-dev/sillbeam-core"
    )
      return { reason: "Core package identity mismatch" };
    const consolePath = await realpath(path.join(root, "bin/console"));
    if (!inside(root, consolePath) || !(await stat(consolePath)).isFile())
      return { reason: "Console entry point missing or outside application" };
    return { application: { root, version, vendor } };
  } catch {
    return {
      reason:
        "Core installation or bin/console unavailable; check Composer and application root",
    };
  }
}
const excluded = new Set([
  ".git",
  "node_modules",
  "vendor",
  "var",
  "dist",
  "build",
  ".idea",
  ".vscode",
  ".test-workspace",
]);
export async function discoverApplications(
  roots: readonly string[],
  signal?: AbortSignal,
): Promise<{ applications: Application[]; issues: string[] }> {
  const applications: Application[] = [];
  const issues: string[] = [];
  const seen = new Set<string>();
  let visited = 0;
  const queue = roots.map((root) => ({ root, depth: 0 }));
  while (queue.length && visited < 5000 && !signal?.aborted) {
    const next = queue.shift()!;
    let root: string;
    try {
      root = await realpath(next.root);
      if (seen.has(root)) continue;
      seen.add(root);
      visited++;
    } catch {
      continue;
    }
    let entries;
    try {
      entries = await readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }
    let customVendor: string | undefined;
    if (entries.some((e) => e.name === "composer.json" && e.isFile())) {
      const result = await detectCore(root);
      if (result.application) applications.push(result.application);
      else issues.push(`${root}: ${result.reason}`);
      try {
        const c = await json(path.join(root, "composer.json"));
        const config = c.config as Record<string, unknown> | undefined;
        if (typeof config?.["vendor-dir"] === "string")
          customVendor = path.resolve(root, config["vendor-dir"]);
      } catch {
        /* reported by detection */
      }
    }
    if (next.depth < 8)
      for (const e of entries)
        if (
          e.isDirectory() &&
          !e.isSymbolicLink() &&
          !excluded.has(e.name) &&
          path.join(root, e.name) !== customVendor
        )
          queue.push({ root: path.join(root, e.name), depth: next.depth + 1 });
  }
  if (queue.length)
    issues.push(
      "Discovery limited to depth 8 and 5000 directories; configure an application root for deeper workspaces.",
    );
  return { applications, issues };
}
