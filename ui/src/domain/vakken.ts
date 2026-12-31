// SPDX-License-Identifier: AGPL-3.0-or-later

// The vakken and secties of `school.json` (1.3, M3 decisions 32-35, 58, 59): a sectie is the login
// unit (`subject` of a group, exam or rubric) and has one or more vakken, each with a vak key. As
// `maatwerk_core::vakken`. The functions read the school the Store has loaded (`setVakSources`);
// the mock backend passes its own.

import { categorie, soortKey, type Categorie, type CategorieSchool } from './categories';
import type { Combinaties, Exam, Group, OpgeslagenTaxonomie, Vak } from './types';

/** One sectie of `school.json`, as far as the UI reads it. */
interface Sectie {
  naam?: string;
  emoji?: string | null;
  /** Vak keys, in the order of the lists and filters. */
  vakken?: string[];
  combinaties?: Partial<Combinaties>;
  /** "Staat voorop" per vak (1.6, M6 decision 86). */
  taxonomie?: Partial<Record<string, OpgeslagenTaxonomie>>;
}

export interface VakSchool extends CategorieSchool {
  /** The schoolsoorten the school has. */
  schoolsoort?: string[];
  secties?: Partial<Record<string, Sectie>>;
}

type VakGroup = Pick<Group, 'id' | 'vak' | 'schoolsoort'>;

interface VakSources {
  school: () => VakSchool;
  /** The groups with these ids, as far as they are loaded (the letters of an exam badge). */
  groups: (ids: readonly string[]) => readonly VakGroup[];
}

let sources: VakSources = { school: () => ({}), groups: () => [] };

/** Where the vakken come from: the Store at start, a fixed school in a test. */
export function setVakSources(next: Partial<VakSources>): void {
  sources = { ...sources, ...next };
}

export const vakSchool = (): VakSchool => sources.school();
export const groupsWithIds = (ids: readonly string[]): readonly VakGroup[] => sources.groups(ids);

/** The secties of a school whose `school.json` cannot be read yet (`DEFAULT_SECTIES` in core). */
const DEFAULT_SECTIES: Readonly<Record<string, string>> = {
  bio: 'Biologie',
  nat: 'Natuurkunde',
  schk: 'Scheikunde',
  wi: 'Wiskunde',
};

export function sectieNaam(sectie: string, school = vakSchool()): string {
  return school.secties?.[sectie]?.naam ?? DEFAULT_SECTIES[sectie] ?? sectie;
}

/** The keys of the school's secties, by name. */
export function sectieKeys(school = vakSchool()): string[] {
  const keys = school.vakken ? Object.keys(school.secties ?? {}) : [];
  return (keys.length ? keys : Object.keys(DEFAULT_SECTIES)).sort((a, b) =>
    sectieNaam(a, school).localeCompare(sectieNaam(b, school), 'nl'),
  );
}

/** The vakken of a sectie with their keys, in its order. */
export function vakkenOf(
  sectie: string | null | undefined,
  school = vakSchool(),
): [key: string, vak: Vak][] {
  return (school.secties?.[sectie ?? '']?.vakken ?? []).flatMap((key) => {
    const vak = school.vakken?.[key];
    return vak ? [[key, vak] as [string, Vak]] : [];
  });
}

/** The vakken a sectie has in a jaarlaag, in its order. */
export function vakkenInJaarlaag(
  sectie: string | null | undefined,
  jaarlaag: string | number | null | undefined,
  school = vakSchool(),
): [key: string, vak: Vak][] {
  return vakkenOf(sectie, school).filter(([, v]) => v.jaarlagen.includes(String(jaarlaag ?? '')));
}

/** The sectie that has the vak. */
export function sectieOf(vak: string, school = vakSchool()): string | undefined {
  return Object.keys(school.secties ?? {}).find((s) => school.secties?.[s]?.vakken?.includes(vak));
}

/** The name of a vak; an unknown one is named by its key. */
export function vakNaam(vak: string, school = vakSchool()): string {
  return school.vakken?.[vak]?.naam ?? vak;
}

/** Every vak of the school (key, name): secties by name, their vakken in order. */
export function allVakken(school = vakSchool()): [key: string, naam: string][] {
  return sectieKeys(school).flatMap((s) =>
    vakkenOf(s, school).map(([key, v]) => [key, v.naam] as [string, string]),
  );
}

