// SPDX-License-Identifier: AGPL-3.0-or-later

// Leerlingen for a teacher (M3 decisions 46, 107): a card per student and group of the sectie, under
// the category of the group, so a student in two groups is there twice, each with the numbers of
// that vak; then the students in no group, per jaarlaag and schoolsoort. Pure.

import {
  categorySections,
  classVak,
  groupPlace,
  studentPlace,
  type CategorySection,
} from '../../domain/category-sections';
import { compareGroups, type CohortGroup } from '../../domain/cohorts';
import { studentJaarlaag, studentsForScreen } from '../../domain/ids';
import { passesSoortFilter, passesVakFilter, vakkenOf, vakTaught } from '../../domain/vakken';
import {
  filterStudents,
  groupedStudentIds,
  matchesStudent,
  passesJaarlagen,
  type StudentFields,
  type StudentFilters,
} from './filter';

export interface ScreenGroup extends CohortGroup {
  student_ids: string[];
  docenten?: string[];
}

interface GroupCard<S> {
  student: S;
  /** The vak whose numbers the card shows ({@link classVak}); null: those of every exam. */
  vak: string | null;
  /** The names of the student's other groups in the sectie. */
  also: string[];
}

/** One group with the students that show. */
interface GroupBlock<S> {
  group: ScreenGroup;
  cards: GroupCard<S>[];
}

export interface PerGroup<S> {
  groups: CategorySection<GroupBlock<S>>[];
  /** The students in no group. */
  zonder: CategorySection<S>[];
}

/**
 * Whether a student in no group is missing one: the sectie teaches a vak on one of their
 * schoolsoorten in their jaarlaag (M3 decision 107: no havo students for klassieke talen), and has
 * groups in that jaarlaag (`jaarlagen`; empty: it has none at all yet, so nobody is left out).
 */
function couldHaveGroup(sectie: string, s: StudentFields, jaarlagen: ReadonlySet<string>): boolean {
  const vakken = vakkenOf(sectie);
  const jaarlaag = studentJaarlaag(s);
  if (jaarlaag && jaarlagen.size && !jaarlagen.has(jaarlaag)) return false;
  return !vakken.length || vakken.some(([, vak]) => vakTaught(vak, jaarlaag, s.schoolsoort ?? []));
}

/** Not everyone takes a vak in klas 4-6: the students without a group there start folded. */
export const zonderStartsFolded = (students: readonly StudentFields[]): boolean =>
  Number(students[0] && studentJaarlaag(students[0])) >= 4;

/** The students of the sectie per group; `students` in the order of the shared file. */
export function studentsPerGroup<S extends StudentFields>(
  sectie: string,
  students: readonly S[],
  f: StudentFilters & { groups: readonly ScreenGroup[] },
): PerGroup<S> {
  const byId = new Map(students.map((s) => [String(s.id), s]));
  const groupsOf = new Map<string, ScreenGroup[]>();
  const groups = [...f.groups].sort(compareGroups);
  for (const g of groups)
    for (const id of new Set(g.student_ids.map(String)))
      groupsOf.set(id, [...(groupsOf.get(id) ?? []), g]);
  const order = new Map(students.map((s, i) => [String(s.id), i]));

  const blocks = groups
    .filter(
      (g) =>
        passesSoortFilter(g.schoolsoort, f.schoolsoort) &&
        passesJaarlagen(String(g.jaarlaag ?? ''), f.jaarlagen) &&
        passesVakFilter({ vakken: g.vak ? [g.vak] : [], jaarlagen: [g.jaarlaag] }, f.vak) &&
        (!f.eigenUser || (g.docenten ?? []).includes(f.eigenUser)),
    )
    .map((group) => {
      const vak = classVak(group);
      const inName = group.name.toLowerCase().includes(f.query);
      const cards = [...new Set(group.student_ids.map(String))]
        .flatMap((id) => byId.get(id) ?? [])
        .filter((s) => inName || matchesStudent(s, f.query))
        .sort((a, b) => order.get(String(a.id))! - order.get(String(b.id))!)
        .map((student) => ({
          student,
          vak: vak === 'unknown' ? null : vak,
          also: groupsOf
            .get(String(student.id))!
            .filter((g) => g !== group)
            .map((g) => g.name),
        }));
      return { group, cards };
    })
    .filter((b) => b.cards.length);

  const grouped = groupedStudentIds(f.groups);
  const jaarlagen = new Set(f.groups.map((g) => String(g.jaarlaag ?? '')).filter(Boolean));
  const without = students.filter(
    (s) => !grouped.has(s.id) && couldHaveGroup(sectie, s, jaarlagen),
  );
  return {
    groups: categorySections(blocks, (b) => groupPlace(b.group)),
    zonder: categorySections(studentsForScreen(filterStudents(without, f)), (s) =>
      studentPlace(sectie, studentJaarlaag(s), s.schoolsoort ?? []),
    ),
  };
}

/** The students of each grid of cards, in order: a group, or a section without groups. */
export function grids<S extends StudentFields>(p: PerGroup<S>): S[][] {
  return [
    ...p.groups.flatMap((s) => s.items.map((b) => b.cards.map((c) => c.student))),
    ...p.zonder.map((s) => s.items),
  ];
}

/**
 * The students of the grids, each once, for Vorige / Volgende of a profile opened from grid `from`:
 * a student who is also in another grid keeps the place in this one.
 */
export function walkFrom<S extends StudentFields>(lists: readonly S[][], from: number): S[] {
  const here = new Set(lists[from]);
  return [...new Set(lists.flatMap((l, i) => (i === from ? l : l.filter((s) => !here.has(s)))))];
}
