// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Exam, Observatie, ScoreRecord, Student } from '../../domain/types';
import { examScoresCsv, poScoresCsv } from './csv-export';

const exam: Exam = {
  id: 't',
  subject: 'nat',
  jaarlaag: '2',
  n_term: 1,
  structureMode: 'alpha',
  questions: [
    { id: 'q1', max_points: 2, rtti: 'R', section: '1', number: 'a' },
    { id: 'q2', max_points: 3, rtti: 'T1', section: '1', number: 'b' },
    { id: 'q3', max_points: 4, rtti: 'I', section: '2', number: 'a' },
  ],
};
const obs = [{ id: 'o1', naam: 'Netjes; verzorgd', icon: '✨' }] as Observatie[];
const st = (id: string, voornaam: string, achternaam: string) =>
  ({ id, voornaam, achternaam }) as Student;
const rec = (scores: Record<string, number | null>, o: string[] = []): ScoreRecord =>
  ({ scores: { t: scores }, observations: { t: o } }) as unknown as ScoreRecord;

const parse = (csv: string) =>
  csv
    .replace(/^\uFEFF/, '')
    .trimEnd()
    .split('\r\n')
    .map((l) => l.split(';'));

describe('Scores exporteren naar CSV (user, 2026-12-10)', () => {
  const csv = examScoresCsv(
    exam,
    [
      {
        name: '2anat',
        students: [st('11', 'Anna', 'Bakker'), st('12', 'Bo', 'Vries')],
        records: [rec({ q1: 2, q2: 1.5, q3: 3 }, ['o1']), rec({ q1: 1, q2: 3, q3: null })],
      },
      {
        name: '2bnat',
        students: [st('21', 'Cas', 'Smit')],
        records: [rec({ q1: 2, q2: 2, q3: 4 })],
      },
    ],
    obs,
  );
  const rows = parse(csv);

  it('starts with a BOM and has the four header rows', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(rows[0]!.slice(0, 6)).toEqual(['Groep', '#', 'Naam', 'R', 'T1', 'I']);
    expect(rows[1]!.slice(3, 6)).toEqual(['2', '3', '4']);
    expect(rows[2]!.slice(3, 6)).toEqual(['1', '1', '2']);
    // A lone question (2a) reads "2" in the table: its Vraag cell is empty.
    expect(rows[3]).toEqual([
      'Groep',
      '#',
      'Naam',
      'a',
      'b',
      '',
      '',
      '"Netjes',
      ' verzorgd"',
      '',
      'Totaal',
      'Cijfer',
      '',
      'R%',
      'T1%',
      'T2%',
      'I%',
    ]);
    // The Totaal column's maximum in the points row.
    expect(rows[1]![9]).toBe('9');
  });

  it('has a row per student with the group first, x for an observatie, N for not made', () => {
    expect(rows[4]!.slice(0, 9)).toEqual([
      '2anat',
      '11',
      'Anna Bakker',
      '2',
      '1,5',
      '3',
      '',
      'x',
      '',
    ]);
    expect(rows[4]![9]).toBe('6,5');
    expect(rows[5]![5]).toBe('N');
    expect(rows[6]![0]).toBe('2bnat');
  });

  it('ends with Gemiddelde and STD per group and over all groups', () => {
    const labels = rows.slice(8).map((r) => `${r[0]}/${r[2]}`);
    expect(labels).toEqual([
      '2anat/Gemiddelde',
      '2anat/STD',
      '2bnat/Gemiddelde',
      '2bnat/STD',
      'Alle groepen/Gemiddelde',
      'Alle groepen/STD',
    ]);
    // The observatie column of a Gemiddelde row: how many have it.
    expect(rows[8]![7]).toBe('1');
  });

  it('two marks: a column each, empty for a student without it (M6.3 f)', () => {
    const cesuur = { percentage: 50, cijfer: 5.5 };
    const twee = {
      ...exam,
      taxonomie: 'geen',
      norm: { methode: 'cesuur', apart: { havo: cesuur, vwo: { ...cesuur, percentage: 60 } } },
    } as Exam;
    const uit = parse(
      examScoresCsv(
        twee,
        [
          {
            name: 'hv',
            students: [st('11', 'Anna', 'Bakker')],
            records: [rec({ q1: 2, q2: 1, q3: 1.5 })],
            marks: [['havo', 'vwo']],
          },
          {
            name: 'v',
            students: [st('21', 'Cas', 'Smit')],
            records: [rec({ q1: 2, q2: 3, q3: 4 })],
            marks: [['vwo']],
          },
        ],
        [],
      ),
    );
    expect(uit[3]!.slice(6)).toEqual(['', 'Totaal', 'Cijfer havo', 'Cijfer vwo', '']);
    expect(uit[4]!.slice(7)).toEqual(['4,5', '5,5', '4,8', '']);
    expect(uit[5]!.slice(7)).toEqual(['9', '', '10,0', '']);
    // Every row that is not blank has the same number of columns.
    expect(new Set(uit.map((r) => r.length).filter((n) => n > 1))).toEqual(new Set([11]));
  });

  it('PO: categories with their maximum, Punten and Cijfer statistics', () => {
    const po = parse(
      poScoresCsv(
        [{ naam: 'Theorie', max: 8 }],
        [
          {
            klas: '3a',
            id: '1',
            naam: 'A',
            projectgroep: 'Valtoren',
            scores: [6],
            punten: 6,
            groep: -0.5,
            eigen: 0,
            cijfer: 7.2,
          },
          {
            klas: '3b',
            id: '2',
            naam: 'B',
            projectgroep: 'Valtoren',
            scores: [null],
            punten: null,
            groep: 0,
            eigen: 0,
            cijfer: null,
          },
        ],
      ),
    );
    expect(po[0]).toEqual([
      'Groep',
      '#',
      'Naam',
      'Projectgroep',
      'Theorie',
      'Punten',
      'Groep ±',
      'Eigen ±',
      'Cijfer',
    ]);
    expect(po[1]![4]).toBe('8');
    expect(po[2]).toEqual(['3a', '1', 'A', 'Valtoren', '6', '6', '-0,5', '0', '7,2']);
    expect(po.slice(5).map((r) => `${r[0]}/${r[2]}`)).toContain('Alle groepen/Gemiddelde');
  });

  it('guards text cells against Excel formulas, not number cells (review 1.0 m6)', () => {
    const po = parse(
      poScoresCsv(
        [{ naam: '=SUM(A1)', max: 8 }],
        [
          {
            klas: '+3a',
            id: '-1',
            naam: '@HYPERLINK("x")',
            projectgroep: '-Valtoren',
            scores: [-2],
            punten: 6,
            groep: -0.5,
            eigen: -1,
            cijfer: 7.2,
          },
        ],
      ),
    );
    expect(po[0]![4]).toBe("'=SUM(A1)");
    // The quote prefix goes inside the CSV quotes the `"` needs. A plain number ("-1") is no
    // formula and stays as it is.
    expect(po[2]!.slice(0, 4)).toEqual(["'+3a", '-1', `"'@HYPERLINK(""x"")"`, "'-Valtoren"]);
    expect(po[2]!.slice(4, 8)).toEqual(['-2', '6', '-0,5', '-1']);
  });
});
