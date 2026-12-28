// SPDX-License-Identifier: AGPL-3.0-or-later

// Which onderwerpen a question can get (step M5.8; M5 decisions 38, 45, 46, 63, 139), and what the
// ids that it has are called. The lists of one vak are taken together: an onderwerp that both have
// stands there once and links both. An id stays in the file whatever is known about it.

import type { EindtermenCatalogus, EindtermenLijst, Leerlijn, LijstStand } from './eindtermen';
import { gelijk, live, sleutel } from './eindtermen-lijst';
import { inTijd } from './leerlijn';
import { keuzeBoom } from './leerlijn-items';

/** One list, with the plan of the programme that these jaarlagen have. */
export interface KeuzeBron {
  vak: string;
  /** Schoolsoorten of the exam or opdracht that share it. */
  soorten: readonly string[];
  /** The jaarlagen of the exam or opdracht with this programme: a list can be there per programme. */
  jaarlagen: readonly string[];
  catalogus: Pick<EindtermenCatalogus, 'programmas'>;
  lijst: EindtermenLijst;
  nummers: LijstStand['nummers'];
  programma: string | null;
  plan: Pick<Leerlijn, 'hoofdstukken'>;
}

/** Something to tick: an onderwerp, or a whole subdomein (or domein that has none). */
export interface Keuze {
  /** One per list that has it. */
  ids: string[];
  soort: 'onderwerp' | 'subdomein' | 'domein';
  code: string;
  naam: string;
  eigen: boolean;
  /** `havo en vwo`, `vwo`; empty when the vak has one list here. */
  label: string;
}

/** A subdomein, or a domein without any, with its onderwerpen. */
interface KeuzePlek {
  heel: Keuze;
  onderwerpen: Keuze[];
}

export interface KeuzeVak {
  vak: string;
  plekken: KeuzePlek[];
  bronnen: readonly KeuzeBron[];
}

/** What an id stands for. */
export interface Koppeling {
  /** The same for every id of a pair or copy. */
  sleutel: string;
  /** The ids of the question that are this one. */
  ids: string[];
  code: string;
  naam: string;
  eigen: boolean;
  soort: Keuze['soort'];
  /** In the archive: not offered any more. */
  archief: boolean;
  /** No list has it. */
  onbekend: boolean;
}

/** `C1 Kracht`, `heel subdomein C1 Kracht en beweging`. */
export const koppelingNaam = (k: Pick<Koppeling, 'soort' | 'code' | 'naam'>): string =>
  [k.soort === 'onderwerp' ? '' : `heel ${k.soort}`, k.code, k.naam].filter(Boolean).join(' ');

/** The programme of a jaarlaag; else the newest cohort's, which is what a lower jaarlaag gets. */
export const programmaVan = (
  { programmas }: Pick<EindtermenCatalogus, 'programmas'>,
  jaarlaag: string,
): string | null =>
  (programmas.find((p) => p.jaarlagen.includes(jaarlaag)) ?? programmas.at(-1))?.id ?? null;

const klein = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** `havo`, `havo en vwo`, `havo, vwo en …`. */
export function soortenTekst(soorten: readonly string[]): string {
  const s = soorten.map(klein);
  return s.length < 2 ? (s[0] ?? '') : `${s.slice(0, -1).join(', ')} en ${s.at(-1)}`;
}

// ── The lists of one vak together ─────────────────────────────────────────────────────────────

interface Rij extends Keuze {
  /** Per list that has it: its index and its keys (the archive can add one). */
  in: Map<number, string[]>;
  plek: Rij | null;
}
interface Nieuw extends Omit<Keuze, 'ids' | 'label'> {
  id: string;
  sleutel: string;
  plek: Rij | null;
}

/** The same list with its archive as if it were still offered. */
function uitArchief(l: EindtermenLijst): EindtermenLijst {
  const terug = <T extends { archief?: boolean }>(x: T): T => ({ ...x, archief: false });
  return {
    ...l,
    domeinen: l.domeinen.map((d) => ({
      ...terug(d),
      ...(d.subdomeinen && { subdomeinen: d.subdomeinen.map(terug) }),
    })),
    onderwerpen: l.onderwerpen.map(terug),
  };
}

