// SPDX-License-Identifier: AGPL-3.0-or-later

// Review 29c m7: the group overview's grade tooltip (decision 29).

import { describe, expect, it } from 'vitest';
import type { Exam, Observatie } from '../../domain/types';
import type { Cell, Column } from './model';
import { cellTip } from './resultaten';

const exam = { id: 't1', volgnummer: 301, title: 'Krachten', questions: [] } as unknown as Exam;
const col = (extra: Partial<Column> = {}): Column => ({
  original: exam,
  attempts: [exam],
  kind: 'toets' as Column['kind'],
  po: false,
  total: false,
  taxonomie: 'rtti',
  apart: false,
  diagnostic: false,
  inGraphs: true,
  obsIds: [],
  periode: '1',
  ...extra,
});
const cell = (extra: Partial<Cell> = {}): Cell => ({
  grade: 6.4,
  attempt: exam,
  resit: null,
  originalGrade: null,
  geenCijfer: false,
  obs: [],
  projectgroep: null,
  unplaced: false,
  entry: null,
  ...extra,
});
const obs = new Map<string, Observatie>([
  ['o2', { id: 'o2', naam: 'Zwaartekracht' } as Observatie],
  ['o1', { id: 'o1', naam: 'Eenheden' } as Observatie],
]);

describe('cellTip (decision 29)', () => {
  it('heads with the test and the grade; the observaties sorted by name, unknown ids left out', () => {
    const tip = cellTip(col(), cell({ obs: ['o2', 'o9', 'o1'] }), obs);
    expect(tip.head).toBe('301 Krachten: 6,4');
    expect(tip.obs?.map((o) => o.naam)).toEqual(['Eenheden', 'Zwaartekracht']);
  });

  it('a diagnostic test says it does not count; a cell without grade or observaties has none', () => {
    const tip = cellTip(col({ diagnostic: true }), cell({ grade: null }), obs);
    expect(tip.sub).toBe('Diagnostisch, telt niet mee');
    expect(tip.obs).toBeNull();
  });

  it('a PO names the projectgroep, or that the student is not placed', () => {
    expect(cellTip(col({ po: true }), cell({ projectgroep: 'A' }), obs).sub).toBe(
      'Praktische opdracht · projectgroep A',
    );
    expect(cellTip(col({ po: true }), cell({ unplaced: true }), obs).sub).toBe(
      'Niet ingedeeld in een projectgroep',
    );
  });
});
