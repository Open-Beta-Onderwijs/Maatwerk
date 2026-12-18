// SPDX-License-Identifier: AGPL-3.0-or-later
// The pure checks behind the Claude Code hooks (.claude/hooks, .claude/settings.json).
import assert from 'node:assert/strict';
import { test } from 'node:test';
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
