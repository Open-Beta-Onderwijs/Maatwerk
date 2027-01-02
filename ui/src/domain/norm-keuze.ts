// SPDX-License-Identifier: AGPL-3.0-or-later

// The cijferbepaling of a toets as the form holds it (M6 decisions 47 to 50 and 68): the methode,
// one mark or two, and the values of every methode, so that looking at another one loses nothing.
// What a norm comes to is for the grade rules (`normInfo`); here only the texts around it.

import { countText, formatFixed, formatNTerm, formatNumber, parseDecimal } from './format';
import { normInfo } from './grades';
import type { EenNorm, Exam, Niveau } from './types';

export type Methode = EenNorm['methode'];

export const METHODEN: Readonly<Record<Methode, string>> = {
  nterm: 'N-term',
  cesuur: 'Cesuur',
  goed: 'Goed per punt',
  fout: 'Fout per punt',
};
export const METHODE_KEUZES = Object.keys(METHODEN) as Methode[];

export const NIVEAU_NAAM: Readonly<Record<Niveau, string>> = {
  vmbo: 'Vmbo',
  havo: 'Havo',
  vwo: 'Vwo',
};

/** The levels that a toets can have apart. */
const PAREN: readonly [Niveau, Niveau][] = [
  ['vmbo', 'havo'],
  ['havo', 'vwo'],
];

/** "Havo en vwo apart". */
export const apartNaam = ([laag, hoog]: readonly [Niveau, Niveau]): string =>
  `${NIVEAU_NAAM[laag]} en ${hoog} apart`;

/** A value that a norm can have. */
type Waarde = 'n_term' | 'percentage' | 'cijfer' | 'goed' | 'fout';
export type Waarden = Record<Waarde, number>;

interface VeldTekst {
  waarde: Waarde;
  /** Shown before the field: a bare number does not say what it is (user, 2026-12-31). */
  voor?: string;
  /** For the name of the field; else the methode. */
  naam?: string;
  step: number;
  /** Limits of the fields: M6 decision 71, `Norm::within_limits` in maatwerk-grades. */
  min: number;
  max: number;
  fine?: number;
  suffix?: string;
}

export const VELDEN: Readonly<Record<Methode, readonly VeldTekst[]>> = {
  nterm: [{ waarde: 'n_term', voor: METHODEN.nterm, step: 0.1, min: 0, max: 3 }],
  cesuur: [
    {
      waarde: 'percentage',
      naam: 'Percentage',
      step: 5,
      fine: 1,
      suffix: '%',
      min: 5,
      max: 95,
    },
    { waarde: 'cijfer', naam: 'Cijfer', voor: 'geeft', step: 0.1, min: 1, max: 10 },
  ],
  goed: [{ waarde: 'goed', voor: METHODEN.goed, step: 0.1, min: 0.1, max: 99 }],
  fout: [{ waarde: 'fout', voor: METHODEN.fout, step: 0.1, min: 0.1, max: 99 }],
};

export interface NormKeuze {
  /** null: the norm in the file is damaged (decision 75); it stays until one is chosen. */
  methode: Methode | null;
  /** The two levels, when there are two marks. */
  apart: [Niveau, Niveau] | null;
  /** Of one mark. */
  een: Waarden;
  /** Of two marks, per level. */
  per: Partial<Record<Niveau, Waarden>>;
}

/** Where Goed and Fout per punt start: a tenth of the points, so full marks are a 10 and 0 a 0. */
export const tiende = (punten: number | null): number =>
  Math.max(0.1, Math.round(punten || 20) / 10);

function beginWaarden(nTerm: number, punten: number | null): Waarden {
  const per = tiende(punten);
  return { n_term: nTerm, percentage: 60, cijfer: 5.5, goed: per, fout: per };
}

/** The values of one mark in the file, as `Norm::read` of the rules takes them; null: damaged. */
function lees(methode: Methode, uit: unknown): Partial<Waarden> | null {
  const o = (uit ?? {}) as Record<string, unknown>;
  const out: Partial<Waarden> = {};
  for (const { waarde } of VELDEN[methode]) {
    const v = parseDecimal(o[waarde === 'goed' || waarde === 'fout' ? 'punten' : waarde] ?? '');
    if (!Number.isFinite(v)) return null;
    if (methode !== 'nterm' && waarde !== 'cijfer' && v <= 0) return null;
    if (waarde === 'percentage' && v >= 100) return null;
    out[waarde] = v;
  }
  return out;
}

