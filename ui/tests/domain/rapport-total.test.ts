// SPDX-License-Identifier: AGPL-3.0-or-later

// The rapport of an "alleen puntentotaal" exam (F-37, decision 99, step 47b.5): rows P, B, D
// without RTTI, the leeradvies only from observaties, and `examInfo.total` for the template. Its
// output is the data of the Typst golden `rapport-total` (the Rust test renders it).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { legeTeksten } from '../../src/domain/niveau-teksten';
import { buildRapportData, normaliseForTypst } from '../../src/domain/rapport';
import { totalQuestions } from '../../src/domain/total-exam';
import type { Exam, Observatie, ScoreRecord, Student } from '../../src/domain/types';

const CASE_DIR = fileURLToPath(
  new URL('../../../tests/golden/typst/rapport-total/', import.meta.url),
);
const RULE =
  'Step 47b: rapport of an "alleen puntentotaal" exam (ui/tests/domain/rapport-total.test.ts): P, B, D rows, no RTTI';

const exam = {
  id: 'pt',
  title: 'Puntentoets H3',
  subject: 'nat',
  jaarlaag: '3',
  n_term: 1,
  structureMode: 'total',
  questions: totalQuestions(28, 4, 0),
} as unknown as Exam;

const observaties: Observatie[] = [
  {
    id: 'o1',
    naam: 'Rekenfouten',
    icon: '±',
    uitleg: 'Controleer je berekening.',
    leeradvies: 'Schat eerst de uitkomst.',
  } as Observatie,
];

const students: Student[] = [
  { id: '900201', voornaam: 'Noa', achternaam: 'Bakker', stamklas: '3a' },
  { id: '900202', voornaam: 'Jens', achternaam: 'Visser', stamklas: '3a' },
  { id: '900203', voornaam: 'Lina', achternaam: 'Smit', stamklas: '3a' },
];

const records: Record<string, ScoreRecord> = {
  // Over the maximum with bonus points.
  '900201': { scores: { pt: { P: 27, B: 3 } } },
  // P only, with an observatie.
  '900202': { scores: { pt: { P: 14 } }, observations: { pt: ['o1'] } },
  // An overwritten grade without scores.
  '900203': { overrides: { pt: { cijfer: 6.5, berekend: null } } },
};

function build(e: Exam = exam) {
  const advies = legeTeksten('rtti');
  advies.uitleg.R = 'Uitleg R';
  advies.leeradvies.R!.laag = 'R laag.';
  return buildRapportData({
    exam: e,
    students,
    groups: [{ id: 'g', name: '3a nat', jaarlaag: '3', student_ids: students.map((s) => s.id) }],
    recordOf: (s) => records[s.id],
    observaties,
    adviesData: advies,
  });
}

describe('rapport of an "alleen puntentotaal" exam', () => {
  const { studentData, examInfo } = build();
  const [noa, jens, lina] = ['900201', '900202', '900203'].map((id) =>
    studentData.find((s) => s.student_nr === id)!,
  );

  it('marks the exam as total for the template', () => {
    expect(examInfo.total).toBe(true);
    expect(examInfo.global_max_points).toBe(28);
    expect(build({ ...exam, structureMode: undefined } as Exam).examInfo.total).toBe(false);
  });

  it('has the rows P and B by id, without the 0-point D row and without RTTI', () => {
    expect(noa!.vragen.map((v) => [v.label, v.kind, v.rtti, v.score, v.max])).toEqual([
      ['P', 'normal', '', 27, 28],
      ['B', 'bonus', '', 3, 4],
    ]);
    expect(noa).toMatchObject({ score: 30, max_score: 28, grade_only: false });
    // An empty B is not entered.
    expect(jens!.vragen[1]).toMatchObject({ label: 'B', score: null });
  });

  it('gives leeradvies only from observaties', () => {
    expect(noa!.leeradvies_rows).toEqual([]);
    expect(jens!.leeradvies_rows).toEqual([
      { cat: '±', score_str: '', advies: 'Schat eerst de uitkomst.' },
    ]);
    expect(lina).toMatchObject({ grade: '6,5', grade_only: true, vragen: [] });
  });

  it('is the data of the rapport-total Typst golden', () => {
    const args = normaliseForTypst(['pt', studentData, examInfo]);
    if (process.env.MAATWERK_WRITE_TOTAL_CASE) {
      mkdirSync(CASE_DIR, { recursive: true });
      const old = existsSync(`${CASE_DIR}case.json`)
        ? JSON.parse(readFileSync(`${CASE_DIR}case.json`, 'utf8'))
        : {};
      const kase = {
        format: 1,
        id: 'rapport-total',
        path: 'A',
        rule: RULE,
        reference: { typst: '0.14.2', ppi: 50 },
        call: { channel: 'renderRapportPdf', args },
        result: { success: true },
        ...(old.port ? { port: old.port, pdf: old.pdf, png: old.png } : {}),
      };
      writeFileSync(`${CASE_DIR}case.json`, `${JSON.stringify(kase, null, 2)}\n`);
    }
    const kase = JSON.parse(readFileSync(`${CASE_DIR}case.json`, 'utf8'));
    expect(kase.call.args).toEqual(args);
  });
});