/**
 * The choices of a vak: an item of a later list joins the one that it is the same as. `archief`: the
 * archive too, after all that is offered, so that it never changes what is a pair there. Within one
 * list an archived onderwerp then joins the one with the same name (M5 decision 158).
 */
function samen(vak: string, bronnen: readonly KeuzeBron[], archief: boolean): KeuzeVak {
  const rijen: Rij[] = [];
  const voegLijst = (b: KeuzeBron, n: number, lijst: EindtermenLijst) => {
    const boom = keuzeBoom(b.catalogus, lijst, b.nummers, b.programma);
    const sleutels = new Map(
      [
        ...b.lijst.domeinen.flatMap((d) => [d, ...(d.subdomeinen ?? [])]),
        ...b.lijst.onderwerpen,
      ].map((x) => [x.id, sleutel(x)]),
    );
    /** What this list has already: the second time only its archive is new. */
    const had = new Map(
      rijen.filter((r) => r.in.has(n)).flatMap((r) => r.ids.map((id) => [id, r] as const)),
    );
    const alle = boom.flatMap((d) =>
      d.bladen.map((blad) => ({
        blad: { ...blad, onderwerpen: blad.onderwerpen.filter((o) => !had.has(o.id)) },
        soort: soortVan(blad.id, d.id),
        eigen: d.eigen,
        // An own place in the archive has no number.
        code: d.eigen && lijst !== b.lijst ? (b.nummers[blad.id] ?? '') : blad.code,
      })),
    );
    const nieuw = alle.filter((x) => !had.has(x.blad.id));
    const hier = new Set(sleutels.values());
    /** A copy of it is in this list: a name does not pair it with something else. */
    const gekopieerd = (r: Rij) => [...r.in.values()].flat().some((x) => hier.has(x));
    const eerder = [...rijen];
    /** Whether a name says which one it is, in this list and in the earlier ones. */
    const uniek = (soort: Keuze['soort'], naam: string, eigenDomein: boolean): boolean => {
      const nu =
        soort === 'onderwerp'
          ? alle.flatMap((x) => x.blad.onderwerpen).filter((o) => gelijk(o.naam, naam))
          : nieuw.filter(
              (x) => x.soort === soort && x.eigen === eigenDomein && gelijk(x.blad.naam, naam),
            );
      const daar = eerder.filter(
        (r) =>
          r.soort === soort &&
          gelijk(r.naam, naam) &&
          (soort === 'onderwerp' || r.eigen === eigenDomein),
      );
      // In the archive the same name in one list is one onderwerp: `voegGelijke`.
      const een = nu.length === 1 || (soort === 'onderwerp' && lijst !== b.lijst);
      return een && daar.length === 1;
    };
    const voeg = ({ id, sleutel: s, ...x }: Nieuw): Rij => {
      const vrij = rijen.filter((r) => r.soort === x.soort && !r.in.has(n));
      const zelfde = vrij.filter((r) => gelijk(r.naam, x.naam) && !gekopieerd(r));
      const al =
        vrij.find((r) => [...r.in.values()].flat().includes(s)) ??
        (x.soort === 'onderwerp' ? zelfde.find((r) => r.plek === x.plek) : undefined) ??
        (uniek(x.soort, x.naam, x.eigen)
          ? zelfde.find((r) => x.soort === 'onderwerp' || r.eigen === x.eigen)
          : undefined);
      if (al) {
        al.in.set(n, [s]);
        // The list of another jaarlaag's programme has the same onderwerpen.
        if (!al.ids.includes(id)) al.ids.push(id);
        // `D1 / E1`: the programmes can have the same subdomein under another code.
        if (x.code && !al.code.split(' / ').includes(x.code)) al.code += ` / ${x.code}`;
        return al;
      }
      const rij: Rij = { ...x, ids: [id], label: '', in: new Map([[n, [s]]]) };
      rijen.push(rij);
      return rij;
    };
    // The places first: an onderwerp looks at the place that it has in both lists.
    const plekken = alle.map(
      ({ blad: { id, naam }, soort, eigen: e, code }) =>
        had.get(id) ??
        voeg({ id, sleutel: sleutels.get(id) ?? id, soort, code, naam, eigen: e, plek: null }),
    );
    alle.forEach(({ blad, eigen: e, code }, i) => {
      for (const o of blad.onderwerpen)
        voeg({
          id: o.id,
          sleutel: sleutels.get(o.id) ?? o.id,
          soort: 'onderwerp',
          code,
          naam: o.naam,
          eigen: e,
          plek: plekken[i]!,
        });
    });
  };
  bronnen.forEach((b, n) => voegLijst(b, n, b.lijst));
  const aangeboden = new Set(rijen.flatMap((r) => r.ids));
  /** The lists that offer it. */
  const biedt = (r: Rij): KeuzeBron[] =>
    bronnen.filter((b) =>
      b.lijst.onderwerpen.some((o) => aangeboden.has(o.id) && r.ids.includes(o.id)),
    );
  const neem = (blijft: Rij, weg: Rij) => {
    blijft.ids.push(...weg.ids.filter((id) => !blijft.ids.includes(id)));
    for (const [m, keys] of weg.in) blijft.in.set(m, [...(blijft.in.get(m) ?? []), ...keys]);
    rijen.splice(rijen.indexOf(weg), 1);
  };
  /** The name decides within a list too; only two that it both offers stay two. */
  const voegGelijke = ({ lijst }: KeuzeBron) => {
    const rijVan = (id: string) => rijen.find((r) => r.soort === 'onderwerp' && r.ids.includes(id));
    for (const x of lijst.onderwerpen.filter((o) => !aangeboden.has(o.id))) {
      const r = rijVan(x.id);
      const zelfde = lijst.onderwerpen.filter((o) => o !== x && gelijk(o.naam, x.naam));
      const open = zelfde.filter((o) => aangeboden.has(o.id));
      const kan = open.length ? open : zelfde;
      // Of several the one at the same place; else it is not known which one is meant.
      const op = kan.find((o) => o.onder === x.onder);
      const anders = new Set((op ? [op] : kan).map((o) => rijVan(o.id)));
      const [s] = anders;
      if (!r || !s || s === r || anders.size > 1) continue;
      const [vanR, vanS] = [biedt(r), biedt(s)];
      if (vanR.some((b) => vanS.includes(b))) continue;
      if (vanS.length || !vanR.length) neem(s, r);
      else neem(r, s);
    }
    // Three or more, none offered: nothing to choose between, so one. Not when another list still
    // offers two of them.
    for (const x of lijst.onderwerpen.filter((o) => !aangeboden.has(o.id))) {
      const zelfde = lijst.onderwerpen.filter((o) => gelijk(o.naam, x.naam));
      if (zelfde.some((o) => aangeboden.has(o.id))) continue;
      const alle = [...new Set(zelfde.flatMap((o) => rijVan(o.id) ?? []))];
      const open = alle.filter((r) => biedt(r).length);
      if (alle.length < 2 || open.length > 1) continue;
      const blijft = open[0] ?? alle.at(-1)!;
      for (const r of alle) if (r !== blijft) neem(blijft, r);
    }
  };
  if (archief)
    bronnen.forEach((b, n) => {
      voegLijst(b, n, uitArchief(b.lijst));
      voegGelijke(b);
    });
  const namen = bronnen.map((b) => b.soorten[0] ?? '');
  for (const r of rijen)
    if (new Set(namen).size > 1)
      r.label = soortenTekst([...new Set([...r.in.keys()].sort().map((n) => namen[n]!))]);
  const heel = rijen.filter((r) => r.soort !== 'onderwerp');
  return {
    vak,
    bronnen,
    plekken: [...heel.filter((r) => !r.eigen), ...heel.filter((r) => r.eigen)].map((r) => ({
      heel: r,
      onderwerpen: rijen.filter((o) => o.plek === r),
    })),
  };
}

