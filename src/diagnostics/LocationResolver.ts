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
  const file = await resolveApplicationFile(root, context.file);
  if (file) return { file, line: context.line - 1 };
}

export async function resolveApplicationFile(root: string, candidate: string): Promise<string | undefined> {
  try {
    const canonicalRoot = await realpath(root);
    const file = await realpath(path.resolve(root, candidate));
    if (!inside(canonicalRoot, file) || !(await stat(file)).isFile()) return;
    return file;
  } catch {
    return;
  }
}
