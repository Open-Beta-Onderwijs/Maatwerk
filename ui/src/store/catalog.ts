// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Observaties and rubrics: shared per vak, one file each (`observaties/<id>.json`,
 * `rubrics/<id>.json`), and which tests and rubrics use an observatie.
 */

import { WI_VARIANTS } from '../domain/opdrachten';
import { setRubricLookup } from '../domain/po';
import { SUBJECT_DISPLAY } from '../domain/rapport';
import { type Rubric, type RubricUse, normaliseRubric } from '../domain/rubric';
import type { Exam, Observatie } from '../domain/types';
import { orFallback, refusalReason } from '../bridge/errors';
import { READ_ONLY_CODE, noteReadOnly, readOnlyError } from '../services/read-only';
import { cache, changed, listKey } from './cache';
import { SAVE_FAILED, deleteFile, saveEntity } from './io';
import { getActiveSubject, ypObs, ypRubric } from './session';
import type { StoreError } from './types';
import { examWiVariants } from '../domain/wis-subs';

// ── Observaties ────────────────────────────────────────────────────────────
/** An observatie's vakken: `subjects`, or the older single `subject`. */
function obsSubjects(obs: Observatie): string[] {
  if (Array.isArray(obs.subjects)) return obs.subjects;
  return obs.subject ? [obs.subject] : [];
}

/** Whether the observatie belongs to `subject` (`wi`: any wiskunde variant). */
export function obsMatchesSubject(obs: Observatie, subject: string): boolean {
  const subjects = obsSubjects(obs);
  if (subject === 'wi') return subjects.some((s) => WI_VARIANTS.has(s));
  return subjects.includes(subject);
}

export async function loadObservaties(subject: string): Promise<Observatie[]> {
  let list = cache.observaties.get(subject);
  if (list === undefined) {
    const all = (await window.maatwerk.readAllJson('observaties')) as Observatie[];
    list = all.filter((o) => obsMatchesSubject(o, subject));
    cache.observaties.set(subject, list);
  }
  return list;
}

export function getObservatiesSync(subject = getActiveSubject()): Observatie[] {
  return (subject && cache.observaties.get(subject)) || [];
}

export async function getObservaties(subject = getActiveSubject()!): Promise<Observatie[]> {
  return loadObservaties(subject);
}

/** Drops every vak's list (a multi-vak observatie changes several) and reloads `subject`'s. */
export async function reloadObservaties(subject: string | null): Promise<void> {
  for (const key of [...cache.observaties.keys()]) cache.observaties.delete(key);
  if (subject) await loadObservaties(subject);
}

export async function upsertObservation(
  obs: Observatie,
  subject = getActiveSubject()!,
): Promise<void> {
  // An empty `subjects` list falls back to the single `subject`, then to the active vak.
  const given = obs.subjects?.length ? obs.subjects : null;
  const { subject: single, ...rest } = obs;
  const updated = { ...rest, subjects: given ?? (single ? [single] : [subject]) };
  await saveEntity(ypObs(updated.id), updated, updated._meta?.rev);
  await reloadObservaties(subject);
}

export async function deleteObservation(id: string, subject = getActiveSubject()!): Promise<void> {
  await deleteFile(ypObs(id));
  await reloadObservaties(subject);
}

// ── Rubrics (step 21; the core checks the rules and the lock on every save) ─
// A PO is graded with its rubric (step 22): the grade calls find it in the cache.
setRubricLookup((id, subject) =>
  (cache.rubrics.get(subject ?? getActiveSubject() ?? '') ?? []).find((r) => r.id === id),
);

export async function loadRubrics(subject: string): Promise<Rubric[]> {
  let list = cache.rubrics.get(subject);
  if (list === undefined) {
    const all = await window.maatwerk.readAllJson('rubrics');
    // Normalised: one damaged file must not break the tab (review 21 m5).
    list = all.map(normaliseRubric).filter((r) => r.id && r.subject === subject);
    cache.rubrics.set(subject, list);
  }
  return list;
}

export function getRubricsSync(subject = getActiveSubject()): Rubric[] {
  return (subject && cache.rubrics.get(subject)) || [];
}

export async function getRubrics(subject = getActiveSubject()!): Promise<Rubric[]> {
  return loadRubrics(subject);
}

/** Drops every vak's rubrics and reloads `subject`'s. */
export async function reloadRubrics(subject: string | null): Promise<void> {
  for (const key of [...cache.rubrics.keys()]) cache.rubrics.delete(key);
  if (subject) await loadRubrics(subject);
}

/** A refusal by the core (invalid, or locked while a PO uses the rubric): its Dutch text. */
function refused(message: string): StoreError {
  return Object.assign(new Error(message), { code: 'refused' });
}

