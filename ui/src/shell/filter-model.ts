// SPDX-License-Identifier: AGPL-3.0-or-later

// The pure part of the filter sidebar (step 50, spec `step-50-filters.md` 2.3, 2.4): which groups
// a tab shows, in which order, the chips of the active filters and what removing a chip does. No
// DOM, so it has unit tests (filter-model.test.ts). The state itself lives in filter-state.ts.

import type { ScreenName } from './nav';

export interface ModelOption {
  key: string;
  label: string;
  icon?: string;
  /** The classes of a colour block before the label (Soort resultaat). */
  swatch?: string;
}

/** The tabs with Schoolsoort, Vak and Eigen as radios, one choice for the three (M3 decisions 44, 113). */
export const LIST_TABS = ['leerlingen', 'groepen', 'toetsen'] as const;
export type ListTab = (typeof LIST_TABS)[number];
export const isListTab = (screen: string | null): screen is ListTab =>
  (LIST_TABS as readonly (string | null)[]).includes(screen);

export type MultiGroupId =
  | 'schoolsoort'
  | 'subvak'
  | 'soort'
  | 'jaarlaag'
  | 'periode'
  | 'leerlijnperiode'
  | 'onderwerp'
  | 'observatie';
/** `schoolsoort` and `subvak` are radios on the list tabs, checkboxes elsewhere. */
export type SingleGroupId = 'vak' | 'vakscope' | 'toetstype' | 'eigen' | 'schoolsoort' | 'subvak';
export type SlotGroupId = 'search' | 'schooljaar';

/** The words of a searchable list. */
interface GroupSearch {
  /** "Zoek observatie". */
  label: string;
  /** "observaties", for the count. */
  meer: string;
  /** "Geen observatie gevonden". */
  geen: string;
}

/** A checkbox group; `pinned` ("Zonder observatie") stays above the searchable list. */
export interface MultiGroup {
  kind: 'multi';
  id: MultiGroupId;
  legend: string;
  options: readonly ModelOption[];
  selected: ReadonlySet<string>;
  /** The chip when nothing is on: "Geen klas", "Observatie: geen". */
  noneLabel: string;
  pinned?: ModelOption;
  search?: GroupSearch;
}

/** A radio group; a chip when the value is not the default (Eigen only on the list tabs). */
export interface SingleGroup {
  kind: 'single';
  id: SingleGroupId;
  legend: string;
  options: readonly ModelOption[];
  value: string;
  defaultValue: string;
  /** The chip text per value; no entry: no chip. */
  chipLabels: Partial<Record<string, string>>;
  /** A checkbox indented under one of the options ("Leerlingen zonder groep"). */
  sub?: SubOption;
}

export interface SubOption {
  key: string;
  /** The option it stands under; with another option chosen it is disabled. */
  under: string;
  label: string;
  checked: boolean;
  title: string;
  disabledTitle: string;
  /** The chip while it is off. */
  offLabel: string;
}

/** A group whose control the screen owns (the Leerlingen search, the Schooljaar select). */
interface SlotGroup {
  kind: 'slot';
  id: SlotGroupId;
  legend: string;
}

export type FilterGroup = MultiGroup | SingleGroup | SlotGroup;

export interface Chip {
  group: MultiGroupId | SingleGroupId;
  /** The option a chip names; none for a group chip ("Observatie: 26 van 30", "Geen klas"). */
  key?: string;
  label: string;
  icon?: string;
}

/** Every option of a multi group, the pinned one first. */
export function allOptions(g: MultiGroup): ModelOption[] {
  return g.pinned ? [g.pinned, ...g.options] : [...g.options];
}

/** A multi group filters when not every option is on. */
function multiActive(g: MultiGroup): boolean {
  return allOptions(g).some((o) => !g.selected.has(o.key));
}

