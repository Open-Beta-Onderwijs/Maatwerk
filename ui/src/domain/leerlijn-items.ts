// SPDX-License-Identifier: AGPL-3.0-or-later

// What stands in a hoofdstuk of the leerlijn (M5 decision 48): how the items are called, the ticks
// of "Hoofdstuk bewerken", and the blocks that the grid draws. An onderwerp names what it is under,
// so a partly chosen (sub)domein is derived from the onderwerpen that were picked; it is not stored.

import type { EindtermenCatalogus, EindtermenLijst, Leerlijn, LijstStand } from './eindtermen';
import { bladen, live, onder, type Blad } from './eindtermen-lijst';

// ── Items ─────────────────────────────────────────────────────────────────────────────────────

/** An onderwerp, or a whole subdomein or domein, with what the page shows of it. */
export interface LeerlijnItem {
  id: string;
  soort: 'onderwerp' | 'subdomein' | 'domein';
  code: string;
  naam: string;
  eigen: boolean;
  /** What holds it, from the inside out. */
  boven: string[];
  /** The names of the onderwerpen that a whole (sub)domein holds. */
  inhoud: string[];
}
export type LeerlijnItems = ReadonlyMap<string, LeerlijnItem>;

/** Every item that the page can name. */
export function leerlijnItems(
  catalogus: Pick<EindtermenCatalogus, 'programmas'>,
  lijst: EindtermenLijst,
  nummers: LijstStand['nummers'],
): LeerlijnItems {
  const out = new Map<string, LeerlijnItem>();
  const plekken = bladen(catalogus, lijst, nummers);
  for (const b of plekken) {
    const { eigen, domein } = b;
    const namen = onder(lijst, b.id).map((o) => o.naam);
    const d = out.get(domein.id);
    if (d) d.inhoud.push(...namen);
    else out.set(domein.id, { ...domein, soort: 'domein', eigen, boven: [], inhoud: [...namen] });
    if (b.id !== domein.id)
      out.set(b.id, {
        id: b.id,
        soort: 'subdomein',
        code: b.code,
        naam: b.naam,
        eigen,
        boven: [domein.id],
        inhoud: namen,
      });
  }
  for (const o of live(lijst.onderwerpen)) {
    const b = out.get(o.onder);
    out.set(o.id, {
      id: o.id,
      soort: 'onderwerp',
      code: b?.code ?? '',
      naam: o.naam,
      eigen: b?.eigen ?? false,
      boven: b ? [b.id, ...b.boven] : [],
      inhoud: [],
    });
  }
  return out;
}

/** `heel subdomein`, `heel domein`; null for an onderwerp. */
export const geheel = (x: Pick<LeerlijnItem, 'soort'>): string | null =>
  x.soort === 'onderwerp' ? null : `heel ${x.soort}`;

/** For a menu, a window or a screen reader: `C2 Kettingregel`, `C1 Afgeleiden (heel subdomein)`. */
export const itemNaam = (x: LeerlijnItem): string =>
  [x.code, x.naam, geheel(x) && `(${geheel(x)})`].filter(Boolean).join(' ');

/** What is said when an onderwerp made the (sub)domein `id` whole; '' when it did not. */
export function heelGeworden(items: LeerlijnItems, id: string | null): string {
  const x = id === null ? undefined : items.get(id);
  return x ? ` Het hele ${x.soort} ${x.code} ${x.naam} staat er nu in.` : '';
}

/** What holds an item, from the inside out. */
export const boven = (items: LeerlijnItems, id: string): readonly string[] =>
  items.get(id)?.boven ?? [];

// ── What a hoofdstuk holds, as ticks ──────────────────────────────────────────────────────────

/** A subdomein, or a domein without any, with its onderwerpen. */
export interface KeuzeBlad {
  id: string;
  code: string;
  naam: string;
  onderwerpen: { id: string; naam: string }[];
}
export interface KeuzeDomein {
  id: string;
  code: string;
  naam: string;
  eigen: boolean;
  /** The domein itself when it has no subdomeinen. */
  bladen: KeuzeBlad[];
}

/** What a plan can take from: its programme and the own domeinen. */
export function keuzeBoom(
  catalogus: Pick<EindtermenCatalogus, 'programmas'>,
  lijst: EindtermenLijst,
  nummers: LijstStand['nummers'],
  programma: string | null,
): KeuzeDomein[] {
  const out = new Map<string, KeuzeDomein>();
  const vast = catalogus.programmas.filter((p) => p.id === programma);
  for (const b of bladen({ programmas: vast }, lijst, nummers)) {
    const d = out.get(b.domein.id) ?? { ...b.domein, eigen: b.eigen, bladen: [] };
    out.set(d.id, d);
    d.bladen.push(keuzeBlad(lijst, b));
  }
  return [...out.values()];
}

const keuzeBlad = (lijst: EindtermenLijst, { id, code, naam }: Blad): KeuzeBlad => ({
  id,
  code,
  naam,
  onderwerpen: onder(lijst, id).map((o) => ({ id: o.id, naam: o.naam })),
});

/** What can be ticked in it: its onderwerpen, or itself when it has none. */
export const vinkjesVan = (x: KeuzeBlad | KeuzeDomein): string[] =>
  'bladen' in x
    ? x.bladen.flatMap(vinkjesVan)
    : x.onderwerpen.length
      ? x.onderwerpen.map((o) => o.id)
      : [x.id];

