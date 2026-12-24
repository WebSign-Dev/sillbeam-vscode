import { statSync } from "node:fs";
import { win32 } from "node:path";

const isFullWindowsPath = (file) => win32.isAbsolute(file) && win32.parse(file).root.length > 1;

export function composerCommand(args, {
  platform = process.platform,
  env = process.env,
  isFile = (file) => statSync(file, { throwIfNoEntry: false })?.isFile() ?? false,
} = {}) {
  if (platform !== "win32") return { executable: "composer", args };

  const phar = env.SILLBEAM_COMPOSER_PHAR;
  if (phar !== undefined) {
    if (!isFullWindowsPath(phar) || !isFile(phar))
      throw new Error("SILLBEAM_COMPOSER_PHAR must point to an existing absolute file.");
    return { executable: "php.exe", args: [phar, ...args] };
  }

  // Composer-Setup and batch launchers put composer.phar next to the shim.
  for (const entry of (env.PATH ?? env.Path ?? "").split(win32.delimiter)) {
    const directory = entry.replace(/^"(.*)"$/, "$1");
    if (!isFullWindowsPath(directory)) continue;
    const executable = win32.join(directory, "composer.exe");
    if (isFile(executable)) return { executable, args };
    const archive = win32.join(directory, "composer.phar");
    if (isFile(archive)) return { executable: "php.exe", args: [archive, ...args] };
  }
  throw new Error("Composer not found. Put composer.exe or composer.phar on PATH, or set SILLBEAM_COMPOSER_PHAR.");
}