/** The choice in the file; `punten` for the values that it does not have. */
export function normKeuze(
  exam: Pick<Exam, 'norm' | 'n_term'>,
  punten: number | null = null,
): NormKeuze {
  const begin = beginWaarden(exam.n_term ?? 1, punten);
  const kapot: NormKeuze = { methode: null, apart: null, een: begin, per: {} };
  const norm = exam.norm as Record<string, unknown> | null | undefined;
  if (norm === undefined || norm === null) return { ...kapot, methode: 'nterm' };
  const methode = METHODE_KEUZES.find((m) => m === norm.methode);
  if (!methode) return kapot;
  if (norm.apart === undefined) {
    const een = methode === 'nterm' ? null : lees(methode, norm);
    return een ? { methode, apart: null, een: { ...begin, ...een }, per: {} } : kapot;
  }
  const apart = (norm.apart ?? {}) as Record<string, unknown>;
  const twee = PAREN.find((p) => p.every((n) => Object.hasOwn(apart, n)));
  if (!twee || Object.keys(apart).length !== 2) return kapot;
  const [laag, hoog] = twee;
  const [a, b] = [lees(methode, apart[laag]), lees(methode, apart[hoog])];
  if (!a || !b) return kapot;
  return {
    methode,
    apart: twee,
    een: { ...begin, ...a },
    per: { [laag]: { ...begin, ...a }, [hoog]: { ...begin, ...b } },
  };
}

/** One mark as the rules take it. */
function eenNorm(methode: Methode, w: Waarden): EenNorm {
  switch (methode) {
    case 'nterm':
      return { methode, n_term: w.n_term };
    case 'cesuur':
      return { methode, percentage: w.percentage, cijfer: w.cijfer };
    default:
      return { methode, punten: w[methode] };
  }
}

/** The marks of the choice, with the level of each when there are two; none for a damaged norm. */
export function marks(k: NormKeuze): { niveau: Niveau | null; norm: EenNorm }[] {
  const { methode } = k;
  if (!methode) return [];
  if (!k.apart) return [{ niveau: null, norm: eenNorm(methode, k.een) }];
  return k.apart.map((n) => ({ niveau: n, norm: eenNorm(methode, k.per[n] ?? k.een) }));
}

/** The norm of one of two marks; null when it is damaged, whatever the other one is (M6 decision 75). */
export function normVan(exam: Pick<Exam, 'norm' | 'n_term'>, niveau: Niveau): EenNorm | null {
  const norm = exam.norm as { methode?: unknown; apart?: Record<string, unknown> } | undefined;
  const methode = METHODE_KEUZES.find((m) => m === norm?.methode);
  const waarden = methode && lees(methode, norm?.apart?.[niveau]);
  return waarden ? eenNorm(methode, { ...beginWaarden(1, null), ...waarden }) : null;
}

/** The levels of a toets with two marks, the lower first; null with one, or a damaged norm. */
export const tweeNiveaus = (exam: Pick<Exam, 'norm' | 'n_term'>): readonly Niveau[] | null =>
  normKeuze(exam).apart;

/** `norm` as the file gets it; undefined: the N-term with one mark, which is `n_term` alone. */
export function normVeld(k: NormKeuze, stored: Exam['norm']): Exam['norm'] {
  if (!k.methode) return stored;
  if (!k.apart) {
    const een = eenNorm(k.methode, k.een);
    return een.methode === 'nterm' ? undefined : een;
  }
  const apart = Object.fromEntries(
    marks(k).map(({ niveau, norm }) => {
      const waarden: Partial<EenNorm> = { ...norm };
      delete waarden.methode;
      return [niveau, waarden];
    }),
  );
  return { methode: k.methode, apart } as Exam['norm'];
}

/** Which value of a norm: of which cijferbepaling, and of which of two marks. */
export interface NormPlek {
  methode: Methode;
  niveau: Niveau | null;
  waarde: Waarde;
}

