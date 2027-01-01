// SPDX-License-Identifier: AGPL-3.0-or-later

/** Score files: one per student, year and vak (`<year>/scores/<vak>/<id>.json`). */

import { bestAttempt, compareHistory, type BestEntry, type HistoryEntry } from '../domain/attempts';
import { examResults } from '../domain/grades';
import { hasData } from '../domain/has-data';
import { rubricOf } from '../domain/po';
import { highestEntered } from '../domain/question-locks';
import type { Exam, Niveau, Override, ScoreRecord } from '../domain/types';
import { decode, studentId as asStudentId } from '../domain/v2';
import { timed } from '../utils/perf';
import { cache, cachedFile, changedSince, load, readTick } from './cache';
import { getExamsSync, getResitsSync } from './exams';
import { getStudentsSync } from './groups';
import { update } from './io';
import { getActiveSubject, listYearsSync, ypScore } from './session';
import { loadYear } from './years';

const emptyRecord = (studentId: string): ScoreRecord => ({
  student_id: asStudentId(studentId),
  scores: {},
});

/** The cached record of a student (null: no file), or undefined when not read yet. */
const cachedRecord = (year: string, subject: string, studentId: string) =>
  cachedFile<ScoreRecord | null>(ypScore(year, subject, studentId));

export async function getStudentScores(
  studentId: string,
  year: string,
  subject = getActiveSubject()!,
): Promise<ScoreRecord> {
  const file = ypScore(year, subject, studentId);
  // A folder read in flight brings this file too (or tells it is absent).
  const folderRead = scoreDirReads.get(`${year}/scores/${subject}`);
  if (folderRead && cachedFile(file) === undefined) await folderRead.promise.catch(() => {});
  return (await load<ScoreRecord>(file)) ?? emptyRecord(studentId);
}

/**
 * Applies a change to the latest version of a student's score file on disk, so scores another
 * teacher saved in the meantime (other exams, other cells) are kept.
 */
export async function updateStudentScores(
  studentId: string,
  year: string,
  subject: string,
  mutator: (rec: ScoreRecord & { scores: NonNullable<ScoreRecord['scores']> }) => void,
): Promise<ScoreRecord> {
  const file = ypScore(year, subject, studentId);
  const saved = await update<ScoreRecord>(
    file,
    (rec) => {
      rec.scores ??= {};
      mutator(rec as ScoreRecord & { scores: NonNullable<ScoreRecord['scores']> });
      return rec;
    },
    () => emptyRecord(studentId),
  );
  cache.files.set(file, saved);
  return saved;
}

/**
 * `subject` defaults to the active one; the score grid passes the subject the value was typed
 * in, because its saves are queued (review 3b M1). `undefined` clears the cell.
 */
export async function setScore(
  studentId: string,
  examId: string,
  questionId: string,
  value: number | string | null | undefined,
  year: string,
  subject = getActiveSubject()!,
): Promise<void> {
  await updateStudentScores(studentId, year, subject, (rec) => {
    const exam = (rec.scores[examId] ??= {});
    if (value === undefined) delete exam[questionId];
    else exam[questionId] = value;
  });
}

/** Changes what is overwritten for this exam, on the latest version of the file; undefined: nothing. */
export async function updateOverride(
  studentId: string,
  examId: string,
  edit: (now: Override | undefined) => Override | undefined,
  year: string,
  subject = getActiveSubject()!,
): Promise<void> {
  await updateStudentScores(studentId, year, subject, (rec) => {
    const next = edit(rec.overrides?.[examId]);
    if (next) (rec.overrides ??= {})[examId] = next;
    else {
      if (rec.overrides) delete rec.overrides[examId];
      if (rec.overrides && !Object.keys(rec.overrides).length) delete rec.overrides;
    }
  });
}

/**
 * Grade overwritten by the teacher: `overrides[examId] = { cijfer, berekend }`. `berekend` is
 * the calculated grade (rounded to one decimal, or null) when the override was set, so a later
 * change of the calculated grade can be flagged. `cijfer === null` removes the override.
 */
