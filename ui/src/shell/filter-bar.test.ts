// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const saved: { value: Record<string, unknown> | null } = { value: null };
const saves: unknown[] = [];

vi.mock('../store', () => ({
  Store: {
    loadFilterState: vi.fn(async () => saved.value),
    saveFilterState: vi.fn(async (_id: string, s: unknown) => void saves.push(s)),
    getSchoolSync: () => ({ schoolsoort: ['Havo', 'Vwo'] }),
    isGast: () => false,
  },
}));
vi.mock('./nav', () => ({
  activeScreenName: () => null,
  invalidateViews: () => {},
  onNavigate: () => () => {},
  renderScreen: () => {},
  screenElement: () => null,
}));

const bar = await import('./filter-bar');
const state = await import('./filter-state');

const wiTeacher = { id: 't-wi', isAdmin: false } as never;

beforeEach(() => {
  saved.value = null;
  saves.length = 0;
  bar.resetFilterBar();
});

describe('filter-bar state (review 50 B1)', () => {
  it('"Wis filters" turns every vak of the sectie on again', async () => {
    await bar.initFilterBar(wiTeacher, 'wi');
    (bar.getVakFilter()!.on as Set<string>).delete('1025');
    bar.clearFilters();
    const all = ['x-wisob', '1024', '1025', '1026', '1027'];
    expect([...bar.getVakFilter()!.on].sort()).toEqual([...all].sort());
    expect(bar.groupsFor('toetsen', true).map((g) => g.id)).toContain('subvak');
    const last = saves.at(-1) as { vakken: string[]; jaarlagen: string[] };
    expect(last.vakken).toContain('1025');
    expect(last.jaarlagen).toContain('1');
  });

  it('saved keys of before 1.3 or another sectie are dropped at login', async () => {
    saved.value = { jaarlagen: ['OB', 'WisB'], vakken: ['1023'] };
    await bar.initFilterBar(wiTeacher, 'wi');
    // None of the saved keys fits: back to every option, not "Geen jaarlaag".
    expect(bar.getJaarlagFilter().size).toBe(6);
    expect(bar.getVakFilter()!.on.size).toBe(5);
    saved.value = { jaarlagen: ['OB', '4'], vakken: ['1024', '1023'] };
    await bar.initFilterBar(wiTeacher, 'wi');
    expect([...bar.getJaarlagFilter()]).toEqual(['4']);
    expect([...bar.getVakFilter()!.on]).toEqual(['1024']);
  });

  it('the admin\'s "Wis filters" sets the Vak back to every vak', async () => {
    await bar.initFilterBar({ id: 'admin', isAdmin: true } as never, null);
    // Groepen is a list tab and clears its own choices; the other screens clear them all.
    for (const clear of [bar.clearFilters, () => state.resetFiltersToAll('groepen')]) {
      state.chooseFilter('vak', 'nat', 'groepen');
      state.setFilterOptions('jaarlaag', ['3'], false);
      expect(bar.getAdminSubjectFilter()).toBe('nat');
      expect(bar.getJaarlagFilter().size).toBe(5);
      clear();
      expect(bar.getAdminSubjectFilter()).toBeNull();
      expect(bar.getJaarlagFilter().size).toBe(6);
    }
  });
});

