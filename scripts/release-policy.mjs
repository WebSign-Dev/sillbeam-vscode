/** A normal merge retains dev as its second parent; fast-forwards retain the tested SHA. */
export function devCandidates(revision) {
  const [head, ...parents] = revision.trim().split(/\s+/);
  return parents.length === 2 ? [head, parents[1]] : [head];
}
export function requireDevRun(runs, candidates, repository) {
  const run = runs.find(run => run.head_branch === 'dev' && run.event === 'push' &&
    run.conclusion === 'success' && candidates.includes(run.head_sha) &&
    run.head_repository?.full_name === repository);
  if (!run) throw new Error('No successful dev push CI for this commit or its merged dev parent. Use a merge or fast-forward preserving the tested dev SHA.');
  return run;
}
export function versionTag(version) {
  if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))
    throw new Error('A stable version from package.json is required for tagging.');
  return `v${version}`;
}
