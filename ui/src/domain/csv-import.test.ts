// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';

import { parseCSV } from './csv';
import {
  csvVakIn,
  type DocentCandidate,
  geslachtFromCsv,
  matchDocenten,
  normalStamklas,
  stripTussenvoegsel,
  vakFromCsv,
} from './csv-import';

describe('vakFromCsv (decision 109)', () => {
  const cases: [string, string, string[]][] = [
    ['natuurkunde', 'nat', ['1023']],
    ['nat', 'nat', ['1023']],
    ['na', 'nat', ['1023']],
    ['nk', 'nat', ['1023']],
    ['1023', 'nat', ['1023']],
    ['biologie', 'bio', ['1018']],
    ['biol', 'bio', ['1018']],
    ['bio', 'bio', ['1018']],
    ['bi', 'bio', ['1018']],
    ['scheikunde', 'schk', ['1028']],
    ['schk', 'schk', ['1028']],
    ['sk', 'schk', ['1028']],
    ['sch', 'schk', ['1028']],
    ['wiskunde', 'wi', ['x-wisob']],
    ['wis', 'wi', ['x-wisob']],
    ['wi', 'wi', ['x-wisob']],
    ['wa', 'wi', ['1024']],
    ['wia', 'wi', ['1024']],
    ['wisa', 'wi', ['1024']],
    ['wiskunde a', 'wi', ['1024']],
    ['wb', 'wi', ['1025']],
    ['wib', 'wi', ['1025']],
    ['wisb', 'wi', ['1025']],
    ['wiskunde b', 'wi', ['1025']],
    ['wc', 'wi', ['1026']],
    ['wic', 'wi', ['1026']],
    ['wisc', 'wi', ['1026']],
    ['wiskunde c', 'wi', ['1026']],
    ['wd', 'wi', ['1027']],
    ['wid', 'wi', ['1027']],
    ['wisd', 'wi', ['1027']],
    ['wiskunde d', 'wi', ['1027']],
  ];

  it.each(cases)('%s -> %s', (raw, sectie, vakken) => {
    expect(vakFromCsv(raw)).toEqual({ sectie, vakken });
    expect(vakFromCsv(` ${raw.toUpperCase()} `)).toEqual({ sectie, vakken });
  });

  it('knows a vmbo code linked to the vak, and a code without its zeros (M3 decision 38)', () => {
    const school = {
      vakken: {
        '0161': { naam: 'Informatica', jaarlagen: ['4'], schoolsoorten: ['Havo'] },
        '1018': {
          naam: 'Biologie',
          jaarlagen: ['4'],
          schoolsoorten: ['Havo'],
          codes: { havoVwo: '1018', vmbo: '0191' },
        },
      },
      secties: { in: { naam: 'IT', vakken: ['0161'] }, bio: { naam: 'Bio', vakken: ['1018'] } },
    };
    expect(vakFromCsv('0191', school)).toEqual({ sectie: 'bio', vakken: ['1018'] });
    expect(vakFromCsv('191', school)).toEqual({ sectie: 'bio', vakken: ['1018'] });
    expect(vakFromCsv('161', school)).toEqual({ sectie: 'in', vakken: ['0161'] });
    expect(vakFromCsv('18', school)).toBeNull();
  });

  it('is the one vak taught in the jaarlaag, else unknown', () => {
    const wis = vakFromCsv('wiskunde')!;
    expect(csvVakIn(wis, '2', 'Havo')).toBe('x-wisob');
    expect(csvVakIn(wis, '4', 'Havo')).toBeNull();
    expect(csvVakIn(vakFromCsv('wisC')!, '4', 'Vwo')).toBe('1026');
    expect(csvVakIn(vakFromCsv('wisC')!, '4', 'Havo')).toBeNull();
  });

  it.each(['', 'we', 'wie', 'wise', 'natuur', 'Engels'])('refuses %j', (raw) => {
    expect(vakFromCsv(raw)).toBeNull();
  });
});

describe('stripTussenvoegsel (decision 106)', () => {
  it.each([
    ['van der Berg', 'van der', 'Berg'],
    ['Berg, van der', 'van der', 'Berg'],
    ['Berg; van der', 'van der', 'Berg'],
    ['Van Der Berg', 'van der', 'Berg'],
    ['Berg,van der', 'van der', 'Berg'],
    ['  van   der  Berg ', 'van der', 'Berg'],
    ['de Boer-de Vries', 'de', 'Boer-de Vries'],
    ["van 't Hof", "van 't", 'Hof'],
  ])('%j with %j -> %j', (achternaam, tv, expected) => {
    expect(stripTussenvoegsel(achternaam, tv)).toBe(expected);
  });

  it.each([
    ['Berg', 'van der', 'no match'],
    ['Vries-de Boer', 'de', 'only in the middle'],
    ['Berg van der Plas', 'van der', 'only in the middle'],
    ['de-Wit', 'de', 'glued with a hyphen'],
    ['Vanderbilt', 'van', 'part of a word'],
    ['de', 'de', 'nothing would be left'],
    ['van der Berg', '', 'empty Tussenvoegsel'],
    ['van der Berg', '   ', 'blank Tussenvoegsel'],
  ])('%j with %j stays (%s)', (achternaam, tv) => {
    expect(stripTussenvoegsel(achternaam, tv)).toBe(achternaam);
  });

  it('treats regex characters in the Tussenvoegsel literally', () => {
    expect(stripTussenvoegsel('Berg', '.*')).toBe('Berg');
    expect(stripTussenvoegsel('a. Berg', 'a.')).toBe('Berg');
    expect(stripTussenvoegsel('ab Berg', 'a.')).toBe('ab Berg');
  });

  it('works on a quoted "Berg; van der" in a semicolon file', () => {
    const { rows } = parseCSV(
      'Leerlingnummer;Tussenvoegsel;Achternaam\n100001;van der;"Berg; van der"',
    );
    expect(rows[0]!['Achternaam']).toBe('Berg; van der');
    expect(stripTussenvoegsel(rows[0]!['Achternaam'], rows[0]!['Tussenvoegsel'])).toBe('Berg');
  });
});

