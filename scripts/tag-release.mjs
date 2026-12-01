import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { devCandidates, requireDevRun, versionTag } from './release-policy.mjs';

// Executed only by the final main job; never by npm test/package or a local build.
if (process.env.GITHUB_EVENT_NAME !== 'push' || process.env.GITHUB_REF !== 'refs/heads/main')
  throw new Error('Tagging is only allowed in a main push workflow.');
const repository = process.env.GITHUB_REPOSITORY;
const sha = process.env.GITHUB_SHA;
if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !/^[a-f0-9]{40}$/.test(sha ?? ''))
  throw new Error('Missing GitHub repository or commit identity.');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const api = (...args) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8' }));
if (git('rev-parse', 'HEAD') !== sha) throw new Error('Checkout differs from the tested workflow commit.');
const revision = git('rev-list', '--parents', '-n', '1', 'HEAD');
const pages = api('--paginate', '--slurp', `repos/${repository}/actions/workflows/release-check.yml/runs?branch=dev&event=push&status=success&per_page=100`);
const evidence = requireDevRun(pages.flatMap(page => page.workflow_runs), devCandidates(revision), repository);
console.log(`Successful dev evidence: run ${evidence.id}, commit ${evidence.head_sha}`);
const tag = versionTag(JSON.parse(readFileSync('package.json', 'utf8')).version);
const existing = api(`repos/${repository}/git/matching-refs/tags/${tag}`);
if (existing.some(ref => ref.ref === `refs/tags/${tag}`)) {
  console.log(`${tag} already exists; it will not be moved. Bump package.json for a new release.`);
} else if (process.argv.includes('--check')) {
  console.log(`${tag} is eligible for creation after artifact retention.`);
} else {
  api('--method', 'POST', `repos/${repository}/git/refs`, '-f', `ref=refs/tags/${tag}`, '-f', `sha=${sha}`);
  console.log(`Created ${tag} at ${sha}. Use the verified VSIX artifact from this workflow run; do not rebuild it.`);
}
