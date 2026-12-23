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
const CORE_PACKAGE_NAME = "websign-dev/sillbeam-core";
type Translate = (message: string) => string;
const identity: Translate = (message) => message;

function isMissing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}

async function hasLockedCore(root: string): Promise<boolean> {
  try {
    const lock = await json(path.join(root, "composer.lock"));
    return [lock.packages, lock["packages-dev"]].some((packages) =>
      Array.isArray(packages) && packages.some((pkg) => pkg?.name === CORE_PACKAGE_NAME),
    );
  } catch {
    return false;
  }
}

export async function detectCore(
  candidate: string,
  translate = identity,
): Promise<Detection> {
  let root: string;
  let composer: Record<string, unknown>;
  try {
    root = await realpath(candidate);
    composer = await json(path.join(root, "composer.json"));
    if (!composer || typeof composer !== "object" || Array.isArray(composer))
      throw new Error("Invalid Composer manifest");
  } catch (error) {
    return { reason: isMissing(error)
      ? translate("Application directory or composer.json missing.")
      : translate("Cannot read a valid composer.json in the application directory.") };
  }
  const missingInstallation = async (): Promise<Detection> => {
    const isDeclared = [composer.require, composer["require-dev"]].some((packages) =>
      packages && typeof packages === "object" && Object.hasOwn(packages, CORE_PACKAGE_NAME),
    );
    const isExpected = isDeclared || await hasLockedCore(root);
    return { reason: isExpected
      ? translate("Sillbeam Core is listed in composer.json or composer.lock. Run composer install in the application directory.")
      : translate("Sillbeam Core is not installed.") };
  };
  let vendor: string;
  let metadata: string;
  let packages: unknown;
  try {
    const config = composer.config as Record<string, unknown> | undefined;
    vendor = await realpath(
      path.resolve(
        root,
        typeof config?.["vendor-dir"] === "string"
          ? config["vendor-dir"]
          : "vendor",
      ),
    );
    metadata = path.join(vendor, "composer/installed.json");
    const data: unknown = JSON.parse(await readFile(metadata, "utf8"));
    packages = Array.isArray(data)
      ? data
      : (data as { packages?: unknown })?.packages;
  } catch (error) {
    if (isMissing(error)) return missingInstallation();
    return { reason: translate("Cannot read valid Composer installation metadata.") };
  }
  if (!Array.isArray(packages))
    return { reason: translate("Cannot read valid Composer installation metadata.") };
  const pkg = packages.find(
    (p) => p?.name === CORE_PACKAGE_NAME,
  ) as Record<string, unknown> | undefined;
  if (!pkg) return missingInstallation();
  const version = String(pkg.version ?? "");
  if (!supportsCore(version))
    return {
      reason: `${translate("Unsupported Core version. Expected stable 0.3.0 or higher or dev-v0.4.x.")} (${version})`,
    };
  try {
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
      CORE_PACKAGE_NAME
    )
      return { reason: translate("Core package identity mismatch.") };
  } catch (error) {
    if (isMissing(error)) return missingInstallation();
    return { reason: translate("Cannot verify the installed Core package.") };
  }
  try {
    const consolePath = await realpath(path.join(root, "bin/console"));
    if (!inside(root, consolePath) || !(await stat(consolePath)).isFile())
      return { reason: translate("bin/console must be a file inside the application.") };
    return { application: { root, version, vendor } };
  } catch (error) {
    return { reason: isMissing(error)
      ? translate("bin/console is missing from the application.")
      : translate("Cannot verify the application's bin/console.") };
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
const MAX_DISCOVERY_DEPTH = 8;
const MAX_DISCOVERY_DIRECTORIES = 5000;
export async function discoverApplications(
  roots: readonly string[],
  signal?: AbortSignal,
  translate = identity,
): Promise<{ applications: Application[]; issues: string[]; limits: string[] }> {
  const applications: Application[] = [];
  const issues: string[] = [];
  const limits: string[] = [];
  const seen = new Set<string>();
  let visited = 0;
  let reachedDepthLimit = false;
  const queue = roots.map((root) => ({ root, depth: 0 }));
  while (queue.length && visited < MAX_DISCOVERY_DIRECTORIES && !signal?.aborted) {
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
      const result = await detectCore(root, translate);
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
    for (const entry of entries) {
      const child = path.join(root, entry.name);
      if (!entry.isDirectory() || entry.isSymbolicLink() ||
          excluded.has(entry.name) || child === customVendor) continue;
      if (next.depth === MAX_DISCOVERY_DEPTH) reachedDepthLimit = true;
      else queue.push({ root: child, depth: next.depth + 1 });
    }
  }
  if (reachedDepthLimit)
    limits.push(translate("Discovery stopped at depth 8. Set sillbeam.applicationRoot to use a deeper application."));
  if (queue.length && visited === MAX_DISCOVERY_DIRECTORIES)
    limits.push(translate("Discovery stopped at 5000 directories. Set sillbeam.applicationRoot to select an application directly."));
  return { applications, issues, limits };
}
