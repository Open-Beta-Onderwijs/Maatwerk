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
