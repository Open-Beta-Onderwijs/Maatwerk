// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { needs16 } from './mock-beoordeling';

// The same cases as `crates/maatwerk-core/src/beoordeling/tests.rs`.
describe('needs16 (M6 decision 87)', () => {
  const exam = '2026-2027/exams/e1.json';
  const scores = '2026-2027/scores/wi/101.json';

  it('is what 1.5 does not know', () => {
    const cases: [string, unknown][] = [
      [exam, { taxonomie: 'geen' }],
      [exam, { norm: { methode: 'goed', punten: 4 } }],
      [exam, { questions: [{ id: 'q1', rtti: '', niveau: 'O' }] }],
      [exam, { opdrachtenCijfer: [{ id: 'c1', onder: 5.5, voor: 'vwo' }] }],
      [scores, { overrides: { e1: { apart: { havo: { cijfer: 7 } } } } }],
      ['berichten/toets_x/m1.json', { tags: [{ kind: 'vraag', niveau: 'I' }] }],
    ];
    for (const [rel, data] of cases) expect(needs16(rel, data), rel).toBe(true);
  });

  it('is nothing that 1.5 keeps', () => {
    const cases: [string, unknown][] = [
      [exam, { taxonomie: null, norm: null, questions: [{ id: 'q1', rtti: 'R' }] }],
      [exam, null],
      [scores, { overrides: { e1: { cijfer: 6, berekend: 5.5 } } }],
      ['school.json', { secties: { wi: { taxonomie: { 1025: 'bloom' } } } }],
      ['templates/obit/1025_4.json', { uitleg: { O: 'Leren' } }],
      ['rubrics/r.json', { norm: 1 }],
    ];
    for (const [rel, data] of cases) expect(needs16(rel, data), rel).toBe(false);
  });
});