/** The chips of the active groups (spec 2.4): 1-3 on one per option, more one, none one. */
export function chipsFor(groups: readonly FilterGroup[]): Chip[] {
  const chips: Chip[] = [];
  for (const g of groups) {
    if (g.kind === 'single') {
      const label = g.value !== g.defaultValue ? g.chipLabels[g.value] : undefined;
      if (label) chips.push({ group: g.id, label });
      const { sub } = g;
      if (sub && !sub.checked && g.value === sub.under)
        chips.push({ group: g.id, key: sub.key, label: sub.offLabel });
      continue;
    }
    if (g.kind !== 'multi' || !multiActive(g)) continue;
    const all = allOptions(g);
    const on = all.filter((o) => g.selected.has(o.key));
    if (on.length === 0) chips.push({ group: g.id, label: g.noneLabel });
    else if (on.length > 3)
      chips.push({ group: g.id, label: `${g.legend}: ${on.length} van ${all.length}` });
    else
      for (const o of on)
        chips.push({
          group: g.id,
          key: o.key,
          label: o.label,
          ...(o.icon ? { icon: o.icon } : {}),
        });
  }
  return chips;
}

/**
 * The selection after removing a chip of a multi group: an option chip turns that option off;
 * when it was the only one on, or for a group chip, the group goes back to everything on.
 */
export function afterChipRemoved(g: MultiGroup, chip: Chip): Set<string> {
  const all = allOptions(g).map((o) => o.key);
  const on = all.filter((k) => g.selected.has(k));
  if (chip.key === undefined || (on.length === 1 && on[0] === chip.key)) return new Set(all);
  return new Set(on.filter((k) => k !== chip.key));
}

/** The keys "Alles" / "Niets" act on: the options the search leaves, the pinned one only when the search is empty. */
export function bulkKeys(g: MultiGroup, query: string): string[] {
  const q = query.trim().toLocaleLowerCase('nl');
  const visible = g.options.filter((o) => !q || o.label.toLocaleLowerCase('nl').includes(q));
  return [...(g.pinned && !q ? [g.pinned.key] : []), ...visible.map((o) => o.key)];
}

/** Who is logged in, as far as the groups care. */
export interface GroupContext {
  isAdmin: boolean;
  gast: boolean;
  /** The sectie has several vakken; then the Subvak group shows. */
  vakken: boolean;
}

/** Group ids per tab, top to bottom (spec 2.3, M3 decision 44). Role rules applied by `groupIdsFor`. */
const TAB_GROUPS: Partial<Record<ScreenName, readonly string[]>> = {
  leerlingen: ['search', 'schooljaar', 'eigen', 'schoolsoort', 'subvak', 'jaarlaag'],
  groepen: ['search', 'schooljaar', 'vak', 'eigen', 'schoolsoort', 'subvak', 'jaarlaag'],
  toetsen: [
    'search',
    'schooljaar',
    'soort',
    'eigen',
    'schoolsoort',
    'subvak',
    'jaarlaag',
    'periode',
  ],
  rubrics: ['search', 'schoolsoort', 'subvak', 'jaarlaag'],
  observaties: ['search', 'toetstype', 'eigen', 'schoolsoort', 'subvak', 'jaarlaag'],
  // `leerlijnperiode` and `onderwerp` when an opdracht has onderwerpen (`groupFor`, M5.8).
  opdrachten: [
    'search',
    'vak',
    'vakscope',
    'schoolsoort',
    'subvak',
    'jaarlaag',
    'leerlijnperiode',
    'onderwerp',
    'observatie',
  ],
  gebruikers: ['vak'],
};

/** The groups a tab shows for this user, in order; empty: the tab has no sidebar. */
export function groupIdsFor(screen: ScreenName, ctx: GroupContext): string[] {
  return (TAB_GROUPS[screen] ?? []).filter((id) => {
    if (id === 'vak') return ctx.isAdmin;
    if (id === 'vakscope') return !ctx.isAdmin && !ctx.gast;
    if (id === 'eigen') return !ctx.isAdmin && !ctx.gast;
    // The list tabs have it when there is a choice (`groupFor`).
    if (id === 'subvak') return ctx.vakken || isListTab(screen);
    return true;
  });
}
