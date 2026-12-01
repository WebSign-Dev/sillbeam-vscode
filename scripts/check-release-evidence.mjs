import { execFileSync } from 'node:child_process';
import { devCandidates, requireDevRun } from './release-policy.mjs';

// Executed only by the final main job; never by npm test/package or a local build.
if (process.env.GITHUB_EVENT_NAME !== 'push' || process.env.GITHUB_REF !== 'refs/heads/main')
  throw new Error('Release artifact evidence is only checked in a main push workflow.');
const repository = process.env.GITHUB_REPOSITORY;
const sha = process.env.GITHUB_SHA;
if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !/^[a-f0-9]{40}$/.test(sha ?? ''))
  throw new Error('Missing GitHub repository or commit identity.');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const api = (...args) => JSON.parse(execFileSync('gh', ['api', ...args], { encoding: 'utf8' }));
if (git('rev-parse', 'HEAD') !== sha) throw new Error('Checkout differs from the tested workflow commit.');
const revision = git('rev-list', '--parents', '-n', '1', 'HEAD');
// Fetch all conclusions and validate success locally; the API success filter can omit recent runs.
const pages = api('--paginate', '--slurp', `repos/${repository}/actions/workflows/release-check.yml/runs?branch=dev&event=push&per_page=100`);
const evidence = requireDevRun(pages.flatMap(page => page.workflow_runs), devCandidates(revision), repository);
console.log(`Successful dev evidence: run ${evidence.id}, commit ${evidence.head_sha}`);
console.log('CI evidence verified. Tag and release creation remain manual.');
