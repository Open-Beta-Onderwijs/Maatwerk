// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  gutterSupported,
  installScrollbarGutter,
  measureScrollbarWidth,
  resetGutterSupport,
} from './scrollbar-gutter';

function fakeBar(width: number) {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100 - width);
}

describe('scrollbar gutter (decision 160)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetGutterSupport();
    const root = document.documentElement;
    root.classList.remove('sg-fallback', 'sg-fits');
    root.style.removeProperty('--scrollbar-w');
  });

  it('measures the scrollbar and leaves no probe behind', () => {
    fakeBar(15);
    expect(measureScrollbarWidth()).toBe(15);
    expect(document.body.children).toHaveLength(0);
  });

  it('does nothing where scrollbar-gutter is supported', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    fakeBar(15);
    expect(gutterSupported()).toBe(true);
    installScrollbarGutter();
    expect(document.documentElement.classList.contains('sg-fallback')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('falls back to padding while the page fits; overlay scrollbars need nothing', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
      },
    );
    fakeBar(0);
    installScrollbarGutter();
    expect(document.documentElement.classList.contains('sg-fallback')).toBe(false);

    vi.restoreAllMocks();
    fakeBar(17);
    installScrollbarGutter();
    const root = document.documentElement;
    expect(root.classList.contains('sg-fallback')).toBe(true);
    expect(root.style.getPropertyValue('--scrollbar-w')).toBe('17px');
    // jsdom: scrollHeight and clientHeight are 0, so the page "fits"
    expect(root.classList.contains('sg-fits')).toBe(true);
    vi.unstubAllGlobals();
  });
});
