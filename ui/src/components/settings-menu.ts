// SPDX-License-Identifier: AGPL-3.0-or-later

// Settings menu (step 45, F-33/F-34, decisions 95, 114-116): a category list on the left, the
// selected item's pane on the right, like a larger app's settings window. Below 900 px the list
// becomes a select above the pane (CSS). Items may sit under a group heading. A pane is built the
// first time its item is selected and kept afterwards (hidden), so unsaved input survives a
// switch. The selected item is remembered per menu key for the app session; other screens deep
// link with `rememberSettingsItem` before navigating to the screen.

import { CustomSelect } from '../custom-select';
import { el } from '../utils/dom';

export interface SettingsItem {
  id: string;
  label: string;
  /** Heading the item is listed under; consecutive items with the same group share it. */
  group?: string;
  /** Fills the pane's body (below its title); called once, the first time the item is selected. */
  render(pane: HTMLElement): void | Promise<void>;
}

export interface SettingsMenu {
  element: HTMLElement;
  /** Resolves once the first shown item's pane is built. */
  ready: Promise<void>;
  /** Shows the item `id` (unknown ids show the first item). Resolves once its pane is built. */
  select(id: string): Promise<void>;
  selected(): string;
  /** The body of `id`'s pane, built or not. */
  pane(id: string): HTMLElement | undefined;
}

export interface SettingsMenuOptions {
  /** Called after an item is shown. */
  onSelect?: (id: string) => void;
  /** Accessible name of the list. */
  label?: string;
}

/** The menu keys: the admin's and the sectiebestuur's Instellingen (step 45). */
export const ADMIN_SETTINGS = 'instellingen-admin';
export const SECTIE_SETTINGS = 'instellingen-sectie';

const remembered = new Map<string, string>();

/** Opens menu `key` on item `id` the next time it is built or selected (deep links). */
export function rememberSettingsItem(key: string, id: string): void {
  remembered.set(key, id);
}

/** The item menu `key` showed last in this session, if any. */
export function rememberedSettingsItem(key: string): string | undefined {
  return remembered.get(key);
}

/** Forgets every remembered item (logout: the next user starts at the top). */
export function forgetSettingsItems(): void {
  remembered.clear();
}

/** Builds a menu over `items` (at least one), showing the remembered item or the first. */
export function settingsMenu(
  key: string,
  items: SettingsItem[],
  { onSelect, label = 'Instellingen' }: SettingsMenuOptions = {},
): SettingsMenu {
  if (!items[0]) throw new Error('settingsMenu: no items');
  const first: SettingsItem = items[0];
  const root = el('div', 'settings-menu');
  // The select's host sits inside the picker: CustomSelect gives its host its own display rule.
  const pickerBox = el('div', 'settings-menu__picker');
  const pickerHost = el('div');
  pickerBox.append(pickerHost);
  const nav = el('nav', 'settings-menu__nav');
  nav.setAttribute('aria-label', label);
  const panes = el('div', 'settings-menu__panes');

  const buttons = new Map<string, HTMLButtonElement>();
  const paneById = new Map<string, HTMLElement>();
  const built = new Map<string, Promise<void>>();
  let lastGroup: string | undefined;
  for (const item of items) {
    if (item.group && item.group !== lastGroup) {
      nav.append(el('div', 'settings-menu__group', item.group));
    }
    lastGroup = item.group;
    const btn = el('button', 'settings-menu__item', item.label) as HTMLButtonElement;
    btn.type = 'button';
    btn.dataset.item = item.id;
    btn.tabIndex = -1;
    buttons.set(item.id, btn);
    nav.append(btn);
    // The pane: the item's title, then the body its `render` fills.
    const pane = el('section', 'settings-menu__pane');
    pane.dataset.item = item.id;
    pane.setAttribute('aria-label', item.label);
    pane.hidden = true;
    pane.append(el('h3', 'settings-menu__title', item.label), el('div', 'settings-menu__body'));
    paneById.set(item.id, pane);
    panes.append(pane);
  }

  const paneBody = (id: string) =>
    paneById.get(id)?.querySelector<HTMLElement>(':scope > .settings-menu__body') ?? undefined;
  let current = '';
  const picker = new CustomSelect(pickerHost, { onChange: (v) => void select(v) });
  picker.setOptions(
    items.map((i) => ({ value: i.id, label: i.group ? `${i.group} › ${i.label}` : i.label })),
  );
  // The narrow window's select sits in a group with the list's name (review 45 n6); its button
  // keeps the chosen item as its own name.
  pickerBox.setAttribute('role', 'group');
  pickerBox.setAttribute('aria-label', label);

  function build(item: SettingsItem): Promise<void> {
    let done = built.get(item.id);
    if (!done) {
      const body = paneBody(item.id)!;
      done = Promise.resolve()
        .then(() => item.render(body))
        .catch((e: unknown) => {
          built.delete(item.id); // the next select tries again (review 45 n7)
          body.replaceChildren(
            el('p', 'pin-error', `Laden mislukt: ${e instanceof Error ? e.message : String(e)}`),
          );
        });
      built.set(item.id, done);
    }
    return done;
  }

  async function select(id: string): Promise<void> {
    const item = items.find((i) => i.id === id) ?? first;
    current = item.id;
    remembered.set(key, item.id);
    for (const [itemId, btn] of buttons) {
      const on = itemId === item.id;
      btn.classList.toggle('active', on);
      btn.tabIndex = on ? 0 : -1;
      if (on) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
      paneById.get(itemId)!.hidden = !on;
    }
    if (picker.getValue() !== item.id) picker.setValue(item.id);
    await build(item);
    if (current === item.id) onSelect?.(item.id);
  }

  nav.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.settings-menu__item');
    if (btn?.dataset.item) void select(btn.dataset.item);
  });
  // Arrow keys, Home and End move through the list and show the item (one tab stop).
  nav.addEventListener('keydown', (e) => {
    const ids = items.map((i) => i.id);
    const at = ids.indexOf(current);
    const to =
      e.key === 'ArrowDown'
        ? Math.min(at + 1, ids.length - 1)
        : e.key === 'ArrowUp'
          ? Math.max(at - 1, 0)
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? ids.length - 1
              : -1;
    const target = ids[to];
    if (to < 0 || target === undefined) return;
    e.preventDefault();
    void select(target);
    buttons.get(target)?.focus();
  });

  root.append(pickerBox, nav, panes);
  const ready = select(remembered.get(key) ?? first.id);
  return {
    element: root,
    ready,
    select,
    selected: () => current,
    pane: paneBody,
  };
}
