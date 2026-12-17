// SPDX-License-Identifier: AGPL-3.0-or-later

// Ultrareview 1.0 U4: the exam is saved already, so a failed removal is reported and offered
// again instead of thrown (the dialog would stay open with the old revision).

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { confirmDialog, persistentError, remove } = vi.hoisted(() => ({
  confirmDialog: vi.fn<(text: string) => Promise<boolean>>(async () => false),
  persistentError: vi.fn<(text: string) => void>(),
  remove: vi.fn<(obsId: string, examId: string, year: string) => Promise<void>>(async () => {}),
}));
vi.mock('../components/dialog', () => ({ confirmDialog }));
vi.mock('../shell/toast', () => ({ persistentError }));
vi.mock('../store', () => ({
  Store: {
    removeObsFromExamScores: remove,
    getObservatiesSync: () => [{ id: 'o1', naam: 'Rekenfout' }],
  },
}));

import { removeObsIndications } from './obs-removal';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('removeObsIndications', () => {
  it('every observatie from every attempt, without a word when it works', async () => {
    await removeObsIndications(['o1', 'o2'], ['e', 'e-h'], '2026-2027');
    expect(remove.mock.calls.map((c) => c.slice(0, 2))).toEqual([
      ['o1', 'e'],
      ['o1', 'e-h'],
      ['o2', 'e'],
      ['o2', 'e-h'],
    ]);
    expect(confirmDialog).not.toHaveBeenCalled();
  });

  it('a failure is offered again, for what failed only', async () => {
    remove.mockRejectedValueOnce(new Error('Bezet.'));
    confirmDialog.mockResolvedValueOnce(true);
    await removeObsIndications(['o1'], ['e', 'e-h'], '2026-2027');
    expect(remove.mock.calls.map((c) => c[1])).toEqual(['e', 'e-h', 'e']);
    expect(persistentError).not.toHaveBeenCalled();
  });

  it('a failure the teacher leaves is said, never thrown', async () => {
    remove.mockRejectedValueOnce(new Error('Bezet.'));
    await expect(removeObsIndications(['o1'], ['e'], '2026-2027')).resolves.toBeUndefined();
    expect(persistentError).toHaveBeenCalledWith(
      'De toets is opgeslagen, maar niet alle indicaties van Rekenfout zijn uit de scores verwijderd. Bezet.',
    );
  });
});
