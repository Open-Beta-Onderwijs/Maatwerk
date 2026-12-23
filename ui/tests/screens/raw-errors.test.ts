// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { backendError } from '../../src/bridge/errors';
import { snapshotListCard } from '../../src/screens/instellingen/form';
import { wireCsvExample } from '../../src/utils/csv-example';

const io = backendError('io', 'cannot open C:/data/snapshots');

describe("a toast never shows the backend's own English text (55b.1)", () => {
  it('Aanwezige snapshots › Map openen', async () => {
    const toast = vi.fn();
    const card = await snapshotListCard(
      { listSnapshots: async () => [], openDataFolder: () => Promise.reject(io) },
      toast,
    );
    [...card.querySelectorAll('button')].find((b) => b.textContent === 'Map openen')!.click();
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0]![0]).toMatch(/^Map openen mislukt: Het bestand kon niet worden/);
  });

  it('Voorbeeld opslaan…', async () => {
    const toast = vi.fn();
    const root = document.createElement('div');
    root.innerHTML = '<button data-action="save-csv-example"></button>';
    const api = { saveTextAs: () => Promise.reject(io) };
    wireCsvExample(root, { file: 'x.csv', text: 'A' }, api, toast);
    root.querySelector('button')!.click();
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0]![0]).toMatch(/^Het bestand kon niet worden/);
  });
});
