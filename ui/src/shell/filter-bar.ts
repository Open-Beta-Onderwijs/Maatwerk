// SPDX-License-Identifier: AGPL-3.0-or-later

// The filter bar under the screen titles (split from app.js in step 15, TS in step 44b): the
// admin's vak filter, schoolsoort, jaarlaag, jaarlaag-klas (wi), the observatie filter
// (Opdrachten) and the "eigen" toggle. One bar element moves to the active screen's filter row
// on navigation. The selection is kept per user on this PC (Store.saveFilterState); the admin's
// vak filter and the observatie filter are not saved. Labels and the jaarlaag match live in
// filter-labels.ts.

import { Store, type User } from '../store';
import {
  EIGEN_LABELS,
  type FilterOption,
  KLAS_OPTIONS,
  type ObservatieOption,
  VAKKEN_OPTIONS,
  WI_JAARLAAG_OPTIONS,
  ZONDER_OBSERVATIE,
  jaarlaagLabel,
  jaarlaagOptions,
  matchesJaarlaag,
  matchesWiskunde,
  observatieLabel,
  schoolsoortLabel,
} from './filter-labels';
import {
  type ScreenName,
  activeScreenName,
  invalidateViews,
  onNavigate,
  renderScreen,
} from './nav';

export type { ObservatieOption } from './filter-labels';

const POPOVER_IDS = ['pop-vak', 'pop-ss', 'pop-jl-klas', 'pop-jl', 'pop-obs'] as const;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  /** The admin's vak filter (single-select); null: every vak. */
  adminSubject: null as string | null,
  schoolsoorten: new Set<string>(),
  jaarlagen: new Set<string>(),
  /** Wiskunde's Klas 1-6 filter; every klas for the other vakken. */
  klassen: new Set<string>(KLAS_OPTIONS.map((o) => o.key)),
  eigenOnly: false,
  /** null: every observatie (no filtering), else the selected ids (and `ZONDER_OBSERVATIE`). */
  observaties: null as Set<string> | null,
  /** A teacher's Opdrachten show every vak, not only their own (decision 136; reset at login). */
  alleVakken: false,
};
let schoolsoortOptions: string[] = [];
let jaarlaagOpts: readonly FilterOption[] = KLAS_OPTIONS;
let observatieOptions: ObservatieOption[] = [];
let activeUserId: string | null = null;

export function getAdminSubjectFilter(): string | null {
  return state.adminSubject;
}
export function getSchoolsoortFilter(): Set<string> {
  return state.schoolsoorten;
}
export function getJaarlagFilter(): Set<string> {
  return state.jaarlagen;
}
export function getJaarlagKlasFilter(): Set<string> {
  return state.klassen;
}
export function getEigenOnly(): boolean {
  return state.eigenOnly;
}
/** A teacher chose "Alle vakken" on Opdrachten (decision 136). */
export function getAlleVakken(): boolean {
  return state.alleVakken;
}

/**
 * True when an item with these jaarlagen passes the jaarlaag filter(s). With `vakken` (Opdrachten,
 * Observaties) wiskunde's Onderbouw / Wiskunde A-D match the item's vak codes (decision 138).
 */
export function matchesJaarlaagFilter(
  jaarlagen: readonly unknown[] | null | undefined,
  vakken?: readonly string[],
): boolean {
  if (vakken && jaarlaagOpts === WI_JAARLAAG_OPTIONS) {
    return matchesWiskunde(vakken, jaarlagen, {
      jaarlagen: state.jaarlagen,
      klassen: state.klassen,
    });
  }
  return matchesJaarlaag(jaarlagen, {
    wi: jaarlaagOpts === WI_JAARLAAG_OPTIONS,
    jaarlagen: state.jaarlagen,
    klassen: state.klassen,
  });
}

