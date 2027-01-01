// SPDX-License-Identifier: AGPL-3.0-or-later

// What the student profile reads (F-25; design spec 4.15): the student's history over every
// school year of the vak, the attempts that count (decision 7: the Cijferverloop and the RTTI
// "Gemiddeld" card) and every graded attempt (the per-year rows and the RTTI cards; B15), the
// observaties per school year, and the comparisons: a test's average and SD, the jaarlaag's
// year average and SD, and the jaarlaag's SE average over the peers of the student's own last
// year (B16, decision 12). R-05: was modals/profiel.js.

import { originals, type HistoryEntry } from '../../domain/attempts';
import { bouwVan, type Bouw } from '../../domain/bouw';
import type { Results } from '../../domain/grades';
import type { Shown } from '../../domain/numbers';
import { statsOfAverages, type AverageFormat, type Stats } from '../../domain/statistics';
import type { Exam, Group, Niveau, Observatie, ScoreRecord, Student } from '../../domain/types';
import { isPo, rubricOf } from '../../domain/po';
import { poObsIds, poStudentObs } from '../../domain/po-grading';
import type { Rubric } from '../../domain/rubric';
import { vakNumbers } from '../../services/vak-numbers';
import { Store } from '../../store';
import { studentJaarlaag } from '../../domain/ids';
import { calcResults } from '../../domain/grades';
import { atNiveau, cijferAt, niveausMany } from '../../domain/cijfer-niveaus';
import { examVakken } from '../../domain/vakken';
import { attemptMarks, studentMarks } from '../../screens/scores/roster';
import { resolveBestAttempts } from '../../domain/attempts';
import { inOrder } from '../../domain/exam-order';
import { isSe } from '../../domain/test-type';

/**
 * Per observatie, in how many of the year's tests and PO's the student got it. A test counts the
 * observaties it links (`obs_ids`); a PO also those of its rubric and of every category, given in
 * general or per category (step 37, backlog 29c "Profile observaties"). Pure.
 */
export function obsCounts(
  exams: readonly Exam[],
  rec: ScoreRecord | null | undefined,
  rubricOfExam: (exam: Exam) => Rubric | null,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const exam of exams) {
    const po = isPo(exam);
    const linked = po ? poObsIds(exam, rubricOfExam(exam)) : (exam.obs_ids ?? []);
    const given = po ? poStudentObs(rec, exam.id) : (rec?.observations?.[exam.id] ?? []);
    // A PO's union is counted once per id; a test counts its list as before step 37, a duplicate
    // id included (review 37 m3: no number change outside the approved before/after).
    for (const id of po ? new Set(given) : given)
      if (linked.includes(id)) counts[id] = (counts[id] ?? 0) + 1;
  }
  return counts;
}

type YearExam = Exam & { academic_year?: string };

/** One of two marks for a toets, by the attempt that counts for it (M6 decision 51). */
interface Cijfer {
  niveau: Niveau;
  grade: number;
  exam: YearExam;
}

export interface ProfileTest extends HistoryEntry {
  exam: YearExam;
  /** The grade is the student's own mark; of two the highest one that has a grade. */
  res: Results;
  bouw: Bouw | null;
  /** The marks with a grade, the lower first, of a student who gets two: both, or the only one there is. */
  cijfers?: Cijfer[];
}

export interface ProfileData {
  student: Student;
  /** The attempts that count, with a grade, in the order of `inOrder` (M5 decision 151). */
  counted: ProfileTest[];
  /** Every attempt with a grade (resits too), in the same order. */
  attempts: ProfileTest[];
  /** The best-attempt history (RTTI "Gemiddeld", decision 7); of two marks for the highest (M6 decision 78). */
  history: HistoryEntry[];
  years: string[];
  jaarlaagByYear: Record<string, string>;
  /** Per school year: how often each observatie was given (only observaties of that test). */
  obsPerYear: Record<string, Record<string, number>>;
  observaties: Observatie[];
  /** The student's jaarlaag now (from the stamklas, else `student.jaarlaag`, decision 225). */
  currentJaarlaag: number;
}