/** What the exam gets with this value; null: it has another cijferbepaling or other marks by now. */
export function metWaarde(
  exam: Pick<Exam, 'norm'>,
  { methode, niveau, waarde }: NormPlek,
  value: number,
): Pick<Exam, 'n_term' | 'norm'> | null {
  const { norm } = exam;
  if (!norm) return methode === 'nterm' && !niveau ? { n_term: value } : null;
  const veld = waarde === 'goed' || waarde === 'fout' ? 'punten' : waarde;
  if (norm.methode !== methode) return null;
  if (!niveau) return norm.apart ? null : { norm: { ...norm, [veld]: value } as Exam['norm'] };
  const apart = norm.apart as Record<string, object> | undefined;
  if (!apart?.[niveau]) return null;
  const nieuw = { ...apart, [niveau]: { ...apart[niveau], [veld]: value } };
  return { norm: { ...norm, apart: nieuw } as Exam['norm'] };
}

/** What a button can say of a norm: "Cesuur: havo 50% · vwo 60%", "Cesuur: 60% geeft 5,5". */
export function normKort(k: NormKeuze): string {
  if (!k.methode) return 'Cijferbepaling beschadigd';
  const lijst = marks(k).map(({ niveau, norm }) => {
    if (norm.methode === 'nterm') return `${niveau ?? ''} ${formatNTerm(norm.n_term)}`;
    if (norm.methode !== 'cesuur') return `${niveau ?? ''} ${formatNTerm(norm.punten)}`;
    const pct = `${formatNumber(norm.percentage)}%`;
    return niveau ? `${niveau} ${pct}` : `${pct} geeft ${formatNTerm(norm.cijfer)}`;
  });
  return `${METHODEN[k.methode]}: ${lijst.map((s) => s.trim()).join(' · ')}`;
}

/** `n_term` beside it: only the N-term with one mark changes it. */
export const nTermVeld = (k: NormKeuze, stored: number | undefined): number =>
  k.methode === 'nterm' && !k.apart ? k.een.n_term : (stored ?? 1);

const cijfer = (g: number) => formatFixed(g, 1);

/** What a norm comes to on a toets of `punten` (decisions 49, 56 and 74); null: not known yet. */
export function normUitleg(norm: EenNorm, punten: number | null): string {
  const info = punten ? normInfo(norm, punten) : null;
  if (!punten || !info) {
    if (norm.methode === 'nterm') return '';
    return norm.methode === 'cesuur'
      ? 'De punten volgen uit de vragen (stap 2).'
      : 'Het hoogste en laagste cijfer volgen uit de vragen (stap 2).';
  }
  const van = `van ${formatNumber(punten)} punten`;
  const { voldoendeVanaf: vanaf, cesuurPunten } = info;
  const delen =
    cesuurPunten === null
      ? [vanaf === null ? NOOIT : `Voldoende vanaf ${formatNumber(vanaf)} ${van}`]
      : [
          `${formatNumber(Number(cesuurPunten.toFixed(3)))} ${van}`,
          vanaf === null ? klein(NOOIT) : `voldoende vanaf ${countText(vanaf, 'punt', 'punten')}`,
        ];
  if (info.hoogste < 10) delen.push(`hoogste cijfer ${cijfer(info.hoogste)}`);
  if (info.laagste > 1) delen.push(`laagste cijfer ${cijfer(info.laagste)}`);
  return delen.join(' · ');
}

const NOOIT = 'Geen voldoende mogelijk';
const klein = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** "Cesuur 60% geeft 5,5", "Goed per punt 2,0". */
export function normNaam(norm: EenNorm): string {
  switch (norm.methode) {
    case 'nterm':
      return `N-term ${formatNTerm(norm.n_term)}`;
    case 'cesuur':
      return `Cesuur ${formatNumber(norm.percentage)}% geeft ${formatNTerm(norm.cijfer)}`;
    default:
      return `${METHODEN[norm.methode]} ${formatNTerm(norm.punten)}`;
  }
}

/** The footer of the question table (board 157), a line per mark: "N-term 1,0 · voldoende vanaf 21 van 41 punten". */
export function normRegel(k: NormKeuze, punten: number): string {
  const lijst = marks(k).map(({ niveau, norm }) => {
    const info = normInfo(norm, punten);
    const uit = !info
      ? ''
      : info.voldoendeVanaf === null
        ? ` · ${klein(NOOIT)}`
        : ` · voldoende vanaf ${formatNumber(info.voldoendeVanaf)} van ${formatNumber(punten)} punten`;
    return `${niveau ? `${NIVEAU_NAAM[niveau]}: ` : ''}${normNaam(norm)}${uit}`;
  });
  return lijst.join('\n');
}
