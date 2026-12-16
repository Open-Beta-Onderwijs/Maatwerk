// SPDX-License-Identifier: AGPL-3.0-or-later

// Ids, slugs, names, the school year, group-name parsing, exam sequence
// numbers and `_meta` stamps. Ported from store.js; pinned by
// tests/golden/logic/ids.json.

import type { Exam, Meta, Student } from './types';
import { opaqueId } from './v2';
import { examWisSubs, type WisSubFields } from './wis-subs';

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
 * The same order for the screen, as a new list, with the jaarlaag of {@link studentJaarlaag}: an
 * "H4a" student stands under jaarlaag 4. The shared file keeps the order of {@link sortStudents}.
 */
export function studentsForScreen<
  T extends NameParts & { stamklas?: string; jaarlaag?: string | number },
>(list: readonly T[]): T[] {
  const keyed = list.map((s) => ({ s, jaarlaag: studentJaarlaag(s) }));
  keyed.sort(
    (a, b) =>
      nlNumeric(a.jaarlaag, b.jaarlaag) ||
      nlNumeric(a.s.stamklas ?? '', b.s.stamklas ?? '') ||
      compareStudents(a.s, b.s),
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
 * Jaarlaag (leading digits) and, for wiskunde, the subcategory (`wisa`..`wisd`,
 * or 'onderbouw' for jaarlaag 1-3) derived from a group name.
 */
export function parseGroupName(
  name: string | null | undefined,
  subject: string | null | undefined,
): { jaarlaag: string | null; subcategory: string | null } {
  const n = (name ?? '').toLowerCase();
  const jlMatch = n.match(/^(\d+)/);
  const jaarlaag = jlMatch ? jlMatch[1]! : null;

  let subcategory: string | null = null;
  if (subject === 'wi') {
    if (/wisd/.test(n)) subcategory = 'wisd';
    else if (/wisc/.test(n)) subcategory = 'wisc';
    else if (/wisb/.test(n)) subcategory = 'wisb';
    else if (/wisa/.test(n)) subcategory = 'wisa';
    // "4awi"/"5bwi" are not recognised (subcategory stays null)
    if (!subcategory && jaarlaag && parseInt(jaarlaag, 10) <= 3) {
      subcategory = 'onderbouw';
    }
  }

  return { jaarlaag, subcategory };
}

type NumberingFields = WisSubFields & Pick<Exam, 'jaarlaag'>;

/** A wiskunde bovenbouw exam's variants (`wisa`-`wisd`), counted on their own; else empty. */
function numberingVariants(e: NumberingFields): string[] {
  const upper = parseInt(String(e.jaarlaag ?? ''), 10) >= 4;
  return e.subject === 'wi' && upper ? examWisSubs(e) : [];
}

/**
 * Sequence number for a new exam: jaarlaag * 100 + (highest existing sequence
 * of that jaarlaag mod 100) + 1; undefined when the jaarlaag is not a number.
 * Overflows above 99 exams per jaarlaag (quirk B27). A wiskunde bovenbouw exam of
 * a variant counts only that variant's exams (shown as `4A01`, `4B01`; user,
 * 2026-12-10), so two variants can share a stored number. One of several variants
 * counts the exams of any of them (decision 188: A+C after 5A02 and 5C01 is `5AC03`,
 * and the next A-only one `5A04`).
 */
export function nextVolgnummer(
  existing: (NumberingFields & Pick<Exam, 'volgnummer'>)[],
  jaarlaag: Exam['jaarlaag'],
  exam: WisSubFields = {},
): number | undefined {
  const jl = parseInt(String(jaarlaag), 10);
  if (isNaN(jl)) return undefined;
  const variants = numberingVariants({ ...exam, jaarlaag });
  const same = existing.filter(
    (e) =>
      String(e.jaarlaag) === String(jaarlaag) &&
      e.volgnummer &&
      (!variants.length || numberingVariants(e).some((v) => variants.includes(v))),
  );
  const maxSeq = same.length > 0 ? Math.max(...same.map((e) => e.volgnummer! % 100)) : 0;
  return jl * 100 + maxSeq + 1;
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
