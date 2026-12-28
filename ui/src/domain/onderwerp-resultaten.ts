// SPDX-License-Identifier: AGPL-3.0-or-later

// Which onderwerpen of an exam count for a student, and the lines to show them on (step M5.9; M5
// decisions 46, 52, 75, 144). The points themselves are `topicResults` of the grade rules.

import { qKind } from './grades';
import {
  bekendIn,
  type Bekend,
  type Keuze,
  type KeuzeVak,
  type Onderwerpen,
} from './onderwerp-keuze';
import type { Telling, TopicLink, TopicLinks } from './statistics';
import type { Question } from './types';

/** What the sectie chooses for a question with several onderwerpen (M5 decision 51). */
export const TELLING_NAAM: Record<Telling, string> = {
  verdeeld: 'Verdeelde punten',
  vol: 'Volle punten',
};

/** That choice in `school.json`; an unusable value counts as absent, as in core. */
export const tellingVan = (sectie: { onderwerpTelling?: Telling } | undefined): Telling =>
  sectie?.onderwerpTelling === 'vol' ? 'vol' : 'verdeeld';

/** A line with its own result: an onderwerp, or a whole (sub)domein. */
interface OnderwerpRegel {
  key: string;
  code: string;
  naam: string;
  eigen: boolean;
  /** A whole (sub)domein. */
  heel: boolean;
}

/** A subdomein (or domein) with the lines in it; its key is that of its total. */
interface OnderwerpBlok extends Omit<OnderwerpRegel, 'heel'> {
  regels: OnderwerpRegel[];
}

interface VakRegels {
  vak: string;
  blokken: OnderwerpBlok[];
  /** The key of the total of what no list has, for the line "Onbekend onderwerp". */
  onbekend: string;
}

/** Where a student belongs. */
export interface Leerling {
  schoolsoorten: readonly string[];
  /** Of the class that the student takes the exam in; null when that is unknown. */
  vak: string | null;
}

export interface OnderwerpIndeling {
  vakken: VakRegels[];
  /** The normal questions without an onderwerp. */
  zonder: Question[];
  /** Those with only onderwerpen of another vak or schoolsoort. */
  elders: Question[];
  /**
   * The links that count for a student: the same object for students that share them. `lijnen`: on
   * the lines of that one instead, for the results of several exams together.
   */
  links(l: Leerling, lijnen?: OnderwerpIndeling): TopicLinks;
  /** The line of an onderwerp of this vak. */
  lijn(vak: string, id: string): TopicLink | null;
  /** All lines, each as the student's own list calls it: the rapport is for one student. */
  regels(l: Leerling): EigenRegel[];
}

interface EigenRegel {
  key: string;
  vak: string;
  /** Of a whole (sub)domein its own name. */
  naam: string;
}

interface Plek {
  id: string;
  code: string;
  naam: string;
  eigen: boolean;
}
interface Rij {
  regel: OnderwerpRegel;
  plek: Plek;
  /** What is offered in the order of the list, then the rest, then the whole place. */
  volgorde: number;
  /** Which of the lists have it. */
  lijsten: number[];
  /** What it is called in each list: these ids. */
  ids: readonly string[];
  naam: string;
}
/** A link, and the lists it counts in; null: in each. `id`: null for what no list has. */
interface Deel {
  id: string | null;
  link: TopicLink;
  lijsten: number[] | null;
}

/** By code, C2 before C10; the own domeinen after the programme's, and last what has no code (M5 decision 172). */
const opCode = (a: OnderwerpBlok, b: OnderwerpBlok): number =>
  Number(a.eigen) - Number(b.eigen) ||
  Number(!a.code) - Number(!b.code) ||
  a.code.localeCompare(b.code, 'nl', { numeric: true });

/** The lines of one vak, and what each question has in it. */
class VakIndeling implements VakRegels {
  readonly vak: string;
  readonly blokken: OnderwerpBlok[];
  readonly onbekend: string;
  private readonly delen = new Map<string, Deel[]>();
  private readonly plekken: KeuzeVak['plekken'];
  private readonly bronnen: KeuzeVak['bronnen'];
  /** Per list all that it has. */
  private readonly bekend: Map<string, Bekend>[];
  /** The same, with what each was copied from. */
  private readonly kent: Set<string>[];
  private readonly rijen = new Map<string, Rij>();
  private readonly ids: Set<string>;

