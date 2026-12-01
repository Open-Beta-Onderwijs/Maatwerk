// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  READ_ONLY_SAVE_TEXT,
  isReadOnlyError,
  readOnlyBannerText,
  readOnlyError,
} from './read-only';

describe('read-only (minimum app version)', () => {
  it('recognises a read-only refusal', () => {
    expect(isReadOnlyError(readOnlyError())).toBe(true);
    expect(isReadOnlyError({ code: 'read_only', message: 'x' })).toBe(true);
    expect(isReadOnlyError('read_only')).toBe(true);
    expect(isReadOnlyError({ code: 'conflict' })).toBe(false);
    expect(isReadOnlyError(new Error('read_only'))).toBe(false);
    expect(isReadOnlyError(null)).toBe(false);
  });

  it('Dutch texts name both versions', () => {
    expect(readOnlyBannerText('0.9.0', '0.6.0')).toContain('Maatwerk 0.9.0 of nieuwer');
    expect(readOnlyBannerText('0.9.0', '0.6.0')).toContain('deze versie: 0.6.0');
    expect(READ_ONLY_SAVE_TEXT).toMatch(/^Niet opgeslagen/);
  });
});
