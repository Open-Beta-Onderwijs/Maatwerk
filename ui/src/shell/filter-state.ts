// SPDX-License-Identifier: AGPL-3.0-or-later

// The state of the filters of the teacher tabs (split from shell/filter-bar.ts in M3.5): the
// admin's vak, schoolsoort, jaarlaag, vak, periode, the observatie filter (Opdrachten), the
// teacher's vak scope (Opdrachten), the toetstype (Observaties) and the "eigen" choice; what a
// login loads, a change stores and "Wis filters" resets. No DOM and no redraw: filter-bar.ts calls
// these and draws. Schoolsoort, jaarlaag, vak and eigen are kept per user on this PC
// (Store.saveFilterState); the admin's vak, the observaties and the vak scope reset at login, the
// toetstype at logout. Leerlingen, Groepen and Toetsen share a Schoolsoort, Vak and Eigen
// (filter-tabs.ts, M3 decision 113); the other tabs share theirs, and all share Jaarlaag.

import { Store, type User } from '../store';
import {
  type FilterOption,
  KLAS_OPTIONS,
  type ObservatieOption,
  type OnderwerpGroepen,
  ZONDER_OBSERVATIE,
  ZONDER_ONDERWERP,
  allePeriodes,
  matchesJaarlaag,
  periodeOptions,
  periodeSelectie,
  vakOptions,
} from './filter-labels';
import { aantalPeriodes, hogerePeriodes } from '../domain/periodes';
import { passesVakFilter, type VakFilter } from '../domain/vakken';
import { groupFor } from './filter-groups';
import {
  type Chip,
  type FilterGroup,
  type MultiGroupId,
  type SingleGroupId,
  type ListTab,
  afterChipRemoved,
  groupIdsFor,
  isListTab,
} from './filter-model';
import {
  chooseInTab,
  chooseShared,
  clearTab,
  forgetTabs,
  loadTabs,
  savedLists,
  savedTabs,
  type TabFilter,
  tabFilter,
  tabGroups,
} from './filter-tabs';
import type { TestKind } from '../domain/test-type';
import type { ScreenName } from './nav';

type ToetstypeFilter = 'alle' | 'toets' | 'po';

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  /** The admin's vak filter (single-select); null: every vak. */
  adminSubject: null as string | null,
  schoolsoorten: new Set<string>(),
  jaarlagen: new Set<string>(),
  /** The vakken that are on (`vakOpts`); empty for a sectie with one. */
  vakken: new Set<string>(),
  /** Toetsen's Periode filter (user, 2026-12-10); not saved, every periode at login. */
  periodes: allePeriodes(),
  eigenOnly: false,
  /** null: every observatie (no filtering), else the selected ids (and `ZONDER_OBSERVATIE`). */
  observaties: null as Set<string> | null,
  /** Opdrachten's Onderwerp and Periode (M5.8), as the observaties and Toetsen's periodes. */
  onderwerpen: null as Set<string> | null,
  leerlijnPeriodes: allePeriodes(),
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
/** What the opdrachten on the tab have; null: none has an onderwerp. */
let onderwerpGroepen: OnderwerpGroepen | null = null;
/** The periodes above the school's number that the tests of the shown year have. */
let hogere: number[] = [];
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
/** The sectie whose vakken and combinations a list tab offers; the admin picks one on Groepen. */
const tabSectie = (tab: ListTab): string | null =>
  role.isAdmin && tab !== 'groepen' ? null : vakSectie;

