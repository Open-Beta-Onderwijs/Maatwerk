// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  KLAS_OPTIONS,
  WI_JAARLAAG_OPTIONS,
  jaarlaagLabel,
  jaarlaagOptions,
  listLabel,
  matchesJaarlaag,
  matchesWiskunde,
  observatieLabel,
  schoolsoortLabel,
} from './filter-labels';

const set = (...keys: string[]) => new Set(keys);

describe('filter labels', () => {
  it('lists with "&" before the last item', () => {
    expect(listLabel(['1'])).toBe('1');
    expect(listLabel(['1', '2'])).toBe('1 & 2');
    expect(listLabel(['A', 'B', 'C'], 'Wis ')).toBe('Wis A, B & C');
  });

  it('names the schoolsoort selection', () => {
    const all = ['havo', 'vwo', 'mavo'];
    expect(schoolsoortLabel(set('havo', 'vwo', 'mavo'), all)).toBe('Alle schoolsoorten');
    expect(schoolsoortLabel(set(), all)).toBe('Geen schoolsoorten');
    expect(schoolsoortLabel(set('vwo'), all)).toBe('vwo');
    expect(schoolsoortLabel(set('vwo', 'havo'), all)).toBe('havo & vwo');
    expect(schoolsoortLabel(set('havo', 'vwo', 'mavo'), [...all, 'vmbo'])).toBe('havo, vwo +1');
  });

  it('names the klas selection', () => {
    expect(jaarlaagLabel(set('1', '2', '3', '4', '5', '6'), KLAS_OPTIONS)).toBe('Alle jaarlagen');
    expect(jaarlaagLabel(set(), KLAS_OPTIONS)).toBe('Geen klassen');
    expect(jaarlaagLabel(set('5', '3'), KLAS_OPTIONS)).toBe('Klas 3 & 5');
  });

  it('names the wiskunde selection', () => {
    const all = set('OB', 'WisA', 'WisB', 'WisC', 'WisD');
    expect(jaarlaagLabel(all, WI_JAARLAAG_OPTIONS)).toBe('Onder- & bovenbouw');
    expect(jaarlaagLabel(set(), WI_JAARLAAG_OPTIONS)).toBe('Geen');
    expect(jaarlaagLabel(set('WisA', 'WisB', 'WisC', 'WisD'), WI_JAARLAAG_OPTIONS)).toBe(
      'Bovenbouw',
    );
    expect(jaarlaagLabel(set('OB'), WI_JAARLAAG_OPTIONS)).toBe('Onderbouw');
    expect(jaarlaagLabel(set('OB', 'WisB'), WI_JAARLAAG_OPTIONS)).toBe('OB & Wis B');
    expect(jaarlaagLabel(set('WisA', 'WisC'), WI_JAARLAAG_OPTIONS)).toBe('Wis A & C');
  });

  it('picks the jaarlaag options by vak', () => {
    expect(jaarlaagOptions('wi')).toBe(WI_JAARLAAG_OPTIONS);
    expect(jaarlaagOptions('nat')).toBe(KLAS_OPTIONS);
    expect(jaarlaagOptions(null)).toBe(KLAS_OPTIONS);
  });

  it('names the observatie selection', () => {
    const options = [
      { id: 'a', naam: 'Rekenen', icon: '🧮' },
      { id: 'b', naam: 'Lezen' },
    ];
    expect(observatieLabel(null, options)).toBe('Alle observaties');
    expect(observatieLabel(set(), options)).toBe('Geen observaties');
    expect(observatieLabel(set('a'), options)).toBe('🧮 Rekenen');
    expect(observatieLabel(set('b'), options)).toBe('Lezen');
    expect(observatieLabel(set('a', 'b'), options)).toBe('2 observaties');
  });
});

describe('matchesJaarlaag', () => {
  const klas = (jaarlagen: Set<string>) => ({ wi: false, jaarlagen, klassen: set() });

  it('lets items without jaarlagen through', () => {
    expect(matchesJaarlaag([], klas(set()))).toBe(true);
    expect(matchesJaarlaag(undefined, klas(set()))).toBe(true);
  });

  it('matches any selected klas, numbers too', () => {
    expect(matchesJaarlaag([3, 4], klas(set('4')))).toBe(true);
    expect(matchesJaarlaag(['3'], klas(set('4')))).toBe(false);
  });

  it('maps wiskunde OB to klas 1-3 and WisX to 4-6, within the Klas filter', () => {
    const wi = (jaarlagen: Set<string>, klassen: Set<string>) => ({ wi: true, jaarlagen, klassen });
    const allKlassen = set('1', '2', '3', '4', '5', '6');
    expect(matchesJaarlaag(['2'], wi(set('OB'), allKlassen))).toBe(true);
    expect(matchesJaarlaag(['5'], wi(set('OB'), allKlassen))).toBe(false);
    expect(matchesJaarlaag(['5'], wi(set('WisB'), allKlassen))).toBe(true);
    expect(matchesJaarlaag(['5'], wi(set('WisB'), set('4')))).toBe(false);
  });
});

describe('matchesWiskunde (decision 138)', () => {
  const all = new Set(['1', '2', '3', '4', '5', '6']);
  const f = (keys: string[], klassen = all) => ({ jaarlagen: new Set(keys), klassen });
  it('an item that names wiskunde variants matches on those codes', () => {
    expect(matchesWiskunde(['wisb'], [4], f(['WisB']))).toBe(true);
    expect(matchesWiskunde(['wisb'], [4], f(['WisA']))).toBe(false);
    expect(matchesWiskunde(['wisa', 'wisb'], [5], f(['WisA']))).toBe(true);
    expect(matchesWiskunde(['WISOB'], [2], f(['OB']))).toBe(true);
    // Onderbouw used to mean jaarlaag 1-3 only: a wisob item of klas 4 now matches OB.
    expect(matchesWiskunde(['wisob'], [4], f(['OB']))).toBe(true);
    expect(matchesWiskunde(['wisob'], [2], f(['WisA']))).toBe(false);
  });
  it('the Klas 1-6 filter still applies to its jaarlagen', () => {
    expect(matchesWiskunde(['wisb'], [4], f(['WisB'], new Set(['5'])))).toBe(false);
    expect(matchesWiskunde(['wisb'], [], f(['WisB'], new Set(['5'])))).toBe(true);
  });
  it('an item without a wiskunde variant keeps the jaarlaag meaning', () => {
    expect(matchesWiskunde(['wi'], [2], f(['OB']))).toBe(true);
    expect(matchesWiskunde(['bio'], [5], f(['OB']))).toBe(false);
    expect(matchesWiskunde(undefined, [5], f(['WisC']))).toBe(true);
    expect(matchesWiskunde([], [], f([]))).toBe(true);
  });
});
