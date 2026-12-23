// SPDX-License-Identifier: AGPL-3.0-or-later

// The vakken and secties the unit tests read (1.3): those of the fixtures (tools/fixtures).

import { schoolVakken } from '../../tools/fixtures/vakken.mjs';
import { setVakSources, type VakSchool } from '../src/domain/vakken';

export const TEST_SCHOOL = schoolVakken({
  schoolsoorten: ['Havo', 'Vwo', 'Gymnasium'],
  secties: ['bio', 'nat', 'schk', 'wi'],
  combinaties: { wi: { schoolsoorten: [['Vwo', 'Gymnasium']], vakken: [['1024', '1026']] } },
}) as VakSchool;

export function useTestSchool(): void {
  setVakSources({ school: () => TEST_SCHOOL });
}
