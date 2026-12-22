// SPDX-License-Identifier: AGPL-3.0-or-later

// Same environment the goldens were captured in (docs/testing.md, "Test
// environment"): TZ Europe/Amsterdam, Dutch default collation, clock frozen at
// 2026-03-02T10:00 local.

import { freezeClock, setupEnvironment } from '../../tests/support/environment.mjs';
import { useTestSchool } from './test-school';

setupEnvironment();
freezeClock();

// The vakken of the tests (1.3). A test that loads the Store reads the Store's `school.json`
// instead (`store/catalog.ts`), or calls this again after its imports.
useTestSchool();