/**
 * Whether an item with these vakken belongs to `sectie` (decision 136; `SchoolVakken::owns`): one
 * of them is a vak of it, or names the sectie itself. No vakken: no sectie.
 */
export function vakkenFit(
  vakken: readonly string[] | null | undefined,
  sectie: string,
  school = vakSchool(),
): boolean {
  const own = sectie.toLowerCase();
  return (vakken ?? []).some(
    (v) => v.toLowerCase() === own || sectieOf(v, school)?.toLowerCase() === own,
  );
}

/** The only vak of a sectie (in that jaarlaag), for an item that names none; [] with several. */
export function onlyVak(
  sectie: string | null | undefined,
  jaarlaag: string | number | null | undefined,
): string[] {
  const here = vakkenInJaarlaag(sectie, jaarlaag);
  const all = here.length ? here : vakkenOf(sectie);
  return all.length === 1 ? [all[0]![0]] : [];
}

// ── Exams and groups ───────────────────────────────────────────────────────

export interface VakkenFields {
  subject?: string | null;
  vakken?: readonly string[] | null;
}

/** The vak keys of an exam; empty: every group of the sectie counts. */
export function examVakken(exam: VakkenFields | null | undefined): string[] {
  return (exam?.vakken ?? []).filter((v): v is string => typeof v === 'string' && v !== '');
}

/** What names the category of an exam. */
export type CategorieFields = Pick<
  Exam,
  'subject' | 'vakken' | 'jaarlaag' | 'schoolsoort' | 'groepen'
>;

/**
 * The category of an exam (M3 decisions 41, 47): that of its groups, else of its own schoolsoorten.
 * Its number counts in it and its badge shows it, so both ask here.
 */
export function examCategorie(e: CategorieFields, school = vakSchool()): Categorie {
  const groups = groupsWithIds(e.groepen ?? []);
  return categorie(school, e.subject ?? '', {
    jaarlaag: String(e.jaarlaag ?? ''),
    schoolsoorten: (groups[0]?.schoolsoort as string[] | undefined) ?? e.schoolsoort ?? [],
    vakken: examVakken(e),
  });
}

/**
 * Whether a group belongs to an exam's roster and lock (user, 2026-12-09): one of the exam's
 * vakken is the group's. A group whose vak is unknown (a CSV-imported "4awi") fits every exam (M3
 * decision 63), an exam without vakken every group. As `maatwerk_core::vakken::items::group_fits`.
 */
export function groupFitsExam(
  g: { vak?: string | null },
  exam: VakkenFields | null | undefined,
): boolean {
  const want = examVakken(exam);
  return !want.length || !g.vak || want.includes(g.vak);
}

/** A group as far as an exam looks at it. */
export interface TakerGroup {
  id: string;
  subject?: string | null;
  vak?: string | null;
  jaarlaag?: string | number | null;
  schoolsoort?: readonly string[] | null;
  student_ids?: readonly string[] | null;
}

/** An exam as far as its groups go. */
export interface TakerExam extends VakkenFields {
  kind?: string | null;
  jaarlaag?: string | number | null;
  schoolsoort?: readonly string[] | null;
  groepen?: readonly string[] | null;
  projectgroepen?: readonly { student_ids?: readonly string[] | null }[] | null;
}

/**
 * Whether the group fits the exam: its sectie, jaarlaag and vak, and a schoolsoort in common. What
 * the exam does not say fits every group.
 */
export function groupMatchesExam(g: TakerGroup, exam: TakerExam): boolean {
  const soorten = exam.schoolsoort ?? [];
  return (
    (!exam.subject ||
      g.subject == null ||
      g.subject.toLowerCase() === exam.subject.toLowerCase()) &&
    (exam.jaarlaag == null ||
      exam.jaarlaag === '' ||
      String(g.jaarlaag ?? '') === String(exam.jaarlaag)) &&
    groupFitsExam(g, exam) &&
    (!soorten.length || (g.schoolsoort ?? []).some((s) => soorten.includes(s)))
  );
}

