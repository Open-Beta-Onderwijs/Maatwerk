// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from '../theme';
import { followParentLook, revealLoadedFrames } from './frame-look';

describe('the look of a frame (review 1.0 M18)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.accent;
  });

  it("takes the main window's look, and follows it until the frame closes", () => {
    const parentDoc = document.implementation.createHTMLDocument();
    vi.spyOn(window, 'parent', 'get').mockReturnValue({ document: parentDoc } as never);
    applyLook({ theme: 'dark', accent: 'geel' }, parentDoc.documentElement);
    followParentLook();
    const own = document.documentElement.dataset;
    expect({ ...own }).toEqual({ theme: 'dark', accent: 'geel' });
    applyLook({ theme: 'light', accent: 'mint' }, parentDoc.documentElement);
    expect({ ...own }).toEqual({ theme: 'light', accent: 'mint' });
    window.dispatchEvent(new Event('pagehide'));
    applyLook({ theme: 'dark', accent: 'rood' }, parentDoc.documentElement);
    expect({ ...own }).toEqual({ theme: 'light', accent: 'mint' });
  });

  it('leaves a page without a parent alone', () => {
    followParentLook();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('marks a frame once it loaded', () => {
    revealLoadedFrames();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    delete frame.dataset.loaded;
    frame.dispatchEvent(new Event('load'));
    expect(frame.dataset.loaded).toBe('');
    frame.remove();
  });
});
