// SPDX-License-Identifier: AGPL-3.0-or-later

// The filters that Leerlingen, Groepen and Toetsen each keep for themselves (M3 decisions 39, 44,
// 73): Schoolsoort, Vak and Eigen as radios, "Leerlingen zonder groep" and Soort resultaat. What
// was chosen is kept apart from what holds: a choice whose option is gone (another year, a changed
// combination, a vak that was removed) reads as "Alle", which the radio then shows, and comes back
// with its option. The folded category headings are kept with them; "Wis filters" leaves those.
// No DOM; filter-state.ts loads and stores it.

import type { FilterState, SavedTab } from '../store/types';
import { TEST_KINDS, type TestKind } from '../domain/test-type';
import type { SoortFilter, VakFilter } from '../domain/vakken';
import type { TabState } from './filter-groups';
import { type FilterOption, soortChoices, vakFilterChoices } from './filter-labels';
import { LIST_TABS, type ListTab } from './filter-model';

/** What a list tab filters on; null: "Alle". */
export interface TabFilter {
  schoolsoort: SoortFilter | null;
  vak: VakFilter | null;
  eigen: boolean;
  zonderGroep: boolean;
  soorten: ReadonlySet<TestKind>;
}

const ALL_KINDS: readonly TestKind[] = TEST_KINDS.map((k) => k.kind);

const fresh = (eigen = false): TabState => ({
  schoolsoort: '',
  vak: '',
  eigen,
  zonderGroep: true,
  soorten: new Set(ALL_KINDS),
});
const freshTabs = (eigen = false): Record<ListTab, TabState> => ({
  leerlingen: fresh(eigen),
  groepen: fresh(eigen),
  toetsen: fresh(eigen),
});

let chosen = freshTabs();
/** Per tab: the combinations of schoolsoorten that its own items have ("Havo / vwo"). */
let mixes: Record<ListTab, string[][]> = { leerlingen: [], groepen: [], toetsen: [] };

/** Per tab: the keys of the folded category headings. */
const noneFolded = (): Record<ListTab, Set<string>> => ({
  leerlingen: new Set(),
  groepen: new Set(),
  toetsen: new Set(),
});
let folded = noneFolded();
/** Per tab: the headings that start folded and were opened. */
let opened = noneFolded();

export const isFolded = (tab: ListTab, key: string, startsFolded = false): boolean =>
  startsFolded ? !opened[tab].has(key) : folded[tab].has(key);

/** Only what differs from how the heading starts is kept. */
export function foldInTab(tab: ListTab, key: string, fold: boolean, startsFolded = false): void {
  const differs = (startsFolded ? opened : folded)[tab];
  if (fold !== startsFolded) differs.add(key);
  else differs.delete(key);
}

export function chooseInTab(tab: ListTab, change: Partial<TabState>): void {
  chosen[tab] = { ...chosen[tab], ...change };
}

/** "Wis filters" of a tab: Eigen too, as it has a chip there. */
export function clearTab(tab: ListTab): void {
  chosen[tab] = fresh();
}

/**
 * The schoolsoorten of a tab's items: those with several give the mixed options. Returns whether
 * the mixes changed.
 */
export function storeTabSoorten(tab: ListTab, soorten: Iterable<readonly string[]>): boolean {
  const found = new Map<string, string[]>();
  for (const s of soorten) if (s.length > 1) found.set([...s].sort().join('+'), [...s]);
  const keys = (list: readonly string[][]) => list.map((s) => [...s].sort().join('+')).sort();
  const next = [...found.values()];
  if (keys(next).join() === keys(mixes[tab]).join()) return false;
  mixes[tab] = next;
  return true;
}

export interface TabGroups {
  state: TabState;
  soorten: readonly FilterOption[];
  vakken: readonly FilterOption[];
}

/** The options of a tab and its choices as far as they exist. */
export function tabGroups(tab: ListTab, sectie: string | null): TabGroups {
  const soorten = soortChoices(sectie, mixes[tab]);
  const vakken = vakFilterChoices(sectie);
  const c = chosen[tab];
  const held = (key: string, options: readonly FilterOption[]) =>
    options.some((o) => o.key === key) ? key : '';
  return {
    state: { ...c, schoolsoort: held(c.schoolsoort, soorten), vak: held(c.vak, vakken) },
    soorten,
    vakken,
  };
}

/** What the tab's list filters on. `own`: the user has Eigen (not the admin or the gast). */
export function tabFilter(tab: ListTab, sectie: string | null, own: boolean): TabFilter {
  const { state } = tabGroups(tab, sectie);
  return {
    schoolsoort: state.schoolsoort ? { sectie, key: state.schoolsoort } : null,
    vak: sectie && state.vak ? { sectie, on: new Set(state.vak.split('+')) } : null,
    eigen: own && state.eigen,
    zonderGroep: !own || state.zonderGroep,
    soorten: state.soorten,
  };
}

// ── Saved per user on this PC ─────────────────────────────────────────────────
export function savedTabs(): Partial<Record<ListTab, SavedTab>> {
  return Object.fromEntries(
    LIST_TABS.map((tab) => {
      const c = chosen[tab];
      const all = ALL_KINDS.every((k) => c.soorten.has(k));
      return [
        tab,
        {
          schoolsoort: c.schoolsoort,
          vak: c.vak,
          eigen: c.eigen,
          ...(tab === 'leerlingen' ? { zonderGroep: c.zonderGroep } : {}),
          ...(tab === 'toetsen' && !all ? { soorten: [...c.soorten] } : {}),
          ...(folded[tab].size ? { ingeklapt: [...folded[tab]] } : {}),
          ...(opened[tab].size ? { uitgeklapt: [...opened[tab]] } : {}),
        },
      ];
    }),
  );
}

/**
 * The choices of the user who logs in. A file of before 1.3 has no `tabs`: Schoolsoort and Vak
 * start at "Alle" (M3 decision 44), Eigen as it was. Values that are not what they should be read
 * as not chosen; keys without an option are dealt with in `tabGroups`.
 */
export function loadTabs(saved: FilterState | null): void {
  mixes = { leerlingen: [], groepen: [], toetsen: [] };
  folded = noneFolded();
  opened = noneFolded();
  const tabs: unknown = saved?.tabs;
  if (!tabs || typeof tabs !== 'object') {
    chosen = freshTabs(saved?.eigenOnly === true);
    return;
  }
  chosen = freshTabs();
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  const keys = (v: unknown) =>
    new Set(Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : []);
  for (const tab of LIST_TABS) {
    const s = (tabs as Partial<Record<ListTab, SavedTab | null>>)[tab];
    if (!s || typeof s !== 'object') continue;
    folded[tab] = keys(s.ingeklapt);
    opened[tab] = keys(s.uitgeklapt);
    const list = Array.isArray(s.soorten) ? s.soorten : null;
    const kept = ALL_KINDS.filter((k) => list?.includes(k));
    chosen[tab] = {
      schoolsoort: text(s.schoolsoort),
      vak: text(s.vak),
      eigen: s.eigen === true,
      zonderGroep: s.zonderGroep !== false,
      // A saved "Niets" stays, with its chip; a list of unknown kinds only reads as not saved.
      soorten: new Set(list && (kept.length || !list.length) ? kept : ALL_KINDS),
    };
  }
}

export function forgetTabs(): void {
  loadTabs(null);
}