/** The Observatie options with "Zonder observatie" first (decision 137, on by default). */
function allObservatieOptions(): ObservatieOption[] {
  return [{ id: ZONDER_OBSERVATIE, naam: 'Zonder observatie' }, ...observatieOptions];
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

// ── Saving and redrawing ──────────────────────────────────────────────────────
function persist(): void {
  if (!activeUserId) return;
  void Store.saveFilterState(activeUserId, {
    schoolsoorten: [...state.schoolsoorten],
    jaarlagen: [...state.jaarlagen],
    jaarlagenKlas: [...state.klassen],
    eigenOnly: state.eigenOnly,
  });
}

/** The filters changed: the active screen draws again, the kept ones on their next visit. */
function rerenderActive(): void {
  invalidateViews();
  const name = activeScreenName();
  if (name && name !== 'startup') void renderScreen(name);
}

// ── Popovers ──────────────────────────────────────────────────────────────────
function closeAllPopovers(except?: string): void {
  for (const id of POPOVER_IDS) {
    if (id !== except) byId(id).classList.add('hidden');
  }
}

function toggleButton(label: string, selected: boolean): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = 'filter-pop-toggle' + (selected ? ' selected' : '');
  btn.textContent = label;
  return btn;
}

/**
 * A multi-select popover (`#<pop>-toggles` with "Alles" and "Niets"): every change updates
 * `selection` in place, the label, the saved filters and the screen.
 */
function buildMultiPopover(
  pop: 'pop-ss' | 'pop-jl' | 'pop-jl-klas',
  options: readonly FilterOption[],
  selection: Set<string>,
  updateLabel: () => void,
): void {
  const container = byId(`${pop}-toggles`);
  const changed = () => {
    updateLabel();
    persist();
    rerenderActive();
  };
  const buttons = options.map(({ key, label }) => {
    const btn = toggleButton(label, selection.has(key));
    btn.addEventListener('click', () => {
      const on = !selection.has(key);
      if (on) selection.add(key);
      else selection.delete(key);
      btn.classList.toggle('selected', on);
      changed();
    });
    return btn;
  });
  container.replaceChildren(...buttons);
  // One handler per button, replaced on every build (U11: listeners piled up per login).
  const setAll = (on: boolean) => {
    selection.clear();
    if (on) options.forEach((o) => selection.add(o.key));
    buttons.forEach((b) => b.classList.toggle('selected', on));
    changed();
  };
  byId(`${pop}-alles`).onclick = () => setAll(true);
  byId(`${pop}-niets`).onclick = () => setAll(false);
  updateLabel();
}

// ── Admin vakken (single-select) ──────────────────────────────────────────────
function updateVakLabel(): void {
  const found = VAKKEN_OPTIONS.find((v) => v.key === state.adminSubject);
  byId('lbl-filter-vak').textContent = found ? found.label : 'Alle vakken';
  byId('btn-filter-vak').classList.toggle('filter-btn-active', !!found);
}

function chooseAdminSubject(subject: string | null): void {
  state.adminSubject = subject;
  byId('pop-vak-toggles')
    .querySelectorAll<HTMLElement>('.filter-pop-toggle')
    .forEach((b) => b.classList.toggle('selected', b.dataset.vakCode === subject));
  updateVakLabel();
  buildJaarlaagPopover(subject);
  rerenderActive();
}

function buildVakkenPopover(): void {
  const buttons = VAKKEN_OPTIONS.map(({ key, label }) => {
    const btn = toggleButton(label, state.adminSubject === key);
    btn.dataset.vakCode = key;
    btn.addEventListener('click', () =>
      chooseAdminSubject(state.adminSubject === key ? null : key),
    );
    return btn;
  });
  byId('pop-vak-toggles').replaceChildren(...buttons);
  byId('pop-vak-alles').onclick = () => chooseAdminSubject(null);
  updateVakLabel();
}

