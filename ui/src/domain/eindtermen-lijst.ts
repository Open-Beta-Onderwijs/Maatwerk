// SPDX-License-Identifier: AGPL-3.0-or-later

// What Instellingen › Eindtermen does with a list (M5 decisions 37-47, 71): where an onderwerp can
// stand, and the changes the page writes itself. Every change is applied to the newest file on disk
// (`store/eindtermen.ts`), so it finds its item by id and says so when a colleague removed it.
// Loading, copying and removing are the core's (`maatwerk_core::eindtermen::wijzig`).

import type {
  CatalogusDomein,
  EigenDomein,
  EindtermenCatalogus,
  EindtermenLijst,
  EindtermenMelding,
  LijstStand,
  Onderwerp,
  Suggestie,
} from './eindtermen';
import { opaqueId } from './v2';

const WEG = 'Dit onderwerp of domein staat niet meer in de lijst: een collega was je voor.';

/** Where onderwerpen can stand: a subdomein, or a domein without any. */
export interface Blad {
  id: string;
  code: string;
  naam: string;
  eigen: boolean;
  /** The domein it belongs to; itself when that has no subdomeinen. */
  domein: { id: string; code: string; naam: string };
  /** `Wiskunde B, klas 5, 6`: only while a vak has several programmes side by side. */
  programma?: string;
}

export const live = <T extends { archief?: boolean }>(list: readonly T[] | undefined): T[] =>
  (list ?? []).filter((x) => !x.archief);

/** Two items of different lists are the same one when this is equal (M5 decision 105). */
export const sleutel = (x: { id: string; herkomst?: string }): string => x.herkomst ?? x.id;

// One collator: `localeCompare` with options is some 20 times slower, and the lists of a student are
// compared name by name (docs/perf.md, "Onderwerpen").
const { compare } = new Intl.Collator('nl', { sensitivity: 'accent' });

export const gelijk = (a: string, b: string): boolean => compare(a.trim(), b.trim()) === 0;

/** The list of a stand; empty when there is no file yet. */
export function lijstVan(
  stand: Pick<LijstStand, 'id' | 'schoolsoorten' | 'data'>,
): EindtermenLijst {
  const [vak = ''] = stand.id.split('_');
  const base = { id: stand.id, vak, schoolsoorten: stand.schoolsoorten };
  return {
    ...base,
    ...stand.data,
    domeinen: stand.data?.domeinen ?? [],
    onderwerpen: stand.data?.onderwerpen ?? [],
  };
}

/** The places in the shipped domeinen. */
export function programmaBladen(domeinen: readonly CatalogusDomein[]): Blad[] {
  return domeinen.flatMap((d) => {
    const domein = { id: d.id, code: d.code, naam: d.naam };
    const subs = d.subdomeinen.length ? d.subdomeinen : [d];
    return subs.map(({ id, code, naam }) => ({ id, code, naam, eigen: false, domein }));
  });
}

/** The places in every programme of a vak; with more than one each says of which (M5 decision 42). */
export function catalogusBladen({ programmas }: Pick<EindtermenCatalogus, 'programmas'>): Blad[] {
  return programmas.flatMap((p) => {
    const list = programmaBladen(p.domeinen);
    if (programmas.length < 2) return list;
    return list.map((b) => ({ ...b, programma: `${p.naam}, klas ${p.jaarlagen.join(', ')}` }));
  });
}

/**
 * The places in the own domeinen. A domein of which every subdomein is in the archive has none:
 * its archived onderwerpen still stand under those.
 */
export function eigenBladen(l: EindtermenLijst, nummers: LijstStand['nummers']): Blad[] {
  const blad = (x: EigenDomein, domein: Blad['domein']): Blad => ({
    id: x.id,
    code: nummers[x.id] ?? 'X',
    naam: x.naam,
    eigen: true,
    domein,
  });
  return live(l.domeinen).flatMap((d) => {
    const domein = { id: d.id, code: nummers[d.id] ?? 'X', naam: d.naam };
    if (!d.subdomeinen?.length) return [blad(d, domein)];
    return live(d.subdomeinen).map((s) => blad(s, domein));
  });
}

