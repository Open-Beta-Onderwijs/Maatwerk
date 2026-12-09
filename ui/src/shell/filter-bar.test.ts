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

const wiTeacher = { id: 't-wi', isAdmin: false } as never;

beforeEach(() => {
  saved.value = null;
  saves.length = 0;
  bar.resetFilterBar();
});

describe('filter-bar state (review 50 B1)', () => {
  it('"Wis filters" keeps a wiskunde teacher on the wiskunde jaarlagen', async () => {
    await bar.initFilterBar(wiTeacher, 'wi');
    bar.getJaarlagFilter().delete('WisB');
    bar.clearFilters();
    expect([...bar.getJaarlagFilter()].sort()).toEqual(['OB', 'WisA', 'WisB', 'WisC', 'WisD']);
    expect(bar.groupsFor('toetsen', true).map((g) => g.id)).toContain('klas');
    const last = saves.at(-1) as { jaarlagen: string[] };
    expect(last.jaarlagen).toContain('WisB');
    expect(last.jaarlagen).not.toContain('1');
  });

  it('saved jaarlagen that are not options of this vak are dropped at login', async () => {
    saved.value = { jaarlagen: ['1', '2', '3', '4', '5', '6'] };
    await bar.initFilterBar(wiTeacher, 'wi');
    // None of the saved keys fits wiskunde: back to every option, not "Geen jaarlaag".
    expect(bar.getJaarlagFilter().size).toBe(5);
    saved.value = { jaarlagen: ['OB', '4'] };
    await bar.initFilterBar(wiTeacher, 'wi');
    expect([...bar.getJaarlagFilter()]).toEqual(['OB']);
  });

  it('the admin\'s "Wis filters" sets the Vak back to every vak', async () => {
    await bar.initFilterBar({ id: 'admin', isAdmin: true } as never, null);
    bar.groupsFor('groepen', true); // the admin has the Vak group
    bar.clearFilters();
    expect(bar.getAdminSubjectFilter()).toBeNull();
    expect(bar.getJaarlagFilter().size).toBe(6);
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

  it('a logout clears the observatie choice and the vak scope for the next user', async () => {
    await bar.initFilterBar(natTeacher, 'nat');
    bar.resetFilterBar();
    expect(bar.getObservatieFilter()).toBeNull();
    expect(bar.getAlleVakken()).toBe(false);
    expect(bar.getToetstypeFilter()).toBe('alle');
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