export async function upsertRubric(rubric: Rubric, subject = getActiveSubject()!): Promise<void> {
  const rel = ypRubric(rubric.id);
  try {
    await saveEntity(rel, { ...rubric, subject: rubric.subject || subject }, rubric._meta?.rev);
  } catch (e) {
    // By code, not by the message's prefix (review 21 n7).
    const err = e as StoreError;
    if (err?.code === SAVE_FAILED && err.relPath === rel && err.reason !== 'conflict') {
      throw refused(String(err.reason));
    }
    throw e;
  }
  await reloadRubrics(subject);
}

export async function deleteRubric(id: string, subject = getActiveSubject()!): Promise<void> {
  try {
    await window.maatwerk.deleteFile(ypRubric(id));
  } catch (e) {
    const reason = refusalReason(e);
    if (reason === READ_ONLY_CODE) {
      noteReadOnly();
      throw readOnlyError();
    }
    throw refused(reason);
  }
  changed();
  await reloadRubrics(subject);
}

/** Per rubric id, the PO's in any school year that use it (decision 20). */
export async function rubricUsage(): Promise<Partial<Record<string, RubricUse[]>>> {
  return (await window.maatwerk.rubricUsage()) ?? {};
}

// ── Where an observatie is used ────────────────────────────────────────────
/**
 * Every year's exams and every vak's rubrics in the cache, so the observatie form's Toets/PO lock
 * and the delete guard see all of them, not only the loaded year and the active vak (review 21
 * m6). One read per year; cached like the rest.
 */
let usageIncomplete = false;

export async function loadObsUsage(): Promise<void> {
  const years = await orFallback(window.maatwerk.listYears(), [] as string[], 'store');
  const subjects = Object.keys(SUBJECT_DISPLAY);
  let incomplete = false;
  await Promise.all([
    loadAllRubrics(subjects).catch((e: unknown) => {
      console.warn('[store] rubrics for the observatie usage', e);
      incomplete = true;
    }),
    ...years.map(async (year) => {
      if (subjects.every((s) => cache.exams.has(listKey(year, s)))) return;
      // One unreadable year no longer breaks the screen (review 37 m2): it is marked, and the
      // delete guard and the Toets/PO lock fail closed (`obsUsageIncomplete`).
      let all: Exam[];
      try {
        all = (await window.maatwerk.readAllJson(`${year}/exams`)) as Exam[];
      } catch (e) {
        console.warn(`[store] ${year}/exams for the observatie usage`, e);
        incomplete = true;
        return;
      }
      for (const s of subjects) {
        const key = listKey(year, s);
        if (!cache.exams.has(key))
          cache.exams.set(
            key,
            all.filter((e) => e.subject === s),
          );
      }
    }),
  ]);
  usageIncomplete = incomplete;
}

/** True when the last `loadObsUsage` could not read every year or the rubrics. */
export function obsUsageIncomplete(): boolean {
  return usageIncomplete;
}

/** Every vak's rubrics from one folder read (review 37 n6: was one read per vak). */
async function loadAllRubrics(subjects: readonly string[]): Promise<void> {
  if (subjects.every((s) => cache.rubrics.has(s))) return;
  const all = (await window.maatwerk.readAllJson('rubrics')).map(normaliseRubric);
  for (const s of subjects)
    if (!cache.rubrics.has(s))
      cache.rubrics.set(
        s,
        all.filter((r) => r.id && r.subject === s),
      );
}

const rubricUses = (r: Rubric, obsId: string) =>
  r.obs_ids.includes(obsId) || r.categories.some((c) => c.obs_ids.includes(obsId));

const examUses = (e: Exam, obsId: string) => (e.obs_ids ?? []).includes(obsId);

/** Whether a loaded rubric of any vak uses the observatie (general or in a category). */
export function obsIsUsedInAnyRubric(obsId: string): boolean {
  return [...cache.rubrics.values()].some((list) => list.some((r) => rubricUses(r, obsId)));
}

/** Whether a loaded exam of any year and vak uses the observatie. */
export function obsIsUsedInAnyExam(obsId: string): boolean {
  return [...cache.exams.values()].some((list) => list.some((e) => examUses(e, obsId)));
}

/**
 * The scopes of the loaded tests and rubrics that link the observatie (after `loadObsUsage`):
 * Observatie bewerken keeps what they use (edit-locks.md decision 12).
 */
export function obsLinkScopes(obsId: string) {
  const tests = [...cache.exams.values()]
    .flat()
    .filter((e) => examUses(e, obsId))
    .map((e) => ({
      jaarlaag: e.jaarlaag,
      schoolsoort: e.schoolsoort,
      subject: e.subject,
      variants: examWiVariants(e),
    }));
  const rubrics = [...cache.rubrics.values()]
    .flat()
    .filter((r) => rubricUses(r, obsId))
    .map((r) => ({ jaarlagen: r.jaarlagen, schoolsoort: r.schoolsoort, subject: r.subject }));
  return { tests, rubrics };
}
