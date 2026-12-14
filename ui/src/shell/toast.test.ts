// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { clearPersistent, persistentError } from './toast';

describe('persistent toasts', () => {
  it('a logout clears them all (review 1.0 m9: a score error names a student)', () => {
    persistentError('Score niet opgeslagen (Anna).');
    persistentError('Ongeldige score', 'cell:1');
    expect(document.querySelectorAll('.toast-persistent')).toHaveLength(2);
    clearPersistent();
    expect(document.querySelectorAll('.toast-persistent')).toHaveLength(0);
  });
});
