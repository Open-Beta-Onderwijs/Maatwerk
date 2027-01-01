// SPDX-License-Identifier: AGPL-3.0-or-later

// Settings menu (step 45, F-33/F-34, decisions 95, 114-116; rebuilt in step 53b, decisions
// 170-172, board 109): a category list in the filter column, the selected page right of it with
// its title and a grey line under it. Below 900 px the list becomes a select above the page
// (CSS). A page is built the first time it is selected and kept afterwards (hidden).
//
// Saving (decision 171): a page that returns a `SettingsPage` handle has no Opslaan button of its
// own. Its first change (an `input` or `change` event in it, outside `[data-no-dirty]`, or
// `ctx.markDirty()`) shows the save bar under the page ("Je hebt niet-opgeslagen wijzigingen op
// <pagina>", Annuleren, Opslaan) and an orange dot at the page in the list. Annuleren builds the
// page again from what is saved; leaving the page (or the tab: `resolveLeave`) asks
// "Wijzigingen opslaan?"; while Opslaan runs, both wait for it first. The selected page is remembered per menu key for the app session;
// other screens deep link with `rememberSettingsItem` (an item's `aliases` keep old ids working).

import { userMessage } from '../bridge/errors';
import { CustomSelect } from '../custom-select';
import { el } from '../utils/dom';
import { saveChangesDialog, type SaveChoice } from './dialog';
import { reportSave, setBusy } from './button';

/** What a page gets from the menu. */
export interface SettingsContext {
  /** A change the menu cannot see (a button that fills fields): shows the save bar. */
  markDirty(): void;
  isDirty(): boolean;
  /** The page saved or dropped its changes itself (Taxonomieën switching vak). */
  markClean(): void;
}

/** A page with settings that the save bar saves. */
export interface SettingsPage {
  /** Saves the page; false when it did not (it says why itself) and the bar stays. */
  save(): Promise<boolean>;
}

export interface SettingsItem {
  id: string;
  label: string;
  /** Heading the item is listed under; consecutive items with the same group share it. */
  group?: string;
  /** The grey line under the page title; a function is asked again with every build. */
  intro?: string | (() => string);
  /** Old ids that open this item (deep links from before step 53b). */
  aliases?: string[];
  /** Needs the data folder, which the public demo does not have: the demo leaves it out. */
  needsFolder?: boolean;
  /**
   * What the page was built from (`Store.generation`): selected again with another value, a page
   * without unsaved changes is built again. Absent: the page is kept.
   */
  version?: () => number;
  /**
   * Fills the page's body (below its title); called the first time the item is selected, and
   * again after Annuleren. A page with settings returns its handle.
   */
  render(
    pane: HTMLElement,
    ctx: SettingsContext,
  ): void | SettingsPage | Promise<void | SettingsPage>;
}

export interface SettingsMenu {
  element: HTMLElement;
  /** Resolves once the first shown item's pane is built. */
  ready: Promise<void>;
  /** Shows the item `id` (unknown ids show the first item), asking first when the page has
   * unsaved changes. Resolves once its pane is built (or the move was cancelled). */
  select(id: string): Promise<void>;
  selected(): string;
  /** The body of `id`'s pane, built or not. */
  pane(id: string): HTMLElement | undefined;
  /** Whether the shown page has unsaved changes. */
  isDirty(): boolean;
  /**
   * Leaving the menu (another tab, logging out): asks when there are unsaved changes and saves
   * or drops them; true when the caller may go on.
   */
  resolveLeave(): Promise<boolean>;
}

export interface SettingsMenuOptions {
  /** Called after an item is shown. */
  onSelect?: (id: string) => void;
  /** Accessible name of the list. */
  label?: string;
  /** The "Wijzigingen opslaan?" question (tests replace it). */
  askSave?: (page: string) => Promise<SaveChoice>;
}

/** The menu keys: the admin's and the sectiebestuur's Instellingen (step 45). */
export const ADMIN_SETTINGS = 'instellingen-admin';
export const SECTIE_SETTINGS = 'instellingen-sectie';

/** How long leaving waits for a save that runs (as the window close, services/quit-guard.ts). */
const SAVE_WAIT_MS = 8000;

/** Whether `running` saved within `SAVE_WAIT_MS`. */
const waitFor = (running: Promise<boolean>) =>
  Promise.race([
    running,
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), SAVE_WAIT_MS)),
  ]);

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

