// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// Review 48 M4: the thread list is read once per change, however many parts ask for it.

import { describe, expect, it, vi } from 'vitest';
import { announceRead } from './signals';
import { onThreadsChanged, threadList } from './threads';

describe('the shared thread list', () => {
  it('shares one call until a read in this window invalidates it', async () => {
    const berichtenThreads = vi.fn(async () => []);
    (window as unknown as { maatwerk: unknown }).maatwerk = { berichtenThreads };
    const seen = vi.fn();
    const off = onThreadsChanged(seen);
    await Promise.all([threadList(), threadList(), threadList()]);
    expect(berichtenThreads).toHaveBeenCalledTimes(1);
    announceRead('toets_2025-2026_t1');
    expect(seen).toHaveBeenCalledTimes(1);
    await threadList();
    expect(berichtenThreads).toHaveBeenCalledTimes(2);
    off();
  });

  it('does not keep a failed read', async () => {
    let fail = true;
    const berichtenThreads = vi.fn(async () => {
      if (fail) throw new Error('weg');
      return [];
    });
    (window as unknown as { maatwerk: unknown }).maatwerk = { berichtenThreads };
    announceRead('x'); // drop what the first test left
    await expect(threadList()).rejects.toThrow('weg');
    fail = false;
    await expect(threadList()).resolves.toEqual([]);
    expect(berichtenThreads).toHaveBeenCalledTimes(2);
  });
});