/**
 * Whether the group takes the exam (M3 decision 47): it is one of its `groepen`. An exam without
 * them has every matching group (M3 decision 78). As `maatwerk_core::vakken::items::takes`.
 */
export function takesExam(g: TakerGroup, exam: TakerExam): boolean {
  return exam.groepen ? exam.groepen.includes(g.id) : groupMatchesExam(g, exam);
}

/**
 * The students whose grades count in the numbers of the exam (M3 decision 47): those of its groups,
 * and for a PO those in a projectgroep. null: it has no such student, so nobody is left out. As
 * `maatwerk_core::vakken::items::exam_takers`.
 */
export function examTakers(exam: TakerExam, groups: readonly TakerGroup[]): Set<string> | null {
  const out = new Set(
    groups.filter((g) => takesExam(g, exam)).flatMap((g) => (g.student_ids ?? []).map(String)),
  );
  if (!out.size) return null;
  if (exam.kind === 'po')
    for (const g of exam.projectgroepen ?? [])
      for (const id of g.student_ids ?? []) out.add(String(id));
  return out;
}

/** The groups in which the students of the exam take it; all when it has no such student. */
export const takingGroups = <G extends TakerGroup>(exam: TakerExam, groups: G[]): G[] =>
  examTakers(exam, groups) ? groups.filter((g) => takesExam(g, exam)) : groups;

/**
 * The groups that name the class of a student for the exam (M3 decision 110): its own groups when
 * the student is in one of them, else all `groups`.
 */
export function namingGroups<G extends TakerGroup>(
  studentId: string,
  exam: TakerExam,
  groups: readonly G[],
): G[] {
  const chosen = groups.filter((g) => takesExam(g, exam));
  const has = (g: G) => (g.student_ids ?? []).some((id) => String(id) === String(studentId));
  return chosen.some(has) ? chosen : [...groups];
}

/** Whether two exams have the same vakken, in any order. */
export function sameVakken(a: VakkenFields, b: VakkenFields): boolean {
  return [...examVakken(a)].sort().join() === [...examVakken(b)].sort().join();
}

/** `vakken` once each, in the order of the sectie. */
export function orderedVakken(
  vakken: readonly string[],
  sectie: string | null | undefined,
  school = vakSchool(),
): string[] {
  const order = school.secties?.[sectie ?? '']?.vakken ?? [];
  const at = (v: string) => (order.includes(v) ? order.indexOf(v) : order.length);
  return [...new Set(vakken)].sort((a, b) => at(a) - at(b));
}

/** The exam's vakken that an observatie with `subjects` does not name yet (decision 188). */
export function missingVakken(
  subjects: readonly string[],
  exam: VakkenFields | null | undefined,
): string[] {
  return examVakken(exam).filter((v) => !subjects.includes(v));
}

/** Whether an item with `subjects` fits the exam: a vak in common, or any vak of its sectie. */
export function fitsExamVakken(
  subjects: readonly string[],
  exam: VakkenFields | null | undefined,
  school = vakSchool(),
): boolean {
  const want = examVakken(exam);
  if (want.length) return subjects.some((s) => want.includes(s));
  return vakkenFit(subjects, exam?.subject ?? '', school);
}

/** Whether the vak is taught in the jaarlaag and on one of the schoolsoorten (unknown: anywhere). */
export function vakTaught(
  vak: Vak,
  jaarlaag: string | number | null | undefined,
  schoolsoorten: readonly string[] = [],
): boolean {
  return (
    (jaarlaag == null || jaarlaag === '' || vak.jaarlagen.includes(String(jaarlaag))) &&
    (!schoolsoorten.length || vak.schoolsoorten.some((s) => schoolsoorten.includes(s)))
  );
}

/** The Vak filter of a sectie with several vakken; null: the sectie has one, nothing to filter. */
export interface VakFilter {
  sectie: string;
  on: ReadonlySet<string>;
}

/**
 * Whether an item passes the Vak filter: one of its vakken is on. An item that names no vak of the
 * sectie (a student, a rubric, a group whose vak is unknown) passes when a vak that is on is
 * taught in one of its jaarlagen.
 */
