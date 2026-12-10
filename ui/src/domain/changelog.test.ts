// SPDX-License-Identifier: AGPL-3.0-or-later

import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  entriesSince,
  itemHtml,
  parseChangelog,
  parseDutchDate,
  recentEntries,
} from './changelog';

const MD = `# Wat is nieuw

Inleiding.

## 0.47.0 (5 maart 2027)

- Nieuw: **vet** en <tag>.
- Een lange regel
  die verder gaat.

## 0.46.4 (10 december 2026)

- Vier.

## 0.46.3 (1 september 2026)

* Drie.
`;

describe('Wat is nieuw (decision 190)', () => {
  const entries = parseChangelog(MD);

  it('reads versions, dates and bullets, continued lines joined', () => {
    expect(entries.map((e) => [e.version, e.date])).toEqual([
      ['0.47.0', '2027-03-05'],
      ['0.46.4', '2026-12-10'],
      ['0.46.3', '2026-09-01'],
    ]);
    expect(entries[0]!.items).toEqual([
      'Nieuw: **vet** en <tag>.',
      'Een lange regel die verder gaat.',
    ]);
    expect(itemHtml(entries[0]!.items[0]!)).toBe('Nieuw: <strong>vet</strong> en &lt;tag&gt;.');
    expect(parseDutchDate('31 februarie 2026')).toBeNull();
  });

  it('compares versions numerically', () => {
    expect(compareVersions('0.46.10', '0.46.9')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
  });

  it('after a login: every version since the last seen, up to the current; first time only the current', () => {
    const v = (list: { version: string }[]) => list.map((e) => e.version);
    expect(v(entriesSince(entries, '0.46.2', '0.46.4'))).toEqual(['0.46.4', '0.46.3']);
    expect(v(entriesSince(entries, '0.46.3', '0.47.0'))).toEqual(['0.47.0', '0.46.4']);
    expect(v(entriesSince(entries, null, '0.46.4'))).toEqual(['0.46.4']);
    expect(v(entriesSince(entries, '0.46.4', '0.46.4'))).toEqual([]);
  });

  it('the menu shows only versions of the last three months', () => {
    const v = (today: string, current = '0.47.0') =>
      recentEntries(entries, current, today).map((e) => e.version);
    expect(v('2026-12-10', '0.46.4')).toEqual(['0.46.4']);
    expect(v('2027-03-06')).toEqual(['0.47.0', '0.46.4']);
    expect(v('2027-03-11')).toEqual(['0.47.0']);
    expect(v('2027-03-11', '0.46.4')).toEqual([]);
    expect(v('2026-11-30', '0.46.3')).toEqual(['0.46.3']);
    expect(v('2026-12-02', '0.46.3')).toEqual([]);
  });

  it('the bundled changelog parses and has a dated section for this version', () => {
    const md = fs.readFileSync(new URL('../changelog/wat-is-nieuw.md', import.meta.url), 'utf8');
    const all = parseChangelog(md);
    const version = JSON.parse(
      fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ).version as string;
    const own = all.find((e) => e.version === version);
    expect(own, `a section "## ${version} (<datum>)" in wat-is-nieuw.md`).toBeDefined();
    expect(own!.date).not.toBeNull();
    expect(own!.items.length).toBeGreaterThan(0);
    for (const e of all) expect(e.date, e.version).not.toBeNull();
  });
});
