// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// Review 1.0 m53 (09 m4): Toets bewerken on an exam a colleague just deleted returns with a
// message instead of throwing a SyntaxError (the generic "Er ging iets onverwachts mis").

import { beforeAll, describe, expect, it, vi } from 'vitest';

const toast = vi.fn();
vi.mock('../shell/toast', () => ({ toast, persistentError: vi.fn() }));
vi.mock('../shell/year-selects', () => ({
  yearSelects: () => ({ toetsenYear: { getValue: () => '2026-2027' } }),
}));
vi.mock('../store', () => ({
  Store: {
    getConfig: async () => ({ activeYear: '2026-2027' }),
    loadYear: async () => {},
    getExams: async () => [{ id: 'other' }],
    examHasScores: vi.fn(async () => false),
  },
}));

// The first import transforms the modal's whole module graph (slow on a cold cache).
let openExamModal: typeof import('./toets-edit').openExamModal;
beforeAll(async () => {
  ({ openExamModal } = await import('./toets-edit'));
}, 60_000);

describe('openExamModal', () => {
  it('an exam that is gone: a message, no error, no dialog', async () => {
    await expect(openExamModal('gone')).resolves.toBeUndefined();
    expect(toast).toHaveBeenCalledWith('Deze toets bestaat niet meer.', 'info');
    expect(document.querySelector('.dlg')).toBeNull();
  });
});
