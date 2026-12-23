// SPDX-License-Identifier: AGPL-3.0-or-later

// The filters of the teacher tabs (split from app.js in step 15, TS in step 44b, a sidebar since
// step 50: spec `step-50-filters.md`). The state: the admin's vak, schoolsoort, jaarlaag, klas
// (wi), the observatie filter (Opdrachten), the teacher's vak scope (Opdrachten), the toetstype
// (Observaties) and the "eigen" choice. One sidebar element moves to the active screen on
// navigation; below 1200 px, and on Opdrachten while the preview is open, it is a drawer behind a
// "Filters (n)" button. The chips of the active filters stand in the screen's filter row.
// Schoolsoort, jaarlaag, klas and eigen are kept per user on this PC (Store.saveFilterState); the
// admin's vak, the observaties and the vak scope reset at login, the toetstype at logout. The
// rules (groups per tab, chips) are in filter-model.ts, the DOM in components/filter-sidebar.ts.

import {
  clearFilterSearches,
  renderChipRow,
  renderFilterGroups,
} from '../components/filter-sidebar';
import { Store, type User } from '../store';
import {
  type FilterOption,
  KLAS_OPTIONS,
  PERIODE_OPTIONS,
  type ObservatieOption,
  ZONDER_OBSERVATIE,
  matchesJaarlaag,
  vakOptions,
} from './filter-labels';
import { passesVakFilter, type VakFilter } from '../domain/vakken';
import { groupFor, SEARCH_LEGENDS } from './filter-groups';
import {
  type Chip,
  type FilterGroup,
  type MultiGroupId,
  type SingleGroupId,
  type SlotGroupId,
  afterChipRemoved,
  chipsFor,
  groupIdsFor,
} from './filter-model';
import {
  type ScreenName,
  activeScreenName,
  invalidateViews,
  onNavigate,
  renderScreen,
  screenElement,
} from './nav';

export type { ObservatieOption } from './filter-labels';
export type ToetstypeFilter = 'alle' | 'toets' | 'po';

/** From this window width the filters are a sidebar; below it a drawer (spec 3). */
const SIDEBAR_MIN_WIDTH = 1200;

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  /** The admin's vak filter (single-select); null: every vak. */
  adminSubject: null as string | null,
  schoolsoorten: new Set<string>(),
  jaarlagen: new Set<string>(),
  /** The vakken that are on (`vakOpts`); empty for a sectie with one. */
  vakken: new Set<string>(),
  /** Toetsen's Periode filter (user, 2026-12-10); not saved, every periode at login. */
  periodes: new Set<string>(PERIODE_OPTIONS.map((o) => o.key)),
  eigenOnly: false,
  /** null: every observatie (no filtering), else the selected ids (and `ZONDER_OBSERVATIE`). */
  observaties: null as Set<string> | null,
  /** A teacher's Opdrachten show every vak, not only their own (decision 136; reset at login). */
  alleVakken: false,
  /** Observaties: Alle toetstypes / Toets / PO (F-23; reset at logout). */
  toetstype: 'alle' as ToetstypeFilter,
};
let schoolsoortOptions: string[] = [];
/** The sectie whose vakken the Subvak group shows, and those vakken when it has several. */
let vakSectie: string | null = null;
let vakOpts: readonly FilterOption[] = [];
/** The saved vakken of a sectie with several, kept while the login is for another one. */
let savedVakken: string[] | undefined;
let observatieOptions: ObservatieOption[] = [];
let activeUserId: string | null = null;
let role = { isAdmin: false, gast: false };

export function getAdminSubjectFilter(): string | null {
  return state.adminSubject;
}
export function getSchoolsoortFilter(): Set<string> {
  return state.schoolsoorten;
}
export function getJaarlagFilter(): Set<string> {
  return state.jaarlagen;
}
/** The Vak filter; null when the sectie has one vak (nothing to filter). */
export function getVakFilter(): VakFilter | null {
  return vakSectie && vakOpts.length ? { sectie: vakSectie, on: state.vakken } : null;
}
export function getPeriodeFilter(): Set<string> {
  return state.periodes;
}
export function getEigenOnly(): boolean {
  return state.eigenOnly;
}
/** A teacher chose "Alle vakken" on Opdrachten (decision 136). */
export function getAlleVakken(): boolean {
  return state.alleVakken;
}
export function getToetstypeFilter(): ToetstypeFilter {
  return state.toetstype;
}

