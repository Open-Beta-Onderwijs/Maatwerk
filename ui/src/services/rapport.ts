// SPDX-License-Identifier: AGPL-3.0-or-later

// Loads what the rapport needs through the Store and the bridge, builds the
// report data (src/domain/rapport.ts) and asks the backend to compile it.
// Dependencies are passed in, so tests run it on a MockApi without the DOM.

import type { MaatwerkApi } from '../bridge/api';
import { orFallback } from '../bridge/errors';
import { buildPoRapportData, type PoRapportInput } from '../domain/po-rapport';
import { buildRapportData, niveauTekstenFile, type OnderwerpInput } from '../domain/rapport';
import { zonderBestand, type AdviesData } from '../domain/niveau-teksten';
import { metNiveaus, taxonomieVan } from '../domain/taxonomie';
import type { Exam, Group, Observatie, ScoreRecord, Student, StudentId } from '../domain/types';
import { examVakken } from '../domain/vakken';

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

/** The texts per level of the exam's file, else the defaults of its taxonomie. */
export async function loadAdviesData(
  exam: Exam,
  api: Pick<MaatwerkApi, 'readJson'>,
): Promise<AdviesData> {
  return readAdviesData(exam, null, api);
}

/** Those of `vak`, or of the exam's only one; a missing or unreadable file gives the defaults. */
async function readAdviesData(
  exam: Exam,
  vak: string | null,
  api: Pick<MaatwerkApi, 'readJson'>,
): Promise<AdviesData> {
  const taxonomie = taxonomieVan(exam);
  if (!metNiveaus(taxonomie)) return { uitleg: {}, leeradvies: {}, grenswaarden: {} };
  const path = niveauTekstenFile(exam, vak);
  const data = path ? await orFallback(api.readJson(path), null, 'rapport') : null;
  return (data as AdviesData | null) ?? zonderBestand(taxonomie);
}

/**
 * An exam of several vakken (decision 188): per vak the advice of its students, its own file, else
 * the defaults; never another vak's (decision 189, review 53d M2).
 */
export async function loadAdviesByVak(
  exam: Exam,
  api: Pick<MaatwerkApi, 'readJson'>,
): Promise<Record<string, AdviesData>> {
  const vakken = examVakken(exam);
  if (vakken.length < 2) return {};
  const out: Record<string, AdviesData> = {};
  for (const v of vakken) out[v] = await readAdviesData(exam, v, api);
  return out;
}

/**
 * Collects all student data for `exam` in `year` and compiles the Typst rapport; `onderwerpen`: with
 * the block Onderwerpen.
 */
export async function compileRapport(
  exam: Exam,
  year: string,
  { Store, api }: RapportDeps,
  onderwerpen: OnderwerpInput | null = null,
) {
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
    adviesByVak: await loadAdviesByVak(exam, api),
    onderwerpen,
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