  constructor(
    private readonly o: Onderwerpen,
    { vak, plekken, bronnen }: KeuzeVak,
    questions: readonly Question[],
  ) {
    this.vak = vak;
    this.plekken = plekken;
    this.bronnen = bronnen;
    this.onbekend = this.key('totaal', '');
    this.bekend = bronnen.map((b) => new Map([...bekendIn(b)].map((x) => [x.id, x])));
    this.ids = new Set(this.bekend.flatMap((b) => [...b.keys()]));
    this.kent = this.bekend.map((b) => new Set([...b.values()].flatMap((x) => [x.id, x.sleutel])));
    const { rijen } = this;
    for (const q of questions) {
      const delen = new Map<string, Deel>();
      for (const id of q.onderwerpen ?? []) {
        if (this.o.isOnbekend(id)) {
          const item = this.key('onbekend', id);
          delen.set(item, {
            id: null,
            link: { vak, item, totals: [this.onbekend] },
            lijsten: null,
          });
          continue;
        }
        const rij = this.rij(id);
        if (!rij) continue;
        const item = rij.regel.key;
        if (!rijen.has(item)) rijen.set(item, rij);
        delen.set(item, {
          id,
          link: this.linkVan(rij),
          // Each id of a pair can add a list.
          lijsten: [...(delen.get(item)?.lijsten ?? []), ...rij.lijsten],
        });
      }
      this.delen.set(q.id, [...delen.values()]);
    }
    this.blokken = this.opPlek([...rijen.values()]);
  }

  private key(soort: 'regel' | 'totaal' | 'onbekend', id: string): string {
    return `${this.vak}|${soort}|${id}`;
  }

  private linkVan({ regel, plek }: Rij): TopicLink {
    return { vak: this.vak, item: regel.key, totals: [this.key('totaal', plek.id)] };
  }

  lijn(id: string): TopicLink | null {
    const rij = this.rij(id);
    return rij && this.linkVan(rij);
  }

  private rij(id: string): Rij | null {
    const { keuze, item } = this.o.vind(id);
    const p = keuze && this.plekken.find((x) => x.heel === keuze || x.onderwerpen.includes(keuze));
    // By its own id: a copy in the list of another vak is another onderwerp.
    if (!p && !this.ids.has(id)) return null;
    const k = p ? keuze! : item!;
    const zelfde = [id, ...(p ? keuze!.ids : [])].flatMap((x) => [
      x,
      this.o.vind(x).item?.sleutel ?? x,
    ]);
    const heel = k.soort !== 'onderwerp';
    const eigenId = p ? keuze!.ids[0]! : item!.sleutel;
    return {
      regel: {
        key: this.key('regel', eigenId),
        code: k.code,
        naam: heel ? `Heel ${k.soort}` : k.naam,
        eigen: k.eigen,
        heel,
      },
      plek: p ? plekVan(p.heel) : heel ? { ...item!, id: eigenId } : this.plek(item!.onder ?? ''),
      volgorde: heel ? Infinity : p ? p.onderwerpen.indexOf(keuze!) : Number.MAX_SAFE_INTEGER,
      lijsten: this.kent.flatMap((lijst, n) => (zelfde.some((x) => lijst.has(x)) ? [n] : [])),
      ids: p ? keuze!.ids : [id],
      naam: k.naam,
    };
  }

  /** The place of an onderwerp that is not offered: it is in the archive, or its place is not known. */
  private plek(id: string): Plek {
    const { keuze, item } = this.o.vind(id);
    if (keuze && this.plekken.some((p) => p.heel === keuze)) return plekVan(keuze);
    return item
      ? { ...item, id: item.sleutel }
      : { id: '?', code: '', naam: 'Zonder plek', eigen: true };
  }

