// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../shell/toast', () => ({ toast: vi.fn() }));
vi.mock('../../components/button', () => ({ reportSave: vi.fn() }));

import { voorbeeld } from './telling-kaart';

describe('the example of the card', () => {
  // The numbers that the user approved (M5 decision 143).
  it('is calculated with the choice', () => {
    expect(voorbeeld('verdeeld')).toBe('Kettingregel 75%, Raaklijnen 50%');
    expect(voorbeeld('vol')).toBe('Kettingregel 67%, Raaklijnen 50%');
  });
});
