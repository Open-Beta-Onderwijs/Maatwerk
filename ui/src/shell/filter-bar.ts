// SPDX-License-Identifier: AGPL-3.0-or-later

// The filters of the teacher tabs (split from app.js in step 15, TS in step 44b, a sidebar since
// step 50: spec `step-50-filters.md`). One sidebar element moves to the active screen on
// navigation; below 1200 px, and on Opdrachten while the preview is open, it is a drawer behind a
// "Filters (n)" button. The chips of the active filters stand in the screen's filter row. This
// file puts them there and draws again after a change; the state is in filter-state.ts, the frame
// and the drawer in filter-drawer.ts, the rules (groups per tab, chips) in filter-model.ts, the DOM
// of the groups in components/filter-sidebar.ts.

import {
  clearFilterSearches,
  renderChipRow,
  renderFilterGroups,
} from '../components/filter-sidebar';
import type { User } from '../store';
import { FUNNEL, buildFilterFrame, closeDrawer, ghostOf, slideSidebar } from './filter-drawer';
import type { FilterFrame } from './filter-drawer';
import { SEARCH_LEGENDS } from './filter-groups';
import type { ObservatieOption, OnderwerpGroepen } from './filter-labels';
import {
  type Chip,
  type ListTab,
  type MultiGroupId,
  type SingleGroupId,
  type SlotGroupId,
  chipsFor,
} from './filter-model';
import {
  chooseFilter,
  forgetFilters,
  groupsFor,
  loadFilters,
  persistFilters,
  removeFilterChip,
  resetFiltersToAll,
  setFilterOptions,
  setZonderGroep,
  storeObservatieOptions,
  storeOnderwerpGroepen,
  storePeriodes,
} from './filter-state';
import { storeTabSoorten } from './filter-tabs';
import {
  type ScreenName,
  activeScreenName,
  invalidateViews,
  onNavigate,
  renderScreen,
  screenElement,
} from './nav';

export type { ObservatieOption } from './filter-labels';
export {
  getAdminSubjectFilter,
  getAlleVakken,
  getEigenOnly,
  getJaarlagFilter,
  getLeerlijnPeriodeFilter,
  getObservatieFilter,
  getOnderwerpFilter,
  getPeriodeFilter,
  getSchoolsoortFilter,
  getTabFilter,
  getToetstypeFilter,
  getVakFilter,
  groupsFor,
  matchesJaarlaagFilter,
} from './filter-state';

/** From this window width the filters are a sidebar; below it a drawer (spec 3). */
const SIDEBAR_MIN_WIDTH = 1200;

// ── Changes ───────────────────────────────────────────────────────────────────
/** The filters changed: the sidebar and chips redraw, the active screen too, the kept ones on their next visit. */
function changed(focusChip?: number): void {
  persistFilters();
  refresh(focusChip);
  invalidateViews();
  const name = activeScreenName();
  if (name && name !== 'startup') void renderScreen(name);
}

function setOptions(id: MultiGroupId, keys: readonly string[], on: boolean): void {
  setFilterOptions(id, keys, on);
  changed();
}

function choose(id: SingleGroupId, value: string): void {
  chooseFilter(id, value, currentScreen);
  changed();
}

function toggleSub(_id: SingleGroupId, on: boolean): void {
  setZonderGroep(on);
  changed();
}

function removeChip(chip: Chip, index: number): void {
  removeFilterChip(chip, activeScreenName());
  changed(index);
}

/** "Wis filters" (decision 144; `resetFiltersToAll`). */
export function clearFilters(focusChip?: number): void {
  resetFiltersToAll(currentScreen);
  changed(focusChip);
}

/**
 * Whether "Wis filters" would change the current screen's list: a chip filter is on. Not
 * the search, nor Eigen on Observaties (spec 2.4): they alone give no link (review 53 m3).
 */
export function hasClearableFilters(): boolean {
  if (!currentScreen) return false;
  return chipsFor(groupsFor(currentScreen, isWide())).length > 0;
}

/** The Observatie options changed (the Opdrachten screen: those the other filters leave). */
export function setObservatieFilterOptions(options: ObservatieOption[]): void {
  if (storeObservatieOptions(options)) refresh();
}