  private opPlek(rijen: readonly Rij[]): OnderwerpBlok[] {
    const uit = new Map<string, OnderwerpBlok>();
    const nr = (r: Rij) => {
      const i = this.plekken.findIndex((p) => p.heel.ids[0] === r.plek.id);
      return i < 0 ? Infinity : i;
    };
    const na = (a: number, b: number) => (a === b ? 0 : a - b);
    for (const { regel, plek } of [...rijen].sort(
      (a, b) => na(nr(a), nr(b)) || na(a.volgorde, b.volgorde),
    )) {
      const key = this.key('totaal', plek.id);
      const { code, naam, eigen } = plek;
      const blok = uit.get(key) ?? { key, code, naam, eigen, regels: [] };
      uit.set(key, blok);
      blok.regels.push(regel);
    }
    return [...uit.values()].sort(opCode);
  }

  /**
   * The lines, named by the first of `lijsten` that has them: havo before vwo (M5 decision 164).
   * Within a list what is offered goes before the archive.
   */
  regels(lijsten: readonly number[]): EigenRegel[] {
    return this.blokken.flatMap((b) =>
      b.regels.map(({ key }): EigenRegel => {
        const { ids, naam } = this.rijen.get(key)!;
        const eigen = lijsten
          .map((n) => ids.flatMap((id) => this.bekend[n]!.get(id) ?? []))
          .find((x) => x.length);
        const eerst = eigen?.find((x) => !x.archief) ?? eigen?.[0];
        return { key, vak: this.vak, naam: eerst?.naam ?? naam };
      }),
    );
  }

  heeft(q: Question): boolean {
    return !!this.delen.get(q.id)?.length;
  }

  /** The lists of the student's own schoolsoorten; all of them when there is none. */
  lijstenVan(soorten: readonly string[]): number[] {
    const alle = this.bronnen.map((_, n) => n);
    const eigen = alle.filter((n) => {
      const b = this.bronnen[n]!;
      return soorten.some((s) => b.soorten.includes(s) || b.lijst.schoolsoorten.includes(s));
    });
    return eigen.length ? eigen : alle;
  }

  links(q: Question, lijsten: readonly number[], lijnen?: OnderwerpIndeling): TopicLink[] {
    return (this.delen.get(q.id) ?? [])
      .filter((d) => !d.lijsten || d.lijsten.some((n) => lijsten.includes(n)))
      .map((d) => (d.id !== null && lijnen?.lijn(this.vak, d.id)) || d.link);
  }
}

const plekVan = (k: Keuze): Plek => ({ ...k, id: k.ids[0]! });

/** The lines of an exam, and per student what counts. */
export function onderwerpIndeling(
  questions: readonly Question[],
  o: Onderwerpen,
): OnderwerpIndeling {
  const met = o.metArchief();
  const vakken = met.vakken.map((v) => new VakIndeling(met, v, questions));
  const gemaakt = new Map<string, TopicLinks>();
  const normaal = questions.filter((q) => qKind(q) === 'normal');
  const voorLeerling = ({ schoolsoorten, vak }: Leerling) => {
    const eigen = vakken.filter((v) => v.vak === vak);
    return (eigen.length ? eigen : vakken).map((v) => ({
      v,
      lijsten: v.lijstenVan(schoolsoorten),
    }));
  };
  return {
    vakken,
    zonder: normaal.filter((q) => !q.onderwerpen?.length),
    elders: normaal.filter((q) => q.onderwerpen?.length && !vakken.some((v) => v.heeft(q))),
    lijn: (vak, id) => vakken.find((v) => v.vak === vak)?.lijn(id) ?? null,
    regels: (l) => voorLeerling(l).flatMap(({ v, lijsten }) => v.regels(lijsten)),
    links(l, lijnen) {
      const voor = voorLeerling(l);
      const key = JSON.stringify(voor.map(({ v, lijsten }) => [v.vak, lijsten]));
      const al = lijnen ? undefined : gemaakt.get(key);
      if (al) return al;
      const uit: TopicLinks = {};
      for (const q of questions) {
        const links = voor.flatMap(({ v, lijsten }) => v.links(q, lijsten, lijnen));
        if (links.length) uit[q.id] = links;
      }
      if (!lijnen) gemaakt.set(key, uit);
      return uit;
    },
  };
}
