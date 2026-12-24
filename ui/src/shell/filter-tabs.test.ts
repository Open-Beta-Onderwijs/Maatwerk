// SPDX-License-Identifier: AGPL-3.0-or-later

// The filters of Leerlingen, Groepen and Toetsen (M3 decisions 39, 44, 73): their options, what is
// remembered per user and tab, and saved choices that no longer exist.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTestSchool } from '../../tests/test-school';
import { setVakSources, type VakSchool } from '../domain/vakken';
import type { SingleGroup } from './filter-model';

const saved: { value: unknown } = { value: null };
const saves: Record<string, unknown>[] = [];
vi.mock('../store', () => ({
  Store: {
    loadFilterState: vi.fn(async () => saved.value),
    saveFilterState: vi.fn(async (_id: string, s: Record<string, unknown>) => void saves.push(s)),
    getSchoolSync: () => ({ schoolsoort: ['Havo', 'Vwo', 'Gymnasium'] }),
    isGast: () => false,
  },
}));
const f = await import('./filter-state');
const { foldInTab, isFolded, storeTabSoorten } = await import('./filter-tabs');

const vak = (naam: string, schoolsoorten: string[]) => ({
  naam,
  afkorting: naam,
  jaarlagen: ['4', '5', '6'],
  schoolsoorten,
});
const school = (over: object = {}): VakSchool =>
  ({
    schoolsoort: ['Havo', 'Vwo', 'Gymnasium'],
    vakken: {
      a: vak('Wiskunde A', ['Havo', 'Vwo', 'Gymnasium']),
      b: vak('Wiskunde B', ['Havo', 'Vwo', 'Gymnasium']),
      c: vak('Wiskunde C', ['Vwo', 'Gymnasium']),
      gr: vak('Grieks', ['Gymnasium']),
      n: vak('Natuurkunde', ['Havo', 'Vwo']),
    },
    secties: {
      wi: {
        naam: 'Wiskunde',
        vakken: ['a', 'b', 'c'],
        combinaties: { schoolsoorten: [['Vwo', 'Gymnasium']], vakken: [['a', 'c']] },
        ...over,
      },
      kt: { naam: 'Klassieke talen', vakken: ['gr'] },
      nat: { naam: 'Natuurkunde', vakken: ['n'] },
    },
  }) as never;

const teacher = { id: 't', isAdmin: false } as never;
const group = (id: string, tab: 'leerlingen' | 'groepen' | 'toetsen' = 'toetsen') =>
  f.groupsFor(tab, true).find((g) => g.id === id) as SingleGroup | undefined;
const labels = (g: SingleGroup | undefined) => g?.options.map((o) => o.label);

beforeEach(async () => {
  setVakSources({ school: () => school() });
  saved.value = null;
  saves.length = 0;
  await f.loadFilters(teacher, 'wi');
});
afterEach(() => {
  f.forgetFilters();
  useTestSchool();
});

describe('the options', () => {
  it('follow the combinations of the sectie, "Alle" on top and chosen the first time', () => {
    expect(labels(group('schoolsoort'))).toEqual(['Alle', 'Havo', 'Vwo & gymnasium']);
    expect(labels(group('subvak'))).toEqual(['Alle', 'Wiskunde A & wiskunde C', 'Wiskunde B']);
    expect(group('subvak')!.legend).toBe('Vak');
    expect(group('schoolsoort')!.value).toBe('');
    expect(f.getTabFilter('toetsen')).toMatchObject({ schoolsoort: null, vak: null, eigen: false });
  });

  it('have the mixes of the items of that tab', () => {
    expect(storeTabSoorten('groepen', [['Vwo', 'Havo'], ['Havo'], ['Havo', 'Vwo']])).toBe(true);
    expect(storeTabSoorten('groepen', [['Havo', 'Vwo']])).toBe(false);
    expect(labels(group('schoolsoort', 'groepen'))).toEqual([
      'Alle',
      'Havo',
      'Havo / vwo',
      'Vwo & gymnasium',
    ]);
    expect(labels(group('schoolsoort', 'toetsen'))).toHaveLength(3);
  });

  it('one schoolsoort or one vak: no group (M3 decision 39)', async () => {
    await f.loadFilters(teacher, 'kt');
    expect(group('schoolsoort')).toBeUndefined();
    expect(group('subvak')).toBeUndefined();
  });

  it('the admin: plain soorten, and the vakken of the sectie picked on Groepen only', async () => {
    await f.loadFilters({ id: 'admin', isAdmin: true } as never, null);
    expect(labels(group('schoolsoort', 'groepen'))).toEqual(['Alle', 'Havo', 'Vwo', 'Gymnasium']);
    expect(group('subvak', 'groepen')).toBeUndefined();
    f.chooseFilter('vak', 'wi', 'groepen');
    f.chooseFilter('subvak', 'b', 'groepen');
    expect(group('vak', 'groepen')!.legend).toBe('Sectie');
    expect([...f.getTabFilter('groepen').vak!.on]).toEqual(['b']);
    expect(group('subvak', 'leerlingen')).toBeUndefined();
    // Another sectie: its vakken, "Alle"; back again does not bring the old choice.
    f.chooseFilter('vak', 'nat', 'groepen');
    f.chooseFilter('vak', 'wi', 'groepen');
    expect(f.getTabFilter('groepen').vak).toBeNull();
  });
});

