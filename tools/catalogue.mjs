#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later

// Runs the screen catalogue (ui/e2e/catalogue.spec.ts) with options:
//
//   npm run catalogue -w ui -- [--views <tags>] [--out <dir>]
//
// --views  comma-separated section tags (toetsen,po,…; see the `tag:` of each section in
//          catalogue.spec.ts). Without it every section runs.
// --out    the folder for the shots (relative to where npm was started). Without it
//          ~/Pictures/maatwerk-shots/<date>.
//
// Other arguments go to Playwright as they are. Needs target/release/maatwerk-cli (PowerShell:
// `cargo build --release -p maatwerk-cli`).

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Parses the arguments; exported for the test. */
export function parseArgs(argv) {
  const out = { views: [], out: null, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const [flag, inline] = a.includes('=') ? a.split(/=(.*)/s) : [a, undefined];
    if (flag === '--views' || flag === '--out') {
      const value = inline ?? argv[++i];
      if (!value) throw new Error(`${flag} needs a value`);
      if (flag === '--views')
        out.views.push(
          ...value
            .split(',')
            .map((v) => v.trim().replace(/^@/, ''))
            .filter(Boolean),
        );
      else out.out = value;
    } else out.rest.push(a);
  }
  for (const v of out.views)
    if (!/^[a-z0-9-]+$/.test(v)) throw new Error(`not a section tag: ${v}`);
  return out;
}

/** The Playwright --grep for the chosen sections; `reset` always runs (it clears the folder). */
export function grepFor(views) {
  return views.length ? `@reset|${views.map((v) => `@${v}\\b`).join('|')}` : null;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`catalogue: ${e.message}`);
    process.exit(2);
  }
  const ui = fileURLToPath(new URL('../ui/', import.meta.url));
  const env = { ...process.env };
  if (args.out) env.CATALOGUE_OUT = resolve(process.env.INIT_CWD ?? process.cwd(), args.out);
  // Playwright's CLI through node, not npx: no shell, so `|` in the grep stays an argument.
  const cli = createRequire(new URL('../ui/package.json', import.meta.url)).resolve(
    '@playwright/test/cli',
  );
  const pw = [cli, 'test', '-c', 'playwright.catalogue.config.ts'];
  const grep = grepFor(args.views);
  if (grep) pw.push('--grep', grep);
  pw.push(...args.rest);
  const r = spawnSync(process.execPath, pw, { cwd: ui, env, stdio: 'inherit' });
  if (env.CATALOGUE_OUT) console.log(`catalogue: shots in ${env.CATALOGUE_OUT}`);
  process.exit(r.status ?? 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
