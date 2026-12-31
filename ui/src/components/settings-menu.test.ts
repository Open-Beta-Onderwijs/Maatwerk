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
import { backendError } from '../bridge/errors';
import { setSaveReporter } from './button';

const reported: unknown[] = [];
setSaveReporter((e) => reported.push(e));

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

  it('asks for the grey line again once the page is built', async () => {
    let periodes = 2;
    const menu = settingsMenu('t', [
      { id: 'a', label: 'A', intro: () => `${periodes}`, render: () => void (periodes = 1) },
    ]);
    const intro = menu.element.querySelector('.settings-menu__intro')!;
    expect(intro.textContent).toBe('2');
    await menu.ready;
    expect(intro.textContent).toBe('1');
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

  it("never shows the backend's own English text in a failed pane (55b.1)", async () => {
    const menu = settingsMenu('t', [
      {
        id: 'x',
        label: 'X',
        render: () => {
          throw backendError('io', 'cannot read C:/data/school.json');
        },
      },
    ]);
    await menu.ready;
    const text = menu.pane('x')!.textContent;
    expect(text).toContain('Laden mislukt: Het bestand kon niet worden gelezen');
    expect(text).not.toContain('C:/data');
  });

  it('opens an item by an old id (aliases, step 53b)', async () => {
    rememberSettingsItem('t', 'old');
    const menu = settingsMenu('t', [
      { id: 'a', label: 'Alfa', render: () => {} },
      { id: 'b', label: 'Bravo', aliases: ['old'], render: () => {} },
    ]);
    await menu.ready;
    expect(menu.selected()).toBe('b');
  });

  describe('save bar (decision 171)', () => {
    function pages(save = vi.fn(async () => true), render = vi.fn()) {
      const page = (id: string, label: string): SettingsItem => ({
        id,
        label,
        render: (pane) => {
          render(id);
          pane.append(Object.assign(document.createElement('input'), { value: id }));
          return { save };
        },
      });
      return [page('a', 'Alfa'), page('b', 'Bravo'), { id: 'c', label: 'Charlie', render }];
    }
    const edit = (menu: ReturnType<typeof settingsMenu>, id: string) =>
      menu
        .pane(id)!
        .querySelector('input')!
        .dispatchEvent(new Event('input', { bubbles: true }));
    const bar = (menu: ReturnType<typeof settingsMenu>) =>
      menu.element.querySelector<HTMLElement>('.settings-savebar')!;

    it('shows the bar and the dot on the first change; Opslaan saves and hides them', async () => {
      const save = vi.fn(async () => true);
      const menu = settingsMenu('t', pages(save));
      await menu.ready;
      expect(bar(menu).hidden).toBe(true);
      edit(menu, 'a');
      expect(bar(menu).hidden).toBe(false);
      expect(bar(menu).textContent).toContain('Je hebt niet-opgeslagen wijzigingen op Alfa');
      expect(menu.element.querySelector('[data-item="a"]')!.classList).toContain('is-dirty');
      (menu.element.querySelector('#settings-save') as HTMLElement).click();
      await vi.waitFor(() => expect(bar(menu).hidden).toBe(true));
      expect(save).toHaveBeenCalledTimes(1);
      expect(menu.isDirty()).toBe(false);
    });

    it('a failed save keeps the bar', async () => {
      const menu = settingsMenu('t', pages(vi.fn(async () => false)));
      await menu.ready;
      edit(menu, 'a');
      (menu.element.querySelector('#settings-save') as HTMLElement).click();
      await new Promise((r) => setTimeout(r, 0));
      expect(bar(menu).hidden).toBe(false);
    });

    it('a save that throws keeps the bar and is reported (review 1.0 M9)', async () => {
      reported.length = 0;
      const refusal = Object.assign(new Error('x'), { code: 'locked' });
      const menu = settingsMenu('t', pages(vi.fn(() => Promise.reject(refusal))));
      await menu.ready;
      edit(menu, 'a');
      (menu.element.querySelector('#settings-save') as HTMLElement).click();
      await vi.waitFor(() => expect(reported).toEqual([refusal]));
      expect(bar(menu).hidden).toBe(false);
      expect(menu.isDirty()).toBe(true);
    });

    it('Annuleren builds the page again', async () => {
      const render = vi.fn();
      const menu = settingsMenu('t', pages(undefined, render));
      await menu.ready;
      edit(menu, 'a');
      menu.pane('a')!.querySelector('input')!.value = 'typed';
      (bar(menu).querySelector('.btn--secondary') as HTMLElement).click();
      await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
      expect(menu.pane('a')!.querySelectorAll('input')).toHaveLength(1);
      expect(bar(menu).hidden).toBe(true);
    });

    it('a page without settings never shows the bar; [data-no-dirty] is not an edit', async () => {
      const menu = settingsMenu('t', pages());
      await menu.ready;
      menu.pane('a')!.querySelector('input')!.dataset.noDirty = '';
      edit(menu, 'a');
      expect(menu.isDirty()).toBe(false);
      await menu.select('c');
      menu.pane('c')!.append(document.createElement('input'));
      menu
        .pane('c')!
        .querySelector('input')!
        .dispatchEvent(new Event('input', { bubbles: true }));
      expect(bar(menu).hidden).toBe(true);
    });

    it('leaving asks: Annuleren stays, Niet opslaan drops, Opslaan saves', async () => {
      const save = vi.fn(async () => true);
      const askSave = vi.fn();
      const menu = settingsMenu('t', pages(save), { askSave });
      await menu.ready;
      edit(menu, 'a');
      askSave.mockResolvedValueOnce('cancel');
      await menu.select('b');
      expect(askSave).toHaveBeenCalledWith('Alfa');
      expect(menu.selected()).toBe('a');
      askSave.mockResolvedValueOnce('discard');
      await menu.select('b');
      expect(menu.selected()).toBe('b');
      expect(save).not.toHaveBeenCalled();
      edit(menu, 'b');
      askSave.mockResolvedValueOnce('save');
      expect(await menu.resolveLeave()).toBe(true);
      expect(save).toHaveBeenCalledTimes(1);
      expect(await menu.resolveLeave()).toBe(true);
      expect(askSave).toHaveBeenCalledTimes(3);
    });

    describe('while Opslaan runs (53b n4)', () => {
      /** A page with a change whose save runs until `finish`. */
      async function running(askSave = vi.fn()) {
        let finish!: (ok: boolean) => void;
        const save = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
        const menu = settingsMenu('t', pages(save), { askSave });
        document.body.append(menu.element);
        await menu.ready;
        edit(menu, 'a');
        (menu.element.querySelector('#settings-save') as HTMLElement).click();
        return { menu, save, askSave, finish: (ok: boolean) => finish(ok) };
      }
      const later = () => new Promise((r) => setTimeout(r, 0));

      it('the menu waits, and goes on without a question once it is saved', async () => {
        const { menu, save, askSave, finish } = await running();
        (menu.element.querySelector('[data-item="b"]') as HTMLElement).click();
        await later();
        expect(menu.selected()).toBe('a');
        finish(true);
        await vi.waitFor(() => expect(menu.selected()).toBe('b'));
        expect(askSave).not.toHaveBeenCalled();
        expect(save).toHaveBeenCalledTimes(1);
      });

      it('a tab waits; after a failed save it asks once, also for two clicks', async () => {
        const { menu, askSave, finish } = await running(vi.fn(async () => 'cancel'));
        const leave = [menu.resolveLeave(), menu.resolveLeave()];
        await later();
        expect(askSave).not.toHaveBeenCalled();
        finish(false);
        expect(await Promise.all(leave)).toEqual([false, false]);
        expect(askSave).toHaveBeenCalledTimes(1);
      });

      it.each([true, false])(
        'the page takes no edits until then (saved: %s; review M6.1 M1)',
        async (ok) => {
          const { menu, finish } = await running();
          const inert = () => menu.pane('a')!.hasAttribute('inert');
          expect(inert()).toBe(true);
          finish(ok);
          await vi.waitFor(() => expect(inert()).toBe(false));
          expect(menu.isDirty()).toBe(!ok);
        },
      );

      it('a save that never ends asks again at every try, so the app can close (review M6.1 m1)', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout'] });
        try {
          const answers = ['save', 'discard'];
          const { menu, askSave } = await running(vi.fn(async () => answers.shift()));
          const first = menu.resolveLeave();
          await vi.advanceTimersByTimeAsync(16000);
          expect(await Promise.race([first, 'waits'])).toBe(false);
          const second = menu.resolveLeave();
          await vi.advanceTimersByTimeAsync(8000);
          expect(await Promise.race([second, 'waits'])).toBe(true);
          expect(askSave).toHaveBeenCalledTimes(2);
        } finally {
          vi.useRealTimers();
        }
      });

      it('a save that hangs does not keep the app open, and no second one starts', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout'] });
        try {
          const { menu, save, askSave, finish } = await running(vi.fn(async () => 'save'));
          const leave = menu.resolveLeave();
          await vi.advanceTimersByTimeAsync(8000);
          expect(askSave).toHaveBeenCalledTimes(1);
          expect(save).toHaveBeenCalledTimes(1);
          finish(true);
          expect(await leave).toBe(true);
        } finally {
          vi.useRealTimers();
        }
      });
    });
  });

  it('builds a page again when what it was built from changed', async () => {
    const render = vi.fn();
    let version = 1;
    const list = items(render);
    list[0]!.version = () => version;
    const menu = settingsMenu('t', list);
    document.body.append(menu.element);
    await menu.ready;
    await menu.select('b');
    await menu.select('a');
    expect(render).toHaveBeenCalledTimes(2);
    version = 2;
    await menu.select('b');
    await menu.select('a');
    expect(render.mock.calls.map(([id]) => id as string)).toEqual(['a', 'b', 'a']);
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