/** The exams of these school years, each with its year. */
export const examsOf = (years: readonly string[]): YearExam[] =>
  years.flatMap((yr) =>
    (Store.getExamsSync(yr) as Exam[]).map((e) => ({ ...e, academic_year: yr })),
  );

/** Every attempt of an SE-toets or SE-PO, of all years (M5 decision 166), by its original. */
export function seAttempts(d: ProfileData): ProfileTest[] {
  const origineel = originals(examsOf(d.years));
  return d.attempts.filter((t) => !t.exam.diagnostic && isSe(origineel(t.exam)));
}

/** The student as in a school year (loaded with the history). */
export const leerlingIn = (id: string, year: string): Student | undefined =>
  (Store.getStudentsSync(year) as Student[]).find((s) => String(s.id) === id);

/**
 * The bouw of a toets for a student (M5 decision 173): the jaarlaag of the toets, on the schoolsoort
 * that the student had in that school year; when that is not known, on that of the toets.
 */
export const toetsBouw = (id: string, exam: YearExam): Bouw | null =>
  bouwVan(exam.jaarlaag, leerlingIn(id, exam.academic_year ?? '')?.schoolsoort, exam.schoolsoort);

const graded = (t: { res: Results }) => t.res.grade !== null;

/** The classes and the schoolsoort of that year decide the marks (M6 decisions 80 and 82). */
const studentIn = (student: Student, year: string): Student =>
  leerlingIn(String(student.id), year) ?? student;

/**
 * The levels of a student's marks per entry of the history, the lower first: of the attempt itself and of
 * the toets with its herkansingen (M6 decision 77). Empty for a toets with one mark.
 */
function marksPerEntry(
  raw: readonly HistoryEntry[],
  student: Student,
  exams: readonly YearExam[],
): { eigen: Niveau[]; toets: Niveau[] }[] {
  if (!exams.some((e) => e.norm?.apart)) return raw.map(() => ({ eigen: [], toets: [] }));
  const origineel = originals(exams);
  const families = new Map<YearExam, YearExam[]>();
  for (const e of exams) {
    const head = origineel(e);
    families.set(head, [...(families.get(head) ?? []), e]);
  }
  return raw.map(({ exam }) => {
    const year = exam.academic_year ?? '';
    const wie = [studentIn(student, year)];
    return {
      eigen: studentMarks(exam, wie, year)?.[0] ?? [],
      toets: attemptMarks(families.get(origineel(exam)) ?? [exam], wie, year)?.[0] ?? [],
    };
  });
}

