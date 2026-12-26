// SPDX-License-Identifier: AGPL-3.0-or-later

// What Instellingen › Doorlopende leerlijn does with a plan (M5 decision 48): the changes that the
// page writes. Every change is applied to the newest file on disk
// (`store/eindtermen.ts`), so it finds its hoofdstuk by id and says so when a colleague removed it.
// Introductie, Herhaling and "nog niet ingepland" come from the core with the file
// (`maatwerk_core::eindtermen::leerlijn`). Items that are not drawn (unknown or archived) stay.

import type { Hoofdstuk, Leerlijn, LeerlijnStand } from './eindtermen';
import { eigenKeuze } from './eindtermen-lijst';
import { boven, itemsVan, vinkjes, type KeuzeDomein, type LeerlijnItems } from './leerlijn-items';
import { opaqueId } from './v2';
import { lastJaarlaag } from './vak-catalogue';

const WEG = 'Dit hoofdstuk staat niet meer in de leerlijn: een collega was je voor.';
const ITEM_WEG = 'Dit onderwerp staat hier niet meer: een collega was je voor.';
const DUBBEL = 'Dit onderwerp staat al in dat hoofdstuk.';

/** The plan of a stand; empty when there is no file yet. */
export function planVan(
  stand: Pick<LeerlijnStand, 'id' | 'schoolsoorten' | 'data'>,
  programma: string | null,
): Leerlijn {
  const [vak = ''] = stand.id.split('_');
  return {
    id: stand.id,
    vak,
    schoolsoorten: stand.schoolsoorten,
    programma,
    ...stand.data,
    hoofdstukken: (stand.data?.hoofdstukken ?? []).map((x) => ({ ...x, items: x.items ?? [] })),
  };
}

const opKlas = (a: string, b: string): number => a.localeCompare(b, 'nl', { numeric: true });

/** The jaarlagen of the grid: those of the vak for these schoolsoorten, and what is planned. */
export function jaarlagenVan(
  vakJaarlagen: readonly string[],
  schoolsoorten: readonly string[],
  plan: Pick<Leerlijn, 'hoofdstukken'>,
): string[] {
  const last = Math.max(...schoolsoorten.map(lastJaarlaag));
  const alle = [
    ...vakJaarlagen.map(String).filter((j) => Number(j) <= last),
    ...plan.hoofdstukken.map((x) => x.jaarlaag),
  ];
  return [...new Set(alle)].sort(opKlas);
}

/** The hoofdstukken in the order of time, as the core puts them. */
export const inTijd = (plan: Pick<Leerlijn, 'hoofdstukken'>): Hoofdstuk[] =>
  [...plan.hoofdstukken].sort(
    (a, b) => opKlas(a.jaarlaag, b.jaarlaag) || (a.periodes[0] ?? 0) - (b.periodes[0] ?? 0),
  );

export const hoofdstukNaam = (x: Pick<Hoofdstuk, 'naam'>): string => x.naam ?? 'Zonder hoofdstuk';

/** `periode 2`, `periode 2 en 3`. */
export const periodeTekst = (periodes: readonly number[]): string =>
  `periode ${periodes.join(' en ')}`;

// ── Changes ───────────────────────────────────────────────────────────────────────────────────

function vind(plan: Leerlijn, id: string): Hoofdstuk {
  const found = plan.hoofdstukken.find((x) => x.id === id);
  if (!found) throw new Error(WEG);
  return found;
}

/** A block without a name is there for what is in it. */
function ruimOp(plan: Leerlijn): void {
  plan.hoofdstukken = plan.hoofdstukken.filter((x) => x.naam !== undefined || x.items.length > 0);
}

/** What "Hoofdstuk bewerken" says. */
export interface HoofdstukGegevens {
  naam: string;
  jaarlaag: string;
  periodes: number[];
  erbij: readonly string[];
  eraf: readonly string[];
}

/** One periode, or two that follow each other. */
const goedePeriodes = ([a, b, ...rest]: readonly number[]): boolean =>
  a !== undefined && !rest.length && (b === undefined || b === a + 1);

/** Without the parts of a whole (sub)domein that is there too. */
const zonderDelen = (items: LeerlijnItems, ids: readonly string[]): string[] =>
  ids.filter((x) => !boven(items, x).some((y) => ids.includes(y)));

/**
 * Refuses when a colleague chose otherwise in a (sub)domein of which the user takes something out:
 * what goes is not there any more, but its whole or a part of it came, or would come back now.
 */
function weigerAnders(
  nu: readonly string[],
  was: readonly string[],
  { erbij, eraf }: Pick<HoofdstukGegevens, 'erbij' | 'eraf'>,
  items: LeerlijnItems,
): void {
  const anders = [
    ...nu.filter((x) => !was.includes(x) && !erbij.includes(x)),
    ...erbij.filter((x) => !nu.includes(x)),
  ];
  for (const x of eraf)
    if (
      !nu.includes(x) &&
      anders.some((y) => boven(items, x).includes(y) || boven(items, y).includes(x))
    )
      throw new Error(
        'Een collega heeft de onderwerpen van dit hoofdstuk intussen ook gewijzigd. Sluit dit ' +
          'venster en open het opnieuw.',
      );
}

