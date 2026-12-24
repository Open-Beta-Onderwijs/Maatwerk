// SPDX-License-Identifier: AGPL-3.0-or-later

// The demo starts with Schoolsoort on Havo (M3 decision 116), so there are fewer groepen, toetsen
// and leerlingen to look at first. The app itself starts at "Alle". It is the saved choice of every
// user, as the app keeps it: the chip shows it, and Wis filters or another choice replaces it.

import type { MockApi } from '../bridge/mock/mock-api';
import { KLAS_OPTIONS } from '../shell/filter-labels';
import type { FilterState } from '../store/types';

const START = 'Havo';

export function startWithHavo(mock: MockApi): void {
  const one = (path: string) =>
    JSON.parse(mock.peekFiles(path)[0]?.text ?? '{}') as { schoolsoort?: string[] };
  const filters: FilterState = {
    schoolsoorten: one('school.json').schoolsoort ?? [],
    jaarlagen: KLAS_OPTIONS.map((o) => o.key),
    eigenOnly: false,
    lijsten: { schoolsoort: START, vak: '', eigen: false },
  };
  const ids = mock
    .peekFiles('gebruikers/')
    .map(({ path }) => path.replace(/^gebruikers\/(.+)\.json$/, '$1'));
  void mock.writeLocalSession({
    filtersByUser: Object.fromEntries(ids.map((id) => [id, filters])),
  });
}
