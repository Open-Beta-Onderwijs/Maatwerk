// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { BANNER_TEXT, DOWNLOAD_URL, mountDemoBanner } from './banner';

describe('demo banner (M1.1b)', () => {
  it('says the data is made up and links to the download in a new tab', () => {
    const bar = mountDemoBanner();
    expect(bar.parentElement).toBe(document.body);
    expect(bar.textContent).toContain(BANNER_TEXT);
    const link = bar.querySelector('a')!;
    expect(link.getAttribute('href')).toBe(DOWNLOAD_URL);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    bar.remove();
  });
});
