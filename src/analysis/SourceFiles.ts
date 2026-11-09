import path from "node:path";
import { Application, inside } from "../core/CoreDetector";
export const excludedSourceDirectories = new Set([
  ".git",
  "node_modules",
  "vendor",
  "var",
  "dist",
  "build",
]);
/** Shared disk evidence/watch policy. Only paths are examined here, never env values. */
export function isRelevantFile(app: Application, file: string): boolean {
  if (!inside(app.root, file) || (app.vendor && inside(app.vendor, file)))
    return false;
  const relative = path.relative(app.root, file);
  // VS Code reports setting changes separately from application source edits.
  if (relative === path.join(".vscode", "settings.json")) return false;
  if (relative.split(path.sep).some((p) => excludedSourceDirectories.has(p)))
    return false;
  const name = path.basename(file);
  return (
    /\.(?:php|ya?ml|xml|json|lock)$/i.test(name) ||
    name === "console" ||
    (path.dirname(file) === app.root && /^\.env(?:\.[\w.-]+)?$/.test(name))
  );
}
