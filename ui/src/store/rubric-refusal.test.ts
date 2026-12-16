// SPDX-License-Identifier: AGPL-3.0-or-later

// Ultrareview 1.0 U3: a rubric save or delete the backend refuses gives the teacher's text, never
// the bare code (`locked`).

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { backendError } from '../bridge/errors';
import type { Rubric } from '../domain/rubric';

const IN_USE = 'Het bestand is op dit moment in gebruik. Probeer het zo opnieuw.';

beforeAll(async () => {
  await import('./index');
}, 30_000);

afterEach(() => {
  vi.unstubAllGlobals();
});

function refusing(error: unknown) {
  const refuse = () => Promise.reject(error);
  vi.stubGlobal('window', {
    maatwerk: {
      readJsonVersioned: async () => ({ data: null, hash: null }),
      writeJson: refuse,
      deleteFile: refuse,
    },
  });
}

describe('a refused rubric', () => {
  it('in use: the Dutch text', async () => {
    const { Store } = await import('./index');
    refusing(backendError('locked', 'rubrics/r.json: locked'));
    const rubric = { id: 'r', subject: 'nat' } as Rubric;
    await expect(Store.upsertRubric(rubric, 'nat')).rejects.toMatchObject({
      code: 'refused',
      message: IN_USE,
    });
    await expect(Store.deleteRubric('r', 'nat')).rejects.toMatchObject({
      code: 'refused',
      message: IN_USE,
    });
  });

  it("the core's own text stays", async () => {
    const { Store } = await import('./index');
    refusing(backendError('edit_locked', 'Deze rubric is in gebruik bij PO 1.'));
    await expect(Store.deleteRubric('r', 'nat')).rejects.toMatchObject({
      message: 'Deze rubric is in gebruik bij PO 1.',
    });
  });
});
