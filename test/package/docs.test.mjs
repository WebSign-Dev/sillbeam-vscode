import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
for (const [label, entry, before, after, error] of [
  ['broken packaged logo', 'extension/readme.md', '/resources/icon.png', '/resources/missing.png', /logo/],
  ['unrewritten documentation link', 'extension/readme.md', 'https://github.com/WebSign-Dev/sillbeam-vscode/blob/HEAD/docs/README.md', 'docs/README.md', /documentation/],
  ['former Marketplace homepage', 'extension.vsixmanifest', 'https://sillbeam.dev/', 'https://www.sillbeam.dev/', /homepage metadata/],
  ['former README homepage', 'extension/readme.md', 'https://sillbeam.dev/', 'https://www.sillbeam.dev/', /homepage links/],
  ['a bundled URI resolver', 'extension/dist/extension.js', '// node_modules/ajv-formats/dist/formats.js', '// node_modules/fast-uri/index.js\n// node_modules/ajv-formats/dist/formats.js', /without fast-uri/],
  ['an external validator', 'extension/dist/extension.js', '// node_modules/ajv-formats/dist/formats.js', 'require("#core-live-validators");\n// node_modules/ajv-formats/dist/formats.js', /include its standalone validators/],
]) test(`VSIX inspection rejects ${label}`, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'sillbeam-vsix-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const archive = path.join(root, 'changed.vsix');
  await copyFile(`${name}-${version}.vsix`, archive);
  const edit = spawnSync('php', ['-r', '$z=new ZipArchive(); $z->open($argv[1]); $s=$z->getFromName($argv[2]); if (!str_contains($s,$argv[3])) exit(2); $z->addFromString($argv[2],str_replace($argv[3],$argv[4],$s)); $z->close();', archive, entry, before, after], { encoding: 'utf8' });
  assert.equal(edit.status, 0, edit.stderr);
  const result = spawnSync('php', ['scripts/verify-vsix.php', archive], { encoding: 'utf8' });
  assert.notEqual(result.status, 0, 'damaged package was accepted');
  assert.match(result.stderr, error);
});
