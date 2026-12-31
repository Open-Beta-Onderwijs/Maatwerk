// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest';
import { toastBottom } from './toast-place';

const rect = (left: number, right: number, top: number, bottom: number) => ({
  left,
  right,
  top,
  bottom,
});
/** A toast of 380 x 60 px in a window of 1024 x 700. */
const toast = rect(620, 1000, 616, 676);

it('stays in the corner without a bar, or beside, above or under one', () => {
  expect(toastBottom(toast, null, 700)).toBe(24);
  expect(toastBottom(toast, rect(300, 600, 600, 660), 700)).toBe(24);
  expect(toastBottom(toast, rect(300, 900, 400, 460), 700)).toBe(24);
  expect(toastBottom(toast, rect(300, 900, 690, 740), 700)).toBe(24);
});

it('stands above a bar in the corner, wherever the toasts are at that moment', () => {
  const bar = rect(20, 1004, 630, 690);
  expect(toastBottom(toast, bar, 700)).toBe(78);
  expect(toastBottom(rect(620, 1000, 562, 622), bar, 700)).toBe(78);
});
