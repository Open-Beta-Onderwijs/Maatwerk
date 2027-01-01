// SPDX-License-Identifier: AGPL-3.0-or-later

// Who and what a score modal shows: the groups taking an exam, their students, and a
// signature of both (with the observaties) so a colleague's change can tell when to reload.

import { niveausMany } from '../../domain/cijfer-niveaus';
import { normKeuze } from '../../domain/norm-keuze';
import type { GridMarks } from '../../domain/scoregrid';
import type { Exam, Group, Niveau, Observatie, Student } from '../../domain/types';
import { examVakken, takesExam } from '../../domain/vakken';
import { Store } from '../../store';
import { compareStudents, compareNames, fullName } from '../../domain/ids';

const NIVEAUS = ['vmbo', 'havo', 'vwo'] as const;

/** Groups (in display order) that take this exam (M3 decisions 47, 78). */
export function examGroups(exam: Exam, year: string): Group[] {
  return (Store.getGroupsSync(year) as Group[])
    .filter((g) => takesExam(g, exam))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function groupStudentsOf(group: Group, allStudents: Student[]): Student[] {
  return allStudents.filter((s) => group.student_ids.includes(s.id)).sort(compareStudents);
}

/**
 * The marks that each student gets of a toets with two (M6 decisions 50 and 80 to 82), by the classes
 * of its vakken in this year; null for a toets with one mark.
 */
export function studentMarks(
  exam: Exam,
  students: readonly Student[],
  year: string,
): Niveau[][] | null {
  if (!exam.norm?.apart) return null;
  const vakken = examVakken(exam);
  const classes = (Store.getGroupsSync(year) as Group[])
    .filter((g) => !vakken.length || !g.vak || vakken.includes(g.vak))
    .map(({ schoolsoort = [], student_ids }) => ({ schoolsoort, student_ids }));
  const marks = niveausMany(students, classes, [exam]).map((n) => n.cijfers[0] ?? []);
  return marks.some((m) => m.length) ? marks : null;
}

/**
 * The same over an original and its herkansingen, which may have one mark where the other has two (M6
 * decision 77): every mark that a student gets of one of them, the lower first.
 */
export function attemptMarks(
  attempts: readonly Exam[],
  students: readonly Student[],
  year: string,
): Niveau[][] | null {
  const perAttempt = attempts
    .map((e) => studentMarks(e, students, year))
    .filter((marks) => marks !== null);
  if (!perAttempt.length) return null;
  return students.map((_, i) => NIVEAUS.filter((n) => perAttempt.some((m) => m[i]!.includes(n))));
}

/** The Cijfer columns: every mark that one of these students has. */
export function gridMarks(perRow: Niveau[][] | null): GridMarks | undefined {
  if (!perRow) return undefined;
  const niveaus = NIVEAUS.filter((n) => perRow.flat().includes(n));
  return { niveaus, perRow };
}

/** The exam's observaties, by name, from `allObs` (the vak's list in the Store cache). */
export function examObservaties(
  exam: Exam,
  allObs: Observatie[] = Store.getObservatiesSync() as Observatie[],
): Observatie[] {
  return (exam.obs_ids ?? [])
    .map((id) => allObs.find((o) => o.id === id))
    .filter((o): o is Observatie => !!o)
    .sort((a, b) => compareNames(a.naam, b.naam));
}

/** JSON with sorted keys, so two versions of an object compare regardless of key order. */
function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/**
 * True when two versions of an exam differ only in the values of their norm (and version info): the
 * same cijferbepaling with the same marks.
 */
export function onlyNormDiffers(a: Exam, b: Exam): boolean {
  const strip = (e: Exam) => {
    const { methode, apart } = normKeuze(e);
    const rest: Partial<Exam> = { ...e };
    delete rest.n_term;
    delete rest.norm;
    delete rest._meta;
    return { ...rest, norm: methode ? [methode, apart] : e.norm };
  };
  return stableStringify(strip(a)) === stableStringify(strip(b));
}

/** Everything about the modal's layout that comes from groups, students and observaties. */
export function rosterSignature(exam: Exam, year: string): string {
  const allStudents = Store.getStudentsSync(year) as Student[];
  const allObs = Store.getObservatiesSync() as Observatie[];
  return stableStringify({
    groups: examGroups(exam, year).map((g) => [
      g.id,
      g.name,
      g.docenten ?? [], // the score lock follows the teachers (step 35)
      groupStudentsOf(g, allStudents).map((s) => [s.id, fullName(s)]),
      // Another class can give a student another mark.
      studentMarks(exam, groupStudentsOf(g, allStudents), year),
    ]),
    obs: (exam.obs_ids ?? []).map((id) => {
      const o = allObs.find((x) => x.id === id);
      return o ? [o.id, o.naam, o.icon] : null;
    }),
  });
}