/** Every place in the list, the programmes first. */
export function bladen(
  catalogus: Pick<EindtermenCatalogus, 'programmas'>,
  l: EindtermenLijst,
  nummers: LijstStand['nummers'],
): Blad[] {
  return [...catalogusBladen(catalogus), ...eigenBladen(l, nummers)];
}

/** `B1 Formules en functies`. */
export const bladNaam = (b: Pick<Blad, 'code' | 'naam'>): string => `${b.code} ${b.naam}`;

/** The same where the places of several programmes can stand in one list. */
export const plekNaam = (b: Pick<Blad, 'code' | 'naam' | 'programma'>): string =>
  b.programma === undefined ? bladNaam(b) : `${bladNaam(b)} (${b.programma})`;

/** What stands under a place, in the order of the list. */
export const onder = (l: EindtermenLijst, blad: string): Onderwerp[] =>
  live(l.onderwerpen).filter((o) => o.onder === blad);

/** The onderwerpen whose place this app does not know (a newer catalogue, a damaged file). */
export function zonderPlek(l: EindtermenLijst, plekken: readonly Blad[]): Onderwerp[] {
  const known = new Set(plekken.map((b) => b.id));
  return live(l.onderwerpen).filter((o) => !known.has(o.onder));
}

// ── Changes ───────────────────────────────────────────────────────────────────────────────────

function naamOf(naam: string): string {
  const n = naam.trim().replace(/\s+/g, ' ');
  if (!n) throw new Error('Vul een naam in.');
  return n;
}

/**
 * What a window saves of one field: what the user made of it, else what is on disk now. `was` is
 * what the window opened with; when a colleague changed the field too, it is refused.
 */
export function eigenKeuze<T>(wat: string, was: T, wil: T, nu: T): T {
  const [a, b, c] = [was, wil, nu].map((x) => JSON.stringify(x));
  if (b === a) return nu;
  if (c !== a && c !== b)
    throw new Error(
      `Een collega heeft ${wat} intussen ook gewijzigd. Sluit dit venster en open het opnieuw.`,
    );
  return wil;
}

function vindOnderwerp(l: EindtermenLijst, id: string): Onderwerp {
  const o = live(l.onderwerpen).find((x) => x.id === id);
  if (!o) throw new Error(WEG);
  return o;
}

/** The list an own domein or subdomein stands in, and the item. */
function vindEigen(l: EindtermenLijst, id: string): { in: EigenDomein[]; item: EigenDomein } {
  for (const list of [l.domeinen, ...live(l.domeinen).map((d) => d.subdomeinen ?? [])]) {
    const item = live(list).find((x) => x.id === id);
    if (item) return { in: list, item };
  }
  throw new Error(WEG);
}

function weigerDubbel(l: EindtermenLijst, blad: string, naam: string, zelf?: string): void {
  if (onder(l, blad).some((o) => o.id !== zelf && gelijk(o.naam, naam)))
    throw new Error(`"${naam}" staat hier al.`);
}

/** An own place that a colleague removed or split meanwhile takes nothing any more. */
function weigerOudePlek(l: EindtermenLijst, blad: string): void {
  const all = l.domeinen.flatMap((d) => [d, ...(d.subdomeinen ?? [])]);
  if (!all.some((d) => d.id === blad)) return; // of the catalogue
  if (vindEigen(l, blad).item.subdomeinen?.length)
    throw new Error('Dit domein heeft intussen subdomeinen: kies er een van.');
}

export function voegOnderwerpToe(l: EindtermenLijst, blad: string, naam: string): string {
  const n = naamOf(naam);
  weigerOudePlek(l, blad);
  weigerDubbel(l, blad, n);
  const id = opaqueId('ow');
  l.onderwerpen.push({ id, onder: blad, naam: n });
  return id;
}

export interface OnderwerpWijziging {
  naam: string;
  onder: string;
  /** Undefined: left as it is. */
  bereidtVoorOp?: string[];
}