export async function setGradeOverride(
  studentId: string,
  examId: string,
  cijfer: number | null,
  berekend: number | null | undefined,
  year: string,
  subject = getActiveSubject()!,
): Promise<void> {
  const next = cijfer === null ? undefined : { cijfer, berekend: berekend ?? null };
  await updateOverride(studentId, examId, () => next, year, subject);
}

export async function setObservation(
  studentId: string,
  examId: string,
  obsId: string,
  checked: boolean,
  year: string,
  subject = getActiveSubject()!,
): Promise<void> {
  await updateStudentScores(studentId, year, subject, (rec) => {
    const observations = (rec.observations ??= {});
    const list = observations[examId] ?? [];
    if (checked) {
      if (!list.includes(obsId)) observations[examId] = [...list, obsId];
    } else {
      const left = list.filter((id) => id !== obsId);
      if (left.length) observations[examId] = left;
      else delete observations[examId];
    }
  });
}

/** Unticks an observatie of an exam for every student that has it (the observatie left the exam). */
export async function removeObsFromExamScores(
  obsId: string,
  examId: string,
  year: string,
  subject = getActiveSubject()!,
): Promise<void> {
  await Promise.all(
    getStudentsSync(year).map(async (s) => {
      const rec = await getStudentScores(s.id, year, subject);
      if (!rec.observations?.[examId]?.includes(obsId)) return;
      await updateStudentScores(s.id, year, subject, (fresh) => {
        const list = fresh.observations?.[examId];
        if (list) fresh.observations![examId] = list.filter((id) => id !== obsId);
      });
    }),
  );
}

/**
 * Removes everything the student's score file holds for this exam: a student who leaves every
 * projectgroep of a PO loses its scores (user 2026-11-10, review 22 M2).
 */
export async function removeStudentExamData(
  studentId: string,
  examId: string,
  year: string,
  subject = getActiveSubject()!,
): Promise<void> {
  await updateStudentScores(studentId, year, subject, (rec) => {
    for (const key of ['scores', 'overrides', 'observations', 'po'] as const) {
      const part = rec[key];
      if (part && typeof part === 'object') delete part[examId];
    }
  });
}

// ── Folder reads ───────────────────────────────────────────────────────────
// Every score file of a year and vak in one call (Step 7c): the list screens' statistics need
// them all, and one IPC call per student kept the main thread busy for seconds. Entries already
// cached are kept (they may be newer than this read); `ids` without a file are cached as "no
// file", as a single read would.
const scoreDirReads = new Map<string, { promise: Promise<void>; started: number }>();

export async function preloadScores(
  year: string,
  subject = getActiveSubject(),
  ids: string[] = getStudentsSync(year).map((s) => s.id),
): Promise<void> {
  if (!subject) return; // admin without a vak filter: no score folder (review 7c n6)
  const dir = `${year}/scores/${subject}`;
  // Everything cached already (a repeat render): nothing to read (review 7c M3). Absent files
  // are cached as such and refreshed by the watcher like the others.
  if (ids.every((id) => cachedRecord(year, subject, id) !== undefined)) return;
  let read = scoreDirReads.get(dir);
  if (!read) {
    const started = readTick();
    const promise = timed('store:readDir', () => window.maatwerk.readJsonDir(dir)).then((files) =>
      timed('store:decodeDir', () => {
        for (const { name, data } of files) {
          const rel = `${dir}/${name}`;
          // Changed by a colleague during the read: not cached, the next load reads it (7c).
          if (cachedFile(rel) === undefined && !changedSince(rel, started)) {
            cache.files.set(rel, decode(rel, data));
          }
        }
      }),
    );
    read = { promise, started };
    scoreDirReads.set(dir, read);
    void promise.finally(() => scoreDirReads.delete(dir)).catch(() => {});
  }
  await read.promise;
  for (const id of ids) {
    const rel = ypScore(year, subject, id);
    // "No file" only when nobody added it meanwhile (7c).
    if (cachedFile(rel) === undefined && !changedSince(rel, read.started)) {
      cache.files.set(rel, null);
    }
  }
}