describe('the choices', () => {
  it('are per tab, saved, and back at the next login', async () => {
    f.chooseFilter('schoolsoort', 'Vwo+Gymnasium', 'toetsen');
    f.chooseFilter('subvak', 'a+c', 'toetsen');
    f.chooseFilter('eigen', 'eigen', 'groepen');
    f.setZonderGroep(false);
    f.setFilterOptions('soort', ['po', 'se-po'], false);
    f.persistFilters();
    f.forgetFilters();
    saved.value = JSON.parse(JSON.stringify(saves.at(-1)));
    await f.loadFilters(teacher, 'wi');
    const toetsen = f.getTabFilter('toetsen');
    expect(toetsen.schoolsoort).toEqual({ sectie: 'wi', key: 'Vwo+Gymnasium' });
    expect([...toetsen.vak!.on]).toEqual(['a', 'c']);
    expect([...toetsen.soorten]).toEqual(['toets', 'se', 'diagnostic']);
    expect(toetsen.eigen).toBe(false);
    expect(f.getTabFilter('groepen')).toMatchObject({ schoolsoort: null, vak: null, eigen: true });
    expect(f.getTabFilter('leerlingen').zonderGroep).toBe(false);
  });

  it('"Wis filters" clears its own tab only; Jaarlaag is shared', () => {
    f.chooseFilter('schoolsoort', 'Havo', 'toetsen');
    f.chooseFilter('schoolsoort', 'Havo', 'groepen');
    f.chooseFilter('eigen', 'eigen', 'groepen');
    f.setFilterOptions('jaarlaag', ['1'], false);
    f.resetFiltersToAll('groepen');
    expect(f.getTabFilter('groepen')).toMatchObject({ schoolsoort: null, eigen: false });
    expect(f.getTabFilter('toetsen').schoolsoort!.key).toBe('Havo');
    expect(f.getJaarlagFilter().size).toBe(6);
  });

  it('folded headings are per tab, back at the next login, and no filter to clear', async () => {
    for (const key of ['wi|4|Havo|a', 'wi|5|Havo|a']) foldInTab('toetsen', key, true);
    foldInTab('toetsen', 'wi|5|Havo|a', false);
    f.resetFiltersToAll('toetsen');
    f.persistFilters();
    const last = saves.at(-1) as { tabs: Record<string, { ingeklapt?: string[] }> };
    expect(last.tabs.toetsen!.ingeklapt).toEqual(['wi|4|Havo|a']);
    expect(last.tabs.groepen).not.toHaveProperty('ingeklapt');

    f.forgetFilters();
    expect(isFolded('toetsen', 'wi|4|Havo|a')).toBe(false);
    saved.value = last;
    await f.loadFilters(teacher, 'wi');
    expect(isFolded('toetsen', 'wi|4|Havo|a')).toBe(true);
    expect(isFolded('groepen', 'wi|4|Havo|a')).toBe(false);
    saved.value = { tabs: { toetsen: { ingeklapt: 'x' }, groepen: { ingeklapt: [1, 'a'] } } };
    await f.loadFilters(teacher, 'wi');
    expect(isFolded('groepen', 'a')).toBe(true);
  });

  it('a heading that starts folded: what is kept is that it was opened', async () => {
    type Saved = { tabs: { leerlingen: { ingeklapt?: string[]; uitgeklapt?: string[] } } };
    expect(isFolded('leerlingen', 'z', true)).toBe(true);
    foldInTab('leerlingen', 'z', false, true);
    f.persistFilters();
    saved.value = saves.at(-1) as Saved;
    expect((saved.value as Saved).tabs.leerlingen).toMatchObject({ uitgeklapt: ['z'] });
    f.forgetFilters();
    expect(isFolded('leerlingen', 'z', true)).toBe(true);
    await f.loadFilters(teacher, 'wi');
    expect(isFolded('leerlingen', 'z', true)).toBe(false);
    foldInTab('leerlingen', 'z', true, true);
    f.persistFilters();
    const { leerlingen } = (saves.at(-1) as Saved).tabs;
    expect(leerlingen).not.toHaveProperty('uitgeklapt');
    expect(leerlingen).not.toHaveProperty('ingeklapt');
  });

  it('the × of a chip puts its radio on "Alle", "Met een groep" the checkbox on', () => {
    f.chooseFilter('subvak', 'b', 'toetsen');
    f.removeFilterChip({ group: 'subvak', label: 'Wiskunde B' }, 'toetsen');
    expect(f.getTabFilter('toetsen').vak).toBeNull();
    f.chooseFilter('eigen', 'eigen', 'toetsen');
    f.removeFilterChip({ group: 'eigen', label: 'Eigen toetsen' }, 'toetsen');
    expect(f.getTabFilter('toetsen').eigen).toBe(false);
    f.setZonderGroep(false);
    f.removeFilterChip({ group: 'eigen', key: 'zonder-groep', label: '' }, 'leerlingen');
    expect(f.getTabFilter('leerlingen').zonderGroep).toBe(true);
  });
});

