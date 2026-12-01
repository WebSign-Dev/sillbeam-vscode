import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
for (const [label, before, after, error] of [
  ['broken packaged logo', '/resources/icon.png', '/resources/missing.png', /logo/],
  ['unrewritten documentation link', 'https://github.com/WebSign-Dev/sillbeam-vscode/blob/HEAD/docs/README.md', 'docs/README.md', /documentation/],
]) test(`VSIX inspection rejects ${label}`, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'sillbeam-vsix-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const archive = path.join(root, 'changed.vsix');
  await copyFile(`${name}-${version}.vsix`, archive);
  const edit = spawnSync('php', ['-r', '$z=new ZipArchive(); $z->open($argv[1]); $s=$z->getFromName("extension/readme.md"); if (!str_contains($s,$argv[2])) exit(2); $z->addFromString("extension/readme.md",str_replace($argv[2],$argv[3],$s)); $z->close();', archive, before, after], { encoding: 'utf8' });
  assert.equal(edit.status, 0, edit.stderr);
  const result = spawnSync('php', ['scripts/verify-vsix.php', archive], { encoding: 'utf8' });
  assert.notEqual(result.status, 0, 'damaged packaged documentation was accepted');
  assert.match(result.stderr, error);
});
