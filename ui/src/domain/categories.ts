// SPDX-License-Identifier: AGPL-3.0-or-later

// The category of a group or exam (M3 decisions 40, 42, 43, 54, 63, 77, 80): schoolsoorten +
// jaarlaag + vakken, joined by the combinations of the sectie; its heading and the exam badge.
// As `maatwerk_core::categories`; tests/golden/logic/categories.json holds both to one answer.

import { SCHOOLSOORTEN } from './schoolsoort';
import type { Combinaties, Vak } from './types';

/** What the categories read of `school.json` (1.3). */
export interface CategorieSchool {
  vakken?: Partial<Record<string, Vak>>;
  secties?: Partial<Record<string, { vakken?: string[]; combinaties?: Partial<Combinaties> }>>;
}

/** What a group or exam says about itself. */
export interface CategorieItem {
  jaarlaag: string;
  schoolsoorten: readonly string[];
  /** Vak keys; empty: unknown (M3 decision 63). */
  vakken: readonly string[];
}

/** A category; two items are in the same one when their {@link categorieKey} is equal. */
export interface Categorie {
  jaarlaag: string;
  /** In display order. */
  schoolsoorten: string[];
  /** The schoolsoorten are a combination ("&"), not one group with several ("/"). */
  samen: boolean;
  /** Vak keys in the order of the sectie. */
  vakken: string[];
}

const combination = (sets: readonly string[][] | undefined, items: readonly string[]) =>
  items.length ? sets?.find((set) => items.every((i) => set.includes(i))) : undefined;

const position = (item: string, order: readonly string[]): number => {
  const i = order.indexOf(item);
  return i < 0 ? order.length : i;
};

/** `items` once each, in the order of `order`; what `order` does not have goes last. */
const ordered = (items: readonly string[], order: readonly string[]): string[] =>
  [...new Set(items)].sort((a, b) => position(a, order) - position(b, order));

const vakOrder = (school: CategorieSchool, sectie: string): string[] =>
  school.secties?.[sectie]?.vakken ?? [];

/** Whether the vak shows in this jaarlaag: the sectie has several vakken in it (M3 decision 42). */
export const showsVak = (school: CategorieSchool, sectie: string, jaarlaag: string): boolean =>
  vakOrder(school, sectie).filter((k) => school.vakken?.[k]?.jaarlagen.includes(jaarlaag)).length >
  1;

/**
 * The category of `item` in `sectie`. An item joins a combination only when all its schoolsoorten
 * (vakken) are in it (M3 decision 43). A vak of the combination that is not taught in this
 * jaarlaag on these schoolsoorten stays out (no wiskunde C on havo).
 */
export function categorie(school: CategorieSchool, sectie: string, item: CategorieItem): Categorie {
  const combinaties = school.secties?.[sectie]?.combinaties;
  const soorten = combination(combinaties?.schoolsoorten, item.schoolsoorten);
  const schoolsoorten = ordered(soorten ?? item.schoolsoorten, SCHOOLSOORTEN);
  const taught = (key: string): boolean => {
    const vak = school.vakken?.[key];
    return (
      item.vakken.includes(key) ||
      (!!vak &&
        vak.jaarlagen.includes(item.jaarlaag) &&
        vak.schoolsoorten.some((s) => schoolsoorten.includes(s)))
    );
  };
  const vakken = (combination(combinaties?.vakken, item.vakken) ?? item.vakken).filter(taught);
  return {
    jaarlaag: item.jaarlaag,
    schoolsoorten,
    samen: soorten !== undefined,
    vakken: ordered(vakken, vakOrder(school, sectie)),
  };
}

/** A stable key within a year and sectie: `4|Vwo+Gymnasium|1024+1026`. */
export function categorieKey(c: Categorie): string {
  return `${c.jaarlaag}|${c.schoolsoorten.join('+')}|${c.vakken.join('+')}`;
}

/** "Vwo & gymnasium" (a combination), "Havo / vwo" (one group with several). */
const soortenLabel = (c: Categorie): string =>
  c.schoolsoorten.map((s, i) => (i ? s.toLowerCase() : s)).join(c.samen ? ' & ' : ' / ');

/**
 * The Dutch heading: "Vwo & gymnasium 4 wiskunde A & wiskunde C", "Havo / vwo 1". `withVak`: name
 * the vak, by default only when the sectie has several in the jaarlaag.
 */
export function categorieHeading(
  school: CategorieSchool,
  sectie: string,
  c: Categorie,
  withVak = showsVak(school, sectie, c.jaarlaag),
): string {
  const head = `${soortenLabel(c) || 'Klas'} ${c.jaarlaag}`;
  if (!withVak) return head;
  const names = c.vakken.map((k) => {
    const vak = school.vakken?.[k];
    return vak ? inSentence(vak.naam) : k;
  });
  return `${head} ${names.join(' & ') || 'vak onbekend'}`;
}

/** Whether the sectie combines the two vakken: one exam can have both (M3 decision 62). */
export const vakkenCombined = (
  school: CategorieSchool,
  sectie: string,
  a: string,
  b: string,
): boolean => !!combination(school.secties?.[sectie]?.combinaties?.vakken, [a, b]);

/** One choice of Schoolsoort in a form: the soorten of one category. */
export interface SoortOption {
  soorten: string[];
  /** "Havo", "Vwo & gymnasium" (a combination), "Havo / vwo" (groups with both). */
  label: string;
  /** Groups with several soorten that are not combined: only where there are such groups. */
  mix: boolean;
}