describe('saved filters that do not fit any more', () => {
  it('a file of an older version: "Alle", Eigen as it was, no list empty', async () => {
    saved.value = { schoolsoorten: ['Havo'], jaarlagen: ['4'], vakken: ['b'], eigenOnly: true };
    await f.loadFilters(teacher, 'wi');
    for (const tab of ['leerlingen', 'groepen', 'toetsen'] as const)
      expect(f.getTabFilter(tab)).toMatchObject({ schoolsoort: null, vak: null, eigen: true });
    // The other tabs keep their checkboxes.
    expect([...f.getSchoolsoortFilter()]).toEqual(['Havo']);
    expect([...f.getVakFilter()!.on]).toEqual(['b']);
  });

  it('a vak, schoolsoort or combination that is gone reads as "Alle", also in the radio', async () => {
    const tab = { schoolsoort: 'Vwo+Gymnasium', vak: 'a+c' };
    saved.value = { schoolsoorten: [], jaarlagen: ['4'], eigenOnly: false, tabs: { toetsen: tab } };
    await f.loadFilters(teacher, 'wi');
    expect(f.getTabFilter('toetsen').vak).not.toBeNull();
    setVakSources({ school: () => school({ combinaties: { schoolsoorten: [], vakken: [] } }) });
    expect(f.getTabFilter('toetsen')).toMatchObject({ schoolsoort: null, vak: null });
    expect(group('schoolsoort')!.value).toBe('');
    expect(group('subvak')!.value).toBe('');
    // The combination comes back, and the choice with it.
    setVakSources({ school: () => school() });
    expect(group('subvak')!.value).toBe('a+c');
  });

  it('values of a wrong kind do not break a tab', async () => {
    for (const tabs of [
      'x',
      null,
      [],
      { toetsen: null, groepen: 3 },
      { toetsen: { schoolsoort: ['Havo'], vak: 7, eigen: 'ja', soorten: 'po' } },
      { toetsen: { soorten: ['proefwerk'] } },
    ]) {
      saved.value = { schoolsoorten: ['Havo'], jaarlagen: ['4'], eigenOnly: false, tabs };
      await f.loadFilters(teacher, 'wi');
      const t = f.getTabFilter('toetsen');
      expect(t).toMatchObject({ schoolsoort: null, vak: null, eigen: false, zonderGroep: true });
      expect(t.soorten.size).toBe(5);
      expect(f.groupsFor('toetsen', true).length).toBeGreaterThan(5);
    }
  });

  it('every Soort resultaat off stays off, and a chip says so', async () => {
    saved.value = {
      schoolsoorten: [],
      jaarlagen: ['1', '2', '3', '4', '5', '6'],
      eigenOnly: false,
      tabs: { toetsen: { soorten: [] } },
    };
    await f.loadFilters(teacher, 'wi');
    expect(f.getTabFilter('toetsen').soorten.size).toBe(0);
    const { chipsFor } = await import('./filter-model');
    expect(chipsFor(f.groupsFor('toetsen', true)).map((c) => c.label)).toEqual([
      'Geen soort resultaat',
    ]);
  });
});
