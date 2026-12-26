// SPDX-License-Identifier: AGPL-3.0-or-later

// The filter sidebar's DOM (step 50, spec `step-50-filters.md` 2.2-2.4, 4): the groups as
// `fieldset`/`legend` with native checkboxes and radios, "Alles · Niets", the Observatie search
// box, and the chip row with "Wis filters". It only draws and reports; the state and what a
// change does live in shell/filter-state.ts, the rules in shell/filter-model.ts. A redraw keeps the
// focused control, the search text and the scroll positions.

import { el } from '../utils/dom';
import {
  type Chip,
  type FilterGroup,
  type MultiGroup,
  type MultiGroupId,
  type SingleGroup,
  type SingleGroupId,
  type SlotGroupId,
  type ModelOption,
  type SubOption,
  allOptions,
  bulkKeys,
} from '../shell/filter-model';

export interface SidebarHandlers {
  /** Sets the options of a multi group on or off. */
  setOptions(group: MultiGroupId, keys: readonly string[], on: boolean): void;
  choose(group: SingleGroupId, value: string): void;
  /** The checkbox under an option of a radio group ("Leerlingen zonder groep"). */
  toggleSub(group: SingleGroupId, on: boolean): void;
  /** The screen's own control for a slot group (the year select, the student search). */
  slot(id: SlotGroupId): HTMLElement | null;
}

/** The search text per searchable group; kept across redraws, cleared at logout. */
const queries = new Map<string, string>();

export function clearFilterSearches(): void {
  queries.clear();
}

function legendOf(g: FilterGroup): HTMLLegendElement {
  return el('legend', 'fs-legend', g.legend);
}

function optionRow(
  type: 'checkbox' | 'radio',
  name: string,
  { key, label, icon, swatch }: ModelOption,
  checked: boolean,
): HTMLLabelElement {
  const row = el('label', 'fs-opt');
  const input = el('input');
  input.type = type;
  input.name = name;
  input.value = key;
  input.checked = checked;
  input.dataset.focusKey = `${name}:${key}`;
  row.append(input);
  if (swatch) {
    const s = el('span', `${swatch} fs-swatch`);
    s.setAttribute('aria-hidden', 'true');
    row.append(s);
  }
  if (icon) {
    const i = el('span', 'fs-opt-icon', icon);
    i.setAttribute('aria-hidden', 'true');
    row.append(i);
  }
  row.append(el('span', 'fs-opt-label', label));
  row.title = label;
  return row;
}

function bulkLinks(g: MultiGroup, h: SidebarHandlers): HTMLElement {
  const wrap = el('span', 'fs-bulk');
  const link = (on: boolean) => {
    const b = el('button', 'fs-link', on ? 'Alles' : 'Niets');
    b.type = 'button';
    b.dataset.focusKey = `${g.id}:${on ? 'alles' : 'niets'}`;
    b.setAttribute('aria-label', `${g.legend}: ${on ? 'alles' : 'niets'} aanvinken`);
    b.addEventListener('click', () => h.setOptions(g.id, bulkKeys(g, queries.get(g.id) ?? ''), on));
    return b;
  };
  const dot = el('span', 'fs-dot', '·');
  dot.setAttribute('aria-hidden', 'true');
  wrap.append(link(true), dot, link(false));
  return wrap;
}

function multiGroup(g: MultiGroup, h: SidebarHandlers): HTMLFieldSetElement {
  const fs = el('fieldset', 'fs-group');
  fs.dataset.group = g.id;
  fs.append(legendOf(g), bulkLinks(g, h));
  const row = (o: ModelOption) => {
    const r = optionRow('checkbox', g.id, o, g.selected.has(o.key));
    r.querySelector('input')!.addEventListener('change', (e) =>
      h.setOptions(g.id, [o.key], (e.target as HTMLInputElement).checked),
    );
    return r;
  };
  if (!g.search) {
    fs.append(...allOptions(g).map(row));
    return fs;
  }
  // The Observatie and Onderwerp lists: a search box, its count, the pinned option, the scrolling list.
  const search = el('input', 'fs-search');
  search.type = 'search';
  const woorden = g.search;
  search.placeholder = woorden.label;
  search.setAttribute('aria-label', woorden.label);
  search.dataset.focusKey = `${g.id}:search`;
  search.value = queries.get(g.id) ?? '';
  const count = el('div', 'fs-search-count');
  count.setAttribute('aria-live', 'polite');
  const list = el('div', 'fs-list');
  list.dataset.scrollKey = g.id;
  const rows = g.options.map((o) => ({ o, r: row(o) }));
  list.append(...rows.map((x) => x.r));
  const empty = el('div', 'fs-empty', woorden.geen);
  list.append(empty);
  const apply = () => {
    const q = search.value.trim().toLocaleLowerCase('nl');
    let shown = 0;
    for (const { o, r } of rows) {
      const hit = !q || o.label.toLocaleLowerCase('nl').includes(q);
      r.hidden = !hit;
      if (hit) shown++;
    }
    empty.hidden = shown > 0;
    count.textContent = `${shown} van ${g.options.length} ${woorden.meer}`;
  };
  search.addEventListener('input', () => {
    queries.set(g.id, search.value);
    apply();
  });
  apply();
  fs.append(search, count);
  if (g.pinned) fs.append(row(g.pinned));
  fs.append(list);
  return fs;
}

