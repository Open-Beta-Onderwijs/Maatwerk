// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { KEEP_FREE_PX, PREVIEW_WIDTH, clampPreviewWidth, nextZoom } from './review-layout';

describe('Voorstel bekijken layout (hotfix, decision 117)', () => {
  it('keeps the preview between its minimum and what leaves the hunks their room', () => {
    expect(clampPreviewWidth(100, 1600)).toBe(PREVIEW_WIDTH.min);
    expect(clampPreviewWidth(600.4, 1600)).toBe(600);
    expect(clampPreviewWidth(5000, 1600)).toBe(1600 - KEEP_FREE_PX);
    // A window too narrow for both: the minimum wins.
    expect(clampPreviewWidth(500, 700)).toBe(PREVIEW_WIDTH.min);
    // Not laid out yet: no upper bound.
    expect(clampPreviewWidth(900, 0)).toBe(900);
  });

  it('zooms in and out by steps and stays at the ends', () => {
    expect(nextZoom(100, 1)).toBe(125);
    expect(nextZoom(100, -1)).toBe(75);
    expect(nextZoom(300, 1)).toBe(300);
    expect(nextZoom(50, -1)).toBe(50);
    // A level between the steps goes to the next step.
    expect(nextZoom(110, 1)).toBe(125);
    expect(nextZoom(110, -1)).toBe(100);
  });
});