const soortVan = (blad: string, domein: string): Keuze['soort'] =>
  blad === domein ? 'domein' : 'subdomein';

/** What can be chosen, per vak in the order of `bronnen`; with `archief` also what no longer can. */
export function keuzeVakken(bronnen: readonly KeuzeBron[], archief = false): KeuzeVak[] {
  const vakken = [...new Set(bronnen.map((b) => b.vak))];
  return vakken.map((vak) =>
    samen(
      vak,
      bronnen.filter((b) => b.vak === vak),
      archief,
    ),
  );
}

/** Every choice of a vak, without what the lists have twice. */
const alleKeuzes = (v: KeuzeVak): Keuze[] => v.plekken.flatMap((p) => [p.heel, ...p.onderwerpen]);

/** What an item of a hoofdstuk stands for: a whole domein is all that is in it. */
function delenVan(b: KeuzeBron, item: string): string[] {
  const domein = [
    ...b.catalogus.programmas.flatMap((p): MetDelen[] => p.domeinen),
    ...eigenDomeinen(b.lijst),
  ].find((d) => d.id === item);
  return domein?.subdomeinen.length ? domein.subdomeinen.map((s) => s.id) : [item];
}

/** What the leerlijn has for the jaarlagen, in the order of time; `periode` null: the whole year. */
export function uitLeerlijn(v: KeuzeVak, periode: number | null): Keuze[] {
  const uit = new Set<Keuze>();
  for (const b of v.bronnen)
    for (const hs of inTijd(b.plan)) {
      if (
        !b.jaarlagen.includes(hs.jaarlaag) ||
        (periode !== null && !hs.periodes.includes(periode))
      )
        continue;
      for (const id of hs.items.flatMap((item) => delenVan(b, item)))
        for (const p of v.plekken)
          if (p.heel.ids.includes(id)) for (const k of [p.heel, ...p.onderwerpen]) uit.add(k);
          else for (const o of p.onderwerpen) if (o.ids.includes(id)) uit.add(o);
    }
  return [...uit];
}

