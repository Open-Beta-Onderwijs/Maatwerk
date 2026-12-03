// SPDX-License-Identifier: AGPL-3.0-or-later

// The "laatste / SE" swap of the student cards, years 4-6 (spec 4.3: all cards in sync), and the
// Rapport / SE fade of the upper-school group cards (step 46, decision 97). One clock for the
// whole app: `data-card-swap` on <html> flips between "a" and "b" every half cycle, and
// `data-group-swap` every 1,5 half cycles; cards.css cross-fades the two values. Every card follows
// the same attribute, so cards added later or scrolled into view are in step without any work per
// card.
//
// Perf hotfix 0.24.1: before, every card ran its own CSS animation and the app set each one's
// startTime through getAnimations(), a style computation per card (seconds on a full list).

/** Half of the 9 s cycle: each value shows ~3,8 s plus the 0,7 s cross-fade. */
export const SWAP_HALF_MS = 4500;

/** The group cards' interval against the student cards' (decision 97): the one constant. */
export const GROUP_SWAP_FACTOR = 1.5;

/** Half of the group cards' cycle: 6,75 s (whole milliseconds). */
export const GROUP_SWAP_HALF_MS = Math.round(SWAP_HALF_MS * GROUP_SWAP_FACTOR);

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * The clock's tick: the largest interval both halves are whole multiples of (4,5 s and 6,75 s:
 * 2,25 s, so 2 and 3 ticks), whatever the factor (review 46 m2). One timer drives both
 * attributes and they stay in a fixed phase to each other.
 */
export const TICK_MS = gcd(SWAP_HALF_MS, GROUP_SWAP_HALF_MS);
const CARD_TICKS = SWAP_HALF_MS / TICK_MS;
const GROUP_TICKS = GROUP_SWAP_HALF_MS / TICK_MS;

let timer: ReturnType<typeof setInterval> | null = null;
let ticks = 0;

const flip = (v: string | undefined) => (v === 'b' ? 'a' : 'b');

/**
 * Starts the clock (once; later calls do nothing). "laatste" and Rapport show first. It runs for
 * the life of the window once student or group cards were drawn, also on other screens and after
 * logout: an attribute write per tick at most, which only restyles the swap spans (review 33b n3).
 */
export function startSwapClock(): void {
  if (timer) return;
  const root = document.documentElement;
  root.dataset.cardSwap = 'a';
  root.dataset.groupSwap = 'a';
  ticks = 0;
  timer = setInterval(() => {
    // A hidden window has nothing to show. Skipped ticks are not caught up, so the phase may
    // shift; every card still follows the same attribute, so they stay in step (review 33b n4).
    if (document.hidden) return;
    ticks += 1;
    if (ticks % CARD_TICKS === 0) root.dataset.cardSwap = flip(root.dataset.cardSwap);
    if (ticks % GROUP_TICKS === 0) root.dataset.groupSwap = flip(root.dataset.groupSwap);
  }, TICK_MS);
}

/** Stops the clock (tests). */
export function stopSwapClock(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