/**
 * True when an item with these jaarlagen (and vakken) passes the Jaarlaag and the Vak filter
 * (`passesVakFilter`, decision 138).
 */
export function matchesJaarlaagFilter(
  jaarlagen: readonly unknown[] | null | undefined,
  vakken?: readonly string[],
): boolean {
  return (
    matchesJaarlaag(jaarlagen, state.jaarlagen) &&
    passesVakFilter({ jaarlagen, vakken }, getVakFilter())
  );
}

const ZONDER: ObservatieOption = { id: ZONDER_OBSERVATIE, naam: 'Zonder observatie' };

/** The Observatie options with "Zonder observatie" first (decision 137, on by default). */
function allObservatieOptions(): ObservatieOption[] {
  return [ZONDER, ...observatieOptions];
}

/** Effective observatie filter: null (no filtering) or the selected ids among the options. */
export function getObservatieFilter(): Set<string> | null {
  const selected = state.observaties;
  if (!selected) return null;
  return new Set(
    allObservatieOptions()
      .map((o) => o.id)
      .filter((id) => selected.has(id)),
  );
}

// ── Groups (filter-groups.ts) ─────────────────────────────────────────────────
/** The groups of a tab for the logged-in user; the student search only in the sidebar. */
export function groupsFor(screen: ScreenName, wide: boolean): FilterGroup[] {
  if (!activeUserId) return [];
  const ids = groupIdsFor(screen, { ...role, vakken: vakOpts.length > 0 });
  return ids
    .filter((id) => wide || id !== 'search')
    .map((id) =>
      groupFor(id, screen, {
        state,
        schoolsoortOptions,
        vakOpts,
        observatieOptions,
        allObservatieKeys: allObservatieOptions().map((o) => o.id),
      }),
    )
    .filter((g): g is FilterGroup => g !== null);
}

// ── Changes ───────────────────────────────────────────────────────────────────
function persist(): void {
  if (!activeUserId) return;
  void Store.saveFilterState(activeUserId, {
    schoolsoorten: [...state.schoolsoorten],
    jaarlagen: [...state.jaarlagen],
    ...(vakOpts.length
      ? { vakken: [...state.vakken] }
      : savedVakken
        ? { vakken: savedVakken }
        : {}),
    eigenOnly: state.eigenOnly,
  });
}

/** The filters changed: the sidebar and chips redraw, the active screen too, the kept ones on their next visit. */
function changed(focusChip?: number): void {
  persist();
  refresh(focusChip);
  invalidateViews();
  const name = activeScreenName();
  if (name && name !== 'startup') void renderScreen(name);
}

/** The sectie of the list changed: its vakken are all on. */
function setVakSectie(sectie: string | null): void {
  vakSectie = sectie;
  vakOpts = vakOptions(sectie);
  state.vakken = new Set(vakOpts.map((o) => o.key));
}

function setAdminSubject(subject: string | null): void {
  state.adminSubject = subject;
  setVakSectie(subject);
}

function selectionOf(id: MultiGroupId): Set<string> {
  switch (id) {
    case 'schoolsoort':
      return state.schoolsoorten;
    case 'jaarlaag':
      return state.jaarlagen;
    case 'subvak':
      return state.vakken;
    case 'periode':
      return state.periodes;
    case 'observatie':
      return new Set(state.observaties ?? allObservatieOptions().map((o) => o.id));
  }
}

function storeSelection(id: MultiGroupId, sel: Set<string>): void {
  if (id === 'schoolsoort') state.schoolsoorten = sel;
  else if (id === 'jaarlaag') state.jaarlagen = sel;
  else if (id === 'subvak') state.vakken = sel;
  else if (id === 'periode') state.periodes = sel;
  else {
    // Everything selected again: back to "no filtering".
    const all = allObservatieOptions().map((o) => o.id);
    state.observaties = all.every((k) => sel.has(k)) ? null : sel;
  }
}

function setOptions(id: MultiGroupId, keys: readonly string[], on: boolean): void {
  const sel = selectionOf(id);
  for (const k of keys) {
    if (on) sel.add(k);
    else sel.delete(k);
  }
  storeSelection(id, sel);
  changed();
}

