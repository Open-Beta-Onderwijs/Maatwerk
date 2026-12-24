// SPDX-License-Identifier: AGPL-3.0-or-later

// A student is not in groups of both vakken of a combination (M3 decision 109): they would be on
// its verzamelkaart twice. The core refuses it (`maatwerk_core::locks::combined`); here is what the
// screens say before that, and the order of the writes of a student who changes vak.

import { vakkenCombined } from './categories';
import type { Group } from './types';
import { sectieKeys, vakNaam, vakkenOf, type VakSchool } from './vakken';

export type LeerlingGroep = Pick<Group, 'subject' | 'vak' | 'jaarlaag' | 'student_ids'>;

/**
 * Per pair of vakken (`a|b`, both orders) the students (`jaarlaag|student`) that take both of them
 * in one jaarlaag of these groups (the core's `takers_of_both`).
 */
export function takersOfBoth(
  groups: readonly LeerlingGroep[],
  sectie: string,
): Map<string, Set<string>> {
  const vakken = new Map<string, Set<string>>();
  for (const g of groups) {
    if (g.subject?.toLowerCase() !== sectie.toLowerCase() || !g.vak) continue;
    for (const s of g.student_ids ?? []) {
      const at = `${g.jaarlaag ?? ''}|${s}`;
      vakken.set(at, (vakken.get(at) ?? new Set()).add(g.vak));
    }
  }
  const out = new Map<string, Set<string>>();
  for (const [at, set] of vakken)
    for (const a of set)
      for (const b of set)
        if (a !== b) out.set(`${a}|${b}`, (out.get(`${a}|${b}`) ?? new Set()).add(at));
  return out;
}

export interface InBoth {
  /** Two vakken that the sectie combines, in its order. */
  vakken: [string, string];
  /** The students that take both in `after` and did not in `before`. */
  students: string[];
}

/** Who comes to take both vakken of a combination, per pair; whoever did already is left out. */
export function newInBoth(
  school: VakSchool,
  before: readonly LeerlingGroep[],
  after: readonly LeerlingGroep[],
): InBoth[] {
  const out: InBoth[] = [];
  for (const sectie of sectieKeys(school)) {
    if (!school.secties?.[sectie]?.combinaties?.vakken?.length) continue;
    const had = takersOfBoth(before, sectie);
    const order = vakkenOf(sectie, school).map(([key]) => key);
    for (const [pair, takers] of takersOfBoth(after, sectie)) {
      const [a, b] = pair.split('|') as [string, string];
      if (order.indexOf(a) > order.indexOf(b) || !vakkenCombined(school, sectie, a, b)) continue;
      const students = [...takers]
        .filter((at) => !had.get(pair)?.has(at))
        .map((at) => at.slice(at.indexOf('|') + 1));
      if (students.length) out.push({ vakken: [a, b], students: [...new Set(students)].sort() });
    }
  }
  return out;
}

/** "Jan de Vries (101), Els Bos (102)"; at most five, then "en 3 anderen". */
export function namesText(names: readonly string[]): string {
  const more = names.length - 5;
  const rest = more > 0 ? ` en ${more === 1 ? '1 ander' : `${more} anderen`}` : '';
  return `${names.slice(0, 5).join(', ')}${rest}`;
}

/** The refusal, word for word the core's; `label` is "Jan de Vries (101)". */
export function inBothText(
  school: VakSchool,
  { vakken: [a, b], students }: InBoth,
  label: (id: string) => string,
): string {
  return (
    `${vakNaam(a, school)} en ${vakNaam(b, school)} zijn gecombineerd: een leerling kan niet in ` +
    `groepen van beide vakken zitten. Dat zou nu gelden voor ${namesText(students.map(label))}. ` +
    'Wijzig de groepen, of laat eerst de combinatie opheffen bij Instellingen › ' +
    'Combinatievakken / -groepen.'
  );
}