// ── Questions about the data ───────────────────────────────────────────────
/**
 * Whether any student has data for the exam: asked of the core, the rule the write guards use
 * (maatwerk-core::locks, step 41). An unreadable score file counts as data (fail closed).
 */
export async function examHasScores(
  examId: string,
  year: string,
  subject = getActiveSubject()!,
): Promise<boolean> {
  try {
    return await window.maatwerk.examHasData(year, subject, String(examId));
  } catch (e) {
    console.warn('[store] examHasData', e);
    return true;
  }
}

/**
 * The highest score entered per question of the exam (edit-locks.md decision 11: the test
 * editor refuses a max below it). One folder read, as the list screens: it reads every score
 * file of the vak, so it is called once per Toets bewerken open, never in a loop (review 53 n5).
 */
export async function highestEnteredScores(
  exam: Pick<Exam, 'id' | 'questions'>,
  year: string,
  subject = getActiveSubject()!,
): Promise<Record<string, number>> {
  // Every score file of the vak, also of a student no longer on the year's list (review 41 n10):
  // the core's question lock reads the folder the same way.
  const files = await window.maatwerk.readJsonDir(`${year}/scores/${subject}`);
  return highestEntered(
    files.map((f) => f.data as Parameters<typeof highestEntered>[0][number]),
    { id: String(exam.id), questions: exam.questions },
  );
}

/**
 * For how many students a mark of a toets with two marks is overwritten; with one mark these do not
 * count (M6 decision 79). One folder read, as `highestEnteredScores`.
 */
export async function apartOverschreven(
  examId: string,
  year: string,
  subject = getActiveSubject()!,
): Promise<number> {
  const files = await window.maatwerk.readJsonDir(`${year}/scores/${subject}`);
  return files.filter((f) => {
    const o = (f.data as ScoreRecord | null)?.overrides?.[examId];
    return !!o?.apart && Object.keys(o.apart).length > 0 && (o.cijfer ?? null) === null;
  }).length;
}

/**
 * The students with data for one of the exams (the locked groups of an exam form); one folder read,
 * as `highestEnteredScores`.
 */
export async function studentsWithDataFor(
  examIds: readonly string[],
  year: string,
  subject = getActiveSubject()!,
): Promise<Set<string>> {
  const files = await window.maatwerk.readJsonDir(`${year}/scores/${subject}`);
  return new Set(
    files
      .filter((f) => examIds.some((id) => hasData(f.data as Parameters<typeof hasData>[0], id)))
      .map((f) => f.name.replace(/\.json$/, '')),
  );
}

/** Whether the student's score file holds anything for the exam (scores, grade, observaties, PO). */
export async function studentHasExamData(
  studentId: string,
  examId: string,
  year: string,
  subject = getActiveSubject()!,
): Promise<boolean> {
  return hasData(await getStudentScores(studentId, year, subject), examId);
}

/**
 * The students with data in any school year (step 41: they cannot be deleted), asked of the
 * core per year. An unreadable score folder is reported and counts as "all of them".
 */
export async function studentsWithDataAnyYear(): Promise<Set<string>> {
  const sets = await Promise.all(listYearsSync().map((y) => window.maatwerk.studentsWithData(y)));
  return new Set(sets.flat());
}

/**
 * A student's attempts over every year of the vak. `loaded`: the caller loaded every year of the
 * vak already (the cards load them once for a whole list, review 26-28 M2).
 */