function choose(id: SingleGroupId, value: string): void {
  if (id === 'vak') setAdminSubject(value || null);
  else if (id === 'vakscope') {
    state.alleVakken = value === 'alle';
    // The observatie options follow the vak scope: the old selection may not fit.
    state.observaties = null;
  } else if (id === 'toetstype') state.toetstype = value as ToetstypeFilter;
  else state.eigenOnly = value === 'eigen';
  changed();
}

function removeChip(chip: Chip, index: number): void {
  const screen = activeScreenName();
  const g = screen ? groupsFor(screen, true).find((x) => x.id === chip.group) : undefined;
  if (g?.kind === 'multi') storeSelection(g.id, afterChipRemoved(g, chip));
  else if (chip.group === 'vak') setAdminSubject(null);
  else if (chip.group === 'vakscope') {
    state.alleVakken = false;
    state.observaties = null;
  } else if (chip.group === 'toetstype') state.toetstype = 'alle';
  changed(index);
}

/** "Wis filters" (decision 144): every option on, Vak and Toetstype to their default. */
export function clearFilters(focusChip?: number): void {
  state.schoolsoorten = new Set(schoolsoortOptions);
  // Only the admin's Vak resets: a teacher's vakken follow their own sectie (review 50 B1).
  if (role.isAdmin) setAdminSubject(null);
  state.vakken = new Set(vakOpts.map((o) => o.key));
  state.jaarlagen = new Set(KLAS_OPTIONS.map((o) => o.key));
  state.periodes = new Set(PERIODE_OPTIONS.map((o) => o.key));
  state.observaties = null;
  state.alleVakken = false;
  state.toetstype = 'alle';
  changed(focusChip);
}

/**
 * Whether "Wis filters" would change the current screen's list: a chip filter is on. Eigen and
 * the search are not cleared by it (spec 2.4), so they alone give no link (review 53 m3).
 */
export function hasClearableFilters(): boolean {
  if (!currentScreen) return false;
  return chipsFor(groupsFor(currentScreen, isWide())).length > 0;
}

// The Observatie options come from the Opdrachten screen (observaties matching the other
// filters). The selection is kept across option changes, so narrowing and widening the other
// filters does not lose it.
export function setObservatieFilterOptions(options: ObservatieOption[]): void {
  // A renamed observatie or a new icon changes the label too (review 50 n4).
  const same =
    options.length === observatieOptions.length &&
    options.every((o, i) => {
      const was = observatieOptions[i];
      return o.id === was?.id && o.naam === was.naam && o.icon === was.icon;
    });
  observatieOptions = options;
  if (!same) refresh();
}

// ── The sidebar, drawer, button and chips ─────────────────────────────────────
let aside: HTMLElement | null = null;
let groupsHost: HTMLElement | null = null;
let filtersBtn: HTMLButtonElement | null = null;
let scrim: HTMLElement | null = null;
let currentScreen: ScreenName | null = null;
/** The screens whose preview panel is open: their sidebar folds into the drawer (step 51: per screen). */
const previewFolded = new Set<string>();

/** The preview panel's move in (item-cards.css `.opd-preview-panel`): the sidebar moves with it. */
const PREVIEW_SHIFT = 60;
const PREVIEW_MS = 240;
const PREVIEW_MOVE_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
let drawerOpen = false;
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

const FUNNEL =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h18l-7 8.5V19l-4 2v-8.5z"/></svg>';

function buildShell(): void {
  aside = document.createElement('aside');
  aside.id = 'filter-sidebar';
  aside.className = 'filter-sidebar';
  aside.setAttribute('aria-label', 'Filters');
  aside.innerHTML =
    '<div class="fs-drawer-head"><h2 id="fs-drawer-title">Filters</h2>' +
    '<button type="button" class="fs-close" aria-label="Filters sluiten" data-fs="close">✕</button></div>' +
    '<div class="fs-groups"></div>' +
    '<div class="fs-drawer-foot"><button type="button" class="filter-clear" data-fs="clear">Wis filters</button>' +
    '<button type="button" class="btn btn--primary" data-fs="done">Klaar</button></div>';
  groupsHost = aside.querySelector<HTMLElement>('.fs-groups');
  aside.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-fs]')?.dataset.fs;
    if (act === 'clear') clearFilters();
    else if (act === 'close' || act === 'done') closeDrawer();
  });
  aside.addEventListener('keydown', onDrawerKey);
  filtersBtn = document.createElement('button');
  filtersBtn.type = 'button';
  filtersBtn.id = 'btn-filters';
  filtersBtn.className = 'btn btn--secondary filters-btn';
  filtersBtn.setAttribute('aria-controls', 'filter-sidebar');
  filtersBtn.setAttribute('aria-expanded', 'false');
  filtersBtn.addEventListener('click', () => (drawerOpen ? closeDrawer() : openDrawer()));
  scrim = document.createElement('div');
  scrim.className = 'filter-scrim';
  scrim.hidden = true;
  scrim.addEventListener('click', () => closeDrawer());
  document.body.append(scrim);
}

