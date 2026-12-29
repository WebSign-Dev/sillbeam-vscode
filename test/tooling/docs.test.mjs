import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const checker = path.resolve('scripts/check-docs.mjs');
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'sillbeam-docs-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const file of ['README.md', 'README.de.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'DESIGN.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'docs', 'resources', 'src', '.github', '.vscode', 'package.json', 'package-lock.json', 'package.nls.json', 'package.nls.de.json', 'l10n', 'tsconfig.json', 'test/core-contracts/README.md'])
    await cp(file, path.join(root, file), { recursive: true });
  return root;
}
function run(root) { return spawnSync(process.execPath, [checker], { cwd: root, encoding: 'utf8' }); }
async function change(root, file, transform) {
  const target = path.join(root, file);
  await writeFile(target, transform(await readFile(target, 'utf8')));
}
test('documentation checks accept the maintained repository inputs', async t => {
  const result = run(await fixture(t));
  assert.equal(result.status, 0, result.stderr);
});
for (const [name, file, transform, message] of [
  ['former package homepage', 'package.json', text => text.replace('https://www.sillbeam.dev/', 'https://sillbeam.dev/'), /canonical Sillbeam URL/],
  ['former homepage link', 'README.de.md', text => text.replace('https://www.sillbeam.dev/', 'https://sillbeam.dev/'), /former Sillbeam homepage host/],
  ['missing local image', 'README.md', text => text.replace('resources/icon.png', 'resources/missing.png'), /missing target/],
  ['incorrect documented default', 'README.de.md', text => text.replace('| `800` |', '| `900` |'), /incorrect default/],
  ['missing manifest translation', 'package.nls.de.json', text => { const data = JSON.parse(text); delete data['command.runCheck']; return JSON.stringify(data); }, /translation key parity/],
  ['missing runtime message', 'l10n/bundle.l10n.json', text => { const data = JSON.parse(text); delete data['Run Check']; return JSON.stringify(data); }, /translation key parity|missing runtime translation/],
  ['translated placeholder lost', 'l10n/bundle.l10n.de.json', text => text.replace('Zeile {0}', 'Zeile'), /translation placeholders/],
]) test(`documentation checks reject ${name}`, async t => {
  const root = await fixture(t);
  await change(root, file, transform);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, message);
});
