// SPDX-License-Identifier: AGPL-3.0-or-later

// "Scores exporteren naar CSV" (user, 2026-12-10): the Scores invoeren table of a test, or the
// PO table, as a CSV for Excel (semicolon, decimal comma, UTF-8 with BOM). One header block on
// top, a row per student with its group first, then Gemiddelde and STD per group and over all
// groups. Every number is the table's own (domain/scoregrid, the grade rules); this file only
// lays them out.

import { formatFixed, formatGrade, formatNumber } from '../../domain/format';
import { calcResults } from '../../domain/grades';
import { examStructureMode, loneQuestionIds } from '../../domain/question-structure';
import {
  computedColumns,
  levelLetters,
  markColumns,
  type GridCell,
  type GridData,
} from '../../domain/scoregrid';
import { stats } from '../../domain/statistics';
import { niveauVan, taxonomieVan } from '../../domain/taxonomie';
import { isTotalExam } from '../../domain/total-exam';
import type { Exam, Niveau, Observatie, ScoreRecord, Student } from '../../domain/types';
import { scoreGridData } from './grid-data';
import { gridMarks } from './roster';

const SEP = ';';
const BOM = String.fromCharCode(0xfeff);

/** A number cell as `formatNumber`/`formatFixed` write it: "-0,5", "12", "1e-7". */
const NUMBER = /^[-+]?\d+(,\d+)?(e[-+]?\d+)?$/i;

/**
 * One field. A text cell starting with `=`, `+`, `-` or `@` gets a `'` in front, so Excel does
 * not run it as a formula (review 1.0 m6); a number cell ("-0,5") is no formula and stays as it
 * is. Then quoted when it holds the separator, a quote or a line break.
 */
