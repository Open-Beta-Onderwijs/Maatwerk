#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later

// Puts two catalogue runs side by side in one HTML page, for the user's design check of a step
// (decision 242):
//
//   npm run catalogue:compare -w ui -- <before-dir> <after-dir> [page.html]
//
// Shots are paired by their name in each folder's index.txt (written by the catalogue), so a
// failed shot in one run does not shift the pairs. The page goes next to the two folders
// (compare.html in their parent) unless a path is given; it links the images, nothing is copied.
// Keep the folders in the scratchpad or another ignored place: nothing here is committed.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `001  Section › shot` lines -> [{ file, name }]. Exported for the test. */
export function readIndex(text) {
  return text
    .split('\n')
    .map((l) => /^(\d{3})\s+(.+)$/.exec(l.trimEnd()))
    .filter(Boolean)
    .map(([, n, name]) => ({ file: `${n}.png`, name }));
}

/** Pairs shots by name, in the order of the after run, then what only the before run has. */
export function pairShots(before, after) {
  const b = new Map(before.map((s) => [s.name, s.file]));
  const a = new Map(after.map((s) => [s.name, s.file]));
  const pairs = after.map((s) => ({ name: s.name, before: b.get(s.name) ?? null, after: s.file }));
  for (const s of before)
    if (!a.has(s.name)) pairs.push({ name: s.name, before: s.file, after: null });
  return pairs;
}

const esc = (s) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The HTML page; `beforeUrl` and `afterUrl` are the folders relative to the page. */
export function renderPage(pairs, beforeUrl, afterUrl) {
  const img = (dir, file) =>
    file
      ? `<a href="${esc(`${dir}/${file}`)}"><img src="${esc(`${dir}/${file}`)}" alt=""></a>`
      : '<p class="none">(geen shot)</p>';
  const rows = pairs
    .map(
      (p) =>
        `<section><h2>${esc(p.name)}</h2><div class="pair">` +
        `<figure><figcaption>voor</figcaption>${img(beforeUrl, p.before)}</figure>` +
        `<figure><figcaption>na</figcaption>${img(afterUrl, p.after)}</figure></div></section>`,
    )
    .join('\n');
  return `<!DOCTYPE html>
<html lang="nl"><head><meta charset="utf-8"><title>Catalogus: voor en na</title>
<style>
body{font:14px system-ui,sans-serif;margin:16px;background:#f4f4f5;color:#18181b}
h1{font-size:18px}h2{font-size:14px;margin:24px 0 6px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}
figure{margin:0;background:#fff;padding:6px;border:1px solid #d4d4d8}
figcaption{font-weight:600;margin-bottom:4px}img{width:100%;height:auto;display:block}
.none{color:#71717a;font-style:italic}
</style></head><body>
<h1>Catalogus: voor en na (${pairs.length} shots)</h1>
${rows}
</body></html>
`;
}

function main() {
  const [beforeArg, afterArg, pageArg] = process.argv.slice(2);
  if (!beforeArg || !afterArg) {
    console.error('usage: catalogue-compare <before-dir> <after-dir> [page.html]');
    process.exit(2);
  }
  const base = process.env.INIT_CWD ?? process.cwd();
  const before = resolve(base, beforeArg);
  const after = resolve(base, afterArg);
  for (const d of [before, after])
    if (!existsSync(resolve(d, 'index.txt'))) {
      console.error(`catalogue-compare: no index.txt in ${d} (run the catalogue with --out)`);
      process.exit(2);
    }
  const page = pageArg ? resolve(base, pageArg) : resolve(dirname(after), 'compare.html');
  const pairs = pairShots(
    readIndex(readFileSync(resolve(before, 'index.txt'), 'utf8')),
    readIndex(readFileSync(resolve(after, 'index.txt'), 'utf8')),
  );
  const url = (d) => relative(dirname(page), d).split('\\').join('/') || '.';
  writeFileSync(page, renderPage(pairs, url(before), url(after)));
  console.log(`catalogue-compare: ${pairs.length} pairs in ${page}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
