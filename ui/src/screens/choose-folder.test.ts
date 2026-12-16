// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it, vi } from 'vitest';
import type { ChosenFolder } from '../bridge/api';
import { backendError } from '../bridge/errors';
import { CHOOSE_TEXT, chooseAndRestart } from './choose-folder';
import { canChooseOther } from './startup-error';

/** A stand-in for the status paragraph (the unit tests run without a DOM). */
function statusEl(): HTMLElement {
  const classes = new Set<string>();
  const el = {
    textContent: '',
    classList: {
      add: (c: string) => void classes.add(c),
      remove: (c: string) => void classes.delete(c),
      contains: (c: string) => classes.has(c),
    },
  };
  return el as unknown as HTMLElement;
}

function api(pick: () => Promise<ChosenFolder | null>) {
  return {
    chooseDataFolder: vi.fn(pick),
    startNewDataFolder: vi.fn(async () => 'E:/leeg'),
    restartApp: vi.fn(async () => {}),
  };
}

const folder = (dir: string): ChosenFolder => ({ dir, empty: false });

describe('choose the data folder (step 16a)', () => {
  it('restarts after a choice and shows the folder', async () => {
    const a = api(async () => folder('D:/OneDrive/Maatwerk/data'));
    const status = statusEl();
    const confirm = vi.fn(async () => true);
    expect(await chooseAndRestart(a, status, confirm)).toBe(true);
    expect(status.textContent).toBe(
      'Gegevensmap: D:/OneDrive/Maatwerk/data. Maatwerk start opnieuw…',
    );
    expect(a.restartApp).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
    expect(a.startNewDataFolder).not.toHaveBeenCalled();
  });

  // Review 1.0 M1: an empty folder may be a shared folder that has not synced yet.
  it('starts new data in an empty folder only after the confirmation', async () => {
    const empty = async () => ({ dir: 'E:/leeg', empty: true });
    const status = statusEl();
    const no = api(empty);
    const refuse = vi.fn(async () => false);
    expect(await chooseAndRestart(no, status, refuse)).toBe(false);
    expect(refuse).toHaveBeenCalledWith('E:/leeg');
    expect(no.startNewDataFolder).not.toHaveBeenCalled();
    expect(no.restartApp).not.toHaveBeenCalled();
    expect(status.textContent).toBe(CHOOSE_TEXT.emptyCancelled);

    const yes = api(empty);
    expect(await chooseAndRestart(yes, status, async () => true)).toBe(true);
    expect(yes.startNewDataFolder).toHaveBeenCalledOnce();
    expect(yes.restartApp).toHaveBeenCalledOnce();
    expect(status.textContent).toBe('Gegevensmap: E:/leeg. Maatwerk start opnieuw…');

    // It synced meanwhile: the Dutch refusal, no restart.
    const synced = api(empty);
    synced.startNewDataFolder.mockRejectedValue(
      backendError('invalid_argument', 'Deze map is niet meer leeg. Kies de map opnieuw.'),
    );
    expect(await chooseAndRestart(synced, status, async () => true)).toBe(false);
    expect(status.textContent).toBe('Deze map is niet meer leeg. Kies de map opnieuw.');
    expect(synced.restartApp).not.toHaveBeenCalled();
  });

  it('does nothing when the dialog is cancelled', async () => {
    const a = api(async () => null);
    const status = statusEl();
    expect(await chooseAndRestart(a, status)).toBe(false);
    expect(status.textContent).toBe('');
    expect(a.restartApp).not.toHaveBeenCalled();
  });

  it('shows the Dutch reason of a refused folder, never the English message (U2)', async () => {
    const status = statusEl();
    const refused = api(() =>
      Promise.reject(backendError('invalid_argument', 'Kies een lege map.')),
    );
    expect(await chooseAndRestart(refused, status)).toBe(false);
    expect(status.textContent).toBe('Kies een lege map.');
    expect(status.classList.contains('is-error')).toBe(true);
    const broken = api(() => Promise.reject(backendError('io', 'denied')));
    await chooseAndRestart(broken, status);
    expect(status.textContent).toMatch(/^Het bestand kon niet worden gelezen of opgeslagen/);
    expect(status.textContent).not.toContain('denied');
    expect(refused.restartApp).not.toHaveBeenCalled();
  });

  it('offers another folder only when this PC chose it or it is beside the program', () => {
    expect(canChooseOther('chosen')).toBe(true);
    expect(canChooseOther('besideApp')).toBe(true);
    expect(canChooseOther('env')).toBe(false);
    expect(canChooseOther('dev')).toBe(false);
    expect(canChooseOther(null)).toBe(false);
  });
});