/** The ticks of what a hoofdstuk holds: a whole (sub)domein ticks all that is in it. */
export function vinkjes(boom: readonly KeuzeDomein[], items: Iterable<string>): Set<string> {
  const in_ = new Set(items);
  const out = new Set<string>();
  for (const d of boom)
    for (const b of d.bladen)
      for (const v of vinkjesVan(b)) if (in_.has(v) || in_.has(b.id) || in_.has(d.id)) out.add(v);
  return out;
}

/**
 * What the hoofdstuk stores for these ticks: a (sub)domein of which all is ticked as itself, so an
 * onderwerp that is added to it later belongs to it too; else the onderwerpen.
 */
export function itemsVan(boom: readonly KeuzeDomein[], aan: ReadonlySet<string>): string[] {
  const alles = (x: KeuzeBlad | KeuzeDomein) => vinkjesVan(x).every((v) => aan.has(v));
  return boom.flatMap((d) =>
    alles(d)
      ? [d.id]
      : d.bladen.flatMap((b) => (alles(b) ? [b.id] : vinkjesVan(b).filter((v) => aan.has(v)))),
  );
}

/** What a changed choice adds and takes away; what is all ticked becomes whole. */
export function keuzeVerschil(
  boom: readonly KeuzeDomein[],
  items: readonly string[],
  aan: ReadonlySet<string>,
): { erbij: string[]; eraf: string[] } {
  const erbij: string[] = [];
  const eraf: string[] = [];
  for (const d of boom) {
    const nieuw = itemsVan([d], aan);
    const hier = new Set([d.id, ...d.bladen.map((b) => b.id), ...vinkjesVan(d)]);
    erbij.push(...nieuw.filter((x) => !items.includes(x)));
    eraf.push(...items.filter((x) => hier.has(x) && !nieuw.includes(x)));
  }
  return { erbij, eraf };
}

// ── What the grid draws ───────────────────────────────────────────────────────────────────────

/** An item, or a (sub)domein that is partly chosen, with what is chosen of it. */
export type Blok = { item: string } | { deel: string; gekozen: number; van: number; in: Blok[] };

/**
 * The items of a hoofdstuk as blocks, in their order: onderwerpen under their subdomein (or domein
 * without), and these together under their domein when it has more than one of them there.
 */
export function blokken(
  boom: readonly KeuzeDomein[],
  items: LeerlijnItems,
  ids: readonly string[],
): Blok[] {
  const aan = vinkjes(boom, ids);
  const tel = (x: KeuzeBlad | KeuzeDomein | undefined) => {
    const alle = x ? vinkjesVan(x) : [];
    return { gekozen: alle.filter((v) => aan.has(v)).length, van: alle.length };
  };
  const domein = (id: string) => boom.find((d) => d.id === id);
  const blad = (id: string) => boom.flatMap((d) => d.bladen).find((b) => b.id === id);
  /** Puts the blocks with the same holder together, where the first one stands. */
  const groep = (list: readonly Blok[], houder: (b: Blok) => string | undefined) => {
    const out: Blok[] = [];
    const per = new Map<string, Blok[]>();
    for (const b of list) {
      const id = houder(b);
      const al = id !== undefined && per.get(id);
      if (al) al.push(b);
      else if (id === undefined) out.push(b);
      else {
        const in_ = [b];
        per.set(id, in_);
        out.push({ deel: id, ...tel(blad(id) ?? domein(id)), in: in_ });
      }
    }
    return out;
  };
  const id = (b: Blok) => ('item' in b ? b.item : b.deel);
  /** What holds it in this plan; one of another programme stands by itself. */
  const ouder = (b: Blok) => {
    const x = boven(items, id(b))[0];
    return x !== undefined && (blad(x) ?? domein(x)) ? x : undefined;
  };
  const eerst = groep(
    ids.map((item) => ({ item })),
    (b) => (items.get(id(b))?.soort === 'onderwerp' ? ouder(b) : undefined),
  );
  return groep(eerst, (b) => {
    const d = ouder(b);
    return d !== undefined && eerst.filter((x) => ouder(x) === d).length > 1 ? d : undefined;
  });
}

/** The items in the order in which the blocks show them. */
export const volgorde = (list: readonly Blok[]): string[] =>
  list.flatMap((b) => ('item' in b ? [b.item] : volgorde(b.in)));

/** The blocks after a step of an item past its neighbour, within what holds it; null: no further. */
export function schuifBlok(list: readonly Blok[], item: string, by: -1 | 1): Blok[] | null {
  const at = list.findIndex((b) => 'item' in b && b.item === item);
  if (at >= 0) {
    const buur = list[at + by];
    if (!buur) return null;
    const out = [...list];
    out[at] = buur;
    out[at + by] = list[at]!;
    return out;
  }
  for (const [i, b] of list.entries()) {
    const in_ = 'deel' in b ? schuifBlok(b.in, item, by) : null;
    if (in_) return list.map((x, j) => (j === i ? { ...x, in: in_ } : x));
  }
  return null;
}

/** The hoofdstuk where the whole of a (sub)domein stands: a new onderwerp of it belongs there. */
export const waarHeel = (
  plan: Pick<Leerlijn, 'hoofdstukken'>,
  items: LeerlijnItems,
  id: string,
): Leerlijn['hoofdstukken'][number] | undefined =>
  plan.hoofdstukken.find((h) => [id, ...boven(items, id)].some((x) => h.items.includes(x)));