/** The same for Onderwerp and Periode (M5.8); null: no opdracht has an onderwerp. */
export function setOnderwerpGroepen(groepen: OnderwerpGroepen | null): void {
  if (storeOnderwerpGroepen(groepen)) refresh();
}

/**
 * The schoolsoorten of a tab's items: groups with several give the Schoolsoort options that are no
 * combination ("Havo / vwo"). The screens call it before they read the filter.
 */
export function setTabSoorten(tab: ListTab, soorten: Iterable<readonly string[]>): void {
  if (storeTabSoorten(tab, soorten) && tab === currentScreen) refresh();
}

/** The periodes of the tests of the shown year: a higher one than the school has gets an option. */
export function setToetsPeriodes(periodes: Iterable<unknown>): void {
  if (storePeriodes(periodes) && currentScreen === 'toetsen') refresh();
}

// ── The sidebar, button and chips ─────────────────────────────────────────────
let frame: FilterFrame | null = null;
let currentScreen: ScreenName | null = null;
/** The screens whose preview panel is open: their sidebar folds into the drawer (step 51: per screen). */
const previewFolded = new Set<string>();
let wideQuery: MediaQueryList | null = null;
/**
 * The screens' own controls that move into the sidebar, and where they live otherwise (their
 * screen's title row): the screens look them up by id, also while rendering before the sidebar
 * follows them, so they never leave the document.
 */
const slots = new Map<string, HTMLElement>();
const homes = new Map<HTMLElement, HTMLElement>();
const YEAR_HOSTS: Partial<Record<ScreenName, string>> = {
  leerlingen: 'student-year-select',
  groepen: 'groups-year-select',
  toetsen: 'toetsen-year-select',
};
/** Each tab's search field (the Leerlingen one, and since step 53 the others; user 2026-12-09). */
export const SEARCH_HOSTS: Partial<Record<ScreenName, string>> = {
  leerlingen: 'student-search',
  groepen: 'group-search',
  toetsen: 'exam-search',
  rubrics: 'rubric-search',
  observaties: 'obs-search',
  opdrachten: 'opdracht-search',
};

function isWide(): boolean {
  return wideQuery ? wideQuery.matches : true;
}

/** The control a slot group holds on the current screen. */
function slotControl(id: SlotGroupId): HTMLElement | null {
  const host = currentScreen
    ? (id === 'search' ? SEARCH_HOSTS : YEAR_HOSTS)[currentScreen]
    : undefined;
  return host ? (slots.get(host) ?? null) : null;
}

/** A preview panel (Opdrachten, Rubrics) takes the room: the sidebar folds into "Filters (n)" (spec 2.5). */
export function setFiltersFolded(screen: string, folded: boolean): void {
  if (previewFolded.has(screen) === folded) return;
  // The sidebar as shown on the screen being changed (a hidden screen does not animate).
  const sidebarShown = () =>
    !!frame?.aside.isConnected &&
    screen === currentScreen &&
    screenElement(currentScreen)?.dataset.filters === 'sidebar';
  const ghost = folded && sidebarShown() ? ghostOf(frame!.aside) : null;
  if (folded) previewFolded.add(screen);
  else previewFolded.delete(screen);
  applyMode();
  slideSidebar(ghost, !folded && sidebarShown());
}

/** Sidebar or drawer for the current screen and window; moves the student search to match. */
function applyMode(): void {
  const screen = currentScreen ? screenElement(currentScreen) : null;
  const has = !!currentScreen && groupsFor(currentScreen, true).length > 0;
  const wide = isWide();
  const mode = !has ? '' : wide && !previewFolded.has(currentScreen!) ? 'sidebar' : 'drawer';
  document.getElementById('app')?.classList.toggle('app--filters', has && wide);
  if (screen) {
    if (mode) screen.dataset.filters = mode;
    else delete screen.dataset.filters;
  }
  if (mode !== 'drawer') closeDrawer();
  refresh();
}

