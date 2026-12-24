// SPDX-License-Identifier: AGPL-3.0-or-later

// The results of the public demo's school (M3 decision 114): the averages of the group cards, by
// the grade rules, on the `demo` fixture. Wiskunde is hard: no group averages above 6,8, and
// onvoldoendes are common.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generate } from '../../tools/fixtures/generate.mjs';
import { vakNumbers } from '../src/bridge/mock/mock-numbers';
import { readFormats, type VakNumbers } from '../src/domain/numbers';
import { setRubricLookup } from '../src/domain/po';
import { normaliseRubric } from '../src/domain/rubric';
import { readJson } from './numbers-compare';

/** The highest group average (user: "~6.5-6.8"), of the year and of the SE. */
const HIGHEST = 6.8;

interface GroupFile {
  id: string;
  name: string;
}
interface DemoYear {
  year: string;
  groups: GroupFile[];
  numbers: VakNumbers;
}

let root = '';
const years: DemoYear[] = [];

/** The folder as the numbers read it; each folder once, as every year reads all of them. */
function filesOf(data: string) {
  const dirs = new Map<string, { name: string; data: any }[]>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  return {
    read: (rel: string) => readJson(path.join(data, rel)),
    readAll: (dir: string) => {
      let files = dirs.get(dir);
      if (!files) {
        files = fs
          .readdirSync(path.join(data, dir))
          .map((name) => ({ name, data: readJson(path.join(data, dir, name)) }));
        dirs.set(dir, files);
      }
      return files;
    },
    years: () =>
      fs
        .readdirSync(data)
        .filter((n) => /^\d{4}-\d{4}$/.test(n))
        .sort()
        .reverse(),
  };
}

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'maatwerk-demo-results-'));
  generate('demo', root);
  const files = filesOf(root);
  const rubrics = files.readAll('rubrics').map((f) => normaliseRubric(f.data));
  setRubricLookup((id, subject) => rubrics.find((r) => r.id === id && r.subject === subject));
  for (const year of files.years())
    years.push({
      year,
      groups: files.readAll(`${year}/groups`).map((f) => f.data as GroupFile),
      numbers: vakNumbers(files, year, 'wi', readFormats(files.read('instellingen.json'))),
    });
}, 120_000);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('the results of the demo (M3 decision 114)', () => {
  it('no group of any year averages above 6,8, for the rapport or the SE', () => {
    expect(years).toHaveLength(6);
    const high: string[] = [];
    let cards = 0;
    for (const { year, groups, numbers } of years)
      for (const g of groups) {
        const n = numbers.groups[g.id]!;
        cards++;
        for (const [what, s] of [
          ['rapport', n.year],
          ['SE', n.upper ? n.se : null],
        ] as const)
          if (s && s.mean > HIGHEST) high.push(`${year} ${g.name} ${what} ${s.mean.toFixed(2)}`);
        expect(n.year, `${year} ${g.name}`).not.toBeNull();
      }
    expect(cards).toBe(6 * 41);
    expect(high).toEqual([]);
  });

  it('onvoldoendes are common, and there are strong students and weak ones', () => {
    for (const { year, numbers } of years) {
      const averages = Object.values(numbers.groups).map((g) => g.year!);
      const fails = averages.reduce((a, s) => a + s.fails * s.n, 0);
      const share = fails / averages.reduce((a, s) => a + s.n, 0);
      expect(share, year).toBeGreaterThan(20);
      expect(share, year).toBeLessThan(45);
      const students = Object.values(numbers.students).flatMap((s) => s.average?.shown ?? []);
      expect(students.filter((a) => a >= 8).length, year).toBeGreaterThan(20);
      expect(students.filter((a) => a < 4.5).length, year).toBeGreaterThan(20);
    }
  });
});
