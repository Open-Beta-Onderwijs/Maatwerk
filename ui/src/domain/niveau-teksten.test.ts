// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { TaxonomieMetNiveaus } from './grades';
import {
  adviesNiveaus,
  heleTeksten,
  legeTeksten,
  SCOREGROEPEN,
  STANDAARD,
  tekstenPad,
  zonderBestand,
  type AdviesData,
} from './niveau-teksten';
import { niveausVan } from './taxonomie';

const ALLE: TaxonomieMetNiveaus[] = ['rtti', 'obit', 'bloom'];

describe('the default texts (M6 decisions 55 and 64)', () => {
  it.each(ALLE)('%s has an uitleg per level and a leeradvies for all but the highest', (t) => {
    const letters = niveausVan(t).map((n) => n.letter);
    expect(Object.keys(STANDAARD[t])).toEqual(letters);
    for (const l of letters) {
      expect(STANDAARD[t][l]!.uitleg).toMatch(/\.$/);
      for (const g of SCOREGROEPEN)
        expect(Boolean(STANDAARD[t][l]![g])).toBe(adviesNiveaus(t).includes(l));
    }
  });

  it('a jaarlaag without a file has them for OBIT and Bloom; RTTI stays empty, as before 1.6', () => {
    expect(zonderBestand('rtti')).toEqual(legeTeksten('rtti'));
    expect(zonderBestand('obit').uitleg.I).toBe(STANDAARD.obit.I!.uitleg);
    expect(zonderBestand('bloom').leeradvies.E!.hoog).toMatch(/Petje af!$/);
    expect(Object.keys(zonderBestand('bloom').leeradvies)).toEqual(['O', 'B', 'T', 'A', 'E']);
    expect(Object.keys(zonderBestand('obit').grenswaarden)).toEqual(['O', 'B', 'I']);
  });

  it('a file per taxonomie', () => {
    expect(tekstenPad('bloom', '1025', 4)).toBe('templates/bloom/1025_4.json');
  });
});

describe('heleTeksten (review 45 m3)', () => {
  it('fills a file without grenswaarden or leeradvies; a missing text stays empty', () => {
    const old = { uitleg: { R: 'Leren' } } as unknown as AdviesData;
    const n = heleTeksten('rtti', old);
    expect(n.uitleg).toEqual({ R: 'Leren', T1: '', T2: '', I: '' });
    expect(n.leeradvies.T2).toEqual({ laag: '', midden: '', hoog: '' });
    expect(n.grenswaarden).toEqual(legeTeksten('rtti').grenswaarden);
    // Emptied on purpose: not the default text.
    expect(heleTeksten('obit', { uitleg: { O: '' } } as unknown as AdviesData).uitleg.O).toBe('');
  });

  it('keeps stored values and makes the grenswaarden whole numbers from 0 to 100', () => {
    const stored = legeTeksten('rtti');
    stored.leeradvies.R = { laag: 'a', midden: 'b', hoog: 'c' };
    const g = stored.grenswaarden as unknown as Record<string, Record<string, unknown>>;
    g.R = { laag_midden: '35"><img src=x>', midden_hoog: 150 };
    g.T1 = { laag_midden: 33.4, midden_hoog: -5 };
    const n = heleTeksten('rtti', stored);
    expect(n.leeradvies.R).toEqual({ laag: 'a', midden: 'b', hoog: 'c' });
    expect(n.grenswaarden.R).toEqual({ laag_midden: 40, midden_hoog: 100 });
    expect(n.grenswaarden.T1).toEqual({ laag_midden: 33, midden_hoog: 0 });
  });

  it('keeps what a later version put in the file', () => {
    const later = {
      ...legeTeksten('bloom'),
      nieuw: 1,
      uitleg: { X: 'x' },
    } as unknown as AdviesData;
    expect(heleTeksten('bloom', later)).toMatchObject({ nieuw: 1, uitleg: { X: 'x', O: '' } });
  });
});
