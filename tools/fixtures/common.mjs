// SPDX-License-Identifier: AGPL-3.0-or-later
// Helpers shared by the fixture generators (generate.mjs, demo.mjs): seeded PRNG, ids, writers.

import fs from 'node:fs';
import path from 'node:path';

// mulberry32: small, fast, good enough for fixtures.
export function prng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
  };
}

export const iso = (ms) => new Date(ms).toISOString();
export const meta = (ms, by, rev = 1) => ({
  rev,
  createdBy: by,
  createdAt: iso(ms),
  updatedBy: by,
  updatedAt: iso(ms + 86_400_000),
});
export const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
// Mirrors Store.makeExamId (store.js:757-763) for the ids written into fixtures.
export const examId = (subject, title, year) =>
  `${subject}-${slug(title)}-${year.replace('/', '-')}`;
export const groupId = (name, year) => `${slug(name)}-${year}`;

export function writeJson(root, rel, data) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(data, null, 2) + '\n');
}
export function writeText(root, rel, text) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, text);
}
export function copyFile(root, from, rel) {
  const abs = path.join(root, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.copyFileSync(from, abs);
}
