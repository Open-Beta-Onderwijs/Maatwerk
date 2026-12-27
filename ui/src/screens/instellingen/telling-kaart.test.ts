// SPDX-License-Identifier: AGPL-3.0-or-later

// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../shell/toast', () => ({ toast: vi.fn() }));
vi.mock('../../components/button', () => ({ reportSave: vi.fn() }));

import { tellingKaart, voorbeeld } from './telling-kaart';

describe('the example of the card', () => {
  // The numbers that the user approved (M5 decision 143).
  it('is calculated with the choice', () => {
    expect(voorbeeld('verdeeld')).toBe('Kettingregel 75%, Raaklijnen 50%');
    expect(voorbeeld('vol')).toBe('Kettingregel 67%, Raaklijnen 50%');
  });
});

// Review M5.9 n2.
it('nothing else can be chosen while a choice is saved', async () => {
  let los!: (fout?: Error) => void;
  const bewaar = vi.fn(
    () => new Promise<void>((ok, nee) => (los = (fout) => (fout ? nee(fout) : ok()))),
  );
  const kaart = tellingKaart('verdeeld', true, bewaar);
  document.body.replaceChildren(kaart);
  const [verdeeld, vol] = kaart.querySelectorAll('input');
  vol!.focus();
  vol!.click();
  expect([verdeeld!.disabled, vol!.disabled]).toEqual([true, true]);
  los(new Error('bezet'));
  await vi.waitFor(() => expect(vol!.disabled).toBe(false));
  expect(verdeeld!.checked).toBe(true);
  expect(document.activeElement).toBe(vol);
  expect(bewaar).toHaveBeenCalledTimes(1);
});
