// SPDX-License-Identifier: AGPL-3.0-or-later

// What Instellingen › Vakken, Secties and Combinatievakken ask of the vak catalogue and the
// school's vakken (M3 decisions 33-39, 43, 61, 70): which catalogue vakken to offer, the vak a
// picked row becomes, and which vakken and schoolsoorten may go together. Pure; the core checks
// every write again (`vakken::model::problems`, `locks::school`).

import { categorie, categorieBadge } from './categories';
import { takersOfBoth, type LeerlingGroep } from './combined-vakken';
import { SCHOOLSOORTEN } from './schoolsoort';
import type { Combinaties, OpgeslagenTaxonomie, Vak } from './types';
import { sectieOf, vakkenOf, type VakSchool } from './vakken';

/** A vak of Bijlage VI, as `vak_catalogue` returns it (`VakRow` in core). */
export interface CatalogusVak {
  code: string;
  /** The legal name, in lower case. */
  naam: string;
  roepnaam: string;
  afkorting: string;
  schoolsoorten: string[];
  /** The first exam year, when it has not always had exams. */
  vanaf: number | null;
  laatsteExamenjaar: number | null;
  /** Behind "Meer tonen". */
  extra: boolean;
}

export type Tabel = 'havoVwo' | 'vmbo';

export interface VakCatalogue {
  bron: { regeling: string; geldigVanaf: string };
  havoVwo: CatalogusVak[];
  vmbo: CatalogusVak[];
  /** Vakcodes that never go together (M3 decision 61). */
  nietCombineerbaar: [string, string][];
}

/** How many items name a vak, over every year (`VakUse` in core). */
export interface VakGebruik {
  groepen: number;
  toetsen: number;
  observaties: number;
  opdrachten: number;
  /** The jaarlagen an own vak has uitleg or leeradvies for (M3 decision 96). */
  uitleg: string[];
  /** Its onderwerpen with own domeinen, and hoofdstukken of its leerlijnen (M5 decision 113). */
  onderwerpen: number;
  hoofdstukken: number;
}

/** What sits in one periode (`locks::school::PeriodeUse` in core). */
export interface PeriodeGebruik {
  /** Of this school year and later: these hold the periode, as the PO's do. */
  toetsen: number;
  po: number;
  /** Toetsen and PO's of earlier school years. */
  eerder: number;
  hoofdstukken: number;
}
export type PeriodeGebruiken = Partial<Record<string, PeriodeGebruik>>;

/** `school_usage`: what uses each vak and sectie. */
export interface SchoolUsage {
  vakken: Partial<Record<string, VakGebruik>>;
  secties: Partial<Record<string, { gebruikers: number; scores: number; items: number }>>;
  /** Per periode, for the number of periodes (M5 decisions 49 and 134). */
  periodes: PeriodeGebruiken;
}

/** An exam or resit that gets another number (`renumber::Row` in core). */
export interface HernummerRij {
  id: string;
  titel: string;
  /** The heading of its category after the change. */
  kop: string;
  oud: string;
  nieuw: string;
}

/** The new numbers of this school year, to confirm (M3 decision 90; `renumber::Plan`). */
export interface HernummerPlan {
  schooljaar: string;
  toetsen: HernummerRij[];
  /** Exams of other school years that keep their number but show another badge. */
  andereJaren: number;
  controle: string;
}

export interface HernummerUitkomst {
  /** `false`: the data changed, nothing is written and `plan` is the new list. */
  toegepast: boolean;
  plan: HernummerPlan;
}

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The exam year of a school year: "2026-2027" -> 2027. */
export const examYear = (year: string): number => Number(year.slice(5)) || 0;

/** Whether the vak has an exam in that year or later (M3 decision 33). */
const isCurrent = (v: CatalogusVak, year: number): boolean =>
  v.laatsteExamenjaar === null || v.laatsteExamenjaar >= year;

/** The key of the school's vak that has this code (the key itself, or its code in the table). */
export function vakWithCode(school: VakSchool, tabel: Tabel, code: string): string | undefined {
  return Object.entries(school.vakken ?? {}).find(([, v]) => v?.codes?.[tabel] === code)?.[0];
}

/** The rows of a tab: what the school has always, else by the search and "Meer tonen". */
export function catalogueRows(
  rows: readonly CatalogusVak[],
  o: { zoek: string; meer: boolean; year: number; has: (code: string) => boolean },
): CatalogusVak[] {
  const q = o.zoek.trim().toLowerCase();
  return rows.filter(
    (v) =>
      (o.meer || o.has(v.code) || (!v.extra && isCurrent(v, o.year))) &&
      (!q || [v.naam, v.roepnaam, v.afkorting, v.code].some((t) => t.toLowerCase().includes(q))),
  );
}