function openDrawer(): void {
  if (!aside || drawerOpen) return;
  drawerOpen = true;
  aside.classList.add('fs--open');
  aside.setAttribute('role', 'dialog');
  aside.setAttribute('aria-modal', 'true');
  aside.setAttribute('aria-labelledby', 'fs-drawer-title');
  scrim!.hidden = false;
  filtersBtn?.setAttribute('aria-expanded', 'true');
  aside.querySelector<HTMLElement>('.fs-close')?.focus();
}

function closeDrawer(): void {
  if (!aside || !drawerOpen) return;
  drawerOpen = false;
  aside.classList.remove('fs--open');
  aside.removeAttribute('role');
  aside.removeAttribute('aria-modal');
  aside.removeAttribute('aria-labelledby');
  scrim!.hidden = true;
  filtersBtn?.setAttribute('aria-expanded', 'false');
  // In sidebar mode (a wider window) the button is hidden: the sidebar takes the focus
  // (review 50 m3).
  if (filtersBtn?.isConnected && filtersBtn.offsetParent !== null) filtersBtn.focus();
  else aside.querySelector<HTMLElement>('input, button, [tabindex="0"]')?.focus();
}

/** Esc closes the drawer; Tab stays inside it (spec 3). */
function onDrawerKey(e: KeyboardEvent): void {
  if (!drawerOpen || !aside) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeDrawer();
    return;
  }
  if (e.key !== 'Tab') return;
  const focusable = [
    ...aside.querySelectorAll<HTMLElement>('button, input, select, [tabindex="0"]'),
  ].filter((x) => !x.hidden && !x.closest('[hidden]') && x.offsetParent !== null);
  if (!focusable.length) return;
  const first = focusable[0]!;
  const last = focusable[focusable.length - 1]!;
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

/** A preview panel (Opdrachten, Rubrics) takes the room: the sidebar folds into "Filters (n)" (spec 2.5). */
export function setFiltersFolded(screen: string, folded: boolean): void {
  if (previewFolded.has(screen) === folded) return;
  // The sidebar as shown on the screen being changed (a hidden screen does not animate).
  const sidebarShown = () =>
    !!aside?.isConnected &&
    screen === currentScreen &&
    screenElement(currentScreen)?.dataset.filters === 'sidebar';
  const ghost = folded && sidebarShown() ? ghostOf(aside!) : null;
  if (folded) previewFolded.add(screen);
  else previewFolded.delete(screen);
  applyMode();
  // Decision 169 (board 108): the sidebar moves and fades to the left while the preview moves in
  // and fades in, together; the Filters button fades in after 120 ms; closing plays it
  // backwards. 0.47.1 (user): the sidebar moves as far and as fast as the preview (60 px, its
  // curves in item-cards.css), no longer out of the window. Reduced motion: a 150 ms crossfade.
  const reduced = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const ms = reduced ? 150 : PREVIEW_MS;
  const slide = (el: HTMLElement, out: boolean) => {
    const away = [{ transform: `translateX(${-PREVIEW_SHIFT}px)` }, { transform: 'none' }];
    const fade = [{ opacity: 0 }, { opacity: 1 }];
    if (out) {
      away.reverse();
      fade.reverse();
    }
    const fill = out ? 'forwards' : 'none';
    const moves = reduced
      ? []
      : [el.animate(away, { duration: ms, easing: PREVIEW_MOVE_EASING, fill } as const)];
    moves.push(el.animate(fade, { duration: ms, easing: 'ease', fill } as const));
    return Promise.all(moves.map((a) => a.finished));
  };
  if (ghost) {
    slide(ghost, true)
      .catch(() => {})
      .finally(() => ghost.remove());
    if (filtersBtn?.isConnected)
      filtersBtn.animate?.([{ opacity: 0 }, { opacity: 1 }], {
        duration: reduced ? 150 : 120,
        delay: reduced ? 0 : 120,
        fill: 'backwards',
      });
  } else if (!folded && aside && sidebarShown() && typeof aside.animate === 'function') {
    void slide(aside, false).catch(() => {});
  }
}