/** The filters of Leerlingen, Groepen or Toetsen (M3 decisions 44, 113). */
export function getTabFilter(tab: ListTab): TabFilter {
  return tabFilter(tab, tabSectie(tab), !role.isAdmin && !role.gast);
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

const periodeOpts = (): readonly FilterOption[] =>
  periodeOptions(aantalPeriodes(Store.getSchoolSync()), hogere);

/** The periodes of the tests of the shown year. Returns whether the options changed. */
export function storePeriodes(waarden: Iterable<unknown>): boolean {
  const next = hogerePeriodes(aantalPeriodes(Store.getSchoolSync()), waarden);
  const same = next.join() === hogere.join();
  hogere = next;
  return !same;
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

const leerlijnPeriodeOpts = (): readonly FilterOption[] => {
  const n = aantalPeriodes(Store.getSchoolSync());
  return periodeOptions(n, hogerePeriodes(n, onderwerpGroepen?.periodes ?? []));
};
const onderwerpKeys = (): string[] => [
  ZONDER_ONDERWERP,
  ...(onderwerpGroepen?.opties ?? []).map((o) => o.id),
];

/** The onderwerpen that are on, `ZONDER_ONDERWERP` too; null: no filtering. */
export function getOnderwerpFilter(): Set<string> | null {
  const selected = state.onderwerpen;
  if (!selected || !onderwerpGroepen) return null;
  return new Set(onderwerpKeys().filter((id) => selected.has(id)));
}
/** The periodes of the leerlijn that are on; null: the filter is not there. */
export function getLeerlijnPeriodeFilter(): Set<string> | null {
  return onderwerpGroepen?.periodes.length ? state.leerlijnPeriodes : null;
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
        periodeOpts: periodeOpts(),
        observatieOptions,
        onderwerpen: onderwerpGroepen,
        leerlijnPeriodeOpts: leerlijnPeriodeOpts(),
        tab: isListTab(screen) ? tabGroups(screen, tabSectie(screen)) : null,
        allObservatieKeys: allObservatieOptions().map((o) => o.id),
      }),
    )
    .filter((g): g is FilterGroup => g !== null);
}

// ── Changes ───────────────────────────────────────────────────────────────────
export function persistFilters(): void {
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
    lijsten: savedLists(),
    tabs: savedTabs(),
  });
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
  chooseShared({ vak: '' });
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
    case 'leerlijnperiode':
      return state.leerlijnPeriodes;
    case 'onderwerp':
      return new Set(state.onderwerpen ?? onderwerpKeys());
    case 'soort':
      return new Set(tabGroups('toetsen', null).state.soorten);
    case 'observatie':
      return new Set(state.observaties ?? allObservatieOptions().map((o) => o.id));
  }
}

function storeSelection(id: MultiGroupId, sel: Set<string>): void {
  if (id === 'schoolsoort') state.schoolsoorten = sel;
  else if (id === 'jaarlaag') state.jaarlagen = sel;
  else if (id === 'subvak') state.vakken = sel;
  else if (id === 'periode') state.periodes = periodeSelectie(periodeOpts(), sel);
  else if (id === 'leerlijnperiode')
    state.leerlijnPeriodes = periodeSelectie(leerlijnPeriodeOpts(), sel);
  else if (id === 'onderwerp')
    state.onderwerpen = onderwerpKeys().every((k) => sel.has(k)) ? null : sel;
  else if (id === 'soort') chooseInTab('toetsen', { soorten: sel as Set<TestKind> });
  else {
    // Everything selected again: back to "no filtering".
    const all = allObservatieOptions().map((o) => o.id);
    state.observaties = all.every((k) => sel.has(k)) ? null : sel;
  }
}

/** Turns options of a checkbox group on or off. */
export function setFilterOptions(id: MultiGroupId, keys: readonly string[], on: boolean): void {
  const sel = selectionOf(id);
  for (const k of keys) {
    if (on) sel.add(k);
    else sel.delete(k);
  }
  storeSelection(id, sel);
}

/** "Leerlingen zonder groep" on or off. */
export function setZonderGroep(on: boolean): void {
  chooseInTab('leerlingen', { zonderGroep: on });
}

/** Picks the option of a radio group on `screen`. */
export function chooseFilter(id: SingleGroupId, value: string, screen: ScreenName | null): void {
  if (isListTab(screen) && id === 'schoolsoort') chooseShared({ schoolsoort: value });
  else if (isListTab(screen) && id === 'subvak') chooseShared({ vak: value });
  else if (isListTab(screen) && id === 'eigen') chooseShared({ eigen: value === 'eigen' });
  else if (id === 'vak') setAdminSubject(value || null);
  else if (id === 'vakscope') {
    state.alleVakken = value === 'alle';
    // The observatie and onderwerp options follow the vak scope: the old selection may not fit.
    state.observaties = null;
    state.onderwerpen = null;
  } else if (id === 'toetstype') state.toetstype = value as ToetstypeFilter;
  else if (id === 'eigen') state.eigenOnly = value === 'eigen';
}