/**
 * The periodes in which the leerlijn has one of `ids`, for schoolsoorten and jaarlagen that pass. A
 * whole subdomein also counts where only a part of it stands.
 */
export function periodesVan(
  vakken: readonly KeuzeVak[],
  ids: readonly string[],
  past: { soort: (s: string) => boolean; jaarlaag: (j: string) => boolean },
): Set<number> {
  const uit = new Set<number>();
  for (const v of vakken) {
    // With what holds it, and for a whole subdomein what it holds, of both lists.
    const raak = new Set(
      v.plekken.flatMap(({ heel, onderwerpen }) => {
        if (heel.ids.some((id) => ids.includes(id)))
          return [heel, ...onderwerpen].flatMap((k) => k.ids);
        const eigen = onderwerpen.filter((o) => o.ids.some((id) => ids.includes(id)));
        return eigen.length ? [heel, ...eigen].flatMap((k) => k.ids) : [];
      }),
    );
    if (!raak.size) continue;
    for (const b of v.bronnen.filter((x) => x.soorten.some(past.soort)))
      for (const hs of b.plan.hoofdstukken)
        if (b.jaarlagen.includes(hs.jaarlaag) && past.jaarlaag(hs.jaarlaag))
          if (hs.items.some((item) => delenVan(b, item).some((id) => raak.has(id))))
            for (const p of hs.periodes) uit.add(p);
  }
  return uit;
}

interface MetDelen {
  id: string;
  subdomeinen: { id: string }[];
}
const eigenDomeinen = (l: EindtermenLijst): MetDelen[] =>
  live(l.domeinen).map((d) => ({ id: d.id, subdomeinen: live(d.subdomeinen) }));