const range = (from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

/** The last jaarlaag of a schoolsoort (as the core's `last_jaarlaag`). */
export const lastJaarlaag = (schoolsoort: string): number =>
  schoolsoort === 'Havo' ? 5 : schoolsoort.startsWith('Vmbo') ? 4 : 6;

/** The schoolsoorten of the school that the row has a code for. */
export const offeredSoorten = (v: CatalogusVak, schoolsoorten: readonly string[]): string[] =>
  v.schoolsoorten.filter((s) => schoolsoorten.includes(s));

/**
 * The vak a picked row becomes: the bovenbouw of the school's schoolsoorten that have the code
 * (onderbouw is an own vak, or added in Bewerken).
 */
export function vakFromRow(v: CatalogusVak, tabel: Tabel, schoolsoorten: readonly string[]): Vak {
  const soorten = offeredSoorten(v, schoolsoorten);
  const last = Math.max(4, ...soorten.map(lastJaarlaag));
  const naam = capital(v.naam);
  const csv = [...new Set([v.afkorting, v.roepnaam].map((s) => s.trim().toLowerCase()))];
  return {
    naam,
    codes: { [tabel]: v.code },
    jaarlagen: range(tabel === 'vmbo' ? 3 : 4, last),
    schoolsoorten: soorten,
    csv: csv.filter((s) => s && s !== naam.toLowerCase()),
  };
}

/** `vak` with a vmbo code linked to it (one vak, several legal codes; M3 decision 34). */
export function linkVmbo(vak: Vak, v: CatalogusVak, schoolsoorten: readonly string[]): Vak {
  const has = (list: readonly string[], s: string) => list.includes(s);
  const added = offeredSoorten(v, schoolsoorten);
  const afk = v.afkorting.trim().toLowerCase();
  const csv = vak.csv ?? [];
  return {
    ...vak,
    codes: { ...vak.codes, vmbo: v.code },
    schoolsoorten: SCHOOLSOORTEN.filter((s) => has(vak.schoolsoorten, s) || has(added, s)),
    csv: !afk || has(csv, afk) ? csv : [...csv, afk],
  };
}

/** Lower-case letters, digits and inner hyphens (the core's `is_slug`). */
export const isSlug = (s: string): boolean => /^[a-z0-9]+(-+[a-z0-9]+)*$/.test(s);

/** A key from a name: "Klassieke talen" -> "klassieke-talen". */
export function slug(naam: string): string {
  return naam
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
    .replace(/-+$/, '');
}

/** `base`, or `base-2`, `base-3`, … when it is taken. */
export function freeKey(base: string, taken: (key: string) => boolean): string {
  if (!taken(base)) return base;
  let n = 2;
  while (taken(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** "9 groepen · 22 toetsen", or "nog niet gebruikt". */
export function gebruikText(u: VakGebruik | undefined): string {
  if (!u) return 'nog niet gebruikt';
  const parts = (
    [
      [u.groepen, 'groep', 'groepen'],
      [u.toetsen, 'toets', 'toetsen'],
      [u.observaties, 'observatie', 'observaties'],
      [u.opdrachten, 'opdracht', 'opdrachten'],
    ] as const
  ).filter(([n]) => n > 0);
  return (
    parts.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(' · ') || 'nog niet gebruikt'
  );
}

/** The vak is in use (M3 decision 70): it stays in the school and in its sectie. */
export const inGebruik = (u: VakGebruik | undefined): boolean =>
  !!u && u.groepen + u.toetsen + u.observaties + u.opdrachten > 0;

/** The longest code of a new own vak, with `x-`: the names of its files have to fit (1.5). */
export const MAX_EIGEN_CODE = 40;

/**
 * Why a vak that is not in use keeps its code and stays, or null: an uitleg or leeradvies (M3 decision 96),
 * or onderwerpen and hoofdstukken (M5 decision 113).
 */
export const codeSlot = (u: VakGebruik | undefined, vak: Vak | undefined): string | null =>
  uitlegSlot(u, vak) ??
  (u && u.onderwerpen + u.hoofdstukken > 0
    ? 'Het vak heeft eindtermen of een doorlopende leerlijn van de sectie.'
    : null);

const uitlegSlot = (u: VakGebruik | undefined, vak: Vak | undefined): string | null =>
  u?.uitleg.length
    ? `Het vak heeft nog uitleg of leeradvies (klas ${u.uitleg.join(', ')}). ${uitlegLeeg(u.uitleg, vak)}`
    : null;

/** How to empty the texts: Instellingen shows only the jaarlagen the vak has. */
export function uitlegLeeg(uitleg: readonly string[], vak: Vak | undefined): string {
  const lost = uitleg.filter((j) => !(vak?.jaarlagen ?? []).map(String).includes(j));
  return (
    'Maak eerst die teksten leeg bij Instellingen › Taxonomieën.' +
    (lost.length
      ? ` Voor klas ${lost.join(', ')} moet het vak eerst weer die jaarlaag krijgen.`
      : '')
  );
}

/** "klas 4-6", "klas 1, 3". */
export function jaarlagenText(jaarlagen: readonly string[]): string {
  const js = [...jaarlagen].sort();
  if (!js.length) return '';
  const row = Number(js.at(-1)) - Number(js[0]) === js.length - 1;
  return `klas ${row && js.length > 1 ? `${js[0]}-${js.at(-1)}` : js.join(', ')}`;
}

/** The codes of a vak as the tables show them: "1018 · 0191", an own one its key. */
export const codesText = (key: string, vak: Vak): string =>
  [vak.codes?.havoVwo, vak.codes?.vmbo].filter(Boolean).join(' · ') || key;

const share = (a: readonly string[], b: readonly string[]) => a.some((x) => b.includes(x));

/** The vakken of `sectie` that `vak` needs another badge letter than (the core's rule). */
export function letterClash(
  school: VakSchool,
  sectie: string,
  key: string,
  vak: Vak,
): { naam: string; same: boolean } | null {
  for (const [k, v] of vakkenOf(sectie, school)) {
    if (k === key || !share(v.jaarlagen, vak.jaarlagen)) continue;
    if (v.letter && v.letter === vak.letter) return { naam: v.naam, same: true };
    if (!v.letter && !vak.letter && share(v.schoolsoorten, vak.schoolsoorten))
      return { naam: v.naam, same: false };
  }
  return null;
}

/**
 * The school with `vak` in `sectie` (null: in none): out of any other sectie's list and
 * combinations, at the end of the new one's. Its taxonomie moves along (M6 decision 86).
 */
export function placeVak<T extends VakSchool>(school: T, vak: string, sectie: string | null): T {
  if (sectieOf(vak, school) === (sectie ?? undefined)) return school;
  const from = sectieOf(vak, school);
  const chosen = from === undefined ? undefined : school.secties?.[from]?.taxonomie?.[vak];
  const secties = Object.fromEntries(
    Object.entries(school.secties ?? {}).map(([key, s]) => {
      const vakken = (s?.vakken ?? []).filter((v) => v !== vak);
      if (key === sectie)
        return [key, withTaxonomie({ ...s, vakken: [...vakken, vak] }, vak, chosen)];
      if (vakken.length === (s?.vakken ?? []).length) return [key, s];
      const left = { ...s, vakken, combinaties: withoutVak(s?.combinaties, vak) };
      return [key, withTaxonomie(left, vak, undefined)];
    }),
  );
  return { ...school, secties };
}

type VakSectie = NonNullable<NonNullable<VakSchool['secties']>[string]>;

/** The sectie with this choice for `vak`; without one the vak has RTTI. */
export function withTaxonomie<S extends VakSectie>(
  s: S,
  vak: string,
  chosen: OpgeslagenTaxonomie | undefined,
): S {
  const { taxonomie, ...rest } = s;
  const next = { ...taxonomie };
  delete next[vak];
  if (chosen !== undefined) next[vak] = chosen;
  return (Object.keys(next).length ? { ...rest, taxonomie: next } : rest) as S;
}

/** The school without the vak `key` (its sectie and combinations too). */
export function removeVak<T extends VakSchool>(school: T, key: string): T {
  const placed = placeVak(school, key, null);
  const vakken = { ...placed.vakken };
  delete vakken[key];
  return { ...placed, vakken };
}

/** The school with the own vak `from` under another code, everywhere it is named. */
export function renameVak<T extends VakSchool>(school: T, from: string, to: string): T {
  if (from === to) return school;
  const name = (list: readonly string[] = []) => list.map((v) => (v === from ? to : v));
  const vakken = Object.fromEntries(
    Object.entries(school.vakken ?? {}).map(([k, v]) => [k === from ? to : k, v]),
  );
  const secties = Object.fromEntries(
    Object.entries(school.secties ?? {}).map(([k, s]) => {
      if (!s?.vakken?.includes(from)) return [k, s];
      const combinaties = {
        schoolsoorten: s.combinaties?.schoolsoorten ?? [],
        vakken: (s.combinaties?.vakken ?? []).map(name),
      };
      const renamed = { ...s, vakken: name(s.vakken), combinaties };
      return [k, withTaxonomie(withTaxonomie(renamed, from, undefined), to, s.taxonomie?.[from])];
    }),
  );
  return { ...school, vakken, secties };
}

/** What toetsnummers of the vak look like: the first of its first and last jaarlaag. */
export function voorbeeldNummers(school: VakSchool, key: string): string[] {
  const vak = school.vakken?.[key];
  const sectie = sectieOf(key, school);
  if (!vak || !sectie || !vak.schoolsoorten.length) return [];
  const badge = (jaarlaag: string, soort: string) => {
    const item = { jaarlaag, schoolsoorten: [soort], vakken: [key] };
    const volgnummer = Number(jaarlaag) * 100 + 1;
    const c = categorie(school, sectie, item);
    return categorieBadge(school, sectie, c, { vakken: [key], volgnummer });
  };
  const js = [...vak.jaarlagen].sort();
  return [
    ...new Set(
      [js[0], js.at(-1)].flatMap((j) =>
        j
          ? vak.schoolsoorten.filter((s) => Number(j) <= lastJaarlaag(s)).map((s) => badge(j, s))
          : [],
      ),
    ),
  ];
}

function withoutVak(c: Partial<Combinaties> | undefined, vak: string): Combinaties {
  const vakken = (c?.vakken ?? []).map((set) => set.filter((v) => v !== vak));
  return { schoolsoorten: c?.schoolsoorten ?? [], vakken: vakken.filter((set) => set.length > 1) };
}

// ── Combinations ───────────────────────────────────────────────────────────

/**
 * The pairs of vakken (`a|b`, both orders) that some student of these groups takes both of, in a
 * jaarlaag they share (M3 decision 61; the core's `students_take_both`).
 */
export function beideGevolgd(groups: readonly LeerlingGroep[], sectie: string): Set<string> {
  return new Set(takersOfBoth(groups, sectie).keys());
}

export interface CombiContext {
  school: VakSchool;
  sectie: string;
  nietCombineerbaar: readonly (readonly [string, string])[];
  beide: ReadonlySet<string>;
}

/** Why `vak` cannot join `picked` in a new combination, or null. */
export function vakBlocked(c: CombiContext, vak: string, picked: readonly string[]): string | null {
  const naam = (k: string) => c.school.vakken?.[k]?.naam ?? k;
  const set = c.school.secties?.[c.sectie]?.combinaties?.vakken?.find((s) => s.includes(vak));
  if (set) return `Zit al in ${set.map(naam).join(' & ')}`;
  for (const other of picked) {
    if (other === vak) continue;
    if (
      c.nietCombineerbaar.some(([a, b]) => (a === vak && b === other) || (a === other && b === vak))
    )
      return `Kan niet met ${naam(other)}: een leerling kan beide volgen`;
    if (c.beide.has(`${vak}|${other}`))
      return `Kan niet met ${naam(other)}: een leerling volgt beide`;
    const [x, y] = [c.school.vakken?.[vak], c.school.vakken?.[other]];
    if (x && y && !share(x.jaarlagen, y.jaarlagen))
      return `Andere jaarlagen dan ${naam(other)} (${jaarlagenText(x.jaarlagen).replace('klas ', '')})`;
  }
  return null;
}

/** Why a schoolsoort cannot join a new combination, or null. */
export function soortBlocked(c: CombiContext, soort: string): string | null {
  const sets = c.school.secties?.[c.sectie]?.combinaties?.schoolsoorten;
  const set = sets?.find((s) => s.includes(soort));
  return set ? `Zit al in ${set.join(' & ')}` : null;
}

export type CombiSoort = 'schoolsoorten' | 'vakken';

const setsOf = (school: VakSchool, sectie: string): Combinaties => {
  const c = school.secties?.[sectie]?.combinaties;
  return { schoolsoorten: c?.schoolsoorten ?? [], vakken: c?.vakken ?? [] };
};

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** `school` with the combinations of `sectie` changed by `change`. */
function withSets<T extends VakSchool>(
  school: T,
  sectie: string,
  soort: CombiSoort,
  change: (sets: string[][]) => string[][],
): T {
  const old = school.secties?.[sectie];
  if (!old) throw new Error('Deze sectie is intussen door iemand anders verwijderd.');
  const sets = setsOf(school, sectie);
  const combinaties = { ...sets, [soort]: change(sets[soort]) };
  return { ...school, secties: { ...school.secties, [sectie]: { ...old, combinaties } } };
}

/** The school with `items` combined in `sectie`, in display order. */
export function addCombinatie<T extends VakSchool>(
  school: T,
  sectie: string,
  soort: CombiSoort,
  items: readonly string[],
): T {
  return withSets(school, sectie, soort, (sets) => {
    if (sets.some((set) => set.some((x) => items.includes(x))))
      throw new Error('Deze combinaties zijn intussen door iemand anders gewijzigd.');
    const order: readonly string[] =
      soort === 'vakken' ? (school.secties?.[sectie]?.vakken ?? []) : SCHOOLSOORTEN;
    return [...sets, order.filter((x) => items.includes(x))];
  });
}

/** The school without that combination. */
export const removeCombinatie = <T extends VakSchool>(
  school: T,
  sectie: string,
  soort: CombiSoort,
  items: readonly string[],
): T => withSets(school, sectie, soort, (sets) => sets.filter((set) => !sameSet(set, items)));
