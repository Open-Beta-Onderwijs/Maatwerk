// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mixMag, tweeCijfers } from '../../src/domain/mix';

/** The Rust source with its test tables: the rule itself is there. */
const rust = readFileSync(
  new URL('../../../crates/maatwerk-core/src/beoordeling/mix.rs', import.meta.url),
  'utf8',
);
const soorten = (tekst: string) => tekst.split(' ').filter(Boolean);

describe('the mixes of decision 52, as the core has them', () => {
  const tabel = [...rust.matchAll(/^ {12}\("([^"]*)", (\d)\),$/gm)];

  it('agrees with every case of the Rust test', () => {
    expect(tabel.length).toBeGreaterThanOrEqual(16);
    for (const [, mix, last] of tabel)
      for (let jaarlaag = 1; jaarlaag <= 6; jaarlaag++)
        expect(mixMag(soorten(mix!), String(jaarlaag)), `${mix} in klas ${jaarlaag}`).toBe(
          jaarlaag <= Number(last),
        );
  });

  it('gives two marks only for two levels of an allowed mix', () => {
    const geen = [...rust.matchAll(/^ {12}\("([^"]*)", "(\d?)"\),$/gm)];
    expect(geen.length).toBeGreaterThanOrEqual(7);
    for (const [, mix, jaarlaag] of geen)
      expect(tweeCijfers(soorten(mix!), jaarlaag), `${mix} in klas ${jaarlaag}`).toBeNull();
    expect(tweeCijfers(['Vwo', 'Havo'], '3')).toEqual(['havo', 'vwo']);
    expect(tweeCijfers(['Havo', 'Vwo', 'Gymnasium'], 1)).toEqual(['havo', 'vwo']);
    expect(tweeCijfers(['Vmbo-tl', 'Havo'], '2')).toEqual(['vmbo', 'havo']);
  });

  it('leaves an own schoolsoort out: it has no level', () => {
    expect(mixMag(['Havo', 'Kopklas'], '5')).toBe(true);
  });
});
