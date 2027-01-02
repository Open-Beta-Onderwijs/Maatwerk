// SPDX-License-Identifier: AGPL-3.0-or-later

// PreToolUse Bash|PowerShell on `git commit`: checks the staged files before the commit hook
// of git would (friction scan patterns 3 and 5). Blocks when a staged file is not formatted
// by Prettier (edits from scripts skip the Prettier hook), or has a UTF-8 BOM or mojibake
// (PowerShell 5.1 Get-Content/Set-Content). Checks the staged content; of a file that the same
// command still has to stage (`git add … && git commit`, `git commit -a`) the content on disk.
// Only reads: the index and the files stay as they are.

import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import {
  ROOT,
  block,
  encodingExempt,
  encodingProblem,
  loadPrettier,
  readInput,
  repoPath,
  runsGitCommit,
  stagedByCommand,
} from './lib.mjs';

const input = await readInput();
const cmd = input.tool_input?.command ?? '';
if (!runsGitCommit(cmd)) process.exit(0);
const git = (args, cwd = ROOT) =>
  execFileSync('git', args, { cwd, maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
const names = (buf) => buf.toString('utf8').split('\0').filter(Boolean);

/** Per file how to read what the commit will hold. */
const files = new Map();
for (const rel of names(git(['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'])))
  files.set(rel, () => git(['show', `:${rel}`]));
for (const { dir, tracked, paths } of stagedByCommand(cmd, input.cwd ?? ROOT)) {
  // A folder outside the repository is not ours to check.
  if (relative(ROOT, dir) !== '' && !repoPath(dir)) continue;
  let found;
  try {
    const others = tracked ? [] : ['-o', '--exclude-standard'];
    found = names(git(['ls-files', '-z', '--full-name', '-m', ...others, '--', ...paths], dir));
  } catch {
    continue; // No such folder or path: git says so itself.
  }
  for (const rel of found) {
    const file = resolve(ROOT, rel);
    if (lstatSync(file, { throwIfNoEntry: false })?.isFile())
      files.set(rel, () => readFileSync(file));
    else files.delete(rel);
  }
}
if (!files.size) process.exit(0);

const prettier = loadPrettier();
const ignorePath = resolve(ROOT, '.prettierignore');
const problems = [];
for (const [rel, read] of files) {
  const buf = read();
  if (!encodingExempt(rel)) {
    const p = encodingProblem(buf);
    if (p) problems.push(`${rel}: ${p}`);
  }
  const file = resolve(ROOT, rel);
  const info = await prettier.getFileInfo(file, { ignorePath });
  if (info.ignored || !info.inferredParser) continue;
  try {
    const options = (await prettier.resolveConfig(file)) ?? {};
    if (!(await prettier.check(buf.toString('utf8'), { ...options, filepath: file })))
      problems.push(`${rel}: not formatted (npx prettier --write "${rel}", then git add)`);
  } catch (e) {
    problems.push(`${rel}: Prettier failed: ${String(e.message ?? e).split('\n')[0]}`);
  }
}
if (problems.length)
  block(`Commit refused, fix the staged files first:\n${problems.map((p) => `- ${p}`).join('\n')}`);