export function passesVakFilter(
  item: { vakken?: readonly string[]; jaarlagen?: readonly unknown[] | null },
  filter: VakFilter | null,
  school = vakSchool(),
): boolean {
  if (!filter) return true;
  const known = vakkenOf(filter.sectie, school);
  const named = known.filter(([key]) => item.vakken?.includes(key));
  if (named.length) return named.some(([key]) => filter.on.has(key));
  const jaarlagen = (item.jaarlagen ?? []).map(String);
  return known.some(
    ([key, vak]) =>
      filter.on.has(key) && (!jaarlagen.length || jaarlagen.some((j) => vakTaught(vak, j))),
  );
}

/** The chosen Schoolsoort of a tab (M3 decision 44); null: "Alle". */
export interface SoortFilter {
  /** Whose combinations count; null: the admin without a sectie. */
  sectie: string | null;
  /** `soortKey` of the choice. */
  key: string;
}

/** The {@link soortKey} of an item with these schoolsoorten: the combination they are in, else their own. */
function soortKeyOf(
  sectie: string | null,
  soorten: readonly string[],
  school = vakSchool(),
): string {
  return soortKey(
    categorie(school, sectie ?? '', { jaarlaag: '', schoolsoorten: soorten, vakken: [] }),
  );
}

/**
 * Whether an item passes the Schoolsoort filter. An item is in one choice only, as it stands under
 * one heading: a havo/vwo group under "Havo / vwo", not under "Havo".
 */
export function passesSoortFilter(
  soorten: readonly string[] | null | undefined,
  filter: SoortFilter | null,
  school = vakSchool(),
): boolean {
  return !filter || soortKeyOf(filter.sectie, soorten ?? [], school) === filter.key;
}

// ── Copies to another sectie ───────────────────────────────────────────────

/**
 * The `vakken` of a copy to `sectie` (as `maatwerk_core::copy_to_sectie`): the picked vakken in its
 * order; a sectie with one vak needs no pick. A string is the error message.
 */
export function sectieCopyVakken(
  sectie: string,
  picked: readonly string[],
  school = vakSchool(),
): string[] | string {
  const known = vakkenOf(sectie, school).map(([key]) => key);
  if (!picked.length && known.length === 1) return known;
  if (!picked.length || !picked.every((v) => known.includes(v)))
    return 'Kies minstens één vak van die sectie.';
  return known.filter((v) => picked.includes(v));
}

/**
 * "Kopiëren naar mijn vak" (decision 136): the copy gets `vakken` (`sectieCopyVakken`) and keeps
 * only the observatie links `keep` allows (the own sectie's); `dropped` counts the others. Of the
 * onderwerpen it keeps those of the examenprogramma's of its vakken (`catalogus`, M5.8).
 */
export function ownVakCopy(
  o: { observaties?: string[]; onderwerpen?: string[] },
  vakken: string[],
  keep: (observatieId: string) => boolean,
  catalogus: ReadonlySet<string> = new Set(),
): {
  fields: { vakken: string[]; observaties: string[]; onderwerpen?: string[] | undefined };
  dropped: number;
  /** The ids of the onderwerpen that stay behind. */
  onderwerpen: string[];
} {
  const all = o.observaties ?? [];
  const observaties = all.filter(keep);
  const links = o.onderwerpen ?? [];
  const mee = links.filter((id) => catalogus.has(id));
  return {
    // Undefined: the field goes, as the file has none when it is empty.
    fields: {
      vakken,
      observaties,
      ...(links.length ? { onderwerpen: mee.length ? mee : undefined } : {}),
    },
    dropped: all.length - observaties.length,
    onderwerpen: links.filter((id) => !catalogus.has(id)),
  };
}

/** The onderwerpen of another sectie that a copy leaves behind, for the message after it (M5.8). */
export const nietMee = (namen: readonly string[]): string =>
  namen.length
    ? ` Niet meegegaan: ${namen.length === 1 ? 'het onderwerp' : 'de onderwerpen'} ${namen.join(', ')}.`
    : '';

/** The secties a gast may copy an opdracht to: not its own, not one the opdracht is in yet. */
export function copyTargets(
  secties: readonly string[],
  own: string,
  vakken: readonly string[] | undefined,
  school = vakSchool(),
): string[] {
  return secties.filter((s) => s !== own && !vakkenFit(vakken, s, school));
}
