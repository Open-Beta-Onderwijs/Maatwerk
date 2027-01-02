// SPDX-License-Identifier: AGPL-3.0-or-later

// The numbers of the exam overview (F-11; design spec 4.6, board 46; PLAN-2 decisions 35, 36).
// Ported from modals/toets-overzicht.js (R-05) with the same rules: every student's attempt is
// read with its own questions (decision 17, B14); in the verzameloverzicht the attempt that
// counts comes from the caller and its observaties are that attempt's (B-05). Charts per group
// put each student in one group (`studentGroup`); the Resultaten sections are the exam's groups
// as in the score modal.

import { cijferAt } from '../../domain/cijfer-niveaus';
import { calcResults, type Results } from '../../domain/grades';
import { markOf } from '../../domain/overrides';
import { questionStats, studentGroup, type StatAttempt } from '../../domain/statistics';
import type {
  Exam,
  Group,
  Niveau,
  Observatie,
  Override,
  QuestionScores,
  ScoreRecord,
  Student,
} from '../../domain/types';
import { examTakers, takingGroups } from '../../domain/vakken';
import { Store } from '../../store';
import { gradeGroupIdx } from '../../utils/grades';
import { byObsName } from '../../overview/obs-bars';
import type { OverriddenGrade } from '../../overview/overridden-tip';
import { attemptMarks, gridMarks } from '../../screens/scores/roster';
import { summaryObservaties } from '../../domain/summary-obs';

/** An attempt that counts in the verzameloverzicht (computeBestGradeMap). */
interface BestAttempt {
  exam?: Exam;
  questionScores?: QuestionScores;
  grade?: number | null;
  override?: Override;
}

/** Of a student; of two marks the attempt of the highest one, which the levels come from (M6 decision 78). */
export interface BestEntry extends BestAttempt {
  marks?: (BestAttempt & { niveau: Niveau })[];
}

/** One of two marks of a student. */
interface StudentMark {
  niveau: Niveau;
  grade: number | null;
  /** The attempt that counts for this mark in the verzameloverzicht, else null. */
  attempt: Exam | null;
  /** What the tooltip says; null when the mark is not overwritten. */
  overschreven: OverriddenGrade | null;
}

export interface StudentData {
  /** The attempt read (the original, or in the verzameloverzicht the one that counts). */
  exam: Exam;
  questionScores: QuestionScores;
  override: Override | undefined;
  results: Results | null;
  /** Of two marks the highest one that the student has. */
  grade: number | null;
  /** The marks of a toets with two that this student gets, the lower first; absent with one mark. */
  marks?: StudentMark[];
  /** The attempt that counts in the verzameloverzicht, else null. */
  attempt: Exam | null;
  obs: string[];
}

interface ObsCount {
  count: number;
  byGroup: Record<string, number>;
  byGradeGroup: number[];
  /** The same for every mark of a toets with two. */
  perMark?: Partial<Record<Niveau, number[]>>;
}

export interface Graded {
  id: string;
  grade: number;
}

/** The students who get one mark: a histogram, a boxplot, the cijfergroepen. */
export interface MarkSet {
  /** Null for a toets with one mark. */
  niveau: Niveau | null;
  grades: number[];
  /** The students with a grade, for the boxplot dots. */
  graded: Graded[];
  /** With the grade of this mark. */
  attempts: StatAttempt[];
}

/** Everyone, or a group. With two marks `grades` and `graded` are empty: see {@link markSets}. */
export interface Stand extends Omit<MarkSet, 'niveau'> {
  marks?: MarkSet[];
}

interface GroupStats extends Stand {
  group: Group;
}

/** The sets with a grade to show, the lower mark first; with one mark there is one. */
export const markSets = (stand: Stand): MarkSet[] =>
  (stand.marks ?? [{ ...stand, niveau: null }]).filter((m) => m.grades.length);

/** How many students have a grade, each once. */
export const gradedCount = (stand: Stand): number =>
  new Set(markSets(stand).flatMap((m) => m.graded.map((g) => g.id))).size;

