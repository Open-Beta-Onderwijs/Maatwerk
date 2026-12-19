// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { installDownloads } from './downloads';

describe('"Opslaan als" in the demo (review M1.1 m3)', () => {
  it('downloads the text and names only the file, no path of a computer', async () => {
    const saved: [string, string][] = [];
    const mock = {
      saveTextAs: async (name: string, content: string) => {
        saved.push([name, content]);
        return `C:\\Users\\docent\\Documents\\${name}`;
      },
    };
    URL.createObjectURL = vi.fn(() => 'blob:demo');
    URL.revokeObjectURL = vi.fn();
    const clicks: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicks.push({ href: this.href, download: this.download });
    });
    installDownloads(mock);
    await expect(mock.saveTextAs('cijfers.csv', 'a;b')).resolves.toBe('cijfers.csv');
    expect(saved).toEqual([['cijfers.csv', 'a;b']]);
    expect(clicks).toEqual([{ href: 'blob:demo', download: 'cijfers.csv' }]);
  });
});
