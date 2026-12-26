// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest';
import { passend } from './fit-onderwerpen';

it('as many chips as fit, with room for the count while some are left', () => {
  expect(passend([100, 100], 204)).toBe(2);
  expect(passend([100, 100], 203)).toBe(1);
  // Two would fit, but not with "+1" after them.
  expect(passend([100, 100, 100], 230)).toBe(1);
  expect(passend([100, 100, 100], 238)).toBe(2);
  // A long one first: it gets an ellipsis.
  expect(passend([300, 20], 200)).toBe(1);
  expect(passend([], 200)).toBe(0);
});