export async function loadProfile(studentId: string, year: string): Promise<ProfileData | null> {
  const students = (await Store.getStudents(year)) as Student[];
  const student = students.find((s) => s.id === studentId);
  if (!student) return null;
  const raw = (await Store.getStudentHistory(studentId)) as HistoryEntry[];
  // The tests of every year (loaded with the history): a resit of a resit the student did not
  // make still leads to its original (decision 223, ultrareview 1.0 U7).
  const allExams = examsOf(Store.listYearsSync() as string[]);
  const marks = marksPerEntry(raw, student, allExams);
  const resAt = (h: HistoryEntry, niveau: Niveau | undefined): Results => {
    const res = calcResults(h.exam, h.questionScores, h.override, h.po) as Results;
    return niveau ? { ...res, ...cijferAt(res, niveau) } : res;
  };
  const origineel = originals(allExams);
  // Of two marks one may have no grade at all: only the other overwritten, or a damaged norm (M6 decision 75).
  const metCijfer = new Map<YearExam, Set<Niveau>>();
  raw.forEach((h, i) => {
    const { toets } = marks[i]!;
    if (toets.length < 2) return;
    const head = origineel(h.exam);
    const met = metCijfer.get(head) ?? new Set();
    for (const n of toets) if (resAt(h, n).grade !== null) met.add(n);
    metCijfer.set(head, met);
  });
  const hoogste = (h: HistoryEntry, toets: Niveau[]): Niveau | undefined =>
    toets.filter((n) => metCijfer.get(origineel(h.exam))?.has(n)).at(-1) ?? toets.at(-1);
  // Which attempt counts is per mark: one may count for havo and another for vwo.
  const bestFor = (
    of: (toets: Niveau[], h: HistoryEntry) => Niveau | undefined,
  ): HistoryEntry[] => {
    const list = raw.map((h, i) => ({ ...h, niveau: of(marks[i]!.toets, h) }));
    const plek = new Map(list.map((h, i) => [h, raw[i]!]));
    return resolveBestAttempts(list, allExams).map((h) => plek.get(h)!);
  };
  const history = bestFor((toets, h) => hoogste(h, toets));
  const marksOf = new Map(raw.map((h, i) => [h, marks[i]!]));
  const cijferVan = (h: HistoryEntry, niveau: Niveau): Cijfer[] => {
    const { grade } = resAt(h, niveau);
    return grade === null ? [] : [{ niveau, grade, exam: h.exam }];
  };
  const entry = (h: HistoryEntry, niveaus: Niveau[], cijfers: Cijfer[]): ProfileTest => ({
    ...h,
    res: resAt(h, cijfers.at(-1)?.niveau ?? niveaus.at(-1)),
    bouw: toetsBouw(studentId, h.exam),
    ...(cijfers.length ? { cijfers } : {}),
  });
  // Only what is shown gets the order of the groepsoverzicht: `history` keeps its own, as the numbers
  // and the jaarlaag of a year are made from it.
  const shown = (tests: ProfileTest[]) => inOrder(tests.filter(graded), allExams);
  const laag = marks.some((m) => m.toets.length > 1) ? bestFor((toets) => toets[0]) : history;
  // Both lists have one entry per toets, but a tie in the order may stand the other way round.
  const laagVan = new Map(laag.map((h) => [origineel(h.exam), h]));
  const counted = shown(
    history.map((h) => {
      const { toets } = marksOf.get(h)!;
      const [eerste, tweede] = toets;
      if (!eerste || !tweede) return entry(h, toets, []);
      const lager = laagVan.get(origineel(h.exam)) ?? h;
      return entry(h, toets, [...cijferVan(lager, eerste), ...cijferVan(h, tweede)]);
    }),
  );
  const attempts = shown(
    raw.map((h) => {
      // An attempt with one mark in a family with two: that mark counts for both.
      const { eigen } = marksOf.get(h)!;
      return entry(h, eigen, eigen.length > 1 ? eigen.flatMap((n) => cijferVan(h, n)) : []);
    }),
  );
  const jaarlaagByYear: Record<string, string> = {};
  for (const { exam } of history)
    if (exam.academic_year && !jaarlaagByYear[exam.academic_year])
      jaarlaagByYear[exam.academic_year] = String(exam.jaarlaag ?? '');
  const years = [...new Set(history.map((h) => (h.exam as YearExam).academic_year ?? ''))].sort();
  const obsPerYear: Record<string, Record<string, number>> = {};
  for (const yr of years) {
    const exams = Store.getExamsSync(yr) as Exam[];
    const rec = (await Store.getStudentScores(studentId, yr)) as ScoreRecord | null;
    obsPerYear[yr] = obsCounts(exams, rec, (e) => (rubricOf(e) as Rubric | undefined) ?? null);
  }
  return {
    student,
    counted,
    attempts,
    history,
    years,
    jaarlaagByYear,
    obsPerYear,
    observaties: Store.getObservatiesSync() as Observatie[],
    currentJaarlaag: parseInt(studentJaarlaag(student) || '0', 10),
  };
}

/**
 * The level whose numbers a student with one mark is compared with; undefined for a toets with one mark,
 * and for a student with two.
 */
export const eigenNiveau = (d: ProfileData, exam: YearExam): Niveau | undefined => {
  const year = exam.academic_year ?? '';
  const own = studentMarks(exam, [studentIn(d.student, year)], year)?.[0] ?? [];
  return own.length === 1 ? own[0] : undefined;
};

/**
 * Mean and SD of a test's grades over the students of its school year: the core's card numbers
 * of that attempt (step 38; kept per year and data generation, so a school-year toggle does not
 * read every student again, review 29 m5). Of two marks those of `niveau`, over the students who get it (M6
 * decision 83).
 */
export async function examStats(year: string, exam: Exam, niveau?: Niveau): Promise<Stats | null> {
  const subject = Store.getActiveSubject() as string | null;
  if (!subject) return null;
  const numbers = await vakNumbers(year, subject, Store.generation() as number);
  const n = numbers.exams[exam.id];
  return (atNiveau(n?.perNiveau, niveau) ?? n)?.stats ?? null;
}

