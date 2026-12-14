// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads the one licence allowlist and the build targets from deny.toml, so cargo-deny,
// tools/check-npm-licenses.mjs and tools/notices/generate.mjs (cargo-about) share them
// (CLAUDE.md "One allowlist", review 1.0 M14).

import { readFileSync } from 'node:fs';

const DENY = new URL('../deny.toml', import.meta.url);

/** The quoted strings of `key = [...]` in the `[table]` table of deny.toml. */
function denyList(table, key) {
  const toml = readFileSync(DENY, 'utf8');
  const escaped = table.replace(/[.[\]]/g, '\\$&');
  const body = new RegExp(`^\\[${escaped}\\]\\s*$([\\s\\S]*?)(?=^\\[|(?![\\s\\S]))`, 'm').exec(
    toml,
  )?.[1];
  const list = new RegExp(`^${key}\\s*=\\s*\\[([\\s\\S]*?)\\]`, 'm').exec(body ?? '')?.[1] ?? '';
  // Strip comments first: a comment may contain a quoted word.
  const ids = [...list.replace(/#.*$/gm, '').matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (ids.length === 0) throw new Error(`deny.toml: no [${table}].${key} list found`);
  return ids;
}

/** `[licenses].allow`: the SPDX ids that may ship. */
export const denyAllowlist = () => denyList('licenses', 'allow');

/** `[graph].targets`: the target triples of every shipped build. */
export const denyTargets = () => denyList('graph', 'targets');
