// SPDX-License-Identifier: AGPL-3.0-or-later

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_SCHOOL } from '../../tests/test-school';
import { MockApi } from '../bridge/mock/mock-api';
import {
  forgetFilters,
  getJaarlagFilter,
  getTabFilter,
  loadFilters,
  resetFiltersToAll,
} from '../shell/filter-state';
import { setVakSources } from '../domain/vakken';
import { startWithHavo } from './start-filters';

const LISTS = ['leerlingen', 'groepen', 'toetsen'] as const;

describe('the filters the demo starts with (M3 decision 116)', () => {
  let mock: MockApi;
  beforeEach(() => {
    const text = (v: object) => ({ text: JSON.stringify(v) });
    mock = new MockApi({
      files: {
        'config.json': text({ activeYear: '2026-2027' }),
        'school.json': text({ naam: 'Demoschool', schoolsoort: ['Havo', 'Vwo', 'Gymnasium'] }),
        'gebruikers/docent.json': text({ id: 'docent' }),
        'gebruikers/admin.json': text({ id: 'admin', isAdmin: true }),
      },
      dirs: [],
    });
    vi.stubGlobal('window', { maatwerk: mock });
    forgetFilters();
    // The Store, imported with the filters, reads its own school.json.
    const schoolsoort = ['Havo', 'Vwo', 'Gymnasium'];
    setVakSources({ school: () => ({ ...TEST_SCHOOL, schoolsoort }) });
  });

  it('every user of the demo starts at Havo, on the three tabs; Wis filters clears it', async () => {
    startWithHavo(mock);
    for (const user of [{ id: 'docent' }, { id: 'admin', isAdmin: true }]) {
      await loadFilters(user as never, user.isAdmin ? null : 'wi');
      for (const tab of LISTS)
        expect(getTabFilter(tab)).toMatchObject({ schoolsoort: { key: 'Havo' }, vak: null });
      expect(getJaarlagFilter().size).toBe(6);
      resetFiltersToAll('toetsen');
      for (const tab of LISTS) expect(getTabFilter(tab).schoolsoort).toBeNull();
    }
  });

  it('without the demo a user starts at "Alle"', async () => {
    await loadFilters({ id: 'docent' } as never, 'wi');
    for (const tab of LISTS) expect(getTabFilter(tab).schoolsoort).toBeNull();
  });
});
