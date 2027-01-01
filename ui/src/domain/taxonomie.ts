// SPDX-License-Identifier: AGPL-3.0-or-later

// The taxonomieën of a toets (M6 decision 53) as the windows show them: the letters and names of the
// levels from low to high, and what the tooltip says (decision 58; docs/notes/M6-tooltips.md).
// Which question counts in which level is for the grade rules.

import type { TaxonomieMetNiveaus } from './grades';
import { RTTI_CATS, RTTI_NAMES } from './rtti-names';
import type { Exam, OpgeslagenTaxonomie, Question, Rtti } from './types';

export type TaxonomieKeuze = TaxonomieMetNiveaus | 'geen';

interface NiveauTekst {
  letter: string;
  naam: string;
  uitleg: string;
}

interface TaxonomieTekst {
  naam: string;
  inleiding: string;
  niveaus: readonly NiveauTekst[];
  voet?: string;
}

const hoofdletter = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const rttiUitleg: Record<string, string> = {
  R: 'geleerde stof weergeven',
  T1: 'een geoefende aanpak in een bekende situatie',
  T2: 'het geleerde gebruiken in een nieuwe situatie',
  I: 'zelf een aanpak bedenken',
};
const niveau = (letter: string, naam: string, uitleg: string): NiveauTekst => ({
  letter,
  naam,
  uitleg,
});

export const TAXONOMIEEN: Readonly<Record<TaxonomieKeuze, TaxonomieTekst>> = {
  rtti: {
    naam: 'RTTI',
    inleiding: 'Vier niveaus, naar hoe ver een vraag van de geoefende stof af staat.',
    niveaus: RTTI_CATS.map((c) => niveau(c, hoofdletter(RTTI_NAMES[c]), rttiUitleg[c]!)),
  },
  obit: {
    naam: 'OBIT',
    inleiding: 'Vier niveaus, van oppervlakkig naar diep leren.',
    niveaus: [
      niveau('O', 'Onthouden', 'weergeven, zonder het te hoeven begrijpen'),
      niveau('B', 'Begrijpen', 'in eigen woorden uitleggen, of een geoefende berekening'),
      niveau('I', 'Integreren', 'kennis verbinden in meerdere denkstappen'),
      niveau('T', 'Toepassen', 'gebruiken in een nieuwe, onvoorspelbare situatie'),
    ],
    voet: 'O en B zijn oppervlakkig leren, I en T diep leren.',
  },
  bloom: {
    naam: 'Bloom',
    inleiding: 'Zes niveaus van denken (herziene versie).',
    niveaus: [
      niveau('O', 'Onthouden', 'feiten en begrippen weergeven'),
      niveau('B', 'Begrijpen', 'uitleggen, samenvatten, vergelijken'),
      niveau('T', 'Toepassen', 'een methode uitvoeren'),
      niveau('A', 'Analyseren', 'ontleden en verbanden vinden'),
      niveau('E', 'Evalueren', 'beoordelen met criteria'),
      niveau('C', 'Creëren', 'iets nieuws ontwerpen'),
    ],
    voet: 'Evalueren en Creëren passen vaker bij een PO dan bij een toets.',
  },
  geen: {
    naam: 'Geen',
    inleiding:
      'De vragen krijgen geen niveau. De analyse per vraag blijft, de analyse per niveau vervalt.',
    niveaus: [],
  },
};

export const TAXONOMIE_KEUZES = Object.keys(TAXONOMIEEN) as TaxonomieKeuze[];

const isKeuze = (t: unknown): t is TaxonomieKeuze =>
  typeof t === 'string' && Object.hasOwn(TAXONOMIEEN, t);

/** The taxonomie of a toets; null: one that this app does not know. */
export function taxonomieVan(exam: Pick<Exam, 'taxonomie'>): TaxonomieKeuze | null {
  const t: unknown = exam.taxonomie ?? 'rtti';
  return isKeuze(t) ? t : null;
}

/** As the file has it: RTTI is never written (decision 85). */
export const opgeslagen = (t: TaxonomieKeuze): OpgeslagenTaxonomie | undefined =>
  t === 'rtti' ? undefined : t;

/** A taxonomie with levels: not Geen and not an unknown one. */
export const metNiveaus = (t: TaxonomieKeuze | null): t is TaxonomieMetNiveaus =>
  t !== null && t !== 'geen';

/** The levels that a question can get; none for Geen and for an unknown taxonomie. */
export const niveausVan = (t: TaxonomieKeuze | null): readonly NiveauTekst[] =>
  t ? TAXONOMIEEN[t].niveaus : [];

/** The level of a question; empty without one. */
export const niveauVan = (q: Pick<Question, 'rtti' | 'niveau'>, t: TaxonomieKeuze | null): string =>
  (t === 'rtti' ? q.rtti : q.niveau) || '';

/** The question with this level; without one it has no field for it. */
export function metNiveau<Q extends Question>(q: Q, t: TaxonomieKeuze, letter: string): Q {
  const out: Q = { ...q, rtti: t === 'rtti' ? (letter as Rtti | '') : '' };
  if (t !== 'rtti' && letter) out.niveau = letter;
  else delete out.niveau;
  return out;
}

/** The level of a new question: the second, as T1 with RTTI (M5 decision 67). */
export const eersteNiveau = (t: TaxonomieKeuze): string => niveausVan(t)[1]?.letter ?? '';

/** The taxonomie of a new toets (decision 54): what the vakken have "voorop", RTTI when they differ. */
export function taxonomieVoorop(
  keuzes: Partial<Record<string, unknown>> | undefined,
  vakken: readonly string[],
): TaxonomieKeuze {
  const voorop = new Set(vakken.map((v) => keuzes?.[v] ?? 'rtti'));
  const [een] = voorop;
  return voorop.size === 1 && isKeuze(een) ? een : 'rtti';
}
