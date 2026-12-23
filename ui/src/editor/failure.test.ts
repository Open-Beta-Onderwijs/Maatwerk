// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { UNEXPECTED_MESSAGE } from '../bridge/errors';
import { failureText } from './failure';

describe("the editor's status line after a failure (55b.1)", () => {
  it('shows what the main window answered, which is already for the teacher', () => {
    const answer = Object.assign(new Error('Vol: de schijf.'), { code: 'save_failed' });
    expect(failureText(answer)).toBe('Vol: de schijf.');
  });

  it('does not show a script error', () => {
    expect(failureText(new TypeError("reading 'state' of undefined"))).toBe(UNEXPECTED_MESSAGE);
    expect(failureText('unknown command')).toBe(UNEXPECTED_MESSAGE);
  });
});
