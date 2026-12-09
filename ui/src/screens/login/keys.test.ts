// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The login's keyboard (review 49 m4): one Tab stop per line, arrows within a line, ↑ ↓ by
// position in a wrapped line, and the letter jump. jsdom has no layout: the rects are stubbed.

import { beforeEach, describe, expect, it } from 'vitest';
import { wireLoginKeys } from './keys';

let panel: HTMLElement;

function tiles(line = 'docenten'): HTMLElement[] {
  return [...panel.querySelectorAll<HTMLElement>(`[data-line="${line}"] .login-user`)];
}

function press(key: string, extra: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra });
  (document.activeElement as HTMLElement).dispatchEvent(e);
  return e;
}

/** Lays the line's tiles out in rows of `perRow`, 100 px wide and 120 px high. */
function layOut(perRow: number, line = 'docenten'): void {
  tiles(line).forEach((t, i) => {
    const left = (i % perRow) * 100;
    const top = Math.floor(i / perRow) * 120;
    t.getBoundingClientRect = () =>
      ({ left, top, width: 100, height: 110, right: left + 100, bottom: top + 110 }) as DOMRect;
  });
}

beforeEach(() => {
  const names = ['Jan', 'Émile', 'Jan', 'Anna', 'Bert', 'jaap', 'Carla'];
  document.body.innerHTML = `<div class="login-users">
    <div data-line="docenten">${names
      .map(
        (n, i) =>
          `<button class="login-user" tabindex="${i ? -1 : 0}"><span class="badge-name">${n}</span></button>`,
      )
      .join('')}</div>
    <div data-line="tweede"><button class="login-user" tabindex="0"><span class="badge-name">Gast</span></button><button class="login-user" tabindex="-1"><span class="badge-name">Beheer</span></button></div>
  </div>`;
  panel = document.querySelector('.login-users')!;
  wireLoginKeys(panel);
  tiles()[0]!.focus();
});

describe('login keys', () => {
  it('← → move within the line without wrapping; Home and End', () => {
    const t = tiles();
    press('ArrowLeft');
    expect(document.activeElement).toBe(t[0]);
    press('ArrowRight');
    expect(document.activeElement).toBe(t[1]);
    press('End');
    expect(document.activeElement).toBe(t[6]);
    press('ArrowRight');
    expect(document.activeElement).toBe(t[6]);
    press('Home');
    expect(document.activeElement).toBe(t[0]);
  });

  it('the focused tile is the line Tab stop; the other line keeps its own', () => {
    const t = tiles();
    press('ArrowRight');
    press('ArrowRight');
    expect(t.map((x) => x.getAttribute('tabindex'))).toEqual([
      '-1',
      '-1',
      '0',
      '-1',
      '-1',
      '-1',
      '-1',
    ]);
    expect(tiles('tweede').map((x) => x.getAttribute('tabindex'))).toEqual(['0', '-1']);
  });

  it('a letter goes to the next tile with that first letter, wrapping, any case or accent', () => {
    const t = tiles();
    press('j');
    expect(document.activeElement).toBe(t[2]);
    press('J');
    expect(document.activeElement).toBe(t[5]); // "jaap", lower case
    press('j');
    expect(document.activeElement).toBe(t[0]); // wraps
    press('e');
    expect(document.activeElement).toBe(t[1]); // É
    press('é');
    expect(document.activeElement).toBe(t[1]); // the only one: stays
  });

  it('a letter nobody starts with stays put; a modifier or a digit is left alone', () => {
    expect(press('z').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(tiles()[0]);
    expect(press('a', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press('1').defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(tiles()[0]);
  });

  it('↓ ↑ go to the nearest tile in the row below / above; none there: stay', () => {
    layOut(3); // rows: 0 1 2 / 3 4 5 / 6
    const t = tiles();
    t[1]!.focus();
    press('ArrowDown');
    expect(document.activeElement).toBe(t[4]);
    press('ArrowDown');
    expect(document.activeElement).toBe(t[6]); // the last row has one tile: the nearest
    press('ArrowDown');
    expect(document.activeElement).toBe(t[6]);
    press('ArrowUp');
    expect(document.activeElement).toBe(t[3]); // nearest to the left edge's centre
    press('ArrowUp');
    press('ArrowUp');
    expect(document.activeElement).toBe(t[0]);
  });
});
