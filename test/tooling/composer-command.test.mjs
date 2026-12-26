import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { composerCommand } from "../../scripts/composer-command.mjs";

const args = ["install", "--no-scripts", "value & (other) %PATH% !blocked!"];
const directory = String.raw`C:\Program Files\Composer & Tools`;
const phar = directory + String.raw`\composer.phar`;
const native = directory + String.raw`\composer.exe`;
const windowsCommand = (files, env = { Path: `"${directory}"` }) =>
  composerCommand(args, { platform: "win32", env, isFile: (file) => files.includes(file) });

test("Composer receives unchanged arguments without executing the Windows batch shim", () => {
  const shim = directory + String.raw`\composer.bat`;
  const command = windowsCommand([shim, phar]);
  assert.deepEqual(command, { executable: "php.exe", args: [phar, ...args] });
  const forwarded = execFileSync(process.execPath, [
    "-e", "console.log(JSON.stringify(process.argv.slice(1)))", "--", ...command.args,
  ], { shell: false, encoding: "utf8" });
  assert.deepEqual(JSON.parse(forwarded), [phar, ...args]);
  assert.deepEqual(windowsCommand([native, phar]), { executable: native, args });
  assert.deepEqual(windowsCommand([phar], { SILLBEAM_COMPOSER_PHAR: phar }), {
    executable: "php.exe",
    args: [phar, ...args],
  });
  assert.deepEqual(composerCommand(args, { platform: "linux" }), { executable: "composer", args });
});

test("Composer refuses unsupported batch-only, relative and missing PHAR paths", () => {
  assert.throws(() => windowsCommand([directory + String.raw`\composer.cmd`]), /Composer not found/);
  assert.throws(() => windowsCommand(["composer.phar"], { PATH: ".;" }), /Composer not found/);
  assert.throws(() => windowsCommand(["composer.phar"], { SILLBEAM_COMPOSER_PHAR: "composer.phar" }), /absolute file/);
  const rootRelative = String.raw`\Composer\composer.phar`;
  assert.throws(() => windowsCommand([rootRelative], { SILLBEAM_COMPOSER_PHAR: rootRelative }), /absolute file/);
  assert.throws(() => windowsCommand([], { SILLBEAM_COMPOSER_PHAR: phar }), /absolute file/);
});