/**
 * The choices of Schoolsoort of a sectie (M3 decision 62: an exam is of one category): the soorten
 * the school has, a combination once, and `mixes`, what groups (or the exam itself) have besides.
 */
export function soortOptions(
  school: CategorieSchool,
  sectie: string,
  offered: readonly string[],
  mixes: readonly (readonly string[])[],
): SoortOption[] {
  const out = new Map<string, SoortOption>();
  for (const [soorten, mix] of [
    ...ordered(offered, SCHOOLSOORTEN).map((s) => [[s], false] as const),
    ...mixes.map((m) => [m, true] as const),
  ]) {
    if (!soorten.length) continue;
    const c = categorie(school, sectie, { jaarlaag: '', schoolsoorten: soorten, vakken: [] });
    const key = c.schoolsoorten.join('+');
    if (!out.has(key)) out.set(key, { soorten: c.schoolsoorten, label: soortenLabel(c), mix });
  }
  return [...out.values()].sort((a, b) => comparePositions(a.soorten, b.soorten, SCHOOLSOORTEN));
}

/** What tells the schoolsoorten of two categories apart: `Vwo+Gymnasium` (as {@link categorieKey}). */
export const soortKey = (c: Categorie): string => c.schoolsoorten.join('+');

/** One choice of a vak: a vak, or the vakken that the sectie combines ("Wiskunde A & wiskunde C"). */
export interface VakOption {
  vakken: string[];
  label: string;
}

/** The vakken of a sectie as choices, in its order; combined vakken are one (M3 decision 44). */
export function vakChoices(school: CategorieSchool, sectie: string): VakOption[] {
  const order = vakOrder(school, sectie).filter((k) => school.vakken?.[k]);
  const sets = school.secties?.[sectie]?.combinaties?.vakken;
  const out = new Map<string, VakOption>();
  for (const key of order) {
    const vakken = order.filter((k) => (combination(sets, [key]) ?? [key]).includes(k));
    const label = vakken
      .map((k, i) => (i ? inSentence(school.vakken![k]!.naam) : school.vakken![k]!.naam))
      .join(' & ');
    out.set(vakken.join('+'), { vakken, label });
  }
  return [...out.values()];
}

const SOORT_LETTERS: Readonly<Record<string, string>> = {
  'Vmbo-bb': 'BB',
  'Vmbo-kb': 'KB',
  'Vmbo-gl': 'GL',
  'Vmbo-tl': 'TL',
  Havo: 'H',
  Vwo: 'V',
  Gymnasium: 'G',
};

/**
 * The exam badge: schoolsoort letters, jaarlaag, vak letters, number, and `-H` for a resit
 * (`suffix` `H`). `vakken` are those of the exam's chosen groups (M3 decision 54); `volgnummer`
 * is jaarlaag × 100 + the sequence (M3 decision 77), another number is shown as it is.
 */
export function categorieBadge(
  school: CategorieSchool,
  sectie: string,
  c: Categorie,
  exam: { vakken: readonly string[]; volgnummer: number; suffix?: string },
): string {
  const soorten = c.schoolsoorten.map((s) => SOORT_LETTERS[s] ?? '').join('');
  const tail = exam.suffix === undefined ? '' : `-${exam.suffix}`;
  const sequence = exam.volgnummer - Number(c.jaarlaag || NaN) * 100;
  if (!(sequence >= 1)) return `${soorten}${exam.volgnummer}${tail}`;
  const letters = showsVak(school, sectie, c.jaarlaag)
    ? ordered(exam.vakken, vakOrder(school, sectie))
        .map((k) => school.vakken?.[k]?.letter ?? '')
        .join('')
    : '';
  return `${soorten}${c.jaarlaag}${letters}${String(sequence).padStart(2, '0')}${tail}`;
}

/** Two lists by the position of their items in `by`, a shorter one first. */
function comparePositions(
  x: readonly string[],
  y: readonly string[],
  by: readonly string[],
): number {
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = position(x[i]!, by) - position(y[i]!, by);
    if (d) return d;
  }
  return x.length - y.length;
}

/**
 * The order of the headings: jaarlaag, schoolsoort, vak (M3 decision 42). An unknown vak goes
 * last in its jaarlaag and schoolsoort.
 */
export function compareCategories(
  school: CategorieSchool,
  sectie: string,
  a: Categorie,
  b: Categorie,
): number {
  const order = vakOrder(school, sectie);
  const jaarlaag = (c: Categorie) => (/^\d+$/.test(c.jaarlaag) ? Number(c.jaarlaag) : 1e9);
  return (
    jaarlaag(a) - jaarlaag(b) ||
    comparePositions(a.schoolsoorten, b.schoolsoorten, SCHOOLSOORTEN) ||
    Number(!a.vakken.length) - Number(!b.vakken.length) ||
    comparePositions(a.vakken, b.vakken, order)
  );
}

/** How the names of languages start: they keep their capital inside a sentence. */
const PROPER =
  /^(Arab|Chine|Duits|Engels|Frans|Fries|Griek|Hebreeuws|Italiaans|Latijn|Nederlands|Papiament|Portuge|Russisch|Spaans|Turks)/;

/**
 * A vak name after the jaarlaag: "Wiskunde A" -> "wiskunde A"; a language ("Latijn onderbouw")
 * and an abbreviation ("CKV", "NaSk 1") keep their capital.
 */
export function inSentence(naam: string): string {
  return PROPER.test(naam) || /^\S+\p{Lu}/u.test(naam)
    ? naam
    : naam.charAt(0).toLowerCase() + naam.slice(1);
}
