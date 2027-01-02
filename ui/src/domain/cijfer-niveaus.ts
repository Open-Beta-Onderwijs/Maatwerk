// SPDX-License-Identifier: AGPL-3.0-or-later

// Which of two marks counts for a student (M6 decisions 50 and 80 to 84). The rules are in Rust
// (crates/maatwerk-grades/src/groups.rs); this file only gives them types.

import { coreCall } from './core';
import type { Results } from './grades';
import { forGrading } from './po';
import type { Exam, Group, Niveau, StudentId } from './types';
import { examVakken } from './vakken';

/** The levels that a student has numbers for, the lower first. */
interface StudentNiveaus {
  /** Those of the averages over the exams; fewer than two: one average. */
  gemiddelden: Niveau[];
  /** Per exam those of the student's marks; empty for an exam with one mark. */
  cijfers: Niveau[][];
}

/** `groups`: the classes that count, those of the vak in that school year. */
export const niveausMany = (
  students: readonly { id: StudentId; schoolsoort?: string[] }[],
  groups: readonly Pick<Group, 'schoolsoort' | 'student_ids'>[],
  exams: Exam[],
): StudentNiveaus[] => coreCall('niveausMany', students, groups, exams.map(forGrading));

/**
 * The marks that each student gets of a toets with two (M6 decisions 50 and 80 to 82), by the classes
 * of its vakken among `groups` (those of the year); null for a toets with one mark.
 */
export function toetsNiveaus(
  exam: Exam,
  students: readonly { id: StudentId; schoolsoort?: string[] }[],
  groups: readonly Group[],
): Niveau[][] | null {
  if (!exam.norm?.apart) return null;
  const vakken = examVakken(exam);
  const classes = groups
    .filter((g) => !vakken.length || !g.vak || vakken.includes(g.vak))
    .map(({ schoolsoort = [], student_ids }) => ({ schoolsoort, student_ids }));
  const marks = niveausMany(students, classes, [exam]).map((n) => n.cijfers[0] ?? []);
  return marks.some((m) => m.length) ? marks : null;
}

/** The levels of a class, the lower first. */
export const schoolsoortNiveaus = (schoolsoorten: string[]): Niveau[] =>
  coreCall('schoolsoortNiveaus', schoolsoorten);

/** Of these levels the one that counts when seen as `seen`: the nearest; null without a level. */
export const niveauSeenAs = (niveaus: readonly Niveau[], seen: Niveau): Niveau | null =>
  coreCall('niveauSeenAs', niveaus, seen);

/** Of these numbers per level those that count when seen as `seen`; undefined without any. */
export function atNiveau<T extends { niveau: Niveau }>(
  perNiveau: readonly T[] | undefined,
  seen: Niveau | null | undefined,
): T | undefined {
  if (!perNiveau?.length || !seen) return undefined;
  const nearest = niveauSeenAs(
    perNiveau.map((p) => p.niveau),
    seen,
  );
  return perNiveau.find((p) => p.niveau === nearest);
}

type Cijfer = Pick<Results, 'grade' | 'calculatedGrade' | 'overridden' | 'overrideStale'>;

/** Of two marks those that a student gets, by their levels of {@link toetsNiveaus}. */
export const eigenCijfers = (res: Results, niveaus: readonly Niveau[] | undefined) =>
  res.cijfers?.filter((c) => !niveaus?.length || niveaus.includes(c.niveau));

/** The mark that counts at a level, and how it came about; without one, of two marks the lower. */
export const cijferAt = (res: Results, niveau: Niveau | undefined): Cijfer =>
  atNiveau(res.cijfers, niveau) ?? res;

/** The grade of {@link cijferAt}. */
export const gradeAt = (res: Results, niveau: Niveau | undefined): number | null =>
  cijferAt(res, niveau).grade;
