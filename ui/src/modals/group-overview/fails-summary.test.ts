// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { DEFAULT_FORMAT } from '../../domain/numbers';
import { verdelingHtml } from './charts';
import { failsSummary, type GroupModel, type Row } from './model';

// "2 onvoldoende (9%)" in the overview subtitle and the jaarlaag class rows (user, 2026-12-11).
const shown = (x: number) => ({ raw: x, shown: x, fails: x < 5.5 });
const row = (year: number | null, se: number | null = null) =>
  ({
    year: year === null ? null : shown(year),
    se: se === null ? null : shown(se),
  }) as Row;
const model = (rows: Row[], showSe = false) =>
  ({ rows, showSe, formats: { r: DEFAULT_FORMAT, se: DEFAULT_FORMAT } }) as GroupModel;

describe('failsSummary', () => {
  it('counts the shown year averages below 5,5, the percentage of those with an average', () => {
    const m = model([row(5.4), row(6), row(4.1), row(null), row(8)]);
    expect(failsSummary(m)).toBe('2 onvoldoende (50%)');
  });

  it('only the given rows (a jaarlaag class)', () => {
    const m = model([row(5.4), row(6), row(4.1)]);
    expect(failsSummary(m, [1, 2])).toBe('1 onvoldoende (50%)');
    expect(failsSummary(m, [1])).toBe('0 onvoldoende (0%)');
  });

  it('upper school: R and SE, labelled; a part without averages is left out', () => {
    expect(failsSummary(model([row(5, 6), row(7, 5.2), row(8, 4)], true))).toBe(
      'R: 1 onvoldoende (33%) · SE: 2 onvoldoende (67%)',
    );
    expect(failsSummary(model([row(5), row(7)], true))).toBe('R: 1 onvoldoende (50%)');
  });

  it('empty without any average', () => {
    expect(failsSummary(model([row(null)]))).toBe('');
    expect(failsSummary(model([]))).toBe('');
  });
});

describe('verdelingHtml (decision 195)', () => {
  it('the Groepen Cijferverdeling cards stay singular', () => {
    const m = {
      columns: [{ original: { id: 'e1', title: 'T1' } }],
      rows: [5.4, 7, 3].map((g) => ({ cells: [{ grade: g }] })),
    } as unknown as GroupModel;
    // Without the tags: the word has one of its own, to be shortened (utils/krap.ts).
    expect(verdelingHtml(m).replace(/<[^>]*>/g, '')).toContain('· 2 onvoldoende (67%)');
  });
});
