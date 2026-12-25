// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, test } from 'vitest';
import { vakCatalogue } from '../../src/bridge/mock/mock-school';
import { addVakken, examenjaarText, linkTargets, type Keuze } from '../../src/modals/vakcodetabel';
import type { Vak } from '../../src/domain/types';
import {
  addCombinatie,
  beideGevolgd,
  catalogueRows,
  codesText,
  freeKey,
  gebruikText,
  isSlug,
  jaarlagenText,
  letterClash,
  linkVmbo,
  placeVak,
  removeCombinatie,
  removeVak,
  renameVak,
  slug,
  soortBlocked,
  vakBlocked,
  vakFromRow,
  voorbeeldNummers,
  type CombiContext,
} from '../../src/domain/vak-catalogue';

const catalogue = vakCatalogue();
const row = (tabel: 'havoVwo' | 'vmbo', code: string) =>
  catalogue[tabel].find((v) => v.code === code)!;
const HV = ['Havo', 'Vwo', 'Gymnasium'];

const vak = (naam: string, jaarlagen: string[], rest: Partial<Vak> = {}): Vak => ({
  naam,
  jaarlagen,
  schoolsoorten: HV,
  ...rest,
});
const BOVEN = ['4', '5', '6'];
const school = {
  schoolsoort: HV,
  vakken: {
    'x-wis': vak('Wiskunde onderbouw', ['1', '2', '3']),
    '1024': vak('Wiskunde A', BOVEN, { letter: 'A', codes: { havoVwo: '1024' } }),
    '1025': vak('Wiskunde B', BOVEN, { letter: 'B', codes: { havoVwo: '1025' } }),
    '1026': vak('Wiskunde C', BOVEN, { letter: 'C', codes: { havoVwo: '1026' } }),
    '1018': vak('Biologie', BOVEN, { codes: { havoVwo: '1018' } }),
  },
  secties: {
    wi: {
      naam: 'Wiskunde',
      vakken: ['x-wis', '1024', '1025', '1026'],
      combinaties: { schoolsoorten: [['Vwo', 'Gymnasium']], vakken: [['1024', '1026']] },
    },
    bio: { naam: 'Biologie', vakken: ['1018'] },
  },
};

