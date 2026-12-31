// SPDX-License-Identifier: AGPL-3.0-or-later

/** A year's exams per vak (one file each), herkansing families and per-field updates. */

import { refusalReason } from '../bridge/errors';
import { resitsOf } from '../domain/attempts';
import { nextVolgnummer } from '../domain/ids';
import { metWaarde, type NormPlek } from '../domain/norm-keuze';
import { savedOpdrachtenFilter } from '../domain/opdrachten-filter';
import {
  type Exam,
  type CijferCard,
  type OpdrachtenFilter,
  type VraagCard,
  withExamDefaults,
} from '../domain/types';
import { isReadOnlyError, noteReadOnly, readOnlyError } from '../services/read-only';
import { UNREADABLE, cache, changed, listKey, readChanged, refreshOutdated } from './cache';
import {
  conflictDetails,
  conflictError,
  deleteFile,
  saveEntity,
  saveFailed,
  stampMeta,
  update,
} from './io';
import { getActiveSubject, ypExam } from './session';
import type { StoreError } from './types';

const subjectOr = (subject: string | null | undefined) => subject ?? getActiveSubject();

export async function loadExams(year: string, subject: string | null): Promise<Exam[]> {
  await refreshOutdated(`${year}/exams/`);
  const key = listKey(year, subject);
  let exams = cache.exams.get(key);
  if (exams === undefined) {
    const all = (await window.maatwerk.readAllJson(`${year}/exams`)) as Exam[];
    exams = all.filter((e) => e.subject === subject);
    cache.exams.set(key, exams);
  }
  return exams;
}

export function getExamsSync(year: string, subject = getActiveSubject()): Exam[] {
  return cache.exams.get(listKey(year, subject)) ?? [];
}

export async function getExams(year: string, subject = getActiveSubject()): Promise<Exam[]> {
  return loadExams(year, subject);
}

/** Puts a saved or re-read exam in its vak's cached list. */
function putCachedExam(year: string, exam: Exam, subject?: string | null): void {
  const key = listKey(year, exam.subject ?? subjectOr(subject));
  const list = cache.exams.get(key) ?? [];
  const i = list.findIndex((e) => e.id === exam.id);
  if (i >= 0) list[i] = exam;
  else list.push(exam);
  cache.exams.set(key, list);
}

/** The exam as saved: the vak filled in, the v3 defaults, no `academic_year` (a view field). */
function prepared(exam: Partial<Exam>): Exam {
  const clean = { ...exam, subject: exam.subject ?? getActiveSubject() ?? undefined };
  delete clean.academic_year;
  // Format v3 (step 18): every exam has `kind` and `diagnostic`.
  return withExamDefaults(clean) as Exam;
}

const cachedExam = (year: string, exam: Exam) =>
  cache.exams.get(listKey(year, exam.subject ?? null))?.find((e) => e.id === exam.id);

export async function upsertExam(exam: Partial<Exam>, year: string): Promise<Exam> {
  const updated = prepared(exam);
  const old = cachedExam(year, updated);
  let merged = updated;
  if (old) {
    updated.volgnummer = updated.volgnummer ?? old.volgnummer;
    merged = { ...old, ...updated };
  } else if (!updated.volgnummer) {
    const list = cache.exams.get(listKey(year, updated.subject ?? null)) ?? [];
    const seq = nextVolgnummer(list, updated);
    if (seq !== undefined) updated.volgnummer = seq;
  }
  const saved = await saveEntity(ypExam(year, merged.id), merged, merged._meta?.rev);
  putCachedExam(year, saved);
  return saved;
}

/**
 * Saves a herkansing family at once (step 41, decision 5): `exams` are the original and every
 * attempt, edited; each is merged over the cached version as `upsertExam` does. The core saves
 * the attempts, then the original, and refuses a family that does not agree.
 */
export async function saveExamFamily(exams: Partial<Exam>[], year: string): Promise<Exam[]> {
  const merged = exams.map((exam) => {
    const updated = prepared(exam);
    const old = cachedExam(year, updated);
    return old ? { ...old, ...updated } : updated;
  });
  let saved: Exam[];
  try {
    saved = (await window.maatwerk.saveExamFamily(year, merged)) as Exam[];
  } catch (e) {
    // The core saves the attempts first: after a failure halfway they are on disk with a new
    // revision, so the cache takes the family from disk again (review 41 M2).
    await refreshExams(year, merged);
    const err = e as StoreError & { details?: { path?: string } };
    if (err?.code === 'conflict') throw conflictError(conflictDetails(e));
    if (isReadOnlyError(e)) {
      noteReadOnly();
      throw readOnlyError();
    }
    if (err?.code === 'edit_locked') throw e;
    throw saveFailed(err?.details?.path ?? `${year}/exams`, refusalReason(e));
  }
  for (const exam of saved) putCachedExam(year, exam);
  changed();
  return saved;
}

