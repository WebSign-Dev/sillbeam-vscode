import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const script = path.resolve('scripts/vsix-digest.mjs');
test('artifact verification rejects changed bytes and missing build evidence', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'sillbeam-digest-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ name: 'test', version: '1.0.0' }));
  await writeFile(path.join(root, 'test-1.0.0.vsix'), 'abc');
  const invoke = expected => spawnSync(process.execPath, [script, '--verify'], { cwd: root, encoding: 'utf8', env: { ...process.env, GITHUB_OUTPUT: '', EXPECTED_VSIX_SHA256: expected } });
  const correct = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
  assert.equal(invoke(correct).status, 0);
  assert.notEqual(invoke('').status, 0);
  await writeFile(path.join(root, 'test-1.0.0.vsix'), 'abd');
  assert.notEqual(invoke(correct).status, 0);
});
