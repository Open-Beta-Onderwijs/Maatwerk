// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * Opdrachten (one folder each, C14) and the coupling of an exam's observaties and grade/question
 * cards to them. The coupling rules are in `domain/opdrachten.ts`; these supply the active vak
 * and the cached opdrachten.
 */

import {
  type Assignments,
  assignOpdrachten,
  opdrachtCijferCards,
  opdrachtCoupling,
  opdrachtMatchesExam as opdrachtMatchesExamFor,
  opdrachtVraagCards,
} from '../domain/opdrachten';
import type { CijferCard, Exam, Opdracht, ScoreRecord, VraagCard } from '../domain/types';
import { cache, changed, refreshOutdated } from './cache';
import { getObservaties, getObservatiesSync } from './catalog';
import { getGroupsSync, getStudentsSync } from './groups';
import { deleteFile, saveEntity } from './io';
import { getStudentScores, preloadScores } from './scores';
import { getActiveSubject, ypOpdracht } from './session';
import { loadYear } from './years';

async function loadOpdrachten(): Promise<Opdracht[]> {
  let list = cache.opdrachten.get();
  if (list === undefined) {
    const all = (await window.maatwerk.readOpdrachten()) as (Opdracht | null)[];
    list = all.filter((o): o is Opdracht => Boolean(o?.id));
    cache.opdrachten.set(list);
  }
  return list;
}

/** Drops the cached opdrachten and reads them again. */
export async function reloadOpdrachten(): Promise<void> {
  cache.opdrachten.clear();
  await loadOpdrachten();
}

export function getOpdrachtenSync(): Opdracht[] {
  return cache.opdrachten.get() ?? [];
}

export async function getOpdrachten(): Promise<Opdracht[]> {
  await refreshOutdated('opdrachten/');
  return loadOpdrachten();
}

export async function upsertOpdracht(opdracht: Opdracht): Promise<void> {
  const baseRev =
    opdracht._meta?.rev ?? getOpdrachtenSync().find((o) => o.id === opdracht.id)?._meta?.rev;
  await saveEntity(ypOpdracht(opdracht.id), opdracht, baseRev);
  await reloadOpdrachten();
}

/**
 * A new opdracht: its opdracht.json first, which claims the id, then its folder (main.typ,
 * lib.typ, opdracht.typ, C14). A folder that fails removes the record again (as `copyOne`), so
 * no orphan folder or record stays (review 1.0 m10, 09 m6).
 */
export async function createOpdracht(opdracht: Opdracht): Promise<void> {
  await upsertOpdracht(opdracht);
  try {
    await window.maatwerk.createOpdrachtFolder(opdracht.id);
  } catch (e) {
    await removeCopies([opdracht.id]);
    throw e;
  }
}

/**
 * A new opdracht id (`opdracht_<ms>`, the id names the opdracht's folder), not used by an
 * opdracht in the cache (review 1.0 n38).
 */
export function newOpdrachtId(): string {
  return freshId(new Set());
}

/** A fresh opdracht id (`opdracht_<ms>`), not used yet and not in `taken`. */
function freshId(taken: Set<string>): string {
  const used = new Set(getOpdrachtenSync().map((o) => o.id));
  let n = Date.now();
  while (used.has(`opdracht_${n}`) || taken.has(`opdracht_${n}`)) n += 1;
  return `opdracht_${n}`;
}

/**
 * One copy of `original` under `newId`: a fresh opdracht.json first, which claims the id (the
 * write refuses a file that exists meanwhile), then the folder (review 52 m6). A failed folder
 * copy removes the claimed copy again.
 */
async function copyOne(
  original: Opdracht,
  newId: string,
  fields: Partial<Opdracht>,
  version: Pick<Opdracht, 'versie' | 'versieGroep'>,
): Promise<Opdracht> {
  const copy = JSON.parse(JSON.stringify(original)) as Opdracht;
  delete copy._meta;
  delete copy.versie;
  delete copy.versieGroep;
  Object.assign(copy, fields, version, { id: newId, naam: `${original.naam} (kopie)` });
  if (!copy.versie) delete copy.versie;
  if (!copy.versieGroep) delete copy.versieGroep;
  await upsertOpdracht(copy);
  try {
    await window.maatwerk.copyOpdrachtFolder(original.id, newId);
  } catch (e) {
    await removeCopies([newId]);
    throw e;
  }
  changed();
  return copy;
}

/** Removes opdrachten this PC just made (a rollback); a failure is only logged. */
async function removeCopies(ids: string[]): Promise<void> {
  for (const id of ids) {
    try {
      await deleteOpdracht(id);
    } catch (e) {
      console.warn(`[opdrachten] ${id} not removed after a failed copy or folder:`, e);
    }
  }
}