/** A still copy of the sidebar where it is now, for the slide-out (null where `animate` is missing). */
function ghostOf(el: HTMLElement): HTMLElement | null {
  if (typeof el.animate !== 'function') return null;
  const r = el.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const n of [ghost, ...ghost.querySelectorAll('[id]')]) n.removeAttribute('id');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    margin: '0',
    padding: getComputedStyle(el).padding,
    overflow: 'hidden',
    zIndex: '5',
    pointerEvents: 'none',
  });
  document.body.append(ghost);
  ghost.scrollTop = el.scrollTop;
  return ghost;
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
  if (!aside || !groupsHost || !filtersBtn || !currentScreen) return;
  const wide = isWide();
  const groups = groupsFor(currentScreen, wide);
  const screen = screenElement(currentScreen);
  // Controls of other screens go home (also when the sidebar goes: the screens look them up);
  // below 1200 px the Leerlingen search stays in the title row (spec 3), not being a group there.
  for (const [control, home] of homes) {
    if (aside.contains(control)) home.append(control);
  }
  if (!groups.length || !screen) {
    aside.remove();
    filtersBtn.remove();
    return;
  }
  const head = screen.querySelector('.screen-head');
  if (aside.parentElement !== screen) head?.after(aside);
  const h2 = screen.querySelector('.screen-header h2');
  if (h2 && filtersBtn.previousElementSibling !== h2) h2.after(filtersBtn);
  renderFilterGroups(groupsHost, groups, { setOptions, choose, slot: slotControl });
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
  filtersBtn.innerHTML = `${FUNNEL}<span>${chips.length ? `Filters (${chips.length})` : 'Filters'}</span>`;
  filtersBtn.classList.toggle('filters-btn--active', chips.length > 0);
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
  buildShell();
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
  activeUserId = user.id;
  role = { isAdmin: !!user.isAdmin, gast: Store.isGast() };
  const saved = await Store.loadFilterState(user.id);
  // Only keys that are options now. A saved "Niets" (empty) stays; a list of which no key fits
  // any more reads as "not saved" (review 50 B1: a wiskunde teacher's saved Klas 1-6 meant
  // nothing ticked).
  const savedSet = (list: string[] | undefined, keys: readonly string[]) => {
    if (!list) return null;
    const kept = list.filter((k) => keys.includes(k));
    return kept.length || !list.length ? new Set(kept) : null;
  };
  schoolsoortOptions = Store.getSchoolSync().schoolsoort ?? [];
  state.schoolsoorten =
    savedSet(saved?.schoolsoorten, schoolsoortOptions) ?? new Set(schoolsoortOptions);
  // The admin's vak filter is not saved: it always starts at every vak. The admin has no vak
  // until the vak filter picks one.
  state.adminSubject = null;
  setVakSectie(user.isAdmin ? null : subject);
  savedVakken = saved?.vakken;
  if (vakOpts.length) {
    const kept = savedSet(
      savedVakken,
      vakOpts.map((o) => o.key),
    );
    if (kept) state.vakken = kept;
  }
  const jaarlagen = KLAS_OPTIONS.map((o) => o.key);
  state.jaarlagen = savedSet(saved?.jaarlagen, jaarlagen) ?? new Set(jaarlagen);
  state.eigenOnly = saved?.eigenOnly ?? false;
  // Decision 136: every login starts at the own vak.
  state.alleVakken = false;
  state.observaties = null;
  state.periodes = new Set(PERIODE_OPTIONS.map((o) => o.key));
  applyMode();
}

/** After logout: the next user starts with their own filters (the toetstype too). */
export function resetFilterBar(): void {
  state.adminSubject = null;
  state.observaties = null;
  state.alleVakken = false;
  state.toetstype = 'alle';
  observatieOptions = [];
  clearFilterSearches();
  // The tab searches are per user too: the next teacher or the gast starts empty (review 53 m6).
  for (const id of Object.values(SEARCH_HOSTS)) {
    const input = document.getElementById(id!) as HTMLInputElement | null;
    if (input) input.value = '';
  }
  closeDrawer();
  activeUserId = null;
  applyMode();
}
