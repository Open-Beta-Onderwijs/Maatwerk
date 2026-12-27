// SPDX-License-Identifier: AGPL-3.0-or-later

// The numbers of the group overview (design spec 4.5, board 45; PLAN-2 decisions 27-34), pure:
// the Store loads, this decides. One column per original test of the group's jaarlaag (with a
// volgnummer), holding the attempt that counts; the JAAR columns are the weighted year average
// (decision 12, as the card and the rapport) and the SE average (decisions 10, 28).

import { bestAttempt, type HistoryEntry } from '../../domain/attempts';
import { isUpperSchool } from '../../domain/cards';
import { groupName, isPo, rubricOf } from '../../domain/po';
import { poObsIds, poStudentObs } from '../../domain/po-grading';
import { RTTI_CATS } from '../../domain/rtti-names';
import { isTotalExam } from '../../domain/total-exam';
import {
  DEFAULT_FORMAT,
  numbersInVak,
  type Formats,
  type Shown,
  type VakNumbers,
} from '../../domain/numbers';
import { classVak } from '../../domain/category-sections';
import { classOfStudents } from '../../domain/cohorts';
import { groupFitsExam } from '../../domain/vakken';
import { familyOfClasses, inGraphsOfClasses } from '../../domain/class-exams';
import {
  isFailShown,
  pooledRtti,
  rttiPercents,
  shownAverage,
  statsOfAverages,
  trend,
  yearAverage,
  type AverageFormat,
  type TrendLevel,
} from '../../domain/statistics';
import { testKind, type TestKind } from '../../domain/test-type';
import { failCountText } from '../../domain/format';
import type { Exam, Group, Observatie, ScoreRecord, Student } from '../../domain/types';
import { resitInfo, type ResitInfo } from '../../overview/resit-dot';
import { byObsName } from '../../overview/obs-bars';

export interface Column {
  original: Exam;
  /** The original first, then its resits by attempt number. */
  attempts: Exam[];
  kind: TestKind;
  po: boolean;
  /** An "alleen puntentotaal" original (decision 99): no RTTI. */
  total: boolean;
  diagnostic: boolean;
  /** In the graphs too; else a student brought it along and it does not fit: only the tables have it. */
  inGraphs: boolean;
  /** The observaties linked to any attempt (a PO: the rubric's and every category's too). */
  obsIds: string[];
  periode: string;
}

export interface Cell {
  grade: number | null;
  /** The attempt that counts (null without a grade). */
  attempt: Exam | null;
  resit: ResitInfo | null;
  /** The original's own grade, when a resit counts. */
  originalGrade: number | null;
  /** The observatie ids of the attempt that counts; without a grade those of every attempt. */
  obs: string[];
  /** A PO: the student's projectgroep name, or null when not placed (decision 28: "—"). */
  projectgroep: string | null;
  unplaced: boolean;
  /** RTTI points of the attempt that counts, for the RTTI-verloop. */
  entry: HistoryEntry | null;
}

export interface Row {
  student: Student;
  cells: Cell[];
  /** Unrounded, for the footer statistics (`statsOfAverages` under the format). */
  yearAvg: number | null;
  seAvg: number | null;
  /** As shown under the school's format (decisions 91-93). */
  year: Shown | null;
  se: Shown | null;
  trend: TrendLevel | null;
}

export interface GroupModel {
  group: Group;
  columns: Column[];
  rows: Row[];
  /** Periodes in order, with the number of columns of each. */
  periodes: { label: string; span: number }[];
  /** The SE column: for groups whose tests count for an examendossier. */
  showSe: boolean;
  /** The school's Cijfergemiddelden. */
  formats: Formats;
}

export interface ModelInput {
  group: Group;
  /** The group's students in display order. */
  students: Student[];
  /** Every test of the vak and school year (the year average takes them all, decision 25). */
  yearExams: Exam[];
  records: Map<string, ScoreRecord | null>;
  /**
   * The core's numbers of the year and vak (step 38): the shown r and SE per student, and the
   * formats. Without them (unit tests) the year average is the crate's at afronden 1, no SE.
   */
  numbers?: VakNumbers | null;
  /**
   * The classes of a cohort (the jaarlaag overview), of one vak or of the vakken of a combination;
   * absent: the group itself. A student counts in the first class that has them.
   */
  classes?: readonly Group[];
}

function shownOf(raw: number | null, fmt: AverageFormat): Shown | null {
  if (raw === null) return null;
  const shown = shownAverage(raw, fmt);
  return { raw, shown, fails: isFailShown(shown) };
}

function periodeOf(e: Exam): string {
  return e.periode == null || e.periode === '' ? '—' : String(e.periode);
}

/**
 * The columns: originals of the jaarlaag with a volgnummer, by volgnummer, resits attached. A
 * class shows only the tests of its vak (user, 2026-12-10), a cohort those of its classes. A test
 * that none of the `classes` takes (M3 decision 47) is left out, unless a student here has data
 * for it; the graphs have that one only when it fits a class (`graphModel`).
 */
