import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { Application, inside } from "../core/CoreDetector";
/** Saved source/configuration evidence; never follows directory symlinks. */
export async function fingerprint(
  app: Application,
  signal?: AbortSignal,
): Promise<string> {
  const hash = createHash("sha256");
  const queue = [app.root];
  let directories = 0,
    files = 0;
  while (queue.length) {
    if (signal?.aborted) throw new Error("Process cancelled");
    const dir = queue.shift()!;
    if (++directories > 10000)
      throw new Error("Source snapshot directory limit exceeded");
    const entries = (await readdir(dir, { withFileTypes: true })).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const file = path.join(dir, entry.name);
      if (app.vendor && inside(app.vendor, file)) continue;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (
          ![".git", "node_modules", "vendor", "var", "dist", "build"].includes(
            entry.name,
          )
        )
          queue.push(file);
      } else if (
        entry.isFile() &&
        (/\.(?:php|ya?ml|xml|json|lock)$/i.test(entry.name) ||
          entry.name === "console")
      ) {
        if (++files > 100000)
          throw new Error("Source snapshot file limit exceeded");
        hash.update(path.relative(app.root, file));
        for await (const chunk of createReadStream(file, { signal }))
          hash.update(chunk);
      }
    }
  }
  return hash.digest("hex");
}