export async function getStudentHistory(
  studentId: string,
  subject = getActiveSubject()!,
  { loaded = false }: { loaded?: boolean } = {},
): Promise<HistoryEntry[]> {
  const results: HistoryEntry[] = [];
  for (const year of listYearsSync()) {
    if (!loaded) await loadYear(year, subject);
    // Exam id -> exam, once per year (step 38.6). Built per call: cached exam lists are edited in
    // place, so a kept map could go stale.
    const exams = new Map(getExamsSync(year, subject).map((e) => [e.id, e]));
    const record = await getStudentScores(studentId, year, subject);
    const examIds = new Set([
      ...Object.keys(record.scores ?? {}),
      ...Object.keys(record.overrides ?? {}),
    ]);
    for (const examId of examIds) {
      const exam = exams.get(examId);
      if (!exam) continue;
      results.push({
        exam: { ...exam, academic_year: year },
        questionScores: record.scores?.[examId] ?? {},
        override: record.overrides?.[examId],
        po: record.po?.[examId],
      });
    }
  }
  results.sort(compareHistory);
  return results;
}

/** The best attempt of a student; with two marks that of the highest one, and one per mark. */
export interface StudentBest extends BestEntry {
  /** The lower first; only the marks that have a grade. */
  marks?: (BestEntry & { niveau: Niveau })[];
}

/**
 * Per student id, the best attempt at the exam `parentId` and its resits. `niveaus`: per student the
 * marks of a toets with two, each with an attempt of its own (M6 decisions 76 to 78).
 */
export async function computeBestGradeMap(
  parentId: string,
  year: string,
  subject = getActiveSubject()!,
  niveaus: ReadonlyMap<string, readonly Niveau[]> | null = null,
): Promise<Record<string, StudentBest>> {
  const parentExam = getExamsSync(year, subject).find((e) => e.id === parentId);
  if (!parentExam) return {};
  const attempts = [parentExam, ...getResitsSync(parentId, year, subject)];
  const best: Record<string, StudentBest> = {};
  for (const s of getStudentsSync(year)) {
    const rec = await getStudentScores(s.id, year, subject);
    const own = niveaus?.get(String(s.id));
    if (!own) {
      const entry = bestAttempt(rec, attempts);
      if (entry) best[s.id] = entry;
      continue;
    }
    const marks = own.flatMap((niveau) => {
      const entry = bestAttempt(rec, attempts, niveau);
      return entry ? [{ ...entry, niveau }] : [];
    });
    if (marks.length) best[s.id] = { ...marks.at(-1)!, marks };
  }
  return best;
}

// examResults per (score record, exam), for the statistics on the list screens (Step 7c). A
// cached record or exam that changes is replaced, never edited in place, so its identity is its
// revision; the cijferbepaling, the taxonomie and the question list are checked anyway (the score
// modal adjusts a copy's n_term). Results are read-only.
type Results = ReturnType<typeof examResults>;
interface MemoEntry {
  nTerm: Exam['n_term'];
  /** As text: a norm may change in place. */
  norm: string | undefined;
  taxonomie: Exam['taxonomie'];
  questions: Exam['questions'];
  rubric: unknown;
  value: Results;
}
const resultsMemo = new WeakMap<ScoreRecord, WeakMap<object, MemoEntry>>();

export function examResultsMemo(
  rec: ScoreRecord | null | undefined,
  exam: Parameters<typeof examResults>[1],
): Results {
  if (!rec || typeof rec !== 'object' || !exam) return examResults(rec, exam);
  let perExam = resultsMemo.get(rec);
  if (!perExam) resultsMemo.set(rec, (perExam = new WeakMap()));
  const hit = perExam.get(exam);
  // A PO is graded with its rubric: a reloaded rubric is a new object (review 22 m3).
  const rubric = rubricOf(exam as Exam);
  const norm = exam.norm && JSON.stringify(exam.norm);
  const { n_term: nTerm, taxonomie, questions } = exam;
  if (
    hit &&
    hit.nTerm === nTerm &&
    hit.norm === norm &&
    hit.taxonomie === taxonomie &&
    hit.questions === questions &&
    hit.rubric === rubric
  )
    return hit.value;
  const value = examResults(rec, exam);
  perExam.set(exam, { nTerm, norm, taxonomie, questions, rubric, value });
  return value;
}