export function columnsOf(
  group: Group,
  yearExams: Exam[],
  classes: readonly Group[] = [group],
  records: ReadonlyMap<string, ScoreRecord | null> = new Map(),
): Column[] {
  const exams = yearExams
    .filter((e) => String(e.jaarlaag) === String(group.jaarlaag ?? '') && e.volgnummer)
    .filter((e) => classes.some((g) => groupFitsExam(g, e)))
    .sort((a, b) => (a.volgnummer ?? 0) - (b.volgnummer ?? 0));
  const originals = exams.filter((e) => !e.parent_id);
  const recs = [...records.values()];
  const cols = originals.flatMap((original) => {
    const resits = exams
      .filter((e) => e.parent_id === original.id)
      .sort((a, b) => (a.attempt ?? 1) - (b.attempt ?? 1));
    const attempts = [original, ...resits];
    if (!familyOfClasses(attempts, classes, recs)) return [];
    const po = isPo(original);
    const obsIds = [
      ...new Set(attempts.flatMap((e) => (po ? poObsIds(e, rubricOf(e)) : (e.obs_ids ?? [])))),
    ];
    return {
      original,
      attempts,
      kind: testKind(original),
      po,
      total: !po && isTotalExam(original),
      diagnostic: !!original.diagnostic,
      inGraphs: inGraphsOfClasses(attempts, classes, recs),
      obsIds,
      periode: periodeOf(original),
    };
  });
  // By periode (as the header groups them), volgnummer within a periode.
  const order = [...new Set(cols.map((c) => c.periode))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true }),
  );
  return order.flatMap((p) => cols.filter((c) => c.periode === p));
}

function obsOf(rec: ScoreRecord | null | undefined, e: Exam): string[] {
  return isPo(e) ? poStudentObs(rec, e.id) : [...(rec?.observations?.[e.id] ?? [])];
}

function projectgroepOf(e: Exam, studentId: string): string | null {
  const list = e.projectgroepen ?? [];
  const i = list.findIndex((g) => g.student_ids.some((id) => String(id) === studentId));
  return i < 0 ? null : groupName(list[i]!, i);
}

function cellOf(col: Column, student: Student, rec: ScoreRecord | null | undefined): Cell {
  const sid = String(student.id);
  const best = bestAttempt(rec, col.attempts);
  const attempt = best?.exam ?? null;
  const placedIn = col.po ? projectgroepOf(attempt ?? col.original, sid) : null;
  const unplaced = col.po && placedIn === null && !col.attempts.some((e) => projectgroepOf(e, sid));
  const resit = resitInfo(attempt);
  const originalGrade = resit ? (bestAttempt(rec, [col.original])?.grade ?? null) : null;
  const obs = attempt
    ? obsOf(rec, attempt)
    : [...new Set(col.attempts.flatMap((e) => obsOf(rec, e)))];
  return {
    grade: unplaced ? null : (best?.grade ?? null),
    attempt: unplaced ? null : attempt,
    resit: unplaced ? null : resit,
    originalGrade,
    obs: unplaced ? [] : obs,
    projectgroep: placedIn,
    unplaced,
    entry:
      best && !unplaced
        ? {
            exam: best.exam,
            questionScores: best.questionScores,
            override: best.override,
            po: best.po,
          }
        : null,
  };
}

function periodesOf(columns: readonly Column[]): GroupModel['periodes'] {
  const periodes: { label: string; span: number }[] = [];
  for (const c of columns) {
    const label = c.periode === '—' ? 'GEEN PERIODE' : `PERIODE ${c.periode}`;
    const last = periodes[periodes.length - 1];
    if (last?.label === label) last.span++;
    else periodes.push({ label, span: 1 });
  }
  return periodes;
}

export function buildGroupModel({
  group,
  students,
  yearExams,
  records,
  numbers,
  classes,
}: ModelInput): GroupModel {
  const formats = numbers?.formats ?? { r: DEFAULT_FORMAT, se: DEFAULT_FORMAT };
  const columns = columnsOf(group, yearExams, classes, records);
  const classOf = classOfStudents(classes ?? [group]);
  const rows = students.map((student) => {
    const rec = records.get(String(student.id)) ?? null;
    // The averages are over the tests of the vak of the student's class only (user, 2026-12-10);
    // a test of the other vak of a combination stays empty, also with a score from before.
    const own = classOf.get(String(student.id)) ?? group;
    const ownExams = yearExams.filter((e) => groupFitsExam(own, e));
    const n = numbers ? numbersInVak(numbers, String(student.id), classVak(own)) : undefined;
    const year = numbers ? (n?.average ?? null) : shownOf(yearAverage(ownExams, rec), formats.r);
    const se = n?.se ?? null;
    return {
      student,
      cells: columns.map((c) => cellOf(c, student, groupFitsExam(own, c.original) ? rec : null)),
      yearAvg: year?.raw ?? null,
      seAvg: se?.raw ?? null,
      year,
      se,
      trend: (numbers ? n?.trend : trend(ownExams, rec))?.level ?? null,
    };
  });
  const showSe = isUpperSchool(group.jaarlaag) || columns.some((c) => c.original.type === 'pta');
  return { group, columns, rows, periodes: periodesOf(columns), showSe, formats };
}

