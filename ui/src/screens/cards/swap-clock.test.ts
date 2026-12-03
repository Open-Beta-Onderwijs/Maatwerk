// SPDX-License-Identifier: AGPL-3.0-or-later

// The "laatste / SE" swap of the student cards (spec 4.3) runs on one clock for every card: an
// attribute on <html> flips every 4,5 s and CSS cross-fades (perf hotfix 0.24.1: syncing a CSS
// animation per card took seconds on a full Leerlingen list).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GROUP_SWAP_HALF_MS,
  SWAP_HALF_MS,
  TICK_MS,
  startSwapClock,
  stopSwapClock,
} from './swap-clock';

const root = { dataset: {} as Record<string, string> };

beforeEach(() => {
  vi.useFakeTimers();
  root.dataset = {};
  vi.stubGlobal('document', { documentElement: root, hidden: false });
});
afterEach(() => {
  stopSwapClock();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the swap clock', () => {
  it('shows "laatste" first, then flips every half cycle', () => {
    startSwapClock();
    expect(root.dataset.cardSwap).toBe('a');
    vi.advanceTimersByTime(SWAP_HALF_MS);
    expect(root.dataset.cardSwap).toBe('b');
    vi.advanceTimersByTime(SWAP_HALF_MS);
    expect(root.dataset.cardSwap).toBe('a');
  });

  it('is one clock, however often it is started', () => {
    startSwapClock();
    startSwapClock();
    vi.advanceTimersByTime(SWAP_HALF_MS);
    expect(root.dataset.cardSwap).toBe('b');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('rests while the window is hidden', () => {
    startSwapClock();
    (document as unknown as { hidden: boolean }).hidden = true;
    vi.advanceTimersByTime(SWAP_HALF_MS);
    expect(root.dataset.cardSwap).toBe('a');
  });

  it('is half of the 9 s cycle', () => {
    expect(SWAP_HALF_MS).toBe(4500);
  });

  it('fades the group cards at 1,5 times the interval, on the same timer (decision 97)', () => {
    expect(GROUP_SWAP_HALF_MS).toBe(6750);
    expect(TICK_MS).toBe(2250);
    startSwapClock();
    expect(root.dataset.groupSwap).toBe('a');
    vi.advanceTimersByTime(SWAP_HALF_MS);
    expect([root.dataset.cardSwap, root.dataset.groupSwap]).toEqual(['b', 'a']);
    vi.advanceTimersByTime(GROUP_SWAP_HALF_MS - SWAP_HALF_MS - 1);
    expect(root.dataset.groupSwap).toBe('a');
    vi.advanceTimersByTime(1);
    expect(root.dataset.groupSwap).toBe('b');
    vi.advanceTimersByTime(GROUP_SWAP_HALF_MS);
    expect(root.dataset.groupSwap).toBe('a');
    // 13,5 s: the student cards flipped three times, the group cards twice.
    expect(root.dataset.cardSwap).toBe('b');
    expect(vi.getTimerCount()).toBe(1);
  });
});