// ── What a question has ───────────────────────────────────────────────────────────────────────

export interface Bekend extends Omit<Koppeling, 'ids' | 'onbekend'> {
  id: string;
  sleutel: string;
  /** Of an onderwerp: the id of its place. */
  onder?: string;
}

/** Everything in a list that has a name, also what is in the archive or of another programme. */
export function* bekendIn({ catalogus, lijst, nummers }: NaamBron): Generator<Bekend> {
  const codes = new Map<string, { code: string; eigen: boolean }>();
  for (const p of catalogus.programmas)
    for (const d of p.domeinen)
      for (const x of [d, ...d.subdomeinen]) {
        codes.set(x.id, { code: x.code, eigen: false });
        yield {
          id: x.id,
          sleutel: x.id,
          code: x.code,
          naam: x.naam,
          eigen: false,
          soort: x === d ? 'domein' : 'subdomein',
          archief: false,
        };
      }
  for (const d of lijst.domeinen)
    for (const x of [d, ...(d.subdomeinen ?? [])]) {
      const code = nummers[x.id] ?? '';
      codes.set(x.id, { code, eigen: true });
      yield {
        id: x.id,
        sleutel: sleutel(x),
        code,
        naam: x.naam,
        eigen: true,
        soort: x === d ? 'domein' : 'subdomein',
        archief: !!x.archief || !!d.archief,
      };
    }
  for (const o of lijst.onderwerpen)
    yield {
      id: o.id,
      onder: o.onder,
      sleutel: sleutel(o),
      code: codes.get(o.onder)?.code ?? '',
      naam: o.naam,
      eigen: codes.get(o.onder)?.eigen ?? false,
      soort: 'onderwerp',
      archief: !!o.archief,
    };
}
type NaamBron = Pick<KeuzeBron, 'catalogus' | 'lijst' | 'nummers'>;

const ONBEKEND = 'Onbekend onderwerp';

/** The choices of an exam and the names of ids. */
export class Onderwerpen {
  private readonly bekend = new Map<string, Bekend>();
  private readonly keuze = new Map<string, Keuze>();

  readonly elders: readonly KeuzeBron[];

  constructor(
    readonly vakken: readonly KeuzeVak[],
    /** Lists that offer nothing here: of another vak or schoolsoort. */
    ...elders: readonly KeuzeBron[]
  ) {
    this.elders = elders;
    const bronnen = vakken.flatMap((v) => v.bronnen);
    for (const b of [...bronnen, ...elders])
      for (const x of bekendIn(b)) if (!this.bekend.has(x.id)) this.bekend.set(x.id, x);
    for (const k of vakken.flatMap(alleKeuzes))
      for (const id of k.ids) {
        this.keuze.set(id, k);
        const s = this.bekend.get(id)?.sleutel;
        if (s !== undefined && !this.keuze.has(s)) this.keuze.set(s, k);
      }
    if (elders.length) this.houdParen(false);
  }

  /** A pair stays one when only one of its lists is still offered, or neither. */
  private houdParen(archief: boolean): void {
    const bronnen = [...this.vakken.flatMap((v) => v.bronnen), ...this.elders];
    for (const paar of keuzeVakken(bronnen, archief).flatMap(alleKeuzes)) {
      if (paar.ids.length < 2) continue;
      const k = paar.ids.map((id) => this.keuze.get(id)).find((x) => x) ?? paar;
      for (const id of paar.ids) if (!this.keuze.has(id)) this.keuze.set(id, k);
    }
  }

  /**
   * For the results: an onderwerp that two lists have by name also stays one when one or both have it
   * in the archive (M5 decision 155). The picker does not offer the archive, so it keeps this one.
   */
  metArchief(): Onderwerpen {
    return (this.archief ??= this.maakArchief());
  }
  private archief: Onderwerpen | undefined;