describe('geslachtFromCsv (decision 107)', () => {
  it.each([
    ['M', 'M'],
    ['man', 'M'],
    ['JONGEN', 'M'],
    ['v', 'V'],
    ['Vrouw', 'V'],
    ['meisje', 'V'],
    ['x', 'X'],
    ['Anders', 'X'],
  ])('%j -> %s', (raw, value) => {
    expect(geslachtFromCsv(raw)).toEqual({ value, invalid: false });
  });

  it('keeps an empty cell empty, not invalid', () => {
    expect(geslachtFromCsv('  ')).toEqual({ value: '', invalid: false });
    expect(geslachtFromCsv(undefined)).toEqual({ value: '', invalid: false });
  });

  it.each(['F', 'Male', 'onbekend', 'm/v'])('imports %j empty and marks it', (raw) => {
    expect(geslachtFromCsv(raw)).toEqual({ value: '', invalid: true });
  });
});

describe('normalStamklas (decision 108)', () => {
  it('uppercases and trims', () => {
    expect(normalStamklas('3a')).toBe('3A');
    expect(normalStamklas(' 3A ')).toBe('3A');
    expect(normalStamklas('h4b')).toBe('H4B');
    expect(normalStamklas(undefined)).toBe('');
  });
});

describe('matchDocenten (decision 110)', () => {
  const jan: DocentCandidate = {
    id: 'u-jan',
    voornaam: 'Jan',
    tussenvoegsel: 'de',
    achternaam: 'Vries',
    afkorting: 'Vr',
    actief: true,
    vakken: ['nat'],
  };
  const kim: DocentCandidate = {
    id: 'u-kim',
    voornaam: 'Kim',
    achternaam: 'Oost',
    afkorting: 'Ko',
    actief: true,
    vakken: ['bio'],
  };
  const twinA: DocentCandidate = { id: 'u-a', voornaam: 'Ad', achternaam: 'Bos', afkorting: 'Bo' };
  const twinB: DocentCandidate = { id: 'u-b', voornaam: 'Bo', achternaam: 'Bos', afkorting: 'bo' };
  const gone: DocentCandidate = { ...kim, id: 'u-gone', afkorting: 'Go', actief: false };
  const admin: DocentCandidate = {
    id: 'admin',
    voornaam: 'Beheer',
    afkorting: 'Adm',
    isAdmin: true,
  };
  const users = [jan, kim, twinA, twinB, gone, admin];

  it.each(['Vr', 'vR', ' VR '])('matches the afkorting %j', (raw) => {
    expect(matchDocenten(raw, users, 'nat')).toEqual([
      { raw: raw.trim(), user: jan, status: 'ok' },
    ]);
  });

  it('matches several, comma-separated', () => {
    const m = matchDocenten('Vr, Ko', users, null);
    expect(m.map((x) => [x.raw, x.user?.id, x.status])).toEqual([
      ['Vr', 'u-jan', 'ok'],
      ['Ko', 'u-kim', 'ok'],
    ]);
  });

  it('matches the full name, any case and spacing', () => {
    expect(matchDocenten('jan  DE vries', users, 'nat')[0]).toMatchObject({
      user: jan,
      status: 'ok',
    });
  });

  it('marks an afkorting two gebruikers share as ambiguous', () => {
    expect(matchDocenten('BO', users, null)).toEqual([{ raw: 'BO', status: 'ambiguous' }]);
  });

  it('marks unknown values, inactive gebruikers and the admin as unknown', () => {
    expect(matchDocenten('Xy, Go, Adm', users, null).map((m) => m.status)).toEqual([
      'unknown',
      'unknown',
      'unknown',
    ]);
  });

  it('links a docent of another vak, marked otherVak', () => {
    expect(matchDocenten('Ko', users, 'nat')).toEqual([
      { raw: 'Ko', user: kim, status: 'ok', otherVak: true },
    ]);
  });

  it('drops empty values', () => {
    expect(matchDocenten(' , Vr,,', users, 'nat')).toHaveLength(1);
    expect(matchDocenten('', users, 'nat')).toEqual([]);
  });
});