/** Draws the sidebar groups, the chips and the button for the current screen. */
function refresh(focusChip?: number): void {
  if (!frame || !currentScreen) return;
  const { aside, groupsHost, button } = frame;
  const wide = isWide();
  const groups = groupsFor(currentScreen, wide);
  const screen = screenElement(currentScreen);
  // The screen's own controls (year select, search) move out and in again, which drops their focus:
  // the year they choose can change the Schoolsoort options and so redraw the groups.
  const active = document.activeElement;
  const kept = active instanceof HTMLElement && aside.contains(active) ? active : null;
  // Controls of other screens go home (also when the sidebar goes: the screens look them up);
  // below 1200 px the Leerlingen search stays in the title row (spec 3), not being a group there.
  for (const [control, home] of homes) {
    if (aside.contains(control)) home.append(control);
  }
  if (!groups.length || !screen) {
    aside.remove();
    button.remove();
    return;
  }
  const head = screen.querySelector('.screen-head');
  if (aside.parentElement !== screen) head?.after(aside);
  const h2 = screen.querySelector('.screen-header h2');
  if (h2 && button.previousElementSibling !== h2) h2.after(button);
  renderFilterGroups(groupsHost, groups, { setOptions, choose, toggleSub, slot: slotControl });
  if (kept && aside.contains(kept)) kept.focus({ preventScroll: true });
  const chips = chipsFor(groups);
  const row = document.getElementById(`filter-row-${currentScreen}`);
  if (row) {
    renderChipRow(
      row,
      chips,
      { remove: (c) => removeChip(c, chips.indexOf(c)), clear: clearFilters },
      focusChip,
    );
  }
  button.innerHTML = `${FUNNEL}<span>${chips.length ? `Filters (${chips.length})` : 'Filters'}</span>`;
  button.classList.toggle('filters-btn--active', chips.length > 0);
  if (head instanceof HTMLElement) watchHead(screen, head);
}

/** The sidebar sticks under the sticky screen head, whose height changes with the chips. */
let headObs: ResizeObserver | null = null;
let watchedHead: HTMLElement | null = null;
function watchHead(screen: HTMLElement, head: HTMLElement): void {
  const set = () => screen.style.setProperty('--fs-top', `${head.offsetHeight}px`);
  set();
  if (watchedHead === head || typeof ResizeObserver === 'undefined') return;
  headObs ??= new ResizeObserver(() => {
    if (watchedHead) {
      watchedHead.parentElement?.style.setProperty('--fs-top', `${watchedHead.offsetHeight}px`);
    }
  });
  if (watchedHead) headObs.unobserve(watchedHead);
  watchedHead = head;
  headObs.observe(head);
}

/** A screen drew its own head (Gebruikers): put the sidebar and button back. */
export function refreshFilters(): void {
  applyMode();
}

function followScreen(name: ScreenName): void {
  closeDrawer();
  currentScreen = name;
  applyMode();
}

/** Builds the sidebar; called once at start. */
export function wireFilterBar(): void {
  frame = buildFilterFrame(clearFilters);
  const keep = (key: string, control: HTMLElement | null) => {
    if (!control?.parentElement) return;
    slots.set(key, control);
    homes.set(control, control.parentElement);
  };
  for (const id of Object.values(YEAR_HOSTS)) keep(id, document.getElementById(id));
  for (const [screen, id] of Object.entries(SEARCH_HOSTS) as [ScreenName, string][]) {
    const search = document.getElementById(id);
    search?.setAttribute('aria-label', SEARCH_LEGENDS[screen] ?? 'Zoeken');
    keep(id, search);
  }
  wideQuery = window.matchMedia?.(`(min-width: ${SIDEBAR_MIN_WIDTH}px)`) ?? null;
  wideQuery?.addEventListener?.('change', applyMode);
  onNavigate(followScreen);
  // The "Wis filters" link in an empty result (spec 2.4, `emptyByFiltersHtml`).
  document.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest?.('[data-clear-filters]')) clearFilters();
  });
}

// ── Login and logout ──────────────────────────────────────────────────────────
export async function initFilterBar(user: User, subject: string | null): Promise<void> {
  await loadFilters(user, subject);
  applyMode();
}

/** After logout: the next user starts with their own filters (the toetstype too). */
export function resetFilterBar(): void {
  clearFilterSearches();
  // The tab searches are per user too: the next teacher or the gast starts empty (review 53 m6).
  for (const id of Object.values(SEARCH_HOSTS)) {
    const input = document.getElementById(id!) as HTMLInputElement | null;
    if (input) input.value = '';
  }
  closeDrawer();
  forgetFilters();
  applyMode();
}