// ── Schoolsoort, jaarlaag, klas (wi) ──────────────────────────────────────────
function buildSchoolsoortPopover(options: string[], saved: Set<string> | null): void {
  schoolsoortOptions = options;
  state.schoolsoorten = saved ?? new Set(options);
  buildMultiPopover(
    'pop-ss',
    options.map((ss) => ({ key: ss, label: ss })),
    state.schoolsoorten,
    () => {
      byId('lbl-filter-ss').textContent = schoolsoortLabel(state.schoolsoorten, schoolsoortOptions);
    },
  );
}

function buildJaarlaagPopover(subject: string | null, saved: Set<string> | null = null): void {
  jaarlaagOpts = jaarlaagOptions(subject);
  state.jaarlagen = saved ?? new Set(jaarlaagOpts.map((o) => o.key));
  buildMultiPopover('pop-jl', jaarlaagOpts, state.jaarlagen, () => {
    byId('lbl-filter-jl').textContent = jaarlaagLabel(state.jaarlagen, jaarlaagOpts);
  });
  // The Klas 1-6 popover is only there for wiskunde.
  const isWi = subject === 'wi';
  byId('jl-klas-wrap').classList.toggle('hidden', !isWi);
  if (isWi) buildKlasPopover();
  else state.klassen = new Set(KLAS_OPTIONS.map((o) => o.key));
}

function buildKlasPopover(saved: Set<string> | null = null): void {
  state.klassen = saved ?? new Set(KLAS_OPTIONS.map((o) => o.key));
  buildMultiPopover('pop-jl-klas', KLAS_OPTIONS, state.klassen, () => {
    byId('lbl-filter-jl-klas').textContent = jaarlaagLabel(state.klassen, KLAS_OPTIONS);
  });
}

// ── Observaties (Opdrachten only) ─────────────────────────────────────────────
// The options come from the Opdrachten screen (observaties matching the other filters). The
// selection is kept across option changes, so narrowing and widening the other filters does
// not lose it.
export function setObservatieFilterOptions(options: ObservatieOption[]): void {
  const sameOptions =
    options.length === observatieOptions.length &&
    options.every((o, i) => o.id === observatieOptions[i]?.id);
  observatieOptions = options;
  if (!sameOptions) buildObservatiePopover();
  updateObservatieLabel();
}

function updateObservatieLabel(): void {
  const selected = getObservatieFilter();
  byId('lbl-filter-obs').textContent = observatieLabel(selected, allObservatieOptions());
  byId('btn-filter-obs').classList.toggle('filter-btn-active', !!selected);
}

function buildObservatiePopover(): void {
  const container = byId('pop-obs-toggles');
  const options = allObservatieOptions();
  const isSelected = (id: string) => !state.observaties || state.observaties.has(id);
  container.replaceChildren(
    ...options.map((obs) => {
      const btn = toggleButton(`${obs.icon ?? ''} ${obs.naam ?? ''}`.trim(), isSelected(obs.id));
      btn.title = obs.naam ?? '';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const selected = state.observaties ?? new Set(options.map((o) => o.id));
        if (selected.has(obs.id)) selected.delete(obs.id);
        else selected.add(obs.id);
        // Everything selected again: back to "no filtering".
        state.observaties = options.every((o) => selected.has(o.id)) ? null : selected;
        btn.classList.toggle('selected', isSelected(obs.id));
        updateObservatieLabel();
        rerenderActive();
      });
      return btn;
    }),
  );
  if (observatieOptions.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'filter-pop-empty';
    empty.textContent = 'Geen observaties voor deze schoolsoort en jaarlagen.';
    container.append(empty);
  }
}

function setAllObservaties(on: boolean): void {
  state.observaties = on ? null : new Set();
  buildObservatiePopover();
  updateObservatieLabel();
  rerenderActive();
}

// ── Eigen toggle ──────────────────────────────────────────────────────────────
function updateEigenLabel(screen: ScreenName): void {
  const labels = EIGEN_LABELS[screen];
  if (!labels) return;
  byId('lbl-filter-eigen').textContent = labels[state.eigenOnly ? 1 : 0];
  byId('btn-filter-eigen').classList.toggle('filter-btn-active', state.eigenOnly);
}

