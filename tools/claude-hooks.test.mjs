// SPDX-License-Identifier: AGPL-3.0-or-later
// The pure checks behind the Claude Code hooks (.claude/hooks, .claude/settings.json).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, parse } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  encodingExempt,
  encodingProblem,
  missingSpdx,
  psMergesStderr,
  repoPath,
  runsCargo,
  runsGitCommit,
  touchesBindings,
} from '../.claude/hooks/lib.mjs';

test('runsCargo: cargo at a command position, not in messages or strings', () => {
  for (const cmd of [
    'cargo test --workspace',
    'cd crates && cargo build',
    'RUST_LOG=1 cargo run -p x',
    'ls; cargo fmt',
    'x=$(cargo metadata)',
    'if true; then cargo test; fi',
    'echo a | cargo run',
  ])
    assert.ok(runsCargo(cmd), cmd);
  for (const cmd of [
    'git commit -m "cargo test is green"',
    "grep -n 'cargo' CLAUDE.md",
    "git commit -F - <<'EOF'\nci: run cargo from PowerShell\ncargo test passes\nEOF\ngit log -1",
    'cat Cargo.toml',
    'ls ~/.cargo/bin',
    'cargo-about --version',
  ])
    assert.ok(!runsCargo(cmd), cmd);
});

test('psMergesStderr: 2>&1 and *>&1, except inside cmd /c', () => {
  assert.ok(psMergesStderr('cargo test 2>&1 | Select-String ok'));
  assert.ok(psMergesStderr('npm test *>&1'));
  assert.ok(!psMergesStderr('cmd /c "cargo test 2>&1" | Select-String ok'));
  assert.ok(!psMergesStderr('npm test *> target\\out.txt'));
  assert.ok(!psMergesStderr('cargo test 2>$null'));
});

test('runsGitCommit: the commit command, not other git commands or text', () => {
  assert.ok(runsGitCommit("git add x && git commit -q -F - <<'EOF'\nmsg\nEOF"));
  assert.ok(runsGitCommit('git -C repo commit -m x'));
  assert.ok(!runsGitCommit('git commit-tree abc'));
  assert.ok(!runsGitCommit('git log --grep "git commit"'));
  assert.ok(!runsGitCommit('git status'));
});

test('encodingProblem: BOM and mojibake; clean UTF-8, Dutch and emoji pass', () => {
  assert.equal(encodingProblem(Buffer.from('\ufeffabc')), 'UTF-8 BOM');
  // "é" read as cp1252 and written back as UTF-8.
  assert.match(encodingProblem(Buffer.from('a\nb \u00C3\u00A9 c')), /mojibake on line 2/);
  assert.match(encodingProblem(Buffer.from('dash \u00E2\u20AC\u201D')), /mojibake/);
  assert.equal(encodingProblem(Buffer.from('Één, Østergaard, naïef, 1,5 › 🧪')), null);
  assert.equal(encodingProblem(Buffer.from([0, 0xc3, 0xa9])), null);
  assert.ok(encodingExempt('docs/archive/phase-2/friction-scan.md'));
  assert.ok(!encodingExempt('docs/STATE.md'));
});

test('missingSpdx: sources, config and Markdown; exempt paths and archive', () => {
  assert.ok(missingSpdx('tools/x.mjs', 'const a = 1;\n'));
  assert.ok(!missingSpdx('tools/x.mjs', '// SPDX-License-Identifier: AGPL-3.0-or-later\n'));
  assert.ok(missingSpdx('docs/x.md', '# Title\n'));
  assert.ok(
    !missingSpdx(
      '.claude/skills/a/SKILL.md',
      '---\nname: a\ndescription: b\n---\n\n<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->\n',
    ),
  );
  assert.ok(!missingSpdx('package.json', '{}'));
  // Older Markdown is only reminded about when the file is new; long frontmatter is skipped.
  assert.ok(!missingSpdx('README.md', '# Maatwerk\n', false));
  assert.ok(missingSpdx('tools/x.mjs', 'x\n', false));
  const rule = `---\npaths:\n${"  - 'a/**'\n".repeat(15)}---\n\n<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->\n`;
  assert.ok(!missingSpdx('.claude/rules/data-format.md', rule));
  assert.ok(!missingSpdx('docs/archive/phase-2/x.md', '# old\n'));
  assert.ok(!missingSpdx('ui/e2e/aria.spec.ts-snapshots/a.aria.yml', '- main\n'));
});

