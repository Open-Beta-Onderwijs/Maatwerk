// SPDX-License-Identifier: AGPL-3.0-or-later

// What a group import changes in existing groups (quirk D34: a re-import
// overwrites them; the user confirms an overview of old vs new first).

import {
  type DocentCandidate,
  type DocentMatch,
  csvVakIn,
  matchDocenten,
  vakFromCsv,
} from './csv-import';
import { parseGroupName } from './ids';
import { SCHOOLSOORTEN } from './schoolsoort';
import type { Group, StudentId } from './types';
import { opaqueId } from './v2';

/** Group fields shown in the overview, in display order. */
const GROUP_FIELDS = ['name', 'jaarlaag', 'subject', 'schoolsoort', 'vak', 'docenten'] as const;

type GroupField = (typeof GROUP_FIELDS)[number];

interface GroupFieldChange {
  field: GroupField;
  before: unknown;
  after: unknown;
}

export interface GroupOverwrite {
  id: string;
  /** Name of the existing group. */
  name: string;
  fields: GroupFieldChange[];
  removedStudentIds: StudentId[];
  addedStudentIds: StudentId[];
}

// Missing, null and empty values all mean "not set".
function normalize(v: unknown): unknown {
  if (v === undefined || v === null || v === '') return null;
  if (Array.isArray(v)) return v.length ? v.map(String) : null;
  return String(v);
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

/**
 * The incoming groups that replace an existing group (same id) and change it,
 * with what changes. Incoming groups that are new or identical are left out.
 * Student ids compare as strings (C8).
 */
export function groupOverwrites(existing: Group[], incoming: Group[]): GroupOverwrite[] {
  const byId = new Map(existing.map((g) => [g.id, g]));
  const result: GroupOverwrite[] = [];
  for (const next of incoming) {
    const old = byId.get(next.id);
    if (!old) continue;
    const fields = GROUP_FIELDS.filter((f) => !same(old[f], next[f])).map((field) => ({
      field,
      before: old[field],
      after: next[field],
    }));
    const oldIds = new Set((old.student_ids ?? []).map(String));
    const newIds = new Set((next.student_ids ?? []).map(String));
    const removedStudentIds = (old.student_ids ?? []).filter((id) => !newIds.has(String(id)));
    const addedStudentIds = (next.student_ids ?? []).filter((id) => !oldIds.has(String(id)));
    if (fields.length || removedStudentIds.length || addedStudentIds.length) {
      result.push({ id: old.id, name: old.name, fields, removedStudentIds, addedStudentIds });
    }
  }
  return result;
}

/**
 * Group names compare as the v1 id did (`makeGroupId`'s slug): case, spaces and punctuation
 * do not matter, so "3a nat" matches "3A-Nat" as before (review 7a m7). Accents are folded
 * ("3é nat" is "3e nat") and other letters kept, so "Δ nat" and "Ж nat" stay two groups
 * (review 1.0 m48; the v1 slug dropped every non-ASCII letter).
 */
const nameKey = (name: unknown) =>
  String(name ?? '')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/**
 * Ids for imported groups (C10): an existing group with the same name in the
 * year keeps its id, so a re-import replaces it (D34) as the v1 id scheme did;
 * a new name gets a fresh opaque id. A name without letters or digits matches
 * nothing and always gets its own id. Returns new objects.
 */
export function withImportIds<T extends Pick<Group, 'name'>>(
  existing: Pick<Group, 'id' | 'name'>[],
  incoming: T[],
): (T & { id: string })[] {
  const byName = new Map(existing.map((g) => [nameKey(g.name), g.id]));
  byName.delete('');
  return incoming.map((g) => {
    const key = nameKey(g.name);
    let id = key ? byName.get(key) : undefined;
    if (!id) {
      id = opaqueId('groep');
      if (key) byName.set(key, id); // the same name twice in one file is one group
    }
    return { ...g, id };
  });
}

const CSV_JAARLAGEN = ['1', '2', '3', '4', '5', '6'];

/** A group as the CSV import makes it, before it gets an id. */
// A type, not an interface: it is passed where a `Group` (with an index signature) is expected.
export type CsvGroup = {
  name: string;
  jaarlaag: string;
  subject: string;
  schoolsoort: string[];
  vak: string | undefined;
  docenten: string[];
  student_ids: StudentId[];
};

/** One imported group with what its Vak and Docent cells matched, for the preview. */
export interface CsvGroupRow {
  group: CsvGroup;
  /** The Vak cell as written ("na"). */
  vakRaw: string;
  /** Each value of the Docent cell and what it matched (decision 110). */
  docenten: DocentMatch[];
}

/**
 * The groups of an imported CSV (columns Naam, Schoolsoort, Vak, Leerjaar, Docent) and why each
 * skipped row was skipped (plain text, in Dutch). Vak takes the aliases of decision 109. Docent
 * holds one or more comma-separated full names or afkortingen (decision 110); a value that fits
 * no active gebruiker, or several, leaves the group without that docent, and `rows` says what
 * every value matched (review 26-28 m8: moved out of the import modal).
 */
export function groupsFromCsvRows(
  rows: readonly Record<string, string>[],
  teachers: readonly DocentCandidate[],
): { groups: CsvGroup[]; rows: CsvGroupRow[]; skipped: string[] } {
  const groups: CsvGroup[] = [];
  const matched: CsvGroupRow[] = [];
  const skipped: string[] = [];
  for (const r of rows) {
    const naam = (r['Naam'] ?? '').trim();
    const schoolsoortRaw = (r['Schoolsoort'] ?? '').trim();
    const vakRaw = (r['Vak'] ?? '').trim();
    const leerjaarRaw = (r['Leerjaar'] ?? '').trim();
    const docentRaw = (r['Docent'] ?? '').trim();
    if (!naam) {
      skipped.push('Rij overgeslagen: Naam is verplicht.');
      continue;
    }
    const schoolsoort = SCHOOLSOORTEN.find(
      (ss) => ss.toLowerCase() === schoolsoortRaw.toLowerCase(),
    );
    if (!schoolsoort) {
      skipped.push(`Rij overgeslagen (${naam}): ongeldige Schoolsoort "${schoolsoortRaw}".`);
      continue;
    }
    const csvVak = vakFromCsv(vakRaw);
    if (!csvVak) {
      skipped.push(`Rij overgeslagen (${naam}): ongeldig Vak "${vakRaw}".`);
      continue;
    }
    if (!CSV_JAARLAGEN.includes(leerjaarRaw)) {
      skipped.push(`Rij overgeslagen (${naam}): ongeldig Leerjaar "${leerjaarRaw}".`);
      continue;
    }
    const subject = csvVak.sectie;
    const docenten = matchDocenten(docentRaw, teachers, subject);
    const group: CsvGroup = {
      name: naam,
      jaarlaag: leerjaarRaw,
      subject,
      schoolsoort: [schoolsoort],
      vak:
        csvVakIn(csvVak, leerjaarRaw, schoolsoort) ??
        parseGroupName(naam, subject, [schoolsoort]).vak ??
        undefined,
      docenten: [...new Set(docenten.flatMap((m) => (m.user ? [m.user.id] : [])))],
      student_ids: [],
    };
    groups.push(group);
    matched.push({ group, vakRaw, docenten });
  }
  return { groups, rows: matched, skipped };
}

/**
 * The student-to-group links of an imported groepsindeling CSV (columns Naam, Leerlingnummer):
 * the group by its exact name, the student by number; why each skipped row was skipped.
 */
export function assignmentsFromCsvRows(
  rows: readonly Record<string, string>[],
  groups: readonly Pick<Group, 'id' | 'name'>[],
  students: readonly { id: StudentId }[],
): { assignments: { groupId: string; studentId: StudentId }[]; skipped: string[] } {
  const assignments: { groupId: string; studentId: StudentId }[] = [];
  const skipped: string[] = [];
  for (const r of rows) {
    const naam = (r['Naam'] ?? '').trim();
    const number = (r['Leerlingnummer'] ?? '').trim();
    const group = groups.find((g) => g.name === naam);
    if (!group) {
      skipped.push(`Groep met ${naam} bestaat niet.`);
      continue;
    }
    const student = students.find((s) => String(s.id) === number);
    if (!student) {
      skipped.push(`Leerling met leerlingnummer ${number} bestaat niet.`);
      continue;
    }
    assignments.push({ groupId: group.id, studentId: student.id });
  }
  return { assignments, skipped };
}
