// SPDX-License-Identifier: AGPL-3.0-or-later
// Checks the licences of the npm packages that ship in the exe (production
// dependencies of ui/) against an AGPL-compatible allowlist (PLAN.md 2.5).

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isAllowed } from './spdx.mjs';

// One allowlist for Rust and npm (backlog 0 n2): deny.toml [licenses].allow, read here, plus the
// licences only npm packages use. OFL-1.1 is for fonts only.
const NPM_ONLY = ['BlueOak-1.0.0'];
const ALLOWED = new Set([...denyAllowlist(), ...NPM_ONLY]);

/** The `allow = [...]` list of the `[licenses]` table in deny.toml. */
function denyAllowlist() {
  const toml = readFileSync(new URL('../deny.toml', import.meta.url), 'utf8');
  const table = /^\[licenses\]\s*$([\s\S]*?)(?=^\[)/m.exec(toml)?.[1] ?? '';
  const list = /^allow\s*=\s*\[([\s\S]*?)\]/m.exec(table)?.[1] ?? '';
  const ids = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (ids.length === 0) throw new Error('deny.toml: no [licenses].allow list found');
  return ids;
}

// Temporary, documented exceptions: the package and its whole subtree are
// skipped with a warning. Each entry names the step that removes it.
const TEMPORARY = new Map([]);

// Packages that must never ship, whatever licence string they declare.
const BANNED = new Map([
  ['handsontable', 'proprietary licence (HandsOnCode Non-Commercial); replaced in Step 3b'],
]);

const tree = JSON.parse(
  execFileSync('npm', ['ls', '-w', 'ui', '--omit=dev', '--all', '--json', '--long'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }),
);

const seen = new Map();
(function walk(node) {
  for (const [name, dep] of Object.entries(node.dependencies ?? {})) {
    if (BANNED.has(name)) {
      console.error(`FAIL ${name}@${dep.version}: banned (${BANNED.get(name)})`);
      process.exitCode = 1;
      continue;
    }
    if (TEMPORARY.has(name)) {
      console.warn(
        `WARN ${name}@${dep.version}: skipped with its subtree (${TEMPORARY.get(name)})`,
      );
      continue;
    }
    if (dep.path && !seen.has(dep.path)) {
      seen.set(dep.path, name);
      walk(dep);
    }
  }
})(tree.dependencies?.['maatwerk-ui'] ?? {});

if (seen.size === 0) {
  console.error('No production packages found; the check would pass vacuously.');
  process.exit(1);
}

let failed = false;
for (const [path, name] of seen) {
  const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
  const license = typeof pkg.license === 'string' ? pkg.license : 'UNKNOWN';
  const ok = isAllowed(license, ALLOWED);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}@${pkg.version}: ${license}`);
  failed ||= !ok;
}
process.exit(failed || process.exitCode ? 1 : 0);
