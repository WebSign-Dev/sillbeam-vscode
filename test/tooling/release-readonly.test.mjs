import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

// The workflow tooling job runs on Ubuntu. A fake gh boundary prevents all network writes.
test('main evidence finds successful runs omitted by the API success filter without writing refs', { skip: process.platform === 'win32' }, async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'sillbeam-release-readonly-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const log = path.join(root, 'gh-calls.jsonl');
  await writeFile(path.join(root, 'gh'), `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.TEST_GH_LOG, JSON.stringify(args) + '\\n');
if (args.includes('POST') || args.includes('PATCH') || args.includes('DELETE')) process.exit(91);
// Reproduce the observed GitHub response: the success filter omitted the current run.
if (args.some(arg => arg.includes('status=success'))) { console.log(JSON.stringify([{workflow_runs:[]}])); process.exit(0); }
console.log(JSON.stringify([{workflow_runs:[{id:123,head_sha:process.env.GITHUB_SHA,head_branch:'dev',event:'push',conclusion:'success',head_repository:{full_name:'WebSign-Dev/sillbeam-vscode'}}]}]));
`, { mode: 0o755 });
  const result = spawnSync(process.execPath, ['scripts/check-release-evidence.mjs'], {
    encoding: 'utf8', env: { ...process.env, PATH: root + path.delimiter + process.env.PATH,
      TEST_GH_LOG: log, GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main',
      GITHUB_REPOSITORY: 'WebSign-Dev/sillbeam-vscode', GITHUB_SHA: sha },
  });
  assert.equal(result.status, 0, result.stderr);
  const calls = (await readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.equal(calls.length, 1, 'Only CI-history evidence should be requested');
  assert.ok(calls[0].some(arg => arg.includes('/actions/workflows/release-check.yml/runs?')));
  assert.ok(!calls.flat().some(arg => ['POST', 'PATCH', 'DELETE', '--method'].includes(arg)));
});
