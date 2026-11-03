import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { inside } from "../core/CoreDetector";
export interface Location {
  file: string;
  line: number;
}
export async function resolveLocation(
  root: string,
  context: Record<string, string | number | null>,
): Promise<Location | undefined> {
  if (
    typeof context.file !== "string" ||
    typeof context.line !== "number" ||
    !Number.isSafeInteger(context.line) ||
    context.line < 1
  )
    return;
  try {
    const canonicalRoot = await realpath(root);
    const file = await realpath(path.resolve(root, context.file));
    if (!inside(canonicalRoot, file) || !(await stat(file)).isFile()) return;
    return { file, line: context.line - 1 };
  } catch {
    return;
  }
}