function field(raw: string): string {
  const v = /^[=+\-@]/.test(raw) && !NUMBER.test(raw) ? `'${raw}` : raw;
  return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function toCsv(rows: readonly (readonly string[])[]): string {
  return BOM + rows.map((r) => r.map(field).join(SEP)).join('\r\n') + '\r\n';
}

/** The points of a Totaal cell ("23 / 28", "30 / 28 (+)") without the maximum. */
const points = (v: GridCell | undefined): string =>
  typeof v === 'string' ? (v.split(' / ')[0] ?? '').trim() : '';

/** A percentage cell ("75%", "NVT") without the % sign. */
const pct = (v: GridCell | undefined): string =>
  typeof v === 'string' ? v.replace('%', '').trim() : '';

const text = (v: GridCell | undefined): string => (typeof v === 'string' ? v : '');

/** One group of the export: its name, students (in table order) and their score files. */
export interface CsvGroup {
  name: string;
  students: readonly Student[];
  records: readonly (ScoreRecord | null | undefined)[];
  /** With two marks: which of them each student gets. */
  marks?: Niveau[][] | null;
}

/**
 * The CSV of a test's Scores invoeren table. Columns: Groep, #, Naam, the questions, empty,
 * the observaties (an x when given), empty, Totaal, Cijfer, empty, R%, T1%, T2%, I%; with two marks
 * a Cijfer per mark, and the levels of the taxonomie of the toets. Header rows: the level, points
 * (the Totaal column the maximum), Opgave, Vraag (with the column names).
 */
export function examScoresCsv(
  exam: Exam,
  groups: readonly CsvGroup[],
  obs: readonly Observatie[],
): string {
  const N = exam.questions.length;
  const O = obs.length;
  // The same columns for every group: each mark that a student of one of them has.
  const all = gridMarks(groups.some((g) => g.marks) ? groups.flatMap((g) => g.marks ?? []) : null);
  const marksOf = (perRow: Niveau[][] | null | undefined) =>
    all && { niveaus: all.niveaus, perRow: perRow ?? [] };
  const at = computedColumns(exam, { marks: all }, O);
  const letters = levelLetters(exam);
  const taxonomie = taxonomieVan(exam);
  const total = isTotalExam(exam);
  const lone = loneQuestionIds(exam.questions, examStructureMode(exam));
  const obsBlank = O > 0 ? [...Array<string>(O).fill(''), ''] : [];
  const tailBlank = ['', ...at.grades, '', ...letters].map(() => '');
  // The maximum the Totaal column shows (normal questions, B4), from the grade rules.
  const { normalMax } = calcResults(exam, {});

  const head = (lead: string[], perQ: (q: Exam['questions'][number]) => string) => [
    ...lead,
    ...exam.questions.map(perQ),
    '',
    ...obsBlank,
  ];
  const rows: string[][] = [
    [...head(['Groep', '#', 'Naam'], (q) => (total ? '' : niveauVan(q, taxonomie))), ...tailBlank],
    [
      ...head(['', '', ''], (q) => formatNumber(q.max_points)),
      formatNumber(normalMax),
      ...tailBlank.slice(1),
    ],
    [...head(['', '', ''], (q) => (total ? '' : String(q.section ?? ''))), ...tailBlank],
    [
      'Groep',
      '#',
      'Naam',
      ...exam.questions.map((q) => (total ? q.id : lone.has(q.id) ? '' : String(q.number ?? ''))),
      '',
      ...(O > 0 ? [...obs.map((o) => o.naam ?? ''), ''] : []),
      'Totaal',
      ...markColumns({ marks: all }).map((n) => (n ? `Cijfer ${n}` : 'Cijfer')),
      '',
      ...letters.map((l) => `${l}%`),
    ],
  ];

  /** A grid row as CSV cells after `lead` (the group name, or the group and the row's label). */
  const line = (lead: string, row: GridCell[], summary: boolean): string[] => [
    lead,
    summary ? '' : text(row[0]),
    text(row[1]),
    ...exam.questions.map((_, qi) => text(row[2 + qi])),
    '',
    ...(O > 0
      ? [
          ...obs.map((_, i) => {
            const v = row[N + 3 + i];
            return v === true ? 'x' : summary ? text(v) : '';
          }),
          '',
        ]
      : []),
    points(row[at.totaal]),
    ...at.grades.map((col) => text(row[col])),
    '',
    ...at.levels.map((col) => pct(row[col])),
  ];

  const grids: [string, GridData][] = groups.map((g) => [
    g.name,
    scoreGridData(exam, g.students, g.records, obs, marksOf(g.marks)),
  ]);
  for (const [name, grid] of grids)
    for (const row of grid.slice(0, -2)) rows.push(line(name, row, false));
  rows.push([]);
  const summary = (name: string, grid: GridData) => {
    const [avg, std] = grid.slice(-2).map((r) => [...r]) as [GridCell[], GridCell[]];
    avg[1] = 'Gemiddelde';
    std[1] = 'STD';
    rows.push(line(name, avg, true));
    rows.push(line(name, std, true));
  };
  for (const [name, grid] of grids) summary(name, grid);
  // Over all groups: the same rows, computed over every student together.
  if (grids.length > 1)
    summary(
      'Alle groepen',
      scoreGridData(
        exam,
        groups.flatMap((g) => g.students),
        groups.flatMap((g) => g.records),
        obs,
        all,
      ),
    );
  return toCsv(rows);
}

/** One student of a PO export, as the PO's Scores invoeren table shows them. */
export interface PoCsvRow {
  klas: string;
  id: string;
  naam: string;
  projectgroep: string;
  /** Per rubric category: the score, or null when not graded. */
  scores: (number | null)[];
  /** The points (null: not graded). */
  punten: number | null;
  groep: number;
  eigen: number;
  cijfer: number | null;
}

/**
 * The CSV of a PO's Scores invoeren table: Groep (the class), #, Naam, Projectgroep, a column per
 * rubric category (second header row: its maximum), Punten, Groep ±, Eigen ±, Cijfer. At the
 * bottom Gemiddelde and STD of Punten and Cijfer per class and over all classes (crate `stats`).
 */
export function poScoresCsv(
  categories: readonly { naam: string; max?: number | null }[],
  students: readonly PoCsvRow[],
): string {
  const num = (n: number | null) => (n === null ? '' : formatNumber(n));
  const blankCats = categories.map(() => '');
  const rows: string[][] = [
    [
      'Groep',
      '#',
      'Naam',
      'Projectgroep',
      ...categories.map((c) => c.naam),
      'Punten',
      'Groep ±',
      'Eigen ±',
      'Cijfer',
    ],
    ['', '', '', '', ...categories.map((c) => formatNumber(c.max ?? 0)), '', '', '', ''],
  ];
  for (const s of students)
    rows.push([
      s.klas,
      s.id,
      s.naam,
      s.projectgroep,
      ...s.scores.map(num),
      num(s.punten),
      formatNumber(s.groep),
      formatNumber(s.eigen),
      s.cijfer === null ? '' : formatGrade(s.cijfer),
    ]);
  rows.push([]);
  const summary = (name: string, list: readonly PoCsvRow[]) => {
    const p = stats(list.flatMap((s) => (s.punten === null ? [] : [s.punten])));
    const c = stats(list.flatMap((s) => (s.cijfer === null ? [] : [s.cijfer])));
    const row = (label: string, pick: (x: NonNullable<typeof p>) => number) => [
      name,
      '',
      label,
      '',
      ...blankCats,
      p ? formatFixed(pick(p)) : '',
      '',
      '',
      c ? formatFixed(pick(c)) : '',
    ];
    rows.push(row('Gemiddelde', (x) => x.mean));
    rows.push(row('STD', (x) => x.sd));
  };
  const classes = [...new Set(students.map((s) => s.klas))];
  for (const k of classes)
    summary(
      k,
      students.filter((s) => s.klas === k),
    );
  if (classes.length > 1) summary('Alle groepen', students);
  return toCsv(rows);
}