/**
 * The level of a student with one average in a school year, as the core takes it (M6 decision 82). Which classes
 * count is the rule of `Levels::new` and `Levels::of_year` (maatwerk-core, `numbers/niveaus.rs`): change both.
 */
function jaarNiveau(student: Student, year: string): Niveau | undefined {
  const exams = Store.getExamsSync(year) as Exam[];
  const perExam = exams.map(examVakken);
  const vakken = new Set(perExam.flat());
  // A class of a vak without a toets says nothing about the marks; a toets without a vak: every class counts.
  const alle = perExam.some((v) => !v.length);
  const classes = (Store.getGroupsSync(year) as Group[])
    .filter((g) => alle || !g.vak || vakken.has(g.vak))
    .map(({ schoolsoort = [], student_ids }) => ({ schoolsoort, student_ids }));
  return niveausMany([studentIn(student, year)], classes, exams)[0]?.gemiddelden[0];
}

export interface YearComparison {
  /** A school year, or `se` for the examendossier. */
  key: string;
  /** Of two averages: whose it is. */
  niveau?: Niveau;
  /** The student's average as shown (the core's, decisions 91-93). */
  student: Shown | null;
  /** The format it is shown under. */
  fmt: AverageFormat;
  /** Mean and SD of the peers' shown averages (decisions 21, 92). */
  peers: Stats | null;
}

/**
 * The student's year average against the jaarlaag's (mean and SD of the students' averages as
 * shown, decisions 21, 92) per school year, then the SE average against the jaarlaag's, the
 * peers taken from the student's own last year (B16, decision 12). Every average is the core's
 * (`vakNumbers`, step 38). With two averages a row for each; a peer with two counts with the one that is
 * looked at (M6 decision 84).
 */
export async function yearComparisons(d: ProfileData): Promise<YearComparison[]> {
  const id = String(d.student.id);
  const subject = Store.getActiveSubject() as string | null;
  if (!subject) return [];
  const generation = Store.generation() as number;
  const numbersOf = (yr: string) => vakNumbers(yr, subject, generation);
  const peersOf = (yr: string, jl: string) =>
    (Store.getStudentsSync(yr) as Student[]).filter((s) => studentJaarlaag(s) === jl);
  const out: YearComparison[] = [];
  for (const yr of d.years) {
    const n = await numbersOf(yr);
    const jl = d.jaarlaagByYear[yr];
    const peers = jl ? peersOf(yr, jl).map((s) => n.students[String(s.id)]) : [];
    const own = n.students[id];
    const rij = (student: Shown | null, seen?: Niveau, niveau?: Niveau) => {
      const raws = peers
        .map((p) => (atNiveau(p?.perNiveau, seen) ?? p)?.average?.raw)
        .filter((x): x is number => x !== undefined);
      out.push({
        key: yr,
        ...(niveau ? { niveau } : {}),
        student,
        fmt: n.formats.r,
        peers: raws.length ? statsOfAverages(raws, n.formats.r) : null,
      });
    };
    if (own?.perNiveau?.length) own.perNiveau.forEach((p) => rij(p.average, p.niveau, p.niveau));
    else {
      const seen = peers.some((p) => p?.perNiveau?.length) ? jaarNiveau(d.student, yr) : undefined;
      rij(own?.average ?? null, seen);
    }
  }
  const last = d.years[d.years.length - 1];
  if (last) {
    const n = await numbersOf(last);
    const studentSe = n.students[id]?.se ?? null;
    if (studentSe) {
      const jl = d.jaarlaagByYear[last] ?? String(d.currentJaarlaag);
      const raws = [
        studentSe.raw,
        ...peersOf(last, jl)
          .filter((s) => String(s.id) !== id)
          .map((s) => n.students[String(s.id)]?.se?.raw)
          .filter((x): x is number => x !== undefined),
      ];
      out.push({
        key: 'se',
        student: studentSe,
        fmt: n.formats.se,
        peers: statsOfAverages(raws, n.formats.se),
      });
    }
  }
  return out;
}
