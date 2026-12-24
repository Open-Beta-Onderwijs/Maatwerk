// SPDX-License-Identifier: AGPL-3.0-or-later
// The packages of a release (M3 decisions 30, 75; docs/release.md "Merge, tag, build"). A `v*` tag
// does not build again when the CI run of `main` on exactly the same commit was fully green and its
// three packages still exist: the job "Draft release" then downloads those. Read-only.
//
//   node tools/release-packages.mjs v1.3.0 <commit sha> [<owner>/<repo>]
//
// Writes `run_id=<id>` (empty: build in this run) to $GITHUB_OUTPUT. SIGNED=true: always build, as
// signing happens in the tag's own run. Exit 1 when the tag is not the version in Cargo.toml.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKFLOW = '.github/workflows/ci.yml';
/** The packages of a full run with the master key: without it nothing is uploaded. */
export const PACKAGES = [
  'maatwerk-windows-x64',
  'maatwerk-macos-universal',
  'maatwerk-linux-x86_64',
];

/** Why `tag` may not release a tree with `version` in Cargo.toml, or null. */
export function tagProblem(tag, version) {
  return tag === `v${version}`
    ? null
    : `tag ${tag} does not match version ${version} in Cargo.toml`;
}

/** Why the packages of `run` cannot be released as those of `sha`, or null when they can. */
export function runProblem(run, sha) {
  if (run.head_sha !== sha) return `is of another commit (${run.head_sha})`;
  if (run.event !== 'push' || run.head_branch !== 'main') return 'is not a push to main';
  if (run.path !== WORKFLOW) return `is of another workflow (${run.path})`;
  if (run.status !== 'completed') return `is not finished (${run.status})`;
  if (run.conclusion !== 'success') return `is not green (${run.conclusion})`;
  return null;
}

/** Why the artifacts of a run are not the three packages, or null. */
export function artifactsProblem(artifacts) {
  const missing = PACKAGES.filter((n) => !artifacts.some((a) => a.name === n && !a.expired));
  return missing.length ? `has no package ${missing.join(', ')} (any more)` : null;
}

/**
 * The first of `runs` (newest first) whose packages can be released as those of `sha`, and why the
 * others cannot. `artifactsOf(id)` is asked only for a green run.
 */
export function choose(runs, sha, artifactsOf) {
  const notes = [];
  for (const run of runs) {
    const why = runProblem(run, sha) ?? artifactsProblem(artifactsOf(run.id));
    if (!why) return { id: String(run.id), notes };
    notes.push(`run ${run.id} ${why}`);
  }
  if (!runs.length) notes.push('no CI run of main on this commit');
  return { id: '', notes };
}

function api(url) {
  return JSON.parse(execFileSync('gh', ['api', url], { encoding: 'utf8' }));
}

function main([tag, sha, repo = process.env.GITHUB_REPOSITORY]) {
  if (!tag || !/^[0-9a-f]{40}$/.test(sha ?? '') || !repo) {
    throw new Error('usage: release-packages.mjs <tag> <commit sha> [<owner>/<repo>]');
  }
  const cargo = readFileSync(new URL('../Cargo.toml', import.meta.url), 'utf8');
  const problem = tagProblem(tag, /^version = "([^"]+)"/m.exec(cargo)?.[1]);
  if (problem) throw new Error(problem);

  let found = { id: '', notes: ['signing secrets are set'] };
  if (process.env.SIGNED !== 'true') {
    const query = `head_sha=${sha}&branch=main&event=push&per_page=100`;
    const { workflow_runs: runs } = api(
      `repos/${repo}/actions/workflows/${path.basename(WORKFLOW)}/runs?${query}`,
    );
    found = choose(
      runs,
      sha,
      (id) => api(`repos/${repo}/actions/runs/${id}/artifacts?per_page=100`).artifacts,
    );
  }
  for (const note of found.notes) console.log(note);
  console.log(
    found.id
      ? `::notice::The release takes the packages of https://github.com/${repo}/actions/runs/${found.id}`
      : `::notice::This run builds the packages itself: ${found.notes.join('; ')}`,
  );
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `run_id=${found.id}\n`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.log(`::error::${e.message}`);
    process.exitCode = 1;
  }
}