/** Re-reads these exams from disk into the cache; one that is gone leaves the cache. */
async function refreshExams(year: string, exams: Exam[]): Promise<void> {
  for (const exam of exams) {
    const rel = ypExam(year, exam.id);
    try {
      const fresh = await readChanged(rel);
      // Not readable now: keep the cached one, its rev still guards a save (review 1.0 m11).
      if (fresh === UNREADABLE) continue;
      if (fresh) putCachedExam(year, fresh as Exam, exam.subject);
      else {
        const key = listKey(year, subjectOr(exam.subject));
        cache.exams.set(
          key,
          (cache.exams.get(key) ?? []).filter((e) => e.id !== exam.id),
        );
      }
    } catch (e) {
      console.warn('[store] refreshExams', rel, e);
    }
  }
  changed();
}

/** Applies `edit` to the latest version of the exam on disk (a field update, no rev check). */
async function updateExamFields(
  year: string,
  examId: string,
  subject: string | null,
  edit: (exam: Exam) => void,
): Promise<Exam> {
  const saved = await update<Exam>(ypExam(year, examId), (exam, onDisk) => {
    if (!onDisk) throw new Error(`Toets ${examId} bestaat niet meer.`);
    edit(exam);
    return stampMeta(exam, onDisk);
  });
  putCachedExam(year, saved, subject);
  return saved;
}

/**
 * The N-term is merged into the latest version on disk without a conflict check: it is a single
 * value, and other edits to the exam must not be lost.
 */
export function setExamNTerm(
  examId: string,
  nTerm: number,
  year: string,
  subject = getActiveSubject(),
): Promise<Exam> {
  return updateExamFields(year, examId, subject, (exam) => {
    exam.n_term = nTerm;
  });
}

/**
 * One value of the norm, merged as the N-term is. A cijferbepaling that a colleague changed into
 * another one is not overwritten: a conflict.
 */
export function setExamNormWaarde(
  examId: string,
  plek: NormPlek,
  value: number,
  year: string,
  subject = getActiveSubject(),
): Promise<Exam> {
  return updateExamFields(year, examId, subject, (exam) => {
    const nieuw = metWaarde(exam, plek, value);
    if (!nieuw) throw conflictError(exam._meta);
    Object.assign(exam, nieuw);
  });
}

/**
 * Saves the opdrachten coupling (and the grade and question cards, and the two switches of F-36)
 * into the latest version of the exam on disk, like the N-term: only these fields. Empty card
 * lists and a filter with both switches off remove their key.
 */
export function setExamOpdrachten(
  examId: string,
  coupling: Record<string, string[]>,
  year: string,
  subject = getActiveSubject(),
  cijferCards: CijferCard[] = [],
  vraagCards: VraagCard[] = [],
  filter: OpdrachtenFilter = {},
): Promise<Exam> {
  return updateExamFields(year, examId, subject, (exam) => {
    exam.opdrachten = coupling;
    const saved = savedOpdrachtenFilter(filter);
    if (saved) exam.opdrachtenFilter = saved;
    else delete exam.opdrachtenFilter;
    if (cijferCards.length) exam.opdrachtenCijfer = cijferCards;
    else delete exam.opdrachtenCijfer;
    if (vraagCards.length) exam.opdrachtenVraag = vraagCards;
    else delete exam.opdrachtenVraag;
  });
}

export async function deleteExam(id: string, year: string): Promise<void> {
  const exam = getExamsSync(year).find((e) => e.id === id);
  if (!exam) return;
  if (examHasResits(id, year)) throw new Error('has_resits');
  await deleteFile(ypExam(year, id));
  const key = listKey(year, subjectOr(exam.subject));
  cache.exams.set(
    key,
    (cache.exams.get(key) ?? []).filter((e) => e.id !== id),
  );
}

// ── Resits ─────────────────────────────────────────────────────────────────
export function getResitsSync(parentId: string, year: string, subject = getActiveSubject()) {
  return resitsOf(getExamsSync(year, subject), parentId);
}

export function examHasResits(examId: string, year: string, subject = getActiveSubject()) {
  return getExamsSync(year, subject).some((e) => e.parent_id === examId);
}
