// SPDX-License-Identifier: AGPL-3.0-or-later
// Link check over the live Markdown files (step 56, milestone close-out): every relative link
// and every anchor must resolve. `docs/archive/` keeps its old links on purpose and is skipped.
//
//   node tools/check-links.mjs        (exit 1 and a list when a link is broken)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Vendored Typst packages, kept byte-for-byte (their links point at their own repositories).
const VENDORED = 'crates/maatwerk-core/assets/';

/** The anchor GitHub gives a heading: lower case, punctuation dropped, spaces to dashes. */
export function slugify(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/** Markdown without fenced code blocks and inline code, so examples are not checked. */
function stripCode(text) {
  return text
    .replace(/^[ \t]*(```|~~~)[^\n]*\n[\s\S]*?^[ \t]*\1[^\n]*$/gm, '')
    .replace(/`[^`\n]*`/g, '');
}

/** The anchors of a Markdown text, with GitHub's -1, -2 suffixes for repeated headings. */
export function anchorsOf(text) {
  const seen = new Map();
  const anchors = new Set();
  for (const m of stripCode(text).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = slugify(m[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    anchors.add(n ? `${base}-${n}` : base);
  }
  for (const m of text.matchAll(/<a\s+(?:name|id)="([^"]+)"/g)) anchors.add(m[1]);
  return anchors;
}

/** The link targets of a Markdown text: inline links, images and reference definitions. */
export function linksOf(text) {
  const body = stripCode(text);
  const out = [];
  for (const m of body.matchAll(/!?\[[^\]\n]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g))
    out.push(m[1]);
  const definition =
    /^ {0,3}\[[^\]]+\]:[ \t]*<?(\S+?)>?(?:[ \t]+("[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/gm;
  for (const m of body.matchAll(definition)) out.push(m[1]);
  return out;
}

function main() {
  const files = execFileSync('git', ['ls-files', '*.md', '**/*.md'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((f) => f && !f.startsWith('docs/archive/') && !f.startsWith(VENDORED));
  const cache = new Map();
  const anchorsFor = (abs) => {
    if (!cache.has(abs)) cache.set(abs, anchorsOf(fs.readFileSync(abs, 'utf8')));
    return cache.get(abs);
  };
  const broken = [];
  for (const file of new Set(files)) {
    const abs = path.join(ROOT, file);
    if (!fs.existsSync(abs)) continue;
    for (const target of linksOf(fs.readFileSync(abs, 'utf8'))) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // http:, https:, mailto:
      const [rawPath, anchor] = target.split('#');
      const dest = rawPath ? path.resolve(path.dirname(abs), decodeURI(rawPath)) : abs;
      if (!fs.existsSync(dest)) {
        broken.push(`${file}: ${target} (missing file)`);
      } else if (
        anchor &&
        dest.endsWith('.md') &&
        !anchorsFor(dest).has(decodeURI(anchor).toLowerCase())
      ) {
        broken.push(`${file}: ${target} (missing anchor)`);
      }
    }
  }
  if (broken.length) {
    console.error(`${broken.length} broken link(s):\n${broken.join('\n')}`);
    process.exit(1);
  }
  console.log(`Links OK (${files.length} Markdown files).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
