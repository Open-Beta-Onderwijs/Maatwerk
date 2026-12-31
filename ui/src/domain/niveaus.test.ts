// SPDX-License-Identifier: AGPL-3.0-or-later

// The levels of another taxonomie than RTTI reach the UI (M6 decision 53). The rules themselves
// are tested in crates/maatwerk-grades/tests/niveaus.rs.

import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from './attempts';
import { calcResults, examResultsMany, niveausOf } from './grades';
import {
  niveausByGradeGroup,
  pooledNiveaus,
  pooledRtti,
  rapportNiveaus,
  rapportTotals,
} from './statistics';
import type { Exam } from './types';

const OBIT: Exam = {
  id: 'o',
  n_term: 1,
  taxonomie: 'obit',
  questions: [
    { id: 'q1', max_points: 10, rtti: '', niveau: 'O' },
    { id: 'q2', max_points: 10, rtti: '', niveau: 'I' },
  ],
};
const RTTI: Exam = {
  id: 'r',
  n_term: 1,
  questions: [{ id: 'q1', max_points: 10, rtti: 'I' }],
};
const history: HistoryEntry[] = [
  { exam: OBIT, questionScores: { q1: 5, q2: 9 } },
  { exam: RTTI, questionScores: { q1: 4 } },
];

describe('the levels of a toets', () => {
  it('come from the taxonomie of the toets, one attempt or many', () => {
    const want = ['O 50', 'B NVT', 'I 90', 'T NVT'];
    const res = calcResults(OBIT, { q1: 5, q2: 9 });
    expect(niveausOf(res).map((n) => `${n.niveau} ${n.pct}`)).toEqual(want);
    expect(res.I).toBe('NVT');
    const rtti = niveausOf(calcResults(RTTI, { q1: 4 }));
    expect(rtti.map((n) => `${n.niveau} ${n.pct}`)).toEqual(['R NVT', 'T1 NVT', 'T2 NVT', 'I 40']);
    expect(niveausOf(calcResults({ ...OBIT, taxonomie: 'geen' }, { q1: 5 }))).toEqual([]);
    const many = examResultsMany([{ scores: { o: { q1: 5, q2: 9 } } }], [OBIT]);
    expect(many[0]?.[0]).toEqual(res);
  });

  it('are pooled per taxonomie, never the I of RTTI with the I of OBIT', () => {
    const pooled = pooledNiveaus(history);
    expect(pooled.map((p) => p.taxonomie)).toEqual(['rtti', 'obit']);
    const pctI = pooled.map((p) => p.niveaus.find((n) => n.niveau === 'I')?.pct);
    expect(pctI).toEqual([40, 90]);
    expect(pooledRtti(history).I).toEqual({ scored: 4, max: 10 });
  });

  it('are apart per taxonomie in the grade groups', () => {
    const groups = niveausByGradeGroup(history.map((h) => ({ ...h, grade: 4.6 })));
    expect(groups.map((g) => g.taxonomie)).toEqual(['rtti', 'obit']);
    expect(groups[1]?.groepen[1]?.map((n) => n.pct)).toEqual([50, 'NVT', 90, 'NVT']);
  });

  it('give the rapport every level, and nothing under RTTI', () => {
    const list = rapportNiveaus(OBIT, { q1: 5 });
    expect(list.map((n) => [n.niveau, n.pct, n.share])).toEqual([
      ['O', 50, 50],
      ['B', null, null],
      ['I', 0, 50],
      ['T', null, null],
    ]);
    expect(rapportTotals(OBIT, { q1: 5 }).I.max).toBe(0);
  });
});
