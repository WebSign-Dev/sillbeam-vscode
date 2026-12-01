import { test } from 'node:test';
import assert from 'node:assert/strict';
import { devCandidates, requireDevRun, versionTag } from '../../scripts/release-policy.mjs';
const head = 'a'.repeat(40), mainParent = 'b'.repeat(40), devParent = 'c'.repeat(40);
const passed = { id: 123, head_sha: devParent, head_branch: 'dev', event: 'push', conclusion: 'success', head_repository: { full_name: 'WebSign-Dev/sillbeam-vscode' } };
test('a merge requires evidence for its dev parent, never the older main parent', () => {
  assert.deepEqual(devCandidates(`${head} ${mainParent} ${devParent}`), [head, devParent]);
  assert.deepEqual(devCandidates(`${head} ${mainParent}`), [head]);
});
test('only successful dev push runs from this repository authorize the tag gate', () => {
  assert.equal(requireDevRun([passed], [head, devParent], 'WebSign-Dev/sillbeam-vscode').id, 123);
  for (const patch of [{ conclusion: 'failure' }, { conclusion: null }, { head_sha: mainParent }, { event: 'pull_request' }, { head_branch: 'main' }, { head_repository: { full_name: 'someone/fork' } }])
    assert.throws(() => requireDevRun([{ ...passed, ...patch }], [head, devParent], 'WebSign-Dev/sillbeam-vscode'), /successful dev/);
  assert.throws(() => requireDevRun([], [head], 'WebSign-Dev/sillbeam-vscode'), /successful dev/);
});
test('only stable manifest versions become release tags', () => {
  assert.equal(versionTag('0.1.0'), 'v0.1.0');
  for (const value of ['0.1.0-beta', '01.2.3', 'main', '1.0.0\n', undefined])
    assert.throws(() => versionTag(value), /stable version/);
});
