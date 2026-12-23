// SPDX-License-Identifier: AGPL-3.0-or-later

// Ids, slugs, names, the school year, group-name parsing, exam sequence
// numbers and `_meta` stamps. Ported from store.js; pinned by
// tests/golden/logic/ids.json.

import { categorieKey } from './categories';
import type { Exam, Group, Meta, Student } from './types';
import { opaqueId } from './v2';
import { examCategorie, vakkenInJaarlaag, type CategorieFields } from './vakken';

/** School year of `now`: it turns over on 1 August, local time (BR 10). */
export function currentSchoolYear(now: Date = new Date()): string {
  const y = now.getFullYear();
  return now.getMonth() >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

/** A student's or teacher's name parts. */
export interface NameParts {
  id?: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
}

/** "voornaam tussenvoegsel achternaam", else `#id`. */
export function fullName(s: NameParts): string {
  if (s.voornaam || s.achternaam)
    return [s.voornaam, s.tussenvoegsel, s.achternaam].filter(Boolean).join(' ');
  return `#${s.id}`;
}

/** Leading digits of a stamklas ("3a" -> "3"), or ''. */
export function jaarlaagFromStamklas(stamklas: unknown): string {
  const m = String(stamklas ?? '').match(/^(\d+)/);
  return m ? m[1]! : '';
}

/**
 * A student's jaarlaag: the leading digits of `student.jaarlaag` (the CSV `Jaarlaag` column),
 * else, when it is missing or empty, those of the stamklas, else ''. Core reads it the same way
 * (`numbers/load.rs`). The reference read only the stamklas, so an "H4a" student fell out of the
 * rapport, the profile and Groep bewerken (review 1.0 m46, decision 230, quirk B36).
 */
export function studentJaarlaag(s: { stamklas?: string; jaarlaag?: string | number }): string {
  return jaarlaagFromStamklas(s.jaarlaag) || jaarlaagFromStamklas(s.stamklas);
}

/** Dutch text order with digits as numbers ("4a2" before "4a10"); the shared files sort by it. */
const nlNumeric = (a: string, b: string): number => a.localeCompare(b, 'nl', { numeric: true });

/**
 * Names of observaties, opdrachten, rubrics, ... in one Dutch order: case and accents do not
 * count (review 1.0 m49).
 */
export function compareNames(a: string | undefined, b: string | undefined): number {
  return (a ?? '').localeCompare(b ?? '', 'nl', { sensitivity: 'base' });
}

/**
 * Students by achternaam, then voornaam (user 2026-11-10); the tussenvoegsel does not count, as
 * in a class list ("de Meijer" under M). Unknown students last, by id. Every student list uses it
 * (after its own grouping), so two lists never disagree and the order does not depend on the
 * PC's locale (review 1.0 m49).
 */
export function compareStudents(
  a: Pick<Partial<Student>, 'id' | 'voornaam' | 'achternaam'> | undefined,
  b: Pick<Partial<Student>, 'id' | 'voornaam' | 'achternaam'> | undefined,
): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  return (
    compareNames(a.achternaam, b.achternaam) ||
    compareNames(a.voornaam, b.voornaam) ||
    String(a.id ?? '').localeCompare(String(b.id ?? ''))
  );
}

/**
 * Sorts in place by jaarlaag (numeric), stamklas, then {@link compareStudents}; returns the
 * list. The shared students file is written in this order, so it is the same on every PC.
 */
export function sortStudents<T extends Partial<Student>>(list: T[]): T[] {
  list.sort(
    (a, b) =>
      nlNumeric(jaarlaagFromStamklas(a.stamklas), jaarlaagFromStamklas(b.stamklas)) ||
      nlNumeric(a.stamklas ?? '', b.stamklas ?? '') ||
      compareStudents(a, b),
  );
  return list;
}

/**
 * The list for the screen, as a new list: by the jaarlaag of {@link studentJaarlaag} (an "H4a"
 * student stands under jaarlaag 4), then stamklas; within a class in the order of the shared
 * file, which {@link sortStudents} writes.
 */
export function studentsForScreen<
  T extends NameParts & { stamklas?: string; jaarlaag?: string | number },
>(list: readonly T[]): T[] {
  const keyed = list.map((s) => ({ s, jaarlaag: studentJaarlaag(s) }));
  keyed.sort(
    (a, b) =>
      nlNumeric(a.jaarlaag, b.jaarlaag) || nlNumeric(a.s.stamklas ?? '', b.s.stamklas ?? ''),
  );
  return keyed.map(({ s }) => s);
}

/**
 * A new exam id: opaque, independent of the title (ADR-0003 C10). The v1
 * scheme `<subject>-<slug(title)>-<year>` let two titles collide (quirk B26)
 * and gave a re-created exam the old exam's scores. Existing ids are kept.
 */
export function makeExamId(): string {
  return opaqueId('toets');
}

/** A new group id, opaque like {@link makeExamId}. */
export function makeGroupId(): string {
  return opaqueId('groep');
}

