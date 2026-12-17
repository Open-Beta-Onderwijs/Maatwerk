// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 217 (step 55a.3): where an observatie is used comes from the core's scopes-only
// usage command, plus the loaded tests and rubrics; a failed read fails closed (review 37 m2).

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { backendError } from '../bridge/errors';

beforeAll(async () => {
  await import('./index');
}, 30_000);

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Store.loadObsUsage', () => {
  it('reads the usage of every vak through the core, without any exam or rubric file', async () => {
    const bridge = {
      observatieUsage: vi.fn(async () => ({
        usage: {
          o1: {
            tests: [{ jaarlaag: '4', schoolsoort: ['havo'], subject: 'bio', variants: [] }],
            rubrics: [],
          },
          o2: { tests: [], rubrics: [{ jaarlagen: ['5'], schoolsoort: [], subject: 'schk' }] },
        },
        complete: true,
      })),
      readAllJson: vi.fn(async () => []),
    };
    vi.stubGlobal('window', { maatwerk: bridge });
    const { Store } = await import('./index');
    await Store.loadObsUsage();
    expect(bridge.readAllJson).not.toHaveBeenCalled();
    expect(Store.obsUsageIncomplete()).toBe(false);
    expect(Store.obsIsUsedInAnyExam('o1')).toBe(true);
    expect(Store.obsIsUsedInAnyRubric('o1')).toBe(false);
    expect(Store.obsIsUsedInAnyRubric('o2')).toBe(true);
    expect(Store.obsIsUsedInAnyExam('o3')).toBe(false);
    expect(Store.obsLinkScopes('o1').tests).toEqual([
      { jaarlaag: '4', schoolsoort: ['havo'], subject: 'bio', variants: [] },
    ]);
  });

  it('marks the usage incomplete when the core refuses or fails', async () => {
    const bridge = {
      observatieUsage: vi.fn(async () => {
        throw backendError('forbidden', 'Niet ingelogd.');
      }),
    };
    vi.stubGlobal('window', { maatwerk: bridge });
    const { Store } = await import('./index');
    await Store.loadObsUsage();
    expect(Store.obsUsageIncomplete()).toBe(true);
  });
});
