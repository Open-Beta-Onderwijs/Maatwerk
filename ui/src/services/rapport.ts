// SPDX-License-Identifier: AGPL-3.0-or-later

// Loads what the rapport needs through the Store and the bridge, builds the
// report data (src/domain/rapport.ts) and asks the backend to compile it.
// Dependencies are passed in, so tests run it on a MockApi without the DOM.

import type { MaatwerkApi } from '../bridge/api';
import { orFallback } from '../bridge/errors';
import { buildPoRapportData, type PoRapportInput } from '../domain/po-rapport';
import {
  buildRapportData,
  defaultTabData,
  rttiExplFileCandidates,
  type AdviesData,
} from '../domain/rapport';
import type { Exam, Group, Observatie, ScoreRecord, Student, StudentId } from '../domain/types';
import { examWisSubs } from '../domain/wis-subs';

/** The part of the Store the rapport uses (injected: the tests pass their own). */
export interface RapportStore {
  loadYear(year: string, subject?: string | null): Promise<void>;
  preloadScores(year: string, subject?: string): Promise<void>;
  getObservaties(subject?: string): Promise<Observatie[]>;
  getStudentsSync(year: string): Student[];
  getGroupsSync(year: string, subject?: string | null): Group[];
  getObservatiesSync(subject?: string): Observatie[];
  getStudentScores(studentId: StudentId, year: string, subject?: string): Promise<ScoreRecord>;
}

export interface RapportDeps {
  Store: RapportStore;
  api: Pick<MaatwerkApi, 'readJson' | 'renderRapportPdf'>;
}

/** The first advice file that exists for the exam (B9: both key schemes), else the defaults. */
export async function loadAdviesData(
  exam: Exam,
  api: Pick<MaatwerkApi, 'readJson'>,
): Promise<AdviesData> {
  return (await findAdviesData(rttiExplFileCandidates(exam), api)) ?? defaultTabData();
}

/** The first of `paths` that exists; an unreadable file counts as missing. */
async function findAdviesData(
  paths: string[],
  api: Pick<MaatwerkApi, 'readJson'>,
): Promise<AdviesData | null> {
  for (const path of paths) {
    const data = (await orFallback(api.readJson(path), null, 'rapport')) as AdviesData | null;
    if (data) return data;
  }
  return null;
}

/**
 * An exam of several subcategories (decision 188): per variant the advice of its students, its
 * own file (`wisa_<jaar>`), else `wi_<jaar>`, else the defaults; never another subcategory's
 * (decision 189, review 53d M2).
 */
export async function loadAdviesByVariant(
  exam: Exam,
  api: Pick<MaatwerkApi, 'readJson'>,
): Promise<Record<string, AdviesData>> {
  const subs = exam.subject === 'wi' ? examWisSubs(exam) : [];
  if (subs.length < 2) return {};
  const out: Record<string, AdviesData> = {};
  for (const v of subs)
    out[v] = (await findAdviesData(rttiExplFileCandidates(exam, v), api)) ?? defaultTabData();
  return out;
}

/** Collects all student data for `exam` in `year` and compiles the Typst rapport. */
export async function compileRapport(exam: Exam, year: string, { Store, api }: RapportDeps) {
  const subject = exam?.subject;

  // Students, groups, scores and observaties of this subject
  await Promise.all([
    Store.loadYear(year, subject),
    Store.preloadScores(year, subject),
    Store.getObservaties(subject),
  ]);

  const students = Store.getStudentsSync(year);
  const records = new Map<Student, ScoreRecord>();
  for (const s of students) records.set(s, await Store.getStudentScores(s.id, year, subject));

  const { studentData, examInfo } = buildRapportData({
    exam,
    students,
    groups: Store.getGroupsSync(year, subject),
    recordOf: (s) => records.get(s),
    observaties: Store.getObservatiesSync(subject),
    adviesData: await loadAdviesData(exam, api),
    adviesByVariant: await loadAdviesByVariant(exam, api),
  });
  return api.renderRapportPdf(exam.id, studentData, examInfo);
}

/**
 * The PO rapport (step 24): every graded student of the PO in one PDF. Without any, nothing is
 * compiled (`result` null). `skipped` names the students without a rapport.
 */
export async function compilePoRapport(
  input: PoRapportInput,
  api: Pick<MaatwerkApi, 'renderPoRapportPdf'>,
) {
  const { students, poInfo, skipped } = buildPoRapportData(input);
  const result = students.length
    ? await api.renderPoRapportPdf(input.exam.id, students, poInfo)
    : null;
  return { result, skipped, classes: students.map((s) => s.klas) };
}