/**
 * Copies an opdracht: its folder (Typst files and images; the images are relative to the folder,
 * so no paths change) and a fresh opdracht.json. Returns the new opdracht. `fields` overrides
 * fields of the copy ("Kopiëren naar mijn vak": the vakken and observaties, decision 136).
 * A plain copy is a lone opdracht (decision 154): "Versie toevoegen" is the way into a group.
 */
export async function copyOpdracht(id: string, fields: Partial<Opdracht> = {}): Promise<Opdracht> {
  const original = getOpdrachtenSync().find((o) => o.id === id);
  if (!original) throw new Error('Opdracht niet gevonden.');
  return copyOne(original, freshId(new Set()), fields, {});
}

/**
 * "Kopiëren naar mijn vak" of versions (step 52, spec 9): one keeps its letter as a lone
 * opdracht; two or more become a new group with the same letters, named after the first copy
 * (lowest letter). `fields(original)` gives each copy's overrides. Returns the copies.
 */
export async function copyOpdrachtVersions(
  ids: string[],
  fields: (original: Opdracht) => Partial<Opdracht>,
): Promise<Opdracht[]> {
  const all = getOpdrachtenSync();
  const originals = ids.map((id) => {
    const o = all.find((x) => x.id === id);
    if (!o) throw new Error('Opdracht niet gevonden.');
    return o;
  });
  originals.sort((a, b) => (a.versie ?? '').localeCompare(b.versie ?? ''));
  const taken = new Set<string>();
  let group: string | undefined;
  const out: Opdracht[] = [];
  // All or nothing (review 52 m6): a failure removes the copies made so far.
  try {
    for (const o of originals) {
      const newId = freshId(taken);
      taken.add(newId);
      if (originals.length > 1) group ??= newId;
      out.push(await copyOne(o, newId, fields(o), { versie: o.versie, versieGroep: group }));
    }
  } catch (e) {
    await removeCopies(out.map((c) => c.id));
    throw e;
  }
  return out;
}

/**
 * "Versie toevoegen" (step 52, decisions 150-155): the core copies the folder and gives the new
 * version the next letter; a lone opdracht first joins the group as A (or keeps its letter).
 */
export async function addOpdrachtVersion(id: string): Promise<Opdracht> {
  const added = (await window.maatwerk.addOpdrachtVersion(id)) as Opdracht;
  changed();
  await reloadOpdrachten();
  return added;
}

/**
 * Deletes an opdracht: its opdracht.json first, so a delete the core refuses (an edit lock,
 * read-only, a gast) throws before anything else changes, as for groups and exams (review 41 M3).
 */
export async function deleteOpdracht(id: string): Promise<void> {
  await deleteFile(ypOpdracht(id));
  await window.maatwerk.deleteOpdrachtFolder(id);
  await reloadOpdrachten();
}

// ── Coupling (per exam) ────────────────────────────────────────────────────
// exam.opdrachten = { [obsId]: [opdrachtId, …] } couples the observaties of an exam to remedial
// opdrachten. Observaties without a saved coupling fall back to the matching opdrachten that list
// the observatie in their observaties[].
export function opdrachtMatchesExam(opdracht: Opdracht, exam: Exam): boolean {
  return opdrachtMatchesExamFor(opdracht, exam, getActiveSubject());
}

export function getOpdrachtCoupling(exam: Exam) {
  return opdrachtCoupling(exam, getOpdrachtenSync(), getActiveSubject());
}

export function getOpdrachtCijferCards(exam: Exam): CijferCard[] {
  return opdrachtCijferCards(exam, getOpdrachtenSync());
}

export function getOpdrachtVraagCards(exam: Exam): VraagCard[] {
  return opdrachtVraagCards(exam, getOpdrachtenSync());
}

/**
 * Who gets which opdracht for `exam`, given `coupling` ({ obsId: [opdrachtId] }), the grade
 * cards and the question cards (F-14); see `assignOpdrachten`.
 */
export async function getOpdrachtAssignments(
  exam: Exam,
  year: string,
  coupling: Record<string, string[]>,
  cijferCards: CijferCard[] = [],
  vraagCards: VraagCard[] = [],
): Promise<Assignments> {
  const subject = exam.subject ?? getActiveSubject()!;
  await Promise.all([
    loadYear(year, subject),
    // A failed folder read falls back to single reads below (review 7c m2).
    preloadScores(year, subject).catch(() => {}),
    getObservaties(subject),
    loadOpdrachten(),
  ]);
  const students = getStudentsSync(year);
  const records = new Map<string, ScoreRecord>();
  for (const s of students) records.set(s.id, await getStudentScores(s.id, year, subject));
  return assignOpdrachten({
    exam,
    students,
    recordOf: (id) => records.get(id),
    observaties: getObservatiesSync(subject),
    opdrachten: getOpdrachtenSync(),
    groups: getGroupsSync(year, subject),
    coupling,
    cijferCards,
    vraagCards,
  });
}
