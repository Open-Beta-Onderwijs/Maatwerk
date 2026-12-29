// SPDX-License-Identifier: AGPL-3.0-or-later

// Shared parts of the Claude Code hooks in this folder (`.claude/settings.json`, decision 249).
// Pure functions are exported for tools/claude-hooks.test.mjs.

import { lstatSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository root: the hook's CLAUDE_PROJECT_DIR, else two levels above this file. */
export const ROOT = process.env.CLAUDE_PROJECT_DIR
  ? resolve(process.env.CLAUDE_PROJECT_DIR)
  : fileURLToPath(new URL('../..', import.meta.url));

/** Reads the hook's JSON input from stdin. */
export async function readInput() {
  let text = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) text += chunk;
  return text ? JSON.parse(text) : {};
}

/** Blocks a PreToolUse call: the reason goes to Claude (exit code 2, stderr). */
export function block(reason) {
  process.stderr.write(`${reason}\n`);
  process.exit(2);
}

/** Tells Claude something after a tool ran, without blocking (PostToolUse). */
export function tell(text) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text },
    }),
  );
  process.exit(0);
}

/** A tool's absolute file path as a repo-relative path with `/`, or null outside the repo. */
export function repoPath(file, root = ROOT) {
  if (!file) return null;
  const rel = relative(root, resolve(root, file)).split('\\').join('/');
  return rel && !rel.startsWith('..') && !isAbsolute(rel) ? rel : null;
}

/**
 * The path as the disk has it: links followed, short names written out. Only the part that exists
 * can be looked up; the rest is added as it is. Null for a link that leads nowhere.
 */
function onDisk(path) {
  try {
    return realpathSync.native(path);
  } catch {
    if (lstatSync(path, { throwIfNoEntry: false })) return null;
    const parent = dirname(path);
    if (parent === path) return path;
    const real = onDisk(parent);
    return real && join(real, basename(path));
  }
}

/**
 * Whether the reviewer subagent may write `file`: a review in the repository, or a file outside
 * it. Outside counts only for a full path in its plain spelling, so that no other way to write a
 * path of the repository gets through; what is unclear is refused.
 */
export function reviewerMayWrite(file, root = ROOT) {
  if (!file) return false;
  const win = process.platform === 'win32';
  const full = win ? /^[a-z]:[\\/]/i.test(file) : isAbsolute(file);
  // A relative path is one in the repository. On Windows `/c/x`, `\\server\x` and `C:x` are neither.
  if (!full && (isAbsolute(file) || (win && file.includes(':')))) return false;
  const path = resolve(root, file);
  // Windows drops a dot or space at the end of a name; a second `:` names a stream of a file.
  if (win && (/[. ](?=[\\/]|$)/.test(path) || path.indexOf(':', 2) >= 0)) return false;
  const [realRoot, real] = [onDisk(root), onDisk(path)];
  if (!realRoot || !real) return false;
  const rel = relative(realRoot, real).split('\\').join('/');
  if (rel === '..' || rel.startsWith('../') || isAbsolute(rel)) return full;
  return /^docs\/(archive\/[^/]+\/)?reviews\/[^/]+\.md$/.test(rel);
}

/** Prettier from the repository's own node_modules (the version `npm run lint` uses). */
export function loadPrettier(root = ROOT) {
  return createRequire(resolve(root, 'package.json'))('prettier');
}

/**
 * A shell command without heredoc bodies and quoted strings: what is left are the commands
 * themselves, so a commit message that mentions `cargo` does not count as running it.
 */