describe('filter-bar login, clear and logout (spec 2.4, review 50 m7)', () => {
  const natTeacher = { id: 't-nat', isAdmin: false } as never;

  it('a login restores schoolsoort, jaarlaag and Eigen; the vak scope starts at the own vak', async () => {
    saved.value = { schoolsoorten: ['Havo'], jaarlagen: ['3', '4'], eigenOnly: true };
    await bar.initFilterBar(natTeacher, 'nat');
    expect([...bar.getSchoolsoortFilter()]).toEqual(['Havo']);
    expect([...bar.getJaarlagFilter()].sort()).toEqual(['3', '4']);
    expect(bar.getEigenOnly()).toBe(true);
    expect(bar.getAlleVakken()).toBe(false);
    expect(bar.getToetstypeFilter()).toBe('alle');
  });

  it('a saved "Niets" stays empty; an unknown schoolsoort is dropped', async () => {
    saved.value = { schoolsoorten: [], jaarlagen: ['1'] };
    await bar.initFilterBar(natTeacher, 'nat');
    expect(bar.getSchoolsoortFilter().size).toBe(0);
    saved.value = { schoolsoorten: ['Mavo'] };
    await bar.initFilterBar(natTeacher, 'nat');
    expect([...bar.getSchoolsoortFilter()].sort()).toEqual(['Havo', 'Vwo']);
  });

  it('"Wis filters" turns every option on and leaves Eigen alone; it is saved', async () => {
    saved.value = { schoolsoorten: ['Vwo'], jaarlagen: ['2'], eigenOnly: true };
    await bar.initFilterBar(natTeacher, 'nat');
    bar.clearFilters();
    expect([...bar.getSchoolsoortFilter()].sort()).toEqual(['Havo', 'Vwo']);
    expect(bar.getJaarlagFilter().size).toBe(6);
    expect(bar.getEigenOnly()).toBe(true);
    expect(saves.at(-1)).toMatchObject({ schoolsoorten: ['Havo', 'Vwo'], eigenOnly: true });
  });

  it("a logout clears the observatie choice, the vak scope and the admin's Vak", async () => {
    await bar.initFilterBar(natTeacher, 'nat');
    state.chooseFilter('vakscope', 'alle', 'opdrachten');
    state.chooseFilter('toetstype', 'po', 'observaties');
    state.chooseFilter('vak', 'nat', 'groepen');
    bar.setObservatieFilterOptions([
      { id: 'o1', naam: 'Eenheden' },
      { id: 'o2', naam: 'Krachten' },
    ] as never);
    state.setFilterOptions('observatie', ['o1'], false);
    expect([...bar.getObservatieFilter()!]).toEqual(['__zonder__', 'o2']);
    expect(bar.getAlleVakken()).toBe(true);
    expect(bar.getToetstypeFilter()).toBe('po');
    expect(bar.getAdminSubjectFilter()).toBe('nat');

    bar.resetFilterBar();
    expect(bar.getAdminSubjectFilter()).toBeNull();
    expect(bar.getObservatieFilter()).toBeNull();
    expect(bar.getAlleVakken()).toBe(false);
    expect(bar.getToetstypeFilter()).toBe('alle');
  });

  it('Onderwerp and Periode are there when an opdracht has one, and only of Opdrachten (M5.8)', async () => {
    await bar.initFilterBar(natTeacher, 'nat');
    const ids = () => bar.groupsFor('opdrachten', true).map((g) => g.id);
    expect(ids()).not.toContain('onderwerp');
    const opties = [
      { id: 'ow1', naam: 'C1 Kracht' },
      { id: 'ow2', naam: 'C2 Energie' },
    ];
    bar.setOnderwerpGroepen({ opties, periodes: [] });
    expect(ids()).toContain('onderwerp');
    // A leerlijn that has none of them gives nothing to filter.
    expect(ids()).not.toContain('leerlijnperiode');
    bar.setOnderwerpGroepen({ opties, periodes: [2] });
    expect(ids()).toContain('leerlijnperiode');
    expect(bar.getOnderwerpFilter()).toBeNull();

    state.setFilterOptions('onderwerp', ['ow1'], false);
    state.setFilterOptions('leerlijnperiode', ['1', '3', '4', '5', 'geen'], false);
    expect([...bar.getOnderwerpFilter()!]).toEqual(['__zonder__', 'ow2']);
    expect([...bar.getLeerlijnPeriodeFilter()!]).toEqual(['2']);
    // Toetsen has a Periode of its own.
    expect(bar.getPeriodeFilter().size).toBe(6);
    // Without onderwerpen on the tab nothing filters unseen.
    bar.setOnderwerpGroepen(null);
    expect(bar.getOnderwerpFilter()).toBeNull();
    expect(bar.getLeerlijnPeriodeFilter()).toBeNull();
    bar.setOnderwerpGroepen({ opties, periodes: [2] });
    expect(bar.getOnderwerpFilter()).not.toBeNull();
    state.resetFiltersToAll('opdrachten');
    expect(bar.getOnderwerpFilter()).toBeNull();
    expect(bar.getLeerlijnPeriodeFilter()!.size).toBe(6);
  });

  it('a logout empties every tab search field (review 53 m6)', async () => {
    const ids = Object.values(bar.SEARCH_HOSTS) as string[];
    for (const id of ids) {
      const input = document.createElement('input');
      input.id = id;
      input.value = 'Jansen';
      document.body.append(input);
    }
    await bar.initFilterBar(natTeacher, 'nat');
    bar.resetFilterBar();
    for (const id of ids) expect((document.getElementById(id) as HTMLInputElement).value).toBe('');
  });
});
