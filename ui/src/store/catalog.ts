// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Observaties and rubrics: shared per vak, one file each (`observaties/<id>.json`,
 * `rubrics/<id>.json`), and which tests and rubrics use an observatie.
 */

import { setRubricLookup } from '../domain/po';
import { type Rubric, type RubricUse, normaliseRubric } from '../domain/rubric';
import type { Exam, Observatie } from '../domain/types';
import { refusalReason, userMessage } from '../bridge/errors';
import { READ_ONLY_CODE, noteReadOnly, readOnlyError } from '../services/read-only';
import { cache, changed, refreshOutdated } from './cache';
import { SAVE_FAILED, deleteFile, saveEntity } from './io';
import { getActiveSubject, getSchoolSync, ypObs, ypRubric } from './session';
import type { StoreError } from './types';
import { examVakken, onlyVak, setVakSources, vakkenFit, type VakSchool } from '../domain/vakken';
import type { ObsLinkScopes, ObsUsage, RubricScope, TestScope } from '../domain/obs-locks';

// ── Observaties ────────────────────────────────────────────────────────────
/** An observatie's vakken (`subjects`). */
function obsSubjects(obs: Observatie): string[] {
  return Array.isArray(obs.subjects) ? obs.subjects : [];
}

/** Whether the observatie belongs to the sectie `subject`. */
export function obsMatchesSubject(obs: Observatie, subject: string): boolean {
  return vakkenFit(obsSubjects(obs), subject);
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
  await refreshOutdated('observaties/');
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
  // An empty `subjects` list falls back to the vak of a sectie with one.
  const updated = {
    ...obs,
    subjects: obs.subjects?.length ? obs.subjects : onlyVak(subject, null),
  };
  await saveEntity(ypObs(updated.id), updated, updated._meta?.rev);
  await reloadObservaties(subject);
}

export async function deleteObservation(id: string, subject = getActiveSubject()!): Promise<void> {
  await deleteFile(ypObs(id));
  await reloadObservaties(subject);
}

// ── Vakken (1.3) ─────────────────────────────────────────────────────────────
// The vakken come from school.json; an exam badge has the letters of the vakken of its groups.
setVakSources({
  school: () => getSchoolSync() as VakSchool,
  groups: (ids) =>
    !ids.length
      ? []
      : [...cache.groups.values()]
          .flat()
          .filter((g) => ids.includes(g.id))
          .map(({ id, vak, schoolsoort }) => ({ id, vak, schoolsoort: schoolsoort ?? [] })),
});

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
  await refreshOutdated('rubrics/');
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
      throw refused(userMessage(err));
    }
    throw e;
  }
  await reloadRubrics(subject);
}

export async function deleteRubric(id: string, subject = getActiveSubject()!): Promise<void> {
  try {
    await window.maatwerk.deleteFile(ypRubric(id));
  } catch (e) {
    if (refusalReason(e) === READ_ONLY_CODE) {
      noteReadOnly();
      throw readOnlyError();
    }
    throw refused(userMessage(e));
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
 * Where every observatie is used, in every year and vak, so the observatie form's Toets/PO lock
 * and the delete guard see all of them (review 21 m6). The core answers with the scopes only
 * (decision 217): a teacher does not read another vak's exams or rubrics.
 */
let usage: ObsUsage = { usage: {}, complete: true };

export async function loadObsUsage(): Promise<void> {
  try {
    usage = await window.maatwerk.observatieUsage();
  } catch (e) {
    // Review 37 m2: the delete guard and the Toets/PO lock then fail closed.
    console.warn('[store] the observatie usage', e);
    usage = { usage: {}, complete: false };
  }
}

/** True when the last `loadObsUsage` could not read every year or the rubrics. */
export function obsUsageIncomplete(): boolean {
  return !usage.complete;
}

const rubricUses = (r: Rubric, obsId: string) =>
  r.obs_ids.includes(obsId) || r.categories.some((c) => c.obs_ids.includes(obsId));

const examUses = (e: Exam, obsId: string) => (e.obs_ids ?? []).includes(obsId);

/**
 * Whether a rubric of any vak uses the observatie: the core's usage plus the loaded rubrics (a
 * link saved since `loadObsUsage` counts too; one removed since keeps the lock until then).
 */
export function obsIsUsedInAnyRubric(obsId: string): boolean {
  return (
    (usage.usage[obsId]?.rubrics.length ?? 0) > 0 ||
    [...cache.rubrics.values()].some((list) => list.some((r) => rubricUses(r, obsId)))
  );
}

/** Whether an exam of any year and vak uses the observatie (as `obsIsUsedInAnyRubric`). */
export function obsIsUsedInAnyExam(obsId: string): boolean {
  return (
    (usage.usage[obsId]?.tests.length ?? 0) > 0 ||
    [...cache.exams.values()].some((list) => list.some((e) => examUses(e, obsId)))
  );
}

/**
 * The scopes of the tests and rubrics that link the observatie (after `loadObsUsage`, plus the
 * loaded ones): Observatie bewerken keeps what they use (edit-locks.md decision 12).
 */
export function obsLinkScopes(obsId: string): ObsLinkScopes {
  const known = usage.usage[obsId];
  const tests: TestScope[] = [
    ...(known?.tests ?? []),
    ...[...cache.exams.values()]
      .flat()
      .filter((e) => examUses(e, obsId))
      .map((e) => ({
        jaarlaag: e.jaarlaag,
        schoolsoort: e.schoolsoort,
        subject: e.subject,
        vakken: examVakken(e),
      })),
  ];
  const rubrics: RubricScope[] = [
    ...(known?.rubrics ?? []),
    ...[...cache.rubrics.values()]
      .flat()
      .filter((r) => rubricUses(r, obsId))
      .map((r) => ({ jaarlagen: r.jaarlagen, schoolsoort: r.schoolsoort, subject: r.subject })),
  ];
  return { tests, rubrics };
}