export function commandWords(cmd) {
  const lines = cmd.split('\n');
  const kept = [];
  let end = null;
  for (const line of lines) {
    if (end !== null) {
      if (line.trim() === end) end = null;
      continue;
    }
    kept.push(line);
    const m = /<<-?\s*(['"]?)([A-Za-z_][\w]*)\1/.exec(line);
    if (m) end = m[2];
  }
  return kept
    .join('\n')
    .replace(/'[^']*'/g, "''")
    .replace(/"(?:[^"\\]|\\.)*"/g, '""');
}

/** Whether a Bash command runs cargo (at a command position, not as a word in an argument). */
export function runsCargo(cmd) {
  return /(^|[\n;&|(`]|\bthen\s|\bdo\s|\btime\s|\benv\s(?:\w+=\S*\s+)*|\$\()\s*(?:\w+=\S*\s+)*cargo(\s|$)/.test(
    commandWords(cmd),
  );
}

/**
 * Whether a PowerShell command merges stderr into the pipeline (`2>&1`, `*>&1`) outside a
 * `cmd /c "…"`, where cmd merges the streams itself.
 */
export function psMergesStderr(cmd) {
  const outsideCmd = cmd.replace(/\bcmd(?:\.exe)?\s+\/c\s+(["'])(?:(?!\1).)*\1/gis, 'cmd /c ""');
  return /(^|[^\w>])(2|\*)>&1/.test(outsideCmd);
}

/** Whether a Bash or PowerShell command runs `git commit` (not `git commit-tree` etc.). */
export function runsGitCommit(cmd) {
  return /(^|[\n;&|(]|\$\()\s*git(\s+-[cC]\s+\S+)*\s+commit(\s|$)/.test(commandWords(cmd));
}

const MOJIBAKE = /\u00C3[\u0080-\u00BF]|\u00E2\u20AC|\u00C2[\u00A0-\u00BF]/;

/** BOM or typical UTF-8-read-as-cp1252 mojibake in a text file's bytes; null when clean. */
export function encodingProblem(buf) {
  if (buf.includes(0)) return null; // binary
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return 'UTF-8 BOM';
  const text = buf.toString('utf8');
  const m = MOJIBAKE.exec(text);
  if (!m) return null;
  const line = text.slice(0, m.index).split('\n').length;
  return `mojibake on line ${line} ("${text.slice(m.index, m.index + 6).replace(/\s+/g, ' ')}")`;
}

/** Paths the encoding check skips: history (it quotes mojibake on purpose) and vendored files. */
export function encodingExempt(rel) {
  return /^(docs\/archive\/|crates\/maatwerk-core\/assets\/(fonts|packages)\/|tools\/notices\/fonts\/)/.test(
    rel,
  );
}

const SPDX_EXT = /\.(rs|ts|js|mjs|cjs|css|html|sh|typ|toml|ya?ml|hbs|ps1|py|jsonc|xml|plist)$/i;
const SPDX_EXEMPT =
  /^(crates\/maatwerk-core\/assets\/packages\/|crates\/maatwerk-core\/assets\/templates\/base_assignment\.typ$|crates\/maatwerk-core\/tests\/fixtures\/(opdrachten|folder)\/|docs\/assignment-examples\/|ui\/e2e\/aria\.spec\.ts-snapshots\/)/;

/** Whether a file needs the SPDX line (tools/check-spdx.sh; Markdown by convention) and lacks it. */
export function missingSpdx(rel, text, created = true) {
  // Markdown: only new files (many older docs have no SPDX comment), not the archive.
  const md = created && rel.endsWith('.md') && !rel.startsWith('docs/archive/');
  if (!(SPDX_EXT.test(rel) || md) || SPDX_EXEMPT.test(rel)) return false;
  // Markdown in .claude/ carries it after the frontmatter: skip that first.
  const body = md ? text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '') : text;
  const head = body.split('\n').slice(0, 3).join('\n');
  return !head.includes('SPDX-License-Identifier: AGPL-3.0-or-later');
}

/** Whether a Rust edit can change the generated bindings (ui/src/bridge/bindings.ts). */
export function touchesBindings(rel, text) {
  if (!rel.endsWith('.rs')) return false;
  if (rel.startsWith('src-tauri/src/')) return true;
  return /specta::Type|#\[specta|derive\([^)]*\bType\b/.test(text);
}
