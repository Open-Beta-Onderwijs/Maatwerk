// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

// No modal in the test: the menu must not close at once (onModalCleanup runs fn without one).
vi.mock('../../shell/modals', () => ({ onModalCleanup: () => {} }));

const { showCellMenu } = await import('./cell-menu');

const key = (k: string, opts: KeyboardEventInit = {}) =>
  document.activeElement!.dispatchEvent(
    new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }),
  );

function setup() {
  const grid = document.createElement('div');
  grid.tabIndex = 0;
  document.body.append(grid);
  grid.focus();
  const ran: string[] = [];
  showCellMenu(10, 10, [
    { icon: '↺', label: 'Berekend cijfer herstellen', run: () => ran.push('herstel') },
    { icon: '✓', label: 'Waarschuwing negeren', run: () => ran.push('negeer') },
  ]);
  const items = [...document.querySelectorAll<HTMLElement>('.exam-menu-item')];
  return { grid, ran, items };
}

afterEach(() => {
  // An open menu's document listeners go with it.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  document.body.replaceChildren();
});

describe('showCellMenu keyboard (review 1.0 n45)', () => {
  it('focuses the first item; the arrows, Home and End move the focus', () => {
    const { items } = setup();
    expect(document.activeElement).toBe(items[0]);
    key('ArrowDown');
    expect(document.activeElement).toBe(items[1]);
    key('ArrowDown');
    expect(document.activeElement).toBe(items[0]);
    key('ArrowUp');
    expect(document.activeElement).toBe(items[1]);
    key('Home');
    expect(document.activeElement).toBe(items[0]);
    key('End');
    expect(document.activeElement).toBe(items[1]);
  });

  it('the arrows do not reach the grid below', () => {
    const { grid } = setup();
    const seen = vi.fn();
    grid.addEventListener('keydown', seen);
    document.addEventListener('keydown', seen);
    key('ArrowDown');
    expect(seen).not.toHaveBeenCalled();
  });

  it('an item runs on activation and the focus goes back to the grid', () => {
    const { grid, ran, items } = setup();
    key('ArrowDown');
    items[1]!.click();
    expect(ran).toEqual(['negeer']);
    expect(document.querySelector('.exam-menu')).toBeNull();
    expect(document.activeElement).toBe(grid);
  });

  it('Escape and Tab close the menu and give the focus back', () => {
    const first = setup();
    key('Escape');
    expect(document.querySelector('.exam-menu')).toBeNull();
    expect(document.activeElement).toBe(first.grid);
    document.body.replaceChildren();

    const second = setup();
    key('Tab');
    expect(document.querySelector('.exam-menu')).toBeNull();
    expect(document.activeElement).toBe(second.grid);
    expect(second.ran).toEqual([]);
  });
});