/**
 * The links of a groepsindeling that would put a student in both vakken of a combination, apart
 * from the others: in the order of the file, each on the groups as the earlier links leave them.
 */
export function splitInBoth<
  G extends LeerlingGroep & Pick<Group, 'id'>,
  A extends { groupId: string; studentId: string },
>(
  school: VakSchool,
  groups: readonly G[],
  assignments: readonly A[],
): { fit: A[]; refused: { assignment: A; vakken: [string, string] }[] } {
  const now = new Map(groups.map((g) => [g.id, { ...g, student_ids: [...g.student_ids] }]));
  const fit: A[] = [];
  const refused: { assignment: A; vakken: [string, string] }[] = [];
  for (const assignment of assignments) {
    const group = now.get(assignment.groupId);
    const student = assignment.studentId as Group['student_ids'][number];
    if (group && !group.student_ids.includes(student)) {
      // Only this student in the groups that count.
      const own = [...now.values()]
        .filter((g) => g.student_ids.includes(student))
        .map((g) => ({ ...g, student_ids: [student] }));
      const both = newInBoth(school, own, [...own, { ...group, student_ids: [student] }])[0];
      if (both) {
        refused.push({ assignment, vakken: both.vakken });
        continue;
      }
      group.student_ids.push(student);
    }
    fit.push(assignment);
  }
  return { fit, refused };
}

export interface MembershipDelta {
  id: string;
  add: string[];
  remove: string[];
}

/** A write of Groep bewerken: students and, for the edited group, the fields that changed. */
interface GroupWrite extends MembershipDelta {
  fields?: Partial<Group>;
}

/**
 * The writes of Groep bewerken in an order the core accepts: {@link leavingFirst}, with the changed
 * `fields` of the edited group `id` in the write of its students. A new vak comes with its students
 * in one write (a group with students keeps its vak), and last: who leaves for it has left by then.
 */
export function groupWrites(
  school: VakSchool,
  groups: Parameters<typeof leavingFirst>[1],
  changes: readonly MembershipDelta[],
  id: string,
  fields: Partial<Group>,
): GroupWrite[] {
  if (!Object.keys(fields).length) return leavingFirst(school, groups, changes);
  const none: MembershipDelta = { id, add: [], remove: [] };
  if (fields.vak) {
    const others = changes.filter((c) => c.id !== id);
    const own = changes.find((c) => c.id === id) ?? none;
    return [...leavingFirst(school, groups, others), { ...own, fields }];
  }
  const writes: GroupWrite[] = leavingFirst(school, groups, changes);
  const at = writes.findIndex((w) => w.id === id);
  if (at < 0) return [...writes, { ...none, fields }];
  return writes.map((w, i) => (i === at ? { ...w, fields } : w));
}

/**
 * The changes of Groep bewerken in an order the core accepts: a student who goes from one vak of a
 * combination to the other leaves the old group first. `groups` are the groups as they will be.
 */
function leavingFirst(
  school: VakSchool,
  groups: readonly (LeerlingGroep & Pick<Group, 'id'>)[],
  changes: readonly MembershipDelta[],
): MembershipDelta[] {
  const first: MembershipDelta[] = [];
  const rest: MembershipDelta[] = [];
  for (const change of changes) {
    const own = groups.find((g) => g.id === change.id);
    const moves = (student: string): boolean =>
      !!own?.vak &&
      groups.some(
        (g) =>
          g.vak &&
          g.vak !== own.vak &&
          g.student_ids.some((s) => s === student) &&
          vakkenCombined(school, own.subject ?? '', own.vak!, g.vak),
      );
    const early = change.remove.filter(moves);
    if (early.length) first.push({ id: change.id, add: [], remove: early });
    const late = change.remove.filter((s) => !early.includes(s));
    if (change.add.length || late.length)
      rest.push({ id: change.id, add: change.add, remove: late });
  }
  return [...first, ...rest];
}