// ── Teacher's vak scope (Opdrachten) ──────────────────────────────────────────
function updateVakScopeLabel(): void {
  const btn = byId('btn-filter-vakscope');
  byId('lbl-filter-vakscope').textContent = state.alleVakken ? 'Alle vakken' : 'Mijn vak';
  btn.classList.toggle('filter-btn-active', state.alleVakken);
  btn.setAttribute('aria-pressed', String(state.alleVakken));
}

// ── Navigation: the bar follows the active screen ─────────────────────────────
function followScreen(name: ScreenName): void {
  // The admin's vak filter does not apply to Leerlingen.
  byId('admin-vak-wrap').classList.toggle(
    'admin-filter-disabled',
    Store.isAdminActive() && name === 'leerlingen',
  );
  updateEigenLabel(name);
  // Opdrachten: the observatie filter instead of the eigen toggle. Rubrics: shared per vak, not
  // per group, so no eigen toggle either.
  byId('obs-filter-wrap').classList.toggle('filter-screen-hidden', name !== 'opdrachten');
  byId('btn-filter-vakscope').classList.toggle('filter-screen-hidden', name !== 'opdrachten');
  byId('btn-filter-eigen').classList.toggle(
    'filter-screen-hidden',
    name === 'opdrachten' || name === 'rubrics',
  );
  document.getElementById(`filter-row-${name}`)?.appendChild(byId('filter-bar'));
}

/** The bar's own buttons; called once at start. */
export function wireFilterBar(): void {
  onNavigate(followScreen);
  document.addEventListener('click', (e) => {
    if (!(e.target as Element | null)?.closest('.filter-popover-wrap')) closeAllPopovers();
  });
  for (const pop of POPOVER_IDS) {
    const btnId = pop.replace('pop-', 'btn-filter-');
    byId(btnId).addEventListener('click', (e) => {
      e.stopPropagation();
      closeAllPopovers(pop);
      byId(pop).classList.toggle('hidden');
    });
  }
  byId('pop-obs-alles').addEventListener('click', () => setAllObservaties(true));
  byId('pop-obs-niets').addEventListener('click', () => setAllObservaties(false));
  byId('btn-filter-vakscope').addEventListener('click', () => {
    state.alleVakken = !state.alleVakken;
    // The observatie options follow the vak scope: the old selection may not fit.
    state.observaties = null;
    updateVakScopeLabel();
    rerenderActive();
  });
  byId('btn-filter-eigen').addEventListener('click', () => {
    state.eigenOnly = !state.eigenOnly;
    updateEigenLabel(activeScreenName() ?? 'leerlingen');
    persist();
    rerenderActive();
  });
}

// ── Login and logout ──────────────────────────────────────────────────────────
export async function initFilterBar(user: User, subject: string | null): Promise<void> {
  activeUserId = user.id;
  const saved = await Store.loadFilterState(user.id);
  // The admin's vak filter is not saved: it always starts at every vak.
  if (user.isAdmin) {
    state.adminSubject = null;
    buildVakkenPopover();
  }
  const savedSet = (list: string[] | undefined) => (list ? new Set(list) : null);
  buildSchoolsoortPopover(Store.getSchoolSync().schoolsoort ?? [], savedSet(saved?.schoolsoorten));
  // The admin has no vak until the vak filter picks one.
  buildJaarlaagPopover(user.isAdmin ? null : subject, savedSet(saved?.jaarlagen));
  if (!user.isAdmin && subject === 'wi' && saved?.jaarlagenKlas) {
    buildKlasPopover(new Set(saved.jaarlagenKlas));
  }
  state.eigenOnly = saved?.eigenOnly ?? false;
  // Decision 136: every login starts at the own vak.
  state.alleVakken = false;
  updateVakScopeLabel();
}

/** After logout: the next user starts with their own filters. */
export function resetFilterBar(): void {
  state.adminSubject = null;
  state.observaties = null;
  state.alleVakken = false;
  activeUserId = null;
}
