// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { forbiddenModules } from '../vite/demo-guard';

const IDS = [
  'C:/repo/ui/src/main.ts',
  'C:\\repo\\ui\\src\\demo\\banner.ts',
  '/repo/ui/src/bridge/mock/mock-api.ts',
];

describe('demo guard (M1.1b)', () => {
  it('the app build may bundle neither the demo nor the mock', () => {
    expect(forbiddenModules('production', IDS)).toEqual(IDS.slice(1));
  });

  it('the mock build may bundle the mock, not the demo', () => {
    expect(forbiddenModules('mock', IDS)).toEqual([IDS[1]]);
  });

  it('the demo build may bundle both', () => {
    expect(forbiddenModules('demo', IDS)).toEqual([]);
  });
});