/** `was`: the onderwerp as the window opened with it. */
export function wijzigOnderwerp(
  l: EindtermenLijst,
  was: Pick<Onderwerp, 'id' | 'naam' | 'onder'>,
  w: OnderwerpWijziging,
): void {
  const o = vindOnderwerp(l, was.id);
  const n = eigenKeuze('de naam van dit onderwerp', was.naam, naamOf(w.naam), o.naam);
  const plek = eigenKeuze('de plek van dit onderwerp', was.onder, w.onder, o.onder);
  if (plek !== o.onder) weigerOudePlek(l, plek);
  if (plek !== o.onder || n !== o.naam) weigerDubbel(l, plek, n, o.id);
  if (plek !== o.onder) {
    // Moved: at the end of its new place.
    l.onderwerpen.splice(l.onderwerpen.indexOf(o), 1);
    l.onderwerpen.push(o);
  }
  o.naam = n;
  o.onder = plek;
  if (w.bereidtVoorOp?.length) o.bereidtVoorOp = w.bereidtVoorOp;
  else if (w.bereidtVoorOp) delete o.bereidtVoorOp;
}

/** Swaps an item with the live one before (-1) or after it (1); at the end nothing happens. */
function ruil<T extends { archief?: boolean }>(
  list: T[],
  item: T,
  by: -1 | 1,
  naast: (x: T) => boolean = () => true,
): void {
  const row = live(list).filter(naast);
  const other = row[row.indexOf(item) + by];
  if (!other) return;
  const [a, b] = [list.indexOf(item), list.indexOf(other)];
  [list[a], list[b]] = [other, item];
}

export function schuifOnderwerp(l: EindtermenLijst, id: string, by: -1 | 1): void {
  const o = vindOnderwerp(l, id);
  ruil(l.onderwerpen, o, by, (x) => x.onder === o.onder);
}

export function voegDomeinToe(l: EindtermenLijst, naam: string, subs: readonly string[]): string {
  const n = naamOf(naam);
  if (live(l.domeinen).some((d) => gelijk(d.naam, n)))
    throw new Error(`Er is al een eigen domein "${n}".`);
  const names = subs.map((s) => s.trim()).filter(Boolean);
  const dubbel = names.find((s, i) => names.some((x, j) => j < i && gelijk(x, s)));
  if (dubbel !== undefined) throw new Error(`Subdomein "${dubbel}" staat er dubbel in.`);
  const id = opaqueId('dom');
  l.domeinen.push({
    id,
    naam: n,
    ...(names.length
      ? { subdomeinen: names.map((s) => ({ id: opaqueId('sub'), naam: naamOf(s) })) }
      : {}),
  });
  return id;
}

/** The first subdomein takes over the onderwerpen that stood directly under the domein. */
export function voegSubdomeinToe(l: EindtermenLijst, domein: string, naam: string): string {
  const { item } = vindEigen(l, domein);
  const n = naamOf(naam);
  if (live(item.subdomeinen).some((s) => gelijk(s.naam, n)))
    throw new Error(`"${n}" staat hier al.`);
  const id = opaqueId('sub');
  (item.subdomeinen ??= []).push({ id, naam: n });
  for (const o of l.onderwerpen) if (o.onder === domein) o.onder = id;
  return id;
}

export function hernoemEigen(l: EindtermenLijst, id: string, naam: string): void {
  const { in: list, item } = vindEigen(l, id);
  const n = naamOf(naam);
  if (live(list).some((d) => d !== item && gelijk(d.naam, n)))
    throw new Error(`"${n}" staat hier al.`);
  item.naam = n;
}

/** The numbers (X1, X1.1) follow the order (M5 decision 110). */
export function schuifEigen(l: EindtermenLijst, id: string, by: -1 | 1): void {
  const { in: list, item } = vindEigen(l, id);
  ruil(list, item, by);
}

// ── Badges (M5 decision 41) ───────────────────────────────────────────────────────────────────

/** "Toevoegen" at one suggestion; the others stay as they are. */
export function neemVoorstel(
  l: EindtermenLijst,
  s: Pick<Suggestie, 'id' | 'onder' | 'naam'>,
): void {
  if (l.onderwerpen.some((o) => o.bron === s.id)) return; // a colleague did
  l.onderwerpen.push({ id: opaqueId('ow'), onder: s.onder, naam: s.naam, bron: s.id });
  const a = l.afgehandeld?.[s.id];
  if (!a) return;
  delete a.nieuw;
  if (!Object.keys(a).length) delete l.afgehandeld![s.id];
}

