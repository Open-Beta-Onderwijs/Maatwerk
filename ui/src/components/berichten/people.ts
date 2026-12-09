// SPDX-License-Identifier: AGPL-3.0-or-later

// Who is in an exam or PO thread and the `@` and `&` suggestions (step 48, design 2): the
// linked teachers (group docenten, the sectie, the admins; decision 100), role lines, colleague
// labels, students of the exam's groups, and the state of collega/leerling/observatie tags.

import type { Suggestion, Tag } from '../../domain/berichten';
import { fullName } from '../../domain/ids';
import type { Group, Observatie, Student } from '../../domain/types';
import { Store } from '../../store';
import type { User } from '../../store/types';
import type { TagState } from './thread';

export interface People {
  users: User[];
  groups: Group[];
  students: Student[];
  obs: Observatie[];
  vak: string;
  me: string;
  /** Set for an opdracht thread: the active teachers of its vakken (decision 100). */
  linked?: Set<string>;
}

/** "3a, 3b en 3c". */
export function joinNl(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} en ${items.at(-1)}`;
}

/**
 * "Jan de Vries": the colleague label stored in a new tag (decision 165; was "J. de Vries
 * (VRI)"). A message shows the colleague's current full name anyway (`shownTag`).
 */
export function colleagueLabel(u: User): string {
  return fullName(u) || u.afkorting?.trim() || u.id;
}

/**
 * A tag as shown in a message and in the composer: a collega tag names the colleague by their
 * current full name (decision 165), whatever label it was saved with; a removed colleague keeps
 * the saved label. Tags store the gebruiker id, so no data changes.
 */
export function shownTag<T extends { kind: string; id: string; label: string }>(
  tag: T,
  users: ReadonlyMap<string, User>,
): T {
  if (tag.kind !== 'collega') return tag;
  const u = users.get(tag.id);
  return u ? { ...tag, label: colleagueLabel(u) } : tag;
}

/**
 * A message author: the name, and " (Beheerder)" for the admin account, so a message from it
 * reads as written by the Beheerder account (user 2026-12-07). `name` picks the long or short
 * form.
 */
export function authorName(u: User, name: (u: User) => string = fullName): string {
  const n = name(u);
  return u.isAdmin ? `${n} (Beheerder)` : n;
}

/** "Docenten van 3a en 3b, sectie nat en wie getagd is". */
export function audienceLine(p: People): string {
  const groups = p.groups.map((g) => g.name);
  return `${groups.length ? `Docenten van ${joinNl(groups)}, ` : ''}sectie ${p.vak} en wie getagd is`;
}

/** The linked teachers: group docenten, voorzitter, secretaris and the admins (decision 100). */
export function linkedIds(p: People): Set<string> {
  if (p.linked) return p.linked;
  const ids = new Set(p.groups.flatMap((g) => g.docenten ?? []));
  for (const id of [Store.voorzitterOf(p.vak), Store.secretarisOf(p.vak)]) if (id) ids.add(id);
  for (const u of p.users) if (u.isAdmin) ids.add(u.id);
  return ids;
}

/**
 * Uses the thread's own linked teachers once it is loaded (the core links the groups of every
 * attempt of the family; review 48 m8), plus the voorzitter, secretaris and admins, who read
 * every exam thread of the vak.
 */
export function useThreadLinked(p: People, linked: readonly string[]): void {
  const ids = new Set(linked);
  for (const id of [Store.voorzitterOf(p.vak), Store.secretarisOf(p.vak)]) if (id) ids.add(id);
  for (const u of p.users) if (u.isAdmin) ids.add(u.id);
  p.linked = ids;
}

/** The role line under a name: the sectie role, "beheerder", or "getagd" (not linked). */
export function roleOf(p: People, id: string, linked: readonly string[]): string {
  if (id === Store.voorzitterOf(p.vak)) return 'sectievoorzitter';
  if (id === Store.secretarisOf(p.vak)) return 'sectiesecretaris';
  if (p.users.find((u) => u.id === id)?.isAdmin) return 'beheerder';
  return linked.includes(id) || linkedIds(p).has(id) ? '' : 'getagd';
}

/**
 * `@`: every active colleague but yourself. The list shows the full name ("Jan de Vries", user
 * 2026-12-08) with the afkorting in the sub line; the chip keeps the short label. A colleague
 * not linked to the thread is drawn lighter (rarely tagged).
 */
export function colleagueSuggestions(p: People): Suggestion[] {
  const linked = linkedIds(p);
  return p.users
    .filter((u) => u.id !== p.me && u.actief !== false)
    .map((u) => {
      const on = linked.has(u.id);
      const role = on ? roleOf(p, u.id, []) || 'docent' : 'niet gekoppeld, leest mee na tag';
      const afk = u.afkorting?.trim();
      return {
        kind: 'collega' as const,
        id: u.id,
        label: colleagueLabel(u),
        name: fullName(u),
        sub: afk ? `${afk} · ${role}` : role,
        section: 'Collega’s',
        ...(on ? {} : { dim: true }),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}

/** `&`: the students of the exam's groups, with their group. */
export function studentSuggestions(p: People): Suggestion[] {
  return p.groups.flatMap((g) =>
    p.students
      .filter((s) => g.student_ids.includes(s.id))
      .map((s) => ({
        kind: 'leerling' as const,
        id: s.id,
        label: fullName(s),
        sub: g.name,
        section: 'Leerlingen',
      })),
  );
}

/** `#` observaties of the exam. */
export function observatieSuggestions(p: People): Suggestion[] {
  return p.obs.map((o) => ({
    kind: 'observatie' as const,
    id: o.id,
    label: [o.icon, o.naam].filter(Boolean).join(' '),
    section: 'Observaties',
  }));
}

/** Removed collega, leerling and observatie targets (decision 121); null for other kinds. */
export function peopleTagState(p: People, tag: Tag): TagState | null {
  switch (tag.kind) {
    case 'collega':
      return p.users.some((u) => u.id === tag.id && u.actief !== false)
        ? {}
        : { removed: 'Deze collega werkt hier niet meer' };
    case 'leerling':
      return p.students.some((s) => s.id === tag.id)
        ? {}
        : { removed: 'Deze leerling staat niet meer in de leerlingenlijst' };
    case 'observatie':
      return p.obs.some((o) => o.id === tag.id)
        ? {}
        : { removed: 'Deze observatie hoort niet meer bij de toets' };
    default:
      return null;
  }
}

/** The People of an exam or PO in `year`. */
export async function peopleOf(
  groups: Group[],
  year: string,
  obs: Observatie[],
  vak: string,
  me: string,
): Promise<People> {
  return {
    users: Store.getUsersSync() ?? (await Store.loadUsers()),
    groups,
    students: Store.getStudentsSync(year) as Student[],
    obs,
    vak,
    me,
  };
}