const introVan = ({ intro }: SettingsItem): string | undefined =>
  typeof intro === 'function' ? intro() : intro;

/** Builds a menu over `items` (at least one), showing the remembered item or the first. */
export function settingsMenu(
  key: string,
  items: SettingsItem[],
  { onSelect, label = 'Instellingen', askSave = saveChangesDialog }: SettingsMenuOptions = {},
): SettingsMenu {
  if (!items[0]) throw new Error('settingsMenu: no items');
  const first: SettingsItem = items[0];
  const find = (id: string) =>
    items.find((i) => i.id === id) ?? items.find((i) => i.aliases?.includes(id));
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
  const handles = new Map<string, SettingsPage>();
  const dirty = new Set<string>();
  const versions = new Map<string, number>();
  let lastGroup: string | undefined;
  for (const item of items) {
    if (item.group && item.group !== lastGroup) {
      nav.append(el('div', 'settings-menu__group', item.group));
    }
    lastGroup = item.group;
    const btn = el('button', 'settings-menu__item') as HTMLButtonElement;
    btn.append(el('span', 'settings-menu__label', item.label), el('span', 'settings-menu__dot'));
    btn.type = 'button';
    btn.dataset.item = item.id;
    btn.tabIndex = -1;
    buttons.set(item.id, btn);
    nav.append(btn);
    // The pane: the item's title and grey line, then the body its `render` fills.
    const pane = el('section', 'settings-menu__pane');
    pane.dataset.item = item.id;
    pane.setAttribute('aria-label', item.label);
    pane.hidden = true;
    pane.append(el('h3', 'settings-menu__title', item.label));
    if (item.intro) pane.append(el('p', 'settings-menu__intro', introVan(item)));
    const body = el('div', 'settings-menu__body');
    pane.append(body);
    // Any edit in a page with settings shows the save bar.
    const onEdit = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('[data-no-dirty]')) return;
      markDirty(item.id);
    };
    body.addEventListener('input', onEdit);
    body.addEventListener('change', onEdit);
    paneById.set(item.id, pane);
    panes.append(pane);
  }

  // The save bar under the shown page (board 109).
  const bar = el('div', 'settings-savebar');
  bar.hidden = true;
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Niet-opgeslagen wijzigingen');
  const barText = el('span', 'settings-savebar__text');
  const cancelBtn = el('button', 'btn btn--secondary', 'Annuleren') as HTMLButtonElement;
  cancelBtn.type = 'button';
  const saveBtn = el('button', 'btn btn--primary', 'Opslaan') as HTMLButtonElement;
  saveBtn.type = 'button';
  saveBtn.id = 'settings-save';
  bar.append(barText, el('span', 'settings-savebar__spacer'), cancelBtn, saveBtn);
  panes.append(bar);

  const paneBody = (id: string) =>
    paneById.get(id)?.querySelector<HTMLElement>(':scope > .settings-menu__body') ?? undefined;
  let current = '';

  function showDirty() {
    for (const [id, btn] of buttons) {
      btn.classList.toggle('is-dirty', dirty.has(id));
      // The dot's meaning for a screen reader (review 53b n3).
      if (dirty.has(id)) btn.setAttribute('aria-description', 'niet opgeslagen');
      else btn.removeAttribute('aria-description');
    }
    const on = dirty.has(current);
    bar.hidden = !on;
    if (on) {
      const item = find(current)!;
      barText.textContent = `Je hebt niet-opgeslagen wijzigingen op ${item.label}`;
    }
  }

  function markDirty(id: string) {
    if (!handles.has(id) || dirty.has(id)) return;
    dirty.add(id);
    showDirty();
  }

  const picker = new CustomSelect(pickerHost, { onChange: (v) => void select(v) });
  picker.setOptions(
    items.map((i) => ({ value: i.id, label: i.group ? `${i.group} › ${i.label}` : i.label })),
  );
  // The narrow window's select sits in a group with the list's name (review 45 n6); its button
  // keeps the chosen item as its own name.
  pickerBox.setAttribute('role', 'group');
  pickerBox.setAttribute('aria-label', label);

  function build(item: SettingsItem): Promise<void> {
    const version = item.version?.() ?? 0;
    if (versions.has(item.id) && versions.get(item.id) !== version && !dirty.has(item.id))
      built.delete(item.id);
    let done = built.get(item.id);
    if (!done) {
      const body = paneBody(item.id)!;
      const ctx: SettingsContext = {
        markDirty: () => markDirty(item.id),
        isDirty: () => dirty.has(item.id),
        markClean: () => {
          dirty.delete(item.id);
          showDirty();
        },
      };
      done = Promise.resolve()
        .then(() => item.render(body, ctx))
        .then((handle) => {
          if (handle) handles.set(item.id, handle);
          else handles.delete(item.id);
          // After the build: the page has loaded what its line is about.
          const line = paneById.get(item.id)!.querySelector(':scope > .settings-menu__intro');
          if (line && typeof item.intro === 'function') line.textContent = item.intro();
          // After the build: what it loaded itself is no change.
          versions.set(item.id, item.version?.() ?? 0);
        })
        .catch((e: unknown) => {
          built.delete(item.id); // the next select tries again (review 45 n7)
          body.replaceChildren(el('p', 'pin-error', `Laden mislukt: ${userMessage(e)}`));
        });
      built.set(item.id, done);
    }
    return done;
  }

  /** Drops the page's changes: builds it again from what is saved. */
  async function discard(id: string): Promise<void> {
    dirty.delete(id);
    built.delete(id);
    paneBody(id)?.replaceChildren();
    showDirty();
    const item = find(id);
    if (item) await build(item);
  }

  /** The saves that run now, per page: the menu and the tabs wait for them (53b n4). */
  const saving = new Map<string, Promise<boolean>>();

  /** Saves the page; while its save runs, no second one starts: the caller gets that one. */
  function save(id: string): Promise<boolean> {
    let running = saving.get(id);
    if (!running) {
      running = saveNow(id).finally(() => saving.delete(id));
      saving.set(id, running);
    }
    return running;
  }

  async function saveNow(id: string): Promise<boolean> {
    const handle = handles.get(id);
    if (!handle) return true;
    setBusy(saveBtn, true);
    cancelBtn.disabled = true;
    // What is typed now would be in no save, and lost without a question (review M6.1 M1).
    const body = paneBody(id);
    body?.toggleAttribute('inert', true);
    try {
      const ok = await handle.save();
      if (ok) {
        dirty.delete(id);
        showDirty();
      }
      return ok;
    } catch (e) {
      // A page that throws instead of reporting: the bar stays, the teacher hears why
      // (review 1.0 M9, 10 n8).
      reportSave(e);
      return false;
    } finally {
      setBusy(saveBtn, false);
      cancelBtn.disabled = false;
      body?.toggleAttribute('inert', false);
    }
  }

  /** Asks about the shown page's unsaved changes; true when the caller may move on. */
  async function settleNow(): Promise<boolean> {
    // A save that hangs must not keep the app open: after a while the question comes after all.
    const running = saving.get(current);
    if (running) await waitFor(running);
    if (!dirty.has(current)) return true;
    const choice = await askSave(find(current)!.label);
    if (choice === 'cancel') return false;
    // The same for the save chosen here: after a while the caller stays, and may try again.
    if (choice === 'save') return waitFor(save(current));
    await discard(current);
    return true;
  }

  let settling: Promise<boolean> | null = null;

  /** One question at a time: two clicks during a save that then fails share the answer. */
  function settle(): Promise<boolean> {
    settling ??= settleNow().finally(() => {
      settling = null;
    });
    return settling;
  }

  async function select(id: string): Promise<void> {
    const item = find(id) ?? first;
    // Only a page with changes asks (and waits); otherwise the switch is immediate.
    if (current && item.id !== current && dirty.has(current) && !(await settle())) {
      // Stay: the narrow window's select goes back to the shown page.
      if (picker.getValue() !== current) picker.setValue(current);
      return;
    }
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
    showDirty();
    await build(item);
    if (current === item.id) onSelect?.(item.id);
  }

  cancelBtn.addEventListener('click', () => void discard(current));
  saveBtn.addEventListener('click', () => void save(current));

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
    buttons.get(current)?.focus();
  });

  root.append(pickerBox, nav, panes);
  const ready = select(remembered.get(key) ?? first.id);
  return {
    element: root,
    ready,
    select,
    selected: () => current,
    pane: paneBody,
    isDirty: () => dirty.has(current),
    resolveLeave: settle,
  };
}