/** Subject guessed from a group name ("3a nat" -> 'nat'), or null. */
export function subjectFromGroupName(name: string | null | undefined): string | null {
  const n = (name ?? '').toLowerCase();
  if (/nat/.test(n)) return 'nat';
  if (/biol/.test(n)) return 'bio';
  if (/schk/.test(n)) return 'schk';
  if (/wi/.test(n)) return 'wi';
  return null;
}

/**
 * Jaarlaag (leading digits) and vak derived from a group name. The only vak the sectie has in that
 * jaarlaag (and schoolsoort) needs no name; of several, the one whose name or CSV name stands in
 * it ("4wisb2"), the longest first. Null when that names none ("4awi") or more than one.
 */
export function parseGroupName(
  name: string | null | undefined,
  sectie: string | null | undefined,
  schoolsoorten: readonly string[] = [],
): { jaarlaag: string | null; vak: string | null } {
  const text = (name ?? '').toLowerCase();
  const jaarlaag = /^(\d+)/.exec(text)?.[1] ?? null;
  const vakken = vakkenInJaarlaag(sectie, jaarlaag).filter(
    ([, v]) => !schoolsoorten.length || v.schoolsoorten.some((s) => schoolsoorten.includes(s)),
  );
  if (vakken.length <= 1) return { jaarlaag, vak: vakken[0]?.[0] ?? null };
  const plain = text.replace(/[^\p{L}\p{N}]+/gu, '');
  const words: string[] = text.match(/\p{L}+/gu) ?? [];
  let best = 0;
  let found: string[] = [];
  for (const [key, v] of vakken) {
    for (const raw of [v.naam, ...(v.csv ?? [])]) {
      const alias = raw.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
      // Two letters ("wa") only as a word of their own.
      const hit = alias.length > 2 ? plain.includes(alias) : words.includes(alias);
      if (!hit || alias.length < best) continue;
      found = alias.length > best ? [key] : [...new Set([...found, key])];
      best = alias.length;
    }
  }
  return { jaarlaag, vak: found.length === 1 ? found[0]! : null };
}

/**
 * The vak of a group after Groep bewerken: a new name that names another vak than the old one did
 * decides; else the group keeps the vak it has (its name need not say it). In another sectie or
 * jaarlaag the name decides.
 */
export function groupVakAfterEdit(
  group: Pick<Group, 'name' | 'vak' | 'subject' | 'jaarlaag'>,
  to: { name: string; subject: string; jaarlaag: string; schoolsoort: readonly string[] },
): string | null {
  const named = (name: string) => parseGroupName(name, to.subject, to.schoolsoort).vak;
  const next = named(to.name);
  if (group.subject !== to.subject || String(group.jaarlaag) !== to.jaarlaag) return next;
  if (next && next !== named(group.name)) return next;
  return group.vak ?? next;
}

/** The category an exam is numbered in (M3 decision 41). */
export const numberingKey = (e: CategorieFields): string => categorieKey(examCategorie(e));

/**
 * Sequence number for a new exam: jaarlaag * 100 + (highest existing sequence of its category mod
 * 100) + 1 (M3 decisions 41, 77); undefined when the jaarlaag is not a number. Two categories can
 * share a stored number (`H401`, `V401`). Overflows above 99 exams per category (quirk B27).
 */
export function nextVolgnummer(
  existing: readonly (CategorieFields & Pick<Exam, 'volgnummer'>)[],
  exam: CategorieFields,
): number | undefined {
  const jl = parseInt(String(exam.jaarlaag), 10);
  if (isNaN(jl)) return undefined;
  const key = numberingKey(exam);
  const sequences = existing
    .filter((e) => e.volgnummer && numberingKey(e) === key)
    .map((e) => e.volgnummer! % 100);
  return jl * 100 + Math.max(0, ...sequences) + 1;
}

/**
 * Sets `obj._meta` for a save: rev + 1 over the version on disk, creation
 * fields kept from disk (or set now for a new file), updated now by `userId`.
 */
export function stampMeta<T extends object>(
  obj: T,
  onDisk: { _meta?: Partial<Meta> } | null | undefined,
  userId: string | null,
  now: Date = new Date(),
): T & { _meta: Meta } {
  const iso = now.toISOString();
  const prev = onDisk?._meta;
  (obj as T & { _meta: Meta })._meta = {
    rev: (prev?.rev ?? 0) + 1,
    createdBy: onDisk ? (prev?.createdBy ?? null) : userId,
    createdAt: onDisk ? (prev?.createdAt ?? null) : iso,
    updatedBy: userId,
    updatedAt: iso,
  };
  return obj as T & { _meta: Meta };
}

/**
 * The id for a question added to an exam: `q<n>` after the highest `q<n>` in
 * use. The reference used `q${questions.length + 1}`, which repeats an id
 * after a deletion (quirk B24), so two questions shared one score slot.
 */
export function nextQuestionId(questions: readonly { id: string }[]): string {
  const ids = new Set(questions.map((q) => q.id));
  let n = 0;
  for (const id of ids) {
    const m = /^q(\d+)$/.exec(id);
    if (m) n = Math.max(n, Number(m[1]));
  }
  do n++;
  while (ids.has(`q${n}`));
  return `q${n}`;
}