/** "Niet toevoegen", or "Gezien" at what ends. */
export function handelAf(l: EindtermenLijst, meldingen: readonly EindtermenMelding[]): void {
  const done = { ...l.afgehandeld };
  for (const m of meldingen)
    done[m.id] = { ...done[m.id], ...(m.soort === 'nieuw' ? { nieuw: true } : { tm: m.tm }) };
  l.afgehandeld = done;
}

// ── Copying (M5 decisions 44, 105, 131) ───────────────────────────────────────────────────────

interface KopieRij {
  id: string;
  naam: string;
  /** The target has this onderwerp already. */
  staatEr: boolean;
}

/** The onderwerpen of one place in the source. */
export interface KopieGroep {
  van: Pick<Blad, 'id' | 'code' | 'naam' | 'programma'> | null;
  rijen: KopieRij[];
  /** Where they go: only when code and name agree with one place, else null and the user says. */
  naar: string | null;
  /** Places with the same name, offered first. */
  zelfdeNaam: string[];
}

export interface KopieDomein extends KopieRij {
  code: string;
  subdomeinen: number;
  onderwerpen: number;
  /** Copied before, but not all of it is in the target (any more): what comes in now. */
  deels: { subdomeinen: number; onderwerpen: number } | null;
  /** The target has another own domein with this name. */
  naamBezet: boolean;
}

export interface KopieVoorstel {
  groepen: KopieGroep[];
  /** Own domeinen go as a whole. */
  domeinen: KopieDomein[];
}

export function kopieVoorstel(
  bron: { lijst: EindtermenLijst; bladen: readonly Blad[]; nummers: LijstStand['nummers'] },
  doel: { lijst: EindtermenLijst; bladen: readonly Blad[] },
): KopieVoorstel {
  const here = new Set(live(doel.lijst.onderwerpen).map(sleutel));
  const rij = (o: Onderwerp): KopieRij => ({
    id: o.id,
    naam: o.naam,
    staatEr: here.has(sleutel(o)),
  });
  const groep = (van: KopieGroep['van'], list: Onderwerp[]): KopieGroep => {
    const same = van ? doel.bladen.filter((b) => gelijk(b.naam, van.naam)) : [];
    // An item can be in both, as when two vakken have one programme.
    const zelf = same.find((b) => b.id === van!.id);
    const code = same.filter((b) => b.code === van!.code);
    return {
      van,
      rijen: list.map(rij),
      naar: (zelf ?? (code.length === 1 ? code[0] : undefined))?.id ?? null,
      zelfdeNaam: same.map((b) => b.id),
    };
  };
  const vast = bron.bladen.filter((b) => !b.eigen);
  const groepen = [
    ...vast.map((b) => groep(b, onder(bron.lijst, b.id))),
    groep(null, zonderPlek(bron.lijst, bron.bladen)),
  ].filter((g) => g.rijen.length);
  const domeinen = live(bron.lijst.domeinen).map((d): KopieDomein => {
    const subs = live(d.subdomeinen);
    const items = [d.id, ...subs.map((s) => s.id)].flatMap((id) => onder(bron.lijst, id));
    const same = live(doel.lijst.domeinen).find((x) => sleutel(x) === sleutel(d));
    const subsHere = new Set(live(same?.subdomeinen).map(sleutel));
    const nieuw = {
      subdomeinen: subs.filter((s) => !subsHere.has(sleutel(s))).length,
      onderwerpen: items.filter((o) => !here.has(sleutel(o))).length,
    };
    const staatEr = !!same && !nieuw.subdomeinen && !nieuw.onderwerpen;
    return {
      id: d.id,
      code: bron.nummers[d.id] ?? 'X',
      naam: d.naam,
      subdomeinen: subs.length,
      onderwerpen: items.length,
      staatEr,
      deels: same && !staatEr ? nieuw : null,
      naamBezet: !same && live(doel.lijst.domeinen).some((x) => gelijk(x.naam, d.naam)),
    };
  });
  return { groepen, domeinen };
}

/** Whether `naam` stands under `blad` already. */
export const naamBezet = (l: EindtermenLijst, blad: string | null, naam: string): boolean =>
  blad !== null && onder(l, blad).some((o) => gelijk(o.naam, naam));
