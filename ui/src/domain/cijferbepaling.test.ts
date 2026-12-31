// SPDX-License-Identifier: AGPL-3.0-or-later

// The cijferbepaling reaches the UI. The rules themselves are tested in
// crates/maatwerk-grades/tests/cijferbepaling.rs.

import { describe, expect, it } from 'vitest';
import { calcGrade, normGraph, normInfo } from './grades';
import type { EenNorm } from './types';

const CESUUR: EenNorm = { methode: 'cesuur', percentage: 60, cijfer: 5.5 };

describe('the cijferbepaling', () => {
  it('gives a grade, by a number as the n-term too', () => {
    expect(calcGrade(24, 40, CESUUR)).toBe(5.5);
    expect(calcGrade(20, 40, 1)).toBe(5.5);
    expect(calcGrade(20, 40, { methode: 'nterm', n_term: 1 })).toBe(5.5);
  });

  it('gives what a toets window shows', () => {
    expect(normInfo(CESUUR, 37)).toEqual({
      voldoendeVanaf: 22,
      laagste: 1,
      hoogste: 10,
      cesuurPunten: 22.2,
    });
    expect(normInfo({ methode: 'goed', punten: 4 }, 20)).toEqual({
      voldoendeVanaf: null,
      laagste: 1,
      hoogste: 5,
      cesuurPunten: null,
    });
    expect(normInfo(CESUUR, 0)).toBeNull();
  });

  it('gives the points of the graph', () => {
    const graph = normGraph({ methode: 'fout', punten: 2.5 }, 20);
    expect(graph).toHaveLength(41);
    expect([graph[0], graph[10], graph[40]]).toEqual([
      [0, 2],
      [5, 4],
      [20, 10],
    ]);
  });
});
