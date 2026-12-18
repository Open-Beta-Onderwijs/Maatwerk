// SPDX-License-Identifier: AGPL-3.0-or-later

// PreToolUse Bash|PowerShell on `git commit`: checks the staged files before the commit hook
// of git would (friction scan patterns 3 and 5). Blocks when a staged file is not formatted
// by Prettier (edits from scripts skip the Prettier hook), or has a UTF-8 BOM or mojibake
// (PowerShell 5.1 Get-Content/Set-Content). Checks the staged content, not the working tree.

import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import {
  ROOT,
  block,
  encodingExempt,
  encodingProblem,
  loadPrettier,
  readInput,
  runsGitCommit,
} from './lib.mjs';

const input = await readInput();
const cmd = input.tool_input?.command ?? '';
if (!runsGitCommit(cmd)) process.exit(0);
// `git commit -a` / `--all` stages tracked changes at commit time: not checked here.
const git = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 256 << 20 });
const staged = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
  .toString('utf8')
  .split('\0')
  .filter(Boolean);
if (!staged.length) process.exit(0);

const prettier = loadPrettier();
const ignorePath = resolve(ROOT, '.prettierignore');
const problems = [];
for (const rel of staged) {
  const buf = git('show', `:${rel}`);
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