test('touchesBindings: src-tauri Rust or specta types', () => {
  assert.ok(touchesBindings('src-tauri/src/commands/x.rs', ''));
  assert.ok(touchesBindings('crates/maatwerk-core/src/a.rs', '#[derive(Serialize, specta::Type)]'));
  assert.ok(!touchesBindings('crates/maatwerk-core/src/a.rs', 'fn main() {}'));
  assert.ok(!touchesBindings('ui/src/a.ts', ''));
});

test('repoPath: repo-relative with /, null outside', () => {
  const root = process.platform === 'win32' ? 'C:\\r' : '/r';
  const inside = process.platform === 'win32' ? 'C:\\r\\docs\\a.md' : '/r/docs/a.md';
  assert.equal(repoPath(inside, root), 'docs/a.md');
  assert.equal(repoPath(process.platform === 'win32' ? 'D:\\x' : '/x', root), null);
  assert.equal(repoPath(undefined, root), null);
});

test('reviews-only: the reviewer writes its review and scratch files outside the repository', () => {
  const hook = fileURLToPath(new URL('../.claude/hooks/reviews-only.mjs', import.meta.url));
  const win = process.platform === 'win32';
  const base = mkdtempSync(join(tmpdir(), 'mw-hook-'));
  const repo = join(base, 'Repo');
  const scratch = join(base, 'scratch');
  /** The hook's own process, as Claude Code starts it: true when the write is allowed. */
  const allowed = (file) => {
    const run = spawnSync(process.execPath, [hook], {
      cwd: scratch,
      env: { ...process.env, CLAUDE_PROJECT_DIR: repo },
      input: JSON.stringify({ tool_input: { file_path: file } }),
    });
    assert.ok(run.status === 0 || run.status === 2, `${file}: exit ${run.status} ${run.stderr}`);
    return run.status === 0;
  };
  try {
    for (const dir of ['.claude/hooks', 'docs/reviews', 'docs/archive/M5/reviews', 'ui/src'])
      mkdirSync(join(repo, dir), { recursive: true });
    mkdirSync(scratch);
    // A junction on Windows needs no extra rights.
    symlinkSync(repo, join(base, 'link'), 'junction');

    const yes = [
      join(repo, 'docs/reviews/M6.1.md'),
      join(repo, 'docs/archive/M5/reviews/M5.1.md'),
      'docs/reviews/M6.1.md',
      join(scratch, 'try.test.ts'),
      join(scratch, 'new/folder/notes.md'),
      `${repo}-other/x.ts`,
    ];
    const no = [
      undefined,
      '',
      repo,
      join(repo, 'ui/src/a.ts'),
      join(repo, 'docs/STATE.md'),
      join(repo, 'docs/reviews/a.ts'),
      join(repo, '.claude/hooks/reviews-only.mjs'),
      join(repo, '.claude/settings.json'),
      join(repo, '..scratch.ts'),
      // Relative: read from the repository, never as a way out of it.
      'ui/src/a.ts',
      '.claude/settings.json',
      '../scratch/a.ts',
      '~/a.ts',
      // `..`, through the reviews folder and back in from outside.
      `${repo}/docs/reviews/../STATE.md`,
      `${repo}/docs/reviews/../../.claude/settings.json`,
      `${scratch}/../${basename(repo)}/ui/src/a.ts`,
      // A link to the repository.
      join(base, 'link/ui/src/a.ts'),
      join(base, 'link/new/folder/a.ts'),
    ];
    if (win) {
      const { root } = parse(repo);
      const rest = repo.slice(root.length);
      const slashes = rest.split('\\').join('/');
      const drive = root[0];
      yes.push(join(repo, 'docs/reviews/M6.1.md').split('\\').join('/'));
      no.push(
        `${drive.toLowerCase()}:\\${rest}\\ui\\a.ts`,
        `${drive.toUpperCase()}:\\${rest}\\ui\\a.ts`,
        `${repo.toUpperCase()}\\UI\\A.TS`,
        `${repo.toLowerCase()}\\.CLAUDE\\settings.json`,
        `${drive}:/${slashes}/ui/a.ts`,
        // Git Bash, device, share and drive-relative spellings.
        `/${drive.toLowerCase()}/${slashes}/ui/a.ts`,
        `\\\\?\\${repo}\\ui\\a.ts`,
        `\\\\localhost\\${drive}$\\${rest}\\ui\\a.ts`,
        `\\${rest}\\ui\\a.ts`,
        `${drive}:ui\\a.ts`,
        // Windows drops a dot or space at the end of a name.
        `${repo}.\\ui\\a.ts`,
        `${repo} \\ui\\a.ts`,
        `${scratch}\\a.ts:stream`,
      );
    }
    for (const file of yes) assert.ok(allowed(file), `allowed: ${file}`);
    for (const file of no) assert.ok(!allowed(file), `refused: ${file}`);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('commit-check: also looks at what the same command stages', () => {
  const hook = fileURLToPath(new URL('../.claude/hooks/commit-check.mjs', import.meta.url));
  // With a `~`, as in the temp folder of CI on Windows (`RUNNER~1`).
  const repo = mkdtempSync(join(tmpdir(), 'mw~commit-'));
  const git = (...args) =>
    execFileSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd: repo });
  const write = (file, text) => writeFileSync(join(repo, file), text);
  /** The hook's own process: true when the command may run. */
  const allowed = (command) => {
    const run = spawnSync(process.execPath, [hook], {
      cwd: repo,
      env: { ...process.env, CLAUDE_PROJECT_DIR: repo },
      input: JSON.stringify({ cwd: repo, tool_input: { command } }),
    });
    assert.ok(run.status === 0 || run.status === 2, `${command}: ${run.status} ${run.stderr}`);
    return run.status === 0;
  };
  const GOOD = 'const a = 1;\n';
  const BAD = 'const a   =  1\n';
  try {
    // The Prettier of this repository, for a folder without node_modules of its own.
    const real = createRequire(import.meta.url).resolve('prettier');
    mkdirSync(join(repo, 'node_modules/prettier'), { recursive: true });
    write('node_modules/prettier/index.js', `module.exports = require(${JSON.stringify(real)});`);
    write('.gitignore', 'node_modules/\n');
    write('package.json', '{}\n');
    mkdirSync(join(repo, 'sub dir'));
    for (const f of ['bad.js', 'good.js', 'gone.js', 'sub dir/bad.js']) write(f, GOOD);
    git('init', '-q');
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.org', 'commit', '-q', '-m', 'start');
    write('bad.js', BAD);
    write('sub dir/bad.js', BAD);
    write('new.js', BAD);
    write('good.js', 'const a = 2;\n');
    rmSync(join(repo, 'gone.js'));
    const index = readFileSync(join(repo, '.git/index'));
    const posix = repo
      .split('\\')
      .join('/')
      .replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);

    for (const cmd of [
      'git add bad.js && git commit -m x',
      "git add -A; git commit -q -F - <<'E'\nmsg\nE",
      'git add -A\ngit commit -m x',
      'git add new.js && git commit -m x',
      'git add -u && git commit -m x',
      'git add . && git commit -m x',
      'git add "sub dir" && git commit -m x',
      `cd "${repo}"; git add good.js bad.js && git commit -m x`,
      `cd ${posix} && git add bad.js && git commit -m x`,
      'cd "sub dir" && git add bad.js && git commit -m x',
      'git commit -am x',
      "git commit -qa -F - <<'E'\nmsg\nE",
      'git commit --all -m x',
    ])
      assert.ok(!allowed(cmd), `refused: ${cmd}`);
    for (const cmd of [
      // Only the files that the command adds count, and a deleted one has no content.
      'git add good.js && git commit -m x',
      'git add good.js gone.js && git commit -m x',
      'git commit -m "git add bad.js"',
      'git commit -m -a',
      "git commit -F - <<'E'\ngit add bad.js\nE",
      'git commit -m x && git add bad.js',
      'git add bad.js',
      // The command formats first.
      'npx prettier --write bad.js && git add bad.js && git commit -m x',
      // What the shell still has to fill in, and another folder, cannot be looked up.
      'git add "$FILE" && git commit -m x',
      `cd "${tmpdir()}" && git add bad.js && git commit -m x`,
      'cd ~/elsewhere && git add bad.js && git commit -m x',
    ])
      assert.ok(allowed(cmd), `allowed: ${cmd}`);

    assert.deepEqual(readFileSync(join(repo, '.git/index')), index, 'the index is untouched');
    assert.equal(readFileSync(join(repo, 'bad.js'), 'utf8'), BAD);

    // What is staged already counts as before; the file on disk wins when it is added again.
    git('add', 'bad.js');
    assert.ok(!allowed('git commit -m x'));
    write('bad.js', GOOD.replace('1', '3'));
    assert.ok(!allowed('git commit -m x'));
    assert.ok(allowed('git add bad.js && git commit -m x'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