/** What the × of a chip on `screen` does. */
export function removeFilterChip(chip: Chip, screen: ScreenName | null): void {
  const g = screen ? groupsFor(screen, true).find((x) => x.id === chip.group) : undefined;
  if (g?.kind === 'multi') storeSelection(g.id, afterChipRemoved(g, chip));
  else if (chip.group === 'vak') setAdminSubject(null);
  else if (chip.group === 'vakscope') {
    state.alleVakken = false;
    state.observaties = null;
    state.onderwerpen = null;
  } else if (chip.group === 'toetstype') state.toetstype = 'alle';
  else if (chip.group === 'eigen' && chip.key) setZonderGroep(true);
  else if (g?.kind === 'single') chooseFilter(g.id, g.defaultValue, screen);
}

/**
 * "Wis filters" (decision 144): every option on, Vak and Toetstype to their default. On a list tab
 * what the three share, and what only that tab shows: it leaves the Soort resultaat, Periode,
 * "Leerlingen zonder groep" and the admin's Sectie of the others (M3 decision 113).
 */
export function resetFiltersToAll(screen: ScreenName | null): void {
  if (isListTab(screen)) {
    clearTab(screen);
    if (screen === 'groepen' && role.isAdmin) setAdminSubject(null);
    if (screen === 'toetsen') state.periodes = allePeriodes();
    state.jaarlagen = new Set(KLAS_OPTIONS.map((o) => o.key));
    return;
  }
  state.schoolsoorten = new Set(schoolsoortOptions);
  // Only the admin's Vak resets: a teacher's vakken follow their own sectie (review 50 B1).
  if (role.isAdmin) setAdminSubject(null);
  state.vakken = new Set(vakOpts.map((o) => o.key));
  state.jaarlagen = new Set(KLAS_OPTIONS.map((o) => o.key));
  state.periodes = allePeriodes();
  state.observaties = null;
  state.onderwerpen = null;
  state.leerlijnPeriodes = allePeriodes();
  state.alleVakken = false;
  state.toetstype = 'alle';
}

/** What the opdrachten on the tab have (the Opdrachten screen). Returns whether it changed. */
export function storeOnderwerpGroepen(next: OnderwerpGroepen | null): boolean {
  const same = JSON.stringify(next) === JSON.stringify(onderwerpGroepen);
  onderwerpGroepen = next;
  return !same;
}

// The Observatie options come from the Opdrachten screen (observaties matching the other
// filters). The selection is kept across option changes, so narrowing and widening the other
// filters does not lose it. Returns whether they changed.
export function storeObservatieOptions(options: ObservatieOption[]): boolean {
  // A renamed observatie or a new icon changes the label too (review 50 n4).
  const same =
    options.length === observatieOptions.length &&
    options.every((o, i) => {
      const was = observatieOptions[i];
      return o.id === was?.id && o.naam === was.naam && o.icon === was.icon;
    });
  observatieOptions = options;
  return !same;
}

// ── Login and logout ──────────────────────────────────────────────────────────
/** The filters of the user who logs in: the saved ones that still exist. */
export async function loadFilters(user: User, subject: string | null): Promise<void> {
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
  loadTabs(saved);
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
  state.onderwerpen = null;
  state.periodes = allePeriodes();
  state.leerlijnPeriodes = allePeriodes();
}

/** After logout: nothing of this user is left for the next one (the toetstype too). */
export function forgetFilters(): void {
  state.adminSubject = null;
  state.observaties = null;
  state.alleVakken = false;
  state.toetstype = 'alle';
  observatieOptions = [];
  state.onderwerpen = null;
  onderwerpGroepen = null;
  hogere = [];
  forgetTabs();
  activeUserId = null;
}