describe('the vakcodetabel', () => {
  test('hides old and rare vakken until "Meer tonen", never those of the school', () => {
    const show = (o: Partial<Parameters<typeof catalogueRows>[1]>) =>
      catalogueRows(catalogue.havoVwo, {
        zoek: '',
        meer: false,
        year: 2027,
        has: () => false,
        ...o,
      });
    const few = show({});
    const all = show({ meer: true });
    expect(all.length).toBe(catalogue.havoVwo.length);
    expect(few.length).toBeLessThan(all.length);
    const hidden = all.find((v) => !few.includes(v))!;
    expect(show({ has: (c) => c === hidden.code })).toContain(hidden);
    expect(show({ zoek: '1018' }).map((v) => v.naam)).toEqual(['biologie']);
  });

  test('a picked row becomes a vak of the bovenbouw on the schoolsoorten of the school', () => {
    expect(vakFromRow(row('havoVwo', '1018'), 'havoVwo', HV)).toEqual({
      naam: 'Biologie',
      codes: { havoVwo: '1018' },
      jaarlagen: BOVEN,
      schoolsoorten: HV,
      csv: ['biol'],
    });
    const vmbo = vakFromRow(row('vmbo', '0191'), 'vmbo', ['Vmbo-tl', 'Havo']);
    expect(vmbo).toMatchObject({ jaarlagen: ['3', '4'], schoolsoorten: ['Vmbo-tl'] });
  });

  test('a vmbo code joins the vak it is linked to, and becomes one of its own otherwise', () => {
    const s = { ...school, schoolsoort: ['Vmbo-tl', ...HV] };
    const linked = linkVmbo(school.vakken['1018'], row('vmbo', '0191'), s.schoolsoort);
    expect(linked.codes).toEqual({ havoVwo: '1018', vmbo: '0191' });
    expect(linked.schoolsoorten).toEqual(['Vmbo-tl', ...HV]);

    const keuze: Keuze = { havoVwo: ['1022'], vmbo: new Map([['0191', '1018']]) };
    // Not an own vak, not one taken by another row; the vak just picked is offered too.
    expect(linkTargets(s, catalogue, keuze, '0191').map(([k]) => k)).toEqual([
      '1018',
      '1022',
      '1024',
      '1025',
      '1026',
    ]);
    expect(linkTargets(s, catalogue, keuze, '0233').map(([k]) => k)).not.toContain('1018');

    const next = addVakken(s, catalogue, keuze);
    expect(next.vakken!['1018']!.codes).toEqual({ havoVwo: '1018', vmbo: '0191' });
    expect(next.vakken!['1022']!.naam).toBe('Economie');
    expect(next.secties).toBe(s.secties);
    // A second time (a conflict that is tried again) changes nothing more.
    expect(addVakken(next, catalogue, keuze)).toEqual(next);
    const own = addVakken(s, catalogue, { havoVwo: [], vmbo: new Map([['0191', '']]) });
    expect(own.vakken!['0191']).toMatchObject({ codes: { vmbo: '0191' } });
  });

  test('names the first or last exam year', () => {
    const v = { ...row('havoVwo', '1018') };
    expect(examenjaarText(v, 2027)).toBe('');
    expect(examenjaarText({ ...v, laatsteExamenjaar: 2028 }, 2027)).toBe('t/m examenjaar 2028');
    expect(examenjaarText({ ...v, vanaf: 2029 }, 2027)).toBe('vanaf examenjaar 2029');
    expect(examenjaarText({ ...v, vanaf: 2020 }, 2027)).toBe('');
  });
});

describe('texts and keys', () => {
  test('slugs, free keys, use, jaarlagen and codes', () => {
    expect(slug('Klassieke talen')).toBe('klassieke-talen');
    expect(slug('Één & twee')).toBe('een-twee');
    expect([isSlug('wis2'), isSlug('-a'), isSlug('A'), isSlug('')]).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect(freeKey('nat', (k) => k === 'nat' || k === 'nat-2')).toBe('nat-3');
    expect(gebruikText(undefined)).toBe('nog niet gebruikt');
    const geen = {
      ...{ groepen: 0, toetsen: 0, observaties: 0, opdrachten: 0, uitleg: [] },
      ...{ onderwerpen: 0, hoofdstukken: 0 },
    };
    expect(gebruikText({ ...geen, groepen: 1, toetsen: 2, uitleg: ['1'] })).toBe(
      '1 groep · 2 toetsen',
    );
    expect(jaarlagenText(['4', '5', '6'])).toBe('klas 4-6');
    expect(jaarlagenText(['1', '3'])).toBe('klas 1, 3');
    expect(codesText('x-wis', school.vakken['x-wis'])).toBe('x-wis');
  });

  test('example numbers show the combination and the letter', () => {
    expect(voorbeeldNummers(school, '1024')).toEqual(['H4A01', 'VG4A01', 'VG6A01']);
    expect(voorbeeldNummers(school, '1018')).toEqual(['H401', 'V401', 'G401', 'V601', 'G601']);
  });
});