export interface ExamOverviewData extends Stand {
  exam: Exam;
  year: string;
  isSummary: boolean;
  /** Those of the exam's groups. */
  students: Student[];
  /** Per student id; absent when the student has neither scores nor observaties. */
  byStudent: Map<string, StudentData>;
  /** The marks of a toets with two that these students get; absent with one mark. */
  niveaus?: readonly Niveau[];
  /** Per student id the marks that the student gets. */
  marksOf?: ReadonlyMap<string, readonly Niveau[]>;
  /** The group that a student counts in: one of the exam's. */
  groupOf: (s: Student) => Group | undefined;
  /** Per group (one group per student), by name. */
  groups: GroupStats[];
  /** The exam's observaties (in the summary also those only a resit has), by name. */
  observaties: Observatie[];
  obs: Record<string, ObsCount>;
}

/** Any points to show per question for these attempts. */
export function hasPoints(list: StatAttempt[]): boolean {
  return questionStats(list).some((s) => s.points.max > 0);
}

export async function loadExamOverview(
  exam: Exam,
  year: string,
  scoreOverride: Record<string, BestEntry> | null,
  isSummary: boolean,
): Promise<ExamOverviewData> {
  // Only the students of the exam's groups count (M3 decision 47), as in the core's numbers.
  const yearGroups = Store.getGroupsSync(year) as Group[];
  const takers = examTakers(exam, yearGroups);
  const allGroups = takingGroups(exam, yearGroups);
  const students = (Store.getStudentsSync(year) as Student[]).filter(
    (s) => !takers || takers.has(String(s.id)),
  );
  const groupsById = new Map(allGroups.map((g) => [g.id, g]));
  const groupOf = (s: Student) => groupsById.get(studentGroup(s.id, exam, allGroups) ?? '');

  const allObs = Store.getObservatiesSync() as Observatie[];
  // Every attempt has the original's observaties (decision 207); the union is kept as a guard.
  const allAttempts: Exam[] = isSummary
    ? [exam, ...(Store.getResitsSync(exam.id, year) as Exam[])]
    : [exam];
  const obsIds = [...new Set(allAttempts.flatMap((e) => e.obs_ids ?? []))];
  const observaties = obsIds
    .map((id) => allObs.find((o) => o.id === id))
    .filter((o): o is Observatie => !!o)
    .sort(byObsName);
  const obs: Record<string, ObsCount> = {};
  for (const o of observaties)
    obs[o.id] = { count: 0, byGroup: {}, byGradeGroup: Array(6).fill(0) };

  const byStudent = new Map<string, StudentData>();
  const perStudent = attemptMarks(allAttempts, students, year);
  const niveaus = gridMarks(perStudent)?.niveaus;
  const marksOf = perStudent && new Map(students.map((s, i) => [String(s.id), perStudent[i]!]));
  const newStand = (): Stand => ({
    grades: [],
    graded: [],
    attempts: [],
    ...(niveaus && {
      marks: niveaus.map((niveau) => ({ niveau, grades: [], graded: [], attempts: [] })),
    }),
  });
  const all = newStand();
  const groupStats = new Map<string, GroupStats>();

  // One folder read instead of one per student (review 29 m5).
  await (Store.preloadScores(year) as Promise<void>).catch(() => {});
  for (const s of students) {
    const rec = (await Store.getStudentScores(s.id, year)) as ScoreRecord | null;
    const best = scoreOverride ? (scoreOverride[s.id] ?? null) : null;
    const scores = best ? (best.questionScores ?? {}) : rec?.scores?.[exam.id];
    const override = best ? best.override : rec?.overrides?.[exam.id];
    // In the summary: the observaties of the attempt that counts, like the grade (B-05); without
    // a grade no attempt counts, so those of all of them.
    const studentObs = summaryObservaties(
      (id) => rec?.observations?.[id] ?? [],
      best?.exam ? best.exam.id : null,
      allAttempts.map((e) => e.id),
    );
    const grp = groupOf(s);
    const countObs = (grade: number | null, marks: StudentMark[] | undefined) => {
      for (const id of studentObs) {
        const acc = obs[id];
        if (!acc) continue;
        acc.count++;
        if (grp) acc.byGroup[grp.id] = (acc.byGroup[grp.id] ?? 0) + 1;
        for (const m of marks ?? [])
          if (m.grade !== null)
            ((acc.perMark ??= {})[m.niveau] ??= Array(6).fill(0))[gradeGroupIdx(m.grade)]!++;
        if (!marks && grade !== null) acc.byGradeGroup[gradeGroupIdx(grade)]!++;
      }
    };
    // The attempt that counts is read with its own questions, not the original's (B14).
    const evalExam = best?.exam ?? exam;
    const qs: QuestionScores = {};
    for (const q of evalExam.questions) {
      const v = scores?.[q.id];
      if (v !== undefined) qs[q.id] = v;
    }
    const hasScores = Object.keys(qs).length > 0;
    if ((!scores || !Object.keys(scores).length) && !override) {
      if (studentObs.length) {
        byStudent.set(String(s.id), {
          exam: evalExam,
          questionScores: {},
          override,
          results: null,
          grade: null,
          attempt: best?.exam ?? null,
          obs: studentObs,
        });
      }
      // Not counted in the Observaties tab: its percentages are of the students with a score
      // (user 2026-11-15, review 29 m1). The Resultaten row still shows the icons.
      continue;
    }
    const results = hasScores || override ? calcResults(evalExam, qs, override) : null;
    const id = String(s.id);
    const marks = marksOf?.get(id)?.map((niveau): StudentMark => {
      // In the verzameloverzicht every mark has an attempt of its own, read with its own questions.
      const own = best
        ? best.marks?.find((m) => m.niveau === niveau)
        : { exam, override, questionScores: qs };
      const from = own?.exam;
      const res =
        best && from ? calcResults(from, own.questionScores ?? {}, own.override) : results;
      const mark = from && res ? cijferAt(res, niveau) : null;
      return {
        niveau,
        grade: mark?.grade ?? null,
        attempt: best ? (from ?? null) : null,
        overschreven: mark?.overridden
          ? {
              calculatedGrade: mark.calculatedGrade,
              stale: mark.overrideStale,
              berekend: markOf(own!.override, from!.norm?.apart ? niveau : null)?.berekend ?? null,
            }
          : null,
      };
    });
    const grade = marks
      ? (marks.filter((m) => m.grade !== null).at(-1)?.grade ?? null)
      : (best?.grade ?? results?.grade ?? null);
    const attempt: StatAttempt = { exam: evalExam, questionScores: qs, grade };
    /** Counts the student in everyone's numbers, or in those of a group. */
    const count = (stand: Stand) => {
      stand.attempts.push(attempt);
      if (!marks) {
        if (grade === null) return;
        stand.grades.push(grade);
        stand.graded.push({ id, grade });
        return;
      }
      for (const m of marks) {
        const set = stand.marks?.find((x) => x.niveau === m.niveau);
        if (!set) continue;
        set.attempts.push({ ...attempt, grade: m.grade });
        if (m.grade === null) continue;
        set.grades.push(m.grade);
        set.graded.push({ id, grade: m.grade });
      }
    };
    count(all);
    byStudent.set(id, {
      exam: evalExam,
      questionScores: qs,
      override,
      results,
      grade,
      marks,
      attempt: best?.exam ?? null,
      obs: studentObs,
    });
    if (grp) {
      if (!groupStats.has(grp.id)) groupStats.set(grp.id, { group: grp, ...newStand() });
      count(groupStats.get(grp.id)!);
    }
    countObs(grade, marks);
  }

  return {
    exam,
    year,
    isSummary,
    students,
    byStudent,
    ...all,
    ...(niveaus && marksOf ? { niveaus, marksOf } : {}),
    groupOf,
    groups: [...groupStats.values()].sort((a, b) => a.group.name.localeCompare(b.group.name)),
    observaties,
    obs,
  };
}

/**
 * A background refresh: the overview of the exam as it is now. A colleague may have changed its
 * N-term or a maximum, and the store holds such an exam as a new object, so the exam is read
 * again instead of reusing the one the overview opened with (review 1.0 M10). `'gone'` when the
 * exam was deleted.
 */
export async function reloadExamOverview(
  examId: string,
  year: string,
  isSummary: boolean,
): Promise<ExamOverviewData | 'gone'> {
  const exam = ((await Store.getExams(year)) as Exam[]).find((e) => e.id === examId);
  if (!exam) return 'gone';
  return loadExamOverview(exam, year, null, isSummary);
}