  private maakArchief(): Onderwerpen {
    const bronnen = this.vakken.flatMap((v) => v.bronnen);
    const uit = new Onderwerpen(keuzeVakken(bronnen, true), ...this.elders);
    if (this.elders.length) uit.houdParen(true);
    return uit;
  }

  kent(id: string): boolean {
    return this.bekend.has(id);
  }

  /** No list has it. */
  isOnbekend(id: string): boolean {
    return !this.kent(id) && !this.keuzeVan(id);
  }

  /** The choice that an id belongs to, and what the lists say about the id itself. */
  vind(id: string): { keuze: Keuze | undefined; item: Bekend | undefined } {
    return { keuze: this.keuzeVan(id), item: this.bekend.get(id) };
  }

  /** The choice that an id belongs to: its own, or that of the onderwerp it is a copy of. */
  private keuzeVan(id: string): Keuze | undefined {
    return this.keuze.get(id) ?? this.keuze.get(this.bekend.get(id)?.sleutel ?? id);
  }

  /** What a question has, a pair of both lists once. */
  koppelingen(ids: readonly string[]): Koppeling[] {
    const uit = new Map<unknown, Koppeling>();
    for (const id of ids) {
      const x = this.bekend.get(id);
      const k = this.keuzeVan(id);
      const zelfde = k ?? x?.sleutel ?? id;
      const al = uit.get(zelfde);
      if (al) al.ids.push(id);
      else
        uit.set(zelfde, {
          sleutel: k?.ids[0] ?? x?.sleutel ?? id,
          ids: [id],
          code: k?.code ?? x?.code ?? '',
          naam: k?.naam ?? x?.naam ?? ONBEKEND,
          eigen: k?.eigen ?? x?.eigen ?? false,
          soort: k?.soort ?? x?.soort ?? 'onderwerp',
          archief: !k && !!x?.archief,
          onbekend: !k && !x,
        });
    }
    return [...uit.values()];
  }

  heeft(ids: readonly string[], k: Keuze): boolean {
    return ids.some((id) => this.keuzeVan(id) === k);
  }

  /** `ids` with the choice, in both lists; as it is when it has the choice already. */
  erbij(ids: readonly string[], k: Keuze): string[] {
    return this.heeft(ids, k) ? [...ids] : [...ids, ...k.ids];
  }

  eraf(ids: readonly string[], k: Keuze): string[] {
    return ids.filter((id) => this.keuzeVan(id) !== k);
  }
}

/** The lists of several exams together: a name that two of them have is one onderwerp. */
export function verenigd(standen: readonly Onderwerpen[]): Onderwerpen {
  const uniek = (bronnen: readonly KeuzeBron[]) => {
    const uit = new Map<string, KeuzeBron>();
    for (const b of bronnen) {
      const key = `${b.lijst.id} ${b.programma ?? ''}`;
      const al = uit.get(key);
      const soorten = [...new Set([...(al?.soorten ?? []), ...b.soorten])];
      uit.set(key, { ...(al ?? b), soorten });
    }
    return uit;
  };
  const hier = uniek(standen.flatMap((o) => o.vakken.flatMap((v) => v.bronnen)));
  const elders = uniek(standen.flatMap((o) => o.elders));
  for (const key of hier.keys()) elders.delete(key);
  return new Onderwerpen(keuzeVakken([...hier.values()]), ...elders.values());
}

/** The question or opdracht with these onderwerpen; without the field when there are none (decision 117). */
export function metOnderwerpen<Q extends { onderwerpen?: string[] }>(
  q: Q,
  ids: readonly string[],
): Q {
  const uit: Q = { ...q, onderwerpen: [...ids] };
  if (!ids.length) delete uit.onderwerpen;
  return uit;
}

// ── Search ────────────────────────────────────────────────────────────────────────────────────

const plat = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether every word of `zoek` is in the text, without looking at accents. */
export function zoekt(zoek: string, ...teksten: string[]): boolean {
  const t = plat(teksten.join(' '));
  return plat(zoek)
    .split(/\s+/)
    .every((w) => t.includes(w));
}
