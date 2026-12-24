// SPDX-License-Identifier: AGPL-3.0-or-later

// The sections of Groepen, Toetsen and Leerlingen (M3 decisions 42, 63, 73): the shown items under
// the heading of their category, in the order jaarlaag, schoolsoort, vak. Pure; screens/cards/
// category-section.ts draws them.

import {
  categorie,
  categorieHeading,
  categorieKey,
  compareCategories,
  showsVak,
  type Categorie,
} from './categories';
import {
  examCategorie,
  onlyVak,
  sectieNaam,
  vakkenInJaarlaag,
  vakSchool,
  type CategorieFields,
} from './vakken';

export interface CategorySection<T> {
  /** Stable over the years: the sectie and the category. What is folded is remembered by it. */
  key: string;
  heading: string;
  /** The first section of its jaarlaag: more space above it. */
  newJaarlaag: boolean;
  items: T[];
}

/** A group as far as its category goes. */
export interface PlacedGroup {
  subject?: string;
  vak?: string | null;
  jaarlaag?: string | number;
  schoolsoort?: string[];
}

/**
 * The vak of a class: its own, `unknown` when it has none and the sectie has several in its
 * jaarlaag (decision 174, M3 decision 63), else the only one there, or null.
 */
export function classVak(g: PlacedGroup): string | null {
  if (g.vak) return g.vak;
  const vakken = vakkenInJaarlaag(g.subject, g.jaarlaag);
  return vakken.length > 1 ? 'unknown' : (vakken[0]?.[0] ?? null);
}

/** What puts an item under a heading. */
export interface Placed {
  sectie: string;
  categorie: Categorie;
  /** Students as such: no vak, so none to name as unknown. */
  noVak?: boolean;
}

/** The category of a group, by its {@link classVak}. */
export function groupPlace(g: PlacedGroup): Placed {
  const sectie = g.subject ?? '';
  const vak = classVak(g);
  return {
    sectie,
    categorie: categorie(vakSchool(), sectie, {
      jaarlaag: String(g.jaarlaag ?? ''),
      schoolsoorten: g.schoolsoort ?? [],
      vakken: vak && vak !== 'unknown' ? [vak] : [],
    }),
  };
}

/** The category of an exam, with the only vak of its sectie in the jaarlaag when it names none. */
export function examPlace(e: CategorieFields): Placed {
  const own = examCategorie(e);
  const vakken = own.vakken.length ? own.vakken : onlyVak(e.subject, own.jaarlaag);
  return { sectie: e.subject ?? '', categorie: { ...own, vakken } };
}

/** The category of a student as such, without a vak: jaarlaag and schoolsoort. */
export function studentPlace(
  sectie: string | null,
  jaarlaag: string,
  schoolsoorten: readonly string[],
): Placed {
  return {
    sectie: sectie ?? '',
    noVak: true,
    categorie: categorie(vakSchool(), sectie ?? '', { jaarlaag, schoolsoorten, vakken: [] }),
  };
}

export const placeKey = (p: Placed): string => `${p.sectie}|${categorieKey(p.categorie)}`;

/**
 * The heading of a category. The vak is named when the sectie has several in the jaarlaag, and with
 * the groups of several secties in one list (`everySectie`, the admin's Groepen).
 */
export function placeHeading({ sectie, categorie: c, noVak }: Placed, everySectie = false): string {
  const school = vakSchool();
  if (!c.jaarlaag) {
    const soorten = categorieHeading({}, '', { ...c, vakken: [] }).trim();
    return c.schoolsoorten.length ? `${soorten} · jaarlaag onbekend` : 'Jaarlaag onbekend';
  }
  if (noVak) return categorieHeading(school, sectie, c, false);
  if (everySectie && !c.vakken.length)
    return `${categorieHeading(school, sectie, c, false)} ${sectieNaam(sectie, school).toLowerCase()}, vak onbekend`;
  return categorieHeading(school, sectie, c, everySectie || showsVak(school, sectie, c.jaarlaag));
}

/** Jaarlaag, schoolsoort, then the sectie (by name) and its vak. */
function comparePlaces(a: Placed, b: Placed): number {
  const school = vakSchool();
  if (a.sectie === b.sectie) return compareCategories(school, a.sectie, a.categorie, b.categorie);
  const bare = (p: Placed) => ({ ...p.categorie, vakken: [] });
  return (
    compareCategories(school, '', bare(a), bare(b)) ||
    sectieNaam(a.sectie, school).localeCompare(sectieNaam(b.sectie, school), 'nl')
  );
}

/** `items` per category, in the order of the headings; within one they keep their order. */
export function categorySections<T>(
  items: readonly T[],
  placeOf: (item: T) => Placed,
  { everySectie = false } = {},
): CategorySection<T>[] {
  const byKey = new Map<string, { place: Placed; items: T[] }>();
  for (const item of items) {
    const place = placeOf(item);
    const key = placeKey(place);
    const section = byKey.get(key);
    if (section) section.items.push(item);
    else byKey.set(key, { place, items: [item] });
  }
  const sorted = [...byKey].sort(([, a], [, b]) => comparePlaces(a.place, b.place));
  return sorted.map(([key, s], i) => ({
    key,
    heading: placeHeading(s.place, everySectie),
    newJaarlaag: s.place.categorie.jaarlaag !== sorted[i - 1]?.[1].place.categorie.jaarlaag,
    items: s.items,
  }));
}

/** How many of `items` have each key. */
export function countBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, number> {
  const out = new Map<string, number>();
  for (const item of items) out.set(keyOf(item), (out.get(keyOf(item)) ?? 0) + 1);
  return out;
}
