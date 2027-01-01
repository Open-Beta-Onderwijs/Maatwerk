// SPDX-License-Identifier: AGPL-3.0-or-later

// How the overviews show the levels of a taxonomie (design spec 2.6, M6 decisions 53 and 62): the
// letter, the name and the colour. OBIT has the four colours of RTTI; Bloom has two more in between.

import { niveausVan, type TaxonomieKeuze } from './taxonomie';

/** The end of the colour classes: `ov-rtti--r`, `xo-rtti--bloom2`, `sc-pct-key--i`. */
type NiveauKleur = 'r' | 'bloom2' | 't1' | 'bloom4' | 't2' | 'i';

/** By the number of levels, from low to high. */
const KLEUREN: Readonly<Record<number, readonly NiveauKleur[]>> = {
  4: ['r', 't1', 't2', 'i'],
  6: ['r', 'bloom2', 't1', 'bloom4', 't2', 'i'],
};

/**
 * The fills as hex, for SVG attributes and bars (the same values as the `--rtti-*` and `--bloom-*`
 * tokens, both themes). Text in the colour of a level uses the `-text` tokens.
 */
export const NIVEAU_HEX: Readonly<Record<NiveauKleur, string>> = {
  r: '#3A9A4A',
  bloom2: '#1F9E93',
  t1: '#2A9FC4',
  bloom4: '#7A62C9',
  t2: '#E0922F',
  i: '#D24A45',
};

export interface NiveauStijl {
  letter: string;
  /** Lower case, as in a legend: "R reproductie", "O onthouden". */
  naam: string;
  kleur: NiveauKleur;
}

/** The levels from low to high; none for Geen and for an unknown taxonomie. */
export const niveauStijlen = (t: TaxonomieKeuze | null): readonly NiveauStijl[] =>
  niveausVan(t).map(({ letter, naam }, i, { length }) => ({
    letter,
    naam: naam.toLowerCase(),
    kleur: KLEUREN[length]![i]!,
  }));
