// SPDX-License-Identifier: AGPL-3.0-or-later

// Ultrareview 1.0 U5: a queued score save that fails after the logout must not leave a student's
// name on the screen for the next user of a shared PC.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Student } from '../../domain/types';

const persistentError = vi.hoisted(() => vi.fn<(text: string) => void>());
vi.mock('../../shell/toast', () => ({ persistentError, toast: vi.fn() }));
vi.mock('../../presence', () => ({ markEdit: vi.fn() }));

import { backendLogoutDone, logoutAfterSaves, saveCell } from './session';

const student = { id: '900001', voornaam: 'Noor', achternaam: 'Jansen' } as Student;

beforeEach(() => {
  persistentError.mockClear();
});

describe('a score save that fails', () => {
  it('names the student while the teacher is logged in', async () => {
    await saveCell(student, 1, () => Promise.reject(new Error('Bezet.')));
    expect(persistentError.mock.calls[0]![0]).toContain('Noor Jansen');
  });

  it.each([new Error('Bezet.'), Object.assign(new Error('conflict'), { code: 'conflict' })])(
    'after the logout: said without a name (%s)',
    async (error) => {
      const logout = vi.fn(async () => {});
      let fail = () => {};
      const run = saveCell(
        student,
        1,
        () => new Promise((_, reject) => (fail = () => reject(error))),
      );
      logoutAfterSaves(logout);
      await Promise.resolve();
      fail();
      await expect(run).resolves.toBeUndefined();
      await backendLogoutDone();
      expect(logout).toHaveBeenCalledOnce();
      expect(persistentError).toHaveBeenCalledOnce();
      expect(persistentError.mock.calls[0]![0]).not.toMatch(/Noor|Jansen|900001/);
      // The next session reports as before.
      await saveCell(student, 1, () => Promise.reject(new Error('Bezet.')));
      expect(persistentError.mock.calls[1]![0]).toContain('Noor Jansen');
    },
  );
});