/** Takes out `eraf`; what came in its place (a part, or what holds it) stands where it stood. */
function wissel(
  nu: readonly string[],
  { erbij, eraf }: Pick<HoofdstukGegevens, 'erbij' | 'eraf'>,
  items: LeerlijnItems,
): string[] {
  const nog = new Set(erbij.filter((x) => !nu.includes(x)));
  const neem = (raak: (x: string) => boolean): string[] => {
    const found = [...nog].filter(raak);
    for (const x of found) nog.delete(x);
    return found;
  };
  const out = nu.flatMap((oud) =>
    eraf.includes(oud)
      ? neem((x) => boven(items, x).includes(oud) || boven(items, oud).includes(x))
      : [oud],
  );
  return zonderDelen(items, [...out, ...nog]);
}

/** What the page knows of the items, and what its plan can take from. */
export interface Bron {
  items: LeerlijnItems;
  boom: readonly KeuzeDomein[];
}

/**
 * When `item` completes a (sub)domein in `hs`, that takes the place of its parts, as "Hoofdstuk
 * bewerken" would store it (user, 2026-12-26). Returns its id; null while something is missing.
 */
function maakHeel(hs: Hoofdstuk, { items, boom }: Bron, item: string): string | null {
  const compleet = itemsVan(boom, vinkjes(boom, hs.items));
  const heel = boven(items, item).find((x) => compleet.includes(x));
  if (heel === undefined || hs.items.includes(heel)) return null;
  const eraf = hs.items.filter((x) => boven(items, x).includes(heel));
  hs.items = wissel(hs.items, { erbij: [heel], eraf }, items);
  return heel;
}

/**
 * `was`: the hoofdstuk as the window opened with it, so that only what the user changed is written;
 * null: a new one, which needs a name.
 */
export function bewaarHoofdstuk(
  plan: Leerlijn,
  was: Hoofdstuk | null,
  g: HoofdstukGegevens,
  bekend: Bron,
): string {
  const { items } = bekend;
  const old = was && vind(plan, was.id);
  const getypt = g.naam.trim().replace(/\s+/g, ' ');
  if (!getypt && (!was || was.naam !== undefined)) throw new Error('Vul een naam in.');
  if (!goedePeriodes(g.periodes)) throw new Error('Kies een periode.');
  const wil = { jaarlaag: g.jaarlaag, periodes: [...g.periodes] };
  const plek = (x: Hoofdstuk) => ({ jaarlaag: x.jaarlaag, periodes: x.periodes });
  let naam = getypt;
  let naar = wil;
  if (was && old) {
    naam = eigenKeuze('de naam van dit hoofdstuk', was.naam ?? '', getypt, old.naam ?? '');
    naar = eigenKeuze('de klas of periode van dit hoofdstuk', plek(was), wil, plek(old));
    weigerAnders(old.items, was.items, g, items);
  }
  const hs: Hoofdstuk = old ?? { id: opaqueId('hs'), ...wil, periodes: [], items: [] };
  if (hs.jaarlaag !== naar.jaarlaag || hs.periodes[0] !== naar.periodes[0])
    // New here: at the end of its periode.
    plan.hoofdstukken = [...plan.hoofdstukken.filter((x) => x !== hs), hs];
  if (naam) hs.naam = naam;
  hs.jaarlaag = naar.jaarlaag;
  hs.periodes = [...naar.periodes];
  hs.items = wissel(hs.items, g, items);
  // With what a colleague added, a (sub)domein can be all there.
  for (const x of g.erbij) maakHeel(hs, bekend, x);
  ruimOp(plan);
  return hs.id;
}

export function verwijderHoofdstuk(plan: Leerlijn, id: string): void {
  const hs = vind(plan, id);
  plan.hoofdstukken = plan.hoofdstukken.filter((x) => x !== hs);
}

/** The periodes of a hoofdstuk that starts in `begin`, within the `aantal` of the school. */
export function periodesVanaf(lengte: number, begin: number, aantal: number): number[] {
  const n = Math.min(lengte, aantal);
  const van = Math.max(1, Math.min(begin, aantal - n + 1));
  return Array.from({ length: n }, (_, i) => van + i);
}

export interface HoofdstukPlek {
  jaarlaag: string;
  periodes: number[];
  /** The hoofdstuk it comes before; null: at the end there. */
  voor: string | null;
}

export function plaatsHoofdstuk(plan: Leerlijn, id: string, naar: HoofdstukPlek): void {
  const hs = vind(plan, id);
  if (naar.voor === id) return;
  const rest = plan.hoofdstukken.filter((x) => x !== hs);
  hs.jaarlaag = naar.jaarlaag;
  hs.periodes = [...naar.periodes];
  const at = rest.findIndex((x) => x.id === naar.voor);
  rest.splice(at < 0 ? rest.length : at, 0, hs);
  plan.hoofdstukken = rest;
}

export type Richting = 'eerder' | 'later' | 'omhoog' | 'omlaag';

