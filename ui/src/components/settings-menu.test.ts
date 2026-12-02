// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  forgetSettingsItems,
  rememberSettingsItem,
  rememberedSettingsItem,
  settingsMenu,
  type SettingsItem,
} from './settings-menu';

Element.prototype.scrollIntoView ??= () => {};

afterEach(() => {
  document.body.replaceChildren();
  forgetSettingsItems();
});

function items(render = vi.fn()): SettingsItem[] {
  return [
    { id: 'a', label: 'Alfa', group: 'EEN', render: (p) => render('a', p) },
    { id: 'b', label: 'Bravo', group: 'EEN', render: (p) => render('b', p) },
    { id: 'c', label: 'Charlie', group: 'TWEE', render: (p) => render('c', p) },
  ];
}

const shown = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('.settings-menu__pane')]
    .filter((p) => !p.hidden)
    .map((p) => p.dataset.item);

describe('settingsMenu', () => {
  it('lists the items under one heading per group and shows the first', async () => {
    const render = vi.fn();
    const menu = settingsMenu('t', items(render));
    document.body.append(menu.element);
    await menu.ready;
    const groups = [...menu.element.querySelectorAll('.settings-menu__group')].map(
      (g) => g.textContent,
    );
    expect(groups).toEqual(['EEN', 'TWEE']);
    expect(shown(menu.element)).toEqual(['a']);
    expect(menu.element.querySelector('[aria-current="page"]')?.textContent).toBe('Alfa');
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('builds a pane once and keeps it when switching back', async () => {
    const render = vi.fn((id: string, pane: HTMLElement) => {
      pane.append(Object.assign(document.createElement('input'), { value: id }));
    });
    const menu = settingsMenu('t', items(render));
    document.body.append(menu.element);
    await menu.ready;
    menu.pane('a')!.querySelector('input')!.value = 'typed';
    await menu.select('c');
    await menu.select('a');
    expect(render.mock.calls.map((c) => c[0])).toEqual(['a', 'c']);
    expect(menu.pane('a')!.querySelector('input')!.value).toBe('typed');
    expect(shown(menu.element)).toEqual(['a']);
  });

  it('selects on click and moves with the arrow keys, Home and End', async () => {
    const onSelect = vi.fn();
    const menu = settingsMenu('t', items(), { onSelect });
    document.body.append(menu.element);
    await menu.ready;
    (menu.element.querySelector('[data-item="b"]') as HTMLElement).click();
    await Promise.resolve();
    expect(menu.selected()).toBe('b');
    const nav = menu.element.querySelector('nav')!;
    const key = (k: string) =>
      nav.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    key('ArrowDown');
    expect(menu.selected()).toBe('c');
    key('ArrowDown');
    expect(menu.selected()).toBe('c');
    key('Home');
    expect(menu.selected()).toBe('a');
    expect(document.activeElement?.textContent).toBe('Alfa');
    key('End');
    expect(menu.selected()).toBe('c');
    // One tab stop: only the selected item is in the tab order.
    const tabbable = [...menu.element.querySelectorAll<HTMLElement>('.settings-menu__item')].filter(
      (b) => b.tabIndex === 0,
    );
    expect(tabbable.map((b) => b.dataset.item)).toEqual(['c']);
    await menu.select('c');
    expect(onSelect).toHaveBeenLastCalledWith('c');
  });

  it('remembers the item per key for the session and follows deep links', async () => {
    const first = settingsMenu('t', items());
    await first.ready;
    await first.select('b');
    expect(rememberedSettingsItem('t')).toBe('b');
    const again = settingsMenu('t', items());
    await again.ready;
    expect(again.selected()).toBe('b');
    expect(settingsMenu('other', items()).selected()).toBe('a');
    rememberSettingsItem('t', 'c');
    expect(settingsMenu('t', items()).selected()).toBe('c');
    rememberSettingsItem('t', 'gone');
    expect(settingsMenu('t', items()).selected()).toBe('a');
  });

  it('shows a failed pane as a message instead of throwing', async () => {
    const menu = settingsMenu('t', [
      {
        id: 'x',
        label: 'X',
        render: () => {
          throw new Error('kapot');
        },
      },
    ]);
    await menu.ready;
    expect(menu.pane('x')!.textContent).toBe('Laden mislukt: kapot');
  });

  it('offers the same items in the narrow-window select', async () => {
    const menu = settingsMenu('t', items());
    document.body.append(menu.element);
    await menu.ready;
    const trigger = menu.element.querySelector<HTMLElement>('.settings-menu__picker .csel-trigger');
    expect(trigger?.textContent).toContain('EEN › Alfa');
    await menu.select('c');
    expect(trigger?.textContent).toContain('TWEE › Charlie');
  });
});