function singleGroup(g: SingleGroup, h: SidebarHandlers): HTMLFieldSetElement {
  const fs = el('fieldset', 'fs-group');
  fs.dataset.group = g.id;
  fs.append(legendOf(g));
  for (const o of g.options) {
    const r = optionRow('radio', `fs-${g.id}`, o, g.value === o.key);
    r.querySelector('input')!.addEventListener('change', () => h.choose(g.id, o.key));
    fs.append(r);
    if (g.sub?.under === o.key) fs.append(subRow(g, g.sub, h));
  }
  return fs;
}

/** The checkbox under a radio, disabled while another option is chosen; title and description say why. */
function subRow(g: SingleGroup, sub: SubOption, h: SidebarHandlers): HTMLLabelElement {
  const r = optionRow('checkbox', `fs-${g.id}`, sub, sub.checked);
  const input = r.querySelector('input')!;
  r.classList.add('fs-opt--sub');
  input.disabled = g.value !== sub.under;
  r.classList.toggle('fs-opt--disabled', input.disabled);
  r.title = input.disabled ? sub.disabledTitle : sub.title;
  if (input.disabled) {
    const why = el('span', '', sub.disabledTitle);
    why.id = `fs-why-${sub.key}`;
    why.hidden = true;
    input.setAttribute('aria-describedby', why.id);
    r.append(why);
  }
  input.addEventListener('change', () => h.toggleSub(g.id, input.checked));
  return r;
}

/** Draws the groups into `host` (the sidebar or the drawer body), keeping focus and scroll. */
export function renderFilterGroups(
  host: HTMLElement,
  groups: readonly FilterGroup[],
  h: SidebarHandlers,
): void {
  const active = document.activeElement as HTMLElement | null;
  const focusKey = active && host.contains(active) ? active.dataset.focusKey : undefined;
  const scrolls = new Map<string, number>();
  host.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((l) => {
    scrolls.set(l.dataset.scrollKey!, l.scrollTop);
  });
  const nodes = groups.map((g) => {
    if (g.kind === 'multi') return multiGroup(g, h);
    if (g.kind === 'single') return singleGroup(g, h);
    const fs = el('fieldset', 'fs-group fs-group--slot');
    fs.dataset.group = g.id;
    fs.append(legendOf(g));
    const control = h.slot(g.id);
    if (control) fs.append(control);
    return fs;
  });
  host.replaceChildren(...nodes);
  host.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((l) => {
    l.scrollTop = scrolls.get(l.dataset.scrollKey!) ?? 0;
  });
  if (focusKey) {
    [...host.querySelectorAll<HTMLElement>('[data-focus-key]')]
      .find((x) => x.dataset.focusKey === focusKey)
      ?.focus({ preventScroll: true });
  }
}

const X_ICON =
  '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

export interface ChipHandlers {
  remove(chip: Chip): void;
  /** `focusChip`: where the focus goes after the redraw (the chip row's own button). */
  clear(focusChip?: number): void;
}

/**
 * Draws the chips and "Wis filters" into `.filter-chips` of the row (made once). `focusIndex`:
 * after a chip was removed, the chip now at that index gets the focus, else "Wis filters", else
 * the screen title (never the top of the page; spec 4).
 */
export function renderChipRow(
  row: HTMLElement,
  chips: readonly Chip[],
  h: ChipHandlers,
  focusIndex?: number,
): void {
  let wrap = row.querySelector<HTMLElement>(':scope > .filter-chips');
  if (!wrap) {
    wrap = el('div', 'filter-chips');
    row.prepend(wrap);
  }
  // A redraw while a chip or "Wis filters" has the focus keeps it in the row (review 50 m3: a
  // screen that draws the chips again after a removal dropped it to <body>).
  const active = document.activeElement;
  const hadFocus = active instanceof HTMLElement && wrap.contains(active);
  const was = hadFocus && active.dataset.chip !== undefined ? Number(active.dataset.chip) : 0;
  if (focusIndex === undefined && hadFocus) focusIndex = was;
  const buttons = chips.map((c, i) => {
    const b = el('button', 'filter-chip');
    b.type = 'button';
    b.dataset.chip = String(i);
    b.setAttribute('aria-label', `Filter ${c.label} verwijderen`);
    if (c.icon) {
      const icon = el('span', 'filter-chip-icon', c.icon);
      icon.setAttribute('aria-hidden', 'true');
      b.append(icon);
    }
    b.append(el('span', 'filter-chip-label', c.label));
    b.insertAdjacentHTML('beforeend', X_ICON);
    b.addEventListener('click', () => h.remove(c));
    return b;
  });
  wrap.replaceChildren(...buttons);
  let clear: HTMLButtonElement | null = null;
  if (chips.length) {
    clear = el('button', 'filter-clear', 'Wis filters');
    clear.type = 'button';
    // Focus to the row's place: the screen title once the chips are gone (review 50 m3).
    clear.addEventListener('click', () => h.clear(0));
    wrap.append(clear);
  }
  wrap.hidden = chips.length === 0;
  if (focusIndex === undefined) return;
  const title = row.closest('.screen')?.querySelector<HTMLElement>('.screen-header h2');
  if (title) title.tabIndex = -1;
  (buttons[focusIndex] ?? clear ?? title)?.focus({ preventScroll: true });
}