describe('changes of the school', () => {
  test('a vak that leaves its sectie leaves its combinations', () => {
    const moved = placeVak(school, '1026', 'bio');
    expect(moved.secties.wi.vakken).toEqual(['x-wis', '1024', '1025']);
    expect(moved.secties.wi.combinaties.vakken).toEqual([]);
    expect(moved.secties.wi.combinaties.schoolsoorten).toEqual([['Vwo', 'Gymnasium']]);
    expect(moved.secties.bio.vakken).toEqual(['1018', '1026']);
    expect(placeVak(school, '1026', 'wi')).toBe(school);
    const gone = removeVak(school, '1026');
    expect(gone.vakken['1026']).toBeUndefined();
    expect(gone.secties.wi.vakken).not.toContain('1026');
    expect(school.vakken['1026']).toBeDefined();
  });

  test('an own vak gets another code everywhere', () => {
    const next = renameVak(school, 'x-wis', 'x-wo');
    expect(Object.keys(next.vakken)).toContain('x-wo');
    expect(next.vakken['x-wis']).toBeUndefined();
    expect(next.secties.wi.vakken[0]).toBe('x-wo');
    expect(next.secties.bio).toBe(school.secties.bio);
  });

  test('two vakken of a jaarlaag need different letters', () => {
    const d = vak('Wiskunde D', ['5', '6']);
    expect(letterClash(school, 'wi', '1027', { ...d, letter: 'A' })).toEqual({
      naam: 'Wiskunde A',
      same: true,
    });
    expect(letterClash(school, 'wi', '1027', { ...d, letter: 'D' })).toBeNull();
    expect(letterClash(school, 'bio', 'x-b', vak('Bvj', BOVEN))).toEqual({
      naam: 'Biologie',
      same: false,
    });
  });
});

describe('what may be combined', () => {
  const groep = (v: string, students: string[], jaarlaag = '4') => ({
    subject: 'wi',
    vak: v,
    jaarlaag,
    student_ids: students,
  });
  const c: CombiContext = {
    school,
    sectie: 'wi',
    nietCombineerbaar: [['1024', '1025']],
    beide: beideGevolgd(
      [groep('1025', ['a']), groep('1027', ['a', 'b']), groep('1024', ['a'], '5')],
      'wi',
    ),
  };

  test('not a pair of the catalogue, nor one that a student takes both of', () => {
    expect([...c.beide].sort()).toEqual(['1025|1027', '1027|1025']);
    const free = { ...c, school: { ...school, secties: { wi: { vakken: ['1024'] } } } };
    expect(vakBlocked(free, '1025', ['1024'])).toContain('kan beide volgen');
    expect(vakBlocked(free, '1025', ['1027'])).toContain('volgt beide');
    expect(vakBlocked(free, '1024', ['x-wis'])).toContain('Andere jaarlagen');
    expect(vakBlocked(free, '1026', ['1024'])).toBeNull();
  });

  test('not what is in a combination already', () => {
    expect(vakBlocked(c, '1026', [])).toBe('Zit al in Wiskunde A & Wiskunde C');
    expect(soortBlocked(c, 'Vwo')).toBe('Zit al in Vwo & Gymnasium');
    expect(soortBlocked(c, 'Havo')).toBeNull();
  });
});

describe('the combinations of a sectie', () => {
  test('a new one is in the order of the sectie or of the schoolsoorten', () => {
    const vakken = addCombinatie(
      removeCombinatie(school, 'wi', 'vakken', ['1024', '1026']),
      'wi',
      'vakken',
      ['1025', '1024'],
    );
    expect(vakken.secties.wi.combinaties.vakken).toEqual([['1024', '1025']]);
    const bio = addCombinatie(school, 'bio', 'schoolsoorten', ['Gymnasium', 'Vwo']);
    expect((bio.secties.bio as { combinaties?: unknown }).combinaties).toEqual({
      schoolsoorten: [['Vwo', 'Gymnasium']],
      vakken: [],
    });
    expect(bio.secties.wi).toEqual(school.secties.wi);
  });

  test('something that is combined already is not combined twice', () => {
    expect(() => addCombinatie(school, 'wi', 'vakken', ['1025', '1026'])).toThrow('intussen');
    const none = removeCombinatie(school, 'wi', 'schoolsoorten', ['Vwo', 'Gymnasium']);
    expect(none.secties.wi.combinaties).toEqual({ schoolsoorten: [], vakken: [['1024', '1026']] });
  });
});
