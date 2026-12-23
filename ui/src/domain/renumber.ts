// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188, M3 decision 41: a test or PO that moves to another category (its vakken change, or
// the jaarlaag or schoolsoort of a PO without scores) gets the next free number there; the dialog
// says so first. Its groups follow (M3 decision 47).

import { categorie } from './categories';
import { examNumber } from './exam-info';
import { nextVolgnummer, numberingKey } from './ids';
import type { Exam, Group } from './types';
import {
  examCategorie,
  examVakken,
  groupFitsExam,
  groupMatchesExam,
  orderedVakken,
  sameVakken,
  vakSchool,
} from './vakken';

/** What the dialog changes; a field that is not there stays. */
export interface ScopeChange {
  vakken: readonly string[];
  jaarlaag?: string | number;
  schoolsoort?: readonly string[];
  /** The chosen groups; without them they follow the other changes. */
  groepen?: readonly string[];
}

export interface Renumbered {
  vakken: string[];
  /** The groups after the change; not there when the exam names none. */
  groepen?: string[];
  /** The stored number after the change (unchanged within a category). */
  volgnummer: number | undefined;
  /** The numbers as shown, before and after; equal when nothing changes. */
  before: string;
  after: string;
}

const sameSet = (a: readonly unknown[] = [], b: readonly unknown[] = []): boolean =>
  [...a].sort().join() === [...b].sort().join();

const soortenOf = (g: Group): string[] => (g.schoolsoort as string[] | undefined) ?? [];

const moves = (before: Exam, next: Exam): boolean =>
  String(before.jaarlaag ?? '') !== String(next.jaarlaag ?? '') ||
  !sameSet(before.schoolsoort, next.schoolsoort);

/**
 * The groups that fit `next`, the exam `before` after a change: those of its own category of
 * schoolsoorten. An exam that stays and has none there gets those that share a schoolsoort, as in
 * the migration; a `fresh` or moved one does not (M3 decision 62: only groups of one category).
 */
export function fittingGroups(
  before: Exam,
  next: Exam,
  groups: readonly Group[],
  fresh = false,
): Group[] {
  const inCategory = (soorten: readonly string[]) =>
    categorie(vakSchool(), next.subject ?? '', {
      jaarlaag: String(next.jaarlaag ?? ''),
      schoolsoorten: soorten,
      vakken: [],
    }).schoolsoorten;
  const chosen = fresh || moves(before, next);
  const own = chosen ? inCategory(next.schoolsoort ?? []) : examCategorie(before).schoolsoorten;
  const matching = groups.filter((g) => groupMatchesExam(g, { ...next, schoolsoort: own }));
  const exact = matching.filter((g) => sameSet(inCategory(soortenOf(g)), own));
  return exact.length || chosen ? exact : matching;
}

/**
 * The groups of `next`, the exam `before` after a change. Another jaarlaag or schoolsoort: every
 * group that fits. Other vakken: the ones it has that still fit, and those of the added vakken.
 */
function groepenOf(before: Exam, next: Exam, groups: readonly Group[]): string[] {
  const moved = moves(before, next);
  if (!moved && sameVakken(before, next)) return before.groepen ?? [];
  const fitting = fittingGroups(before, next, groups);
  if (moved) return fitting.map((g) => g.id);
  const had = examVakken(before);
  const gone = new Set(groups.filter((g) => !groupFitsExam(g, next)).map((g) => g.id));
  const kept = (before.groepen ?? []).filter((id) => !gone.has(id));
  const added = fitting.filter((g) => g.vak && !had.includes(g.vak)).map((g) => g.id);
  return [...new Set([...kept, ...added])];
}

/** `exam` with `change`, its groups included; its number is still the old one. */
export function withScope(exam: Exam, change: ScopeChange, groups: readonly Group[]): Exam {
  const next: Exam = {
    ...exam,
    vakken: orderedVakken(change.vakken, exam.subject),
    jaarlaag: change.jaarlaag ?? exam.jaarlaag,
    schoolsoort: change.schoolsoort ? [...change.schoolsoort] : exam.schoolsoort,
  };
  if (change.groepen) next.groepen = [...change.groepen];
  else if (exam.groepen) next.groepen = groepenOf(exam, next, groups);
  return next;
}

/** The number a new exam gets among `others`, as shown ("VG4AC03"). */
export const newExamNumber = (exam: Exam, others: readonly Exam[]): string =>
  examNumber({ ...exam, volgnummer: nextVolgnummer(others, exam) });

/**
 * What `exam` becomes with `change`; `others` are the year's exams of the sectie outside its
 * family (the attempts share the original's number), `groups` the year's groups. A new exam (no
 * number yet) and one that stays in its category keep their number.
 */
export function renumberFor(
  exam: Exam,
  change: ScopeChange,
  others: readonly Exam[],
  groups: readonly Group[],
): Renumbered {
  const next = withScope(exam, change, groups);
  if (exam.volgnummer != null && numberingKey(exam) !== numberingKey(next))
    next.volgnummer = nextVolgnummer(others, next) ?? exam.volgnummer;
  return {
    vakken: next.vakken ?? [],
    ...(next.groepen ? { groepen: next.groepen } : {}),
    volgnummer: next.volgnummer,
    before: examNumber(exam),
    after: examNumber(next),
  };
}