/**
 * The model for the graphs (Cijferverdeling, Boxplot, RTTI-analyse): the tests that the classes take,
 * and of those a student made in another class only what fits (M5 decisions 146, 148 and 150). The
 * averages stay.
 */
export function graphModel(m: GroupModel): GroupModel {
  if (m.columns.every((c) => c.inGraphs)) return m;
  const columns = m.columns.filter((c) => c.inGraphs);
  const rows = m.rows.map((r) => ({
    ...r,
    cells: r.cells.filter((_, j) => m.columns[j]!.inGraphs),
  }));
  return { ...m, columns, rows, periodes: periodesOf(columns) };
}

/**
 * "2 onvoldoende (9%)" over the rows' shown year averages (user, 2026-12-11); with an SE column
 * "R: … · SE: …". The count is the rows the crate marks as failing, the percentage the crate's
 * `statsOfAverages` (as the GEMIDDELDE row). Empty without any average. `rows`: indexes into
 * `m.rows` (a jaarlaag class), else all.
 */
export function failsSummary(m: GroupModel, rows?: number[]): string {
  const list = rows ? rows.map((i) => m.rows[i]!) : m.rows;
  const part = (pick: (r: Row) => Shown | null, fmt: AverageFormat): string | null => {
    const shown = list.map(pick).filter((s): s is Shown => s !== null);
    const s = shown.length
      ? statsOfAverages(
          shown.map((x) => x.raw),
          fmt,
        )
      : null;
    return s ? failCountText(shown.filter((x) => x.fails).length, s.fails) : null;
  };
  const r = part((row) => row.year, m.formats.r);
  if (!m.showSe) return r ?? '';
  const se = part((row) => row.se, m.formats.se);
  return [r && `R: ${r}`, se && `SE: ${se}`].filter(Boolean).join(' · ');
}

/** The grades of one column (diagnostic ones too: their mean is shown grey). */
export function columnGrades(m: GroupModel, j: number): number[] {
  return m.rows.map((r) => r.cells[j]!.grade).filter((g): g is number => g !== null);
}

/**
 * RTTI per test column (PO's left out, decision 32): pooled over the attempts that count. An
 * "alleen puntentotaal" attempt has no RTTI (decision 99) and is left out per student, also in a
 * family that mixes both modes; `skipped` counts those students (review 47 m2, user 2026-12-04).
 */
export function rttiColumns(
  m: GroupModel,
): { col: Column; pcts: (number | null)[]; skipped: number }[] {
  return m.columns
    .map((col, j) => ({ col, j }))
    .filter(({ col }) => !col.po)
    .map(({ col, j }) => {
      const counted = m.rows
        .map((r) => r.cells[j]!.entry)
        .filter((e): e is HistoryEntry => e !== null);
      const entries = counted.filter((e) => !isTotalExam(e.exam));
      return {
        col,
        pcts: rttiPercents(pooledRtti(entries), [...RTTI_CATS]),
        skipped: counted.length - entries.length,
      };
    })
    .filter((x) => x.pcts.some((p) => p !== null));
}

/** Whether an observatie can be given on a column's test (decision 23: its toetstypes). */
export function obsFits(o: Observatie, col: Column): boolean {
  return (o.toetstypes ?? []).includes(col.po ? 'po' : 'toets');
}

export interface ObsRow {
  obs: Observatie;
  /** Per column: null when the observatie does not fit the test, else the number of students. */
  counts: (number | null)[];
  /** Times given this year (the sum of the counts). */
  total: number;
}

/**
 * The Observaties table (decision 34): the observaties linked to a column or given in one,
 * alphabetically; per column the students with it (a PO counts every member, as each member's
 * file has the projectgroep's observaties, decision 19).
 */
export function obsRows(m: GroupModel, observaties: Observatie[]): ObsRow[] {
  const ids = new Set([
    ...m.columns.flatMap((c) => c.obsIds),
    ...m.rows.flatMap((r) => r.cells.flatMap((c) => c.obs)),
  ]);
  return observaties
    .filter((o) => ids.has(o.id))
    .sort(byObsName)
    .map((obs) => {
      const counts = m.columns.map((col, j) =>
        obsFits(obs, col) || m.rows.some((r) => r.cells[j]!.obs.includes(obs.id))
          ? m.rows.filter((r) => r.cells[j]!.obs.includes(obs.id)).length
          : null,
      );
      return { obs, counts, total: counts.reduce<number>((s, n) => s + (n ?? 0), 0) };
    });
}