/**
 * Where a step takes a hoofdstuk: `eerder` and `later` a periode; `omhoog` and `omlaag` past its
 * neighbour in the same periode, and from the edge to the next jaarlaag. Null: no further.
 */
export function stap(
  plan: Leerlijn,
  id: string,
  richting: Richting,
  { jaarlagen, aantal }: { jaarlagen: readonly string[]; aantal: number },
): HoofdstukPlek | null {
  const hs = vind(plan, id);
  const { jaarlaag, periodes } = hs;
  const begin = periodes[0] ?? 1;
  if (richting === 'eerder' || richting === 'later') {
    const van = begin + (richting === 'eerder' ? -1 : 1);
    if (van < 1 || (richting === 'later' && van + periodes.length - 1 > aantal)) return null;
    return { jaarlaag, periodes: periodes.map((_, i) => van + i), voor: null };
  }
  const cel = (j: string) =>
    plan.hoofdstukken.filter((x) => x.jaarlaag === j && x.periodes[0] === begin);
  const hier = cel(jaarlaag);
  const at = hier.indexOf(hs);
  if (richting === 'omhoog' && at > 0) return { jaarlaag, periodes, voor: hier[at - 1]!.id };
  if (richting === 'omlaag' && at < hier.length - 1)
    return { jaarlaag, periodes, voor: hier[at + 2]?.id ?? null };
  const next = jaarlagen[jaarlagen.indexOf(jaarlaag) + (richting === 'omhoog' ? -1 : 1)];
  if (next === undefined) return null;
  const voor = richting === 'omlaag' ? (cel(next)[0]?.id ?? null) : null;
  return { jaarlaag: next, periodes, voor };
}

/** Where an item goes: into a hoofdstuk, or in a periode without one. */
export type Plek = { hoofdstuk: string } | { jaarlaag: string; periode: number };

function doel(plan: Leerlijn, plek: Plek): Hoofdstuk {
  if ('hoofdstuk' in plek) return vind(plan, plek.hoofdstuk);
  const los = plan.hoofdstukken.find(
    (x) =>
      x.naam === undefined &&
      x.jaarlaag === plek.jaarlaag &&
      x.periodes.length === 1 &&
      x.periodes[0] === plek.periode,
  );
  if (los) return los;
  const hs: Hoofdstuk = {
    id: opaqueId('hs'),
    jaarlaag: plek.jaarlaag,
    periodes: [plek.periode],
    items: [],
  };
  plan.hoofdstukken.push(hs);
  return hs;
}

/**
 * Puts an item somewhere: from the hoofdstuk `van`, or null when it is planned (once more). Before
 * the item `voor`, else at the end. A whole (sub)domein takes the place of its parts there; so does
 * the one of which the last missing part comes in, and its id is returned.
 */
export function plaatsItem(
  plan: Leerlijn,
  bekend: Bron,
  item: string,
  van: string | null,
  plek: Plek,
  voor: string | null = null,
): string | null {
  if (voor === item) return null;
  const { items } = bekend;
  const bron = van === null ? null : vind(plan, van);
  if (bron && !bron.items.includes(item)) throw new Error(ITEM_WEG);
  const naar = doel(plan, plek);
  if (naar !== bron) {
    if (naar.items.includes(item)) throw new Error(DUBBEL);
    const houder = boven(items, item).find((x) => naar.items.includes(x));
    if (houder !== undefined) {
      const x = items.get(houder)!;
      throw new Error(`Dat hoofdstuk heeft al het hele ${x.soort} ${x.code} ${x.naam}.`);
    }
  }
  if (bron) bron.items = bron.items.filter((x) => x !== item);
  const at = voor === null ? -1 : naar.items.indexOf(voor);
  naar.items.splice(at < 0 ? naar.items.length : at, 0, item);
  let heel: string | null = null;
  if (naar !== bron) {
    naar.items = zonderDelen(items, naar.items);
    heel = maakHeel(naar, bekend, item);
  }
  ruimOp(plan);
  return heel;
}

/** Out of one hoofdstuk; its other places stay. */
export function haalWeg(plan: Leerlijn, van: string, item: string): void {
  const hs = vind(plan, van);
  if (!hs.items.includes(item)) throw new Error(ITEM_WEG);
  hs.items = hs.items.filter((x) => x !== item);
  ruimOp(plan);
}

/** After a click on `p`: one that is chosen goes out, one next to it comes in; else it starts again. */
export function kiesPeriode(nu: readonly number[], p: number): number[] {
  if (nu.includes(p)) return nu.length > 1 ? nu.filter((x) => x !== p) : [p];
  const buur = nu.find((x) => Math.abs(x - p) === 1);
  return buur === undefined ? [p] : [buur, p].sort((a, b) => a - b);
}

/** Sets the order of the items that the page draws; the others stay, at the end. */
export function ordenItems(plan: Leerlijn, van: string, ids: readonly string[]): void {
  const hs = vind(plan, van);
  const er = ids.filter((x) => hs.items.includes(x));
  hs.items = [...er, ...hs.items.filter((x) => !er.includes(x))];
}
