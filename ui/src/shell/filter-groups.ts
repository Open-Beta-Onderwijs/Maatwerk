// SPDX-License-Identifier: AGPL-3.0-or-later

// The filter groups of a tab as the sidebar draws them, from the filter state (split from
// shell/filter-bar.ts in step 53, review 50 m6). Pure: no DOM.

import {
  EIGEN_LABELS,
  type FilterOption,
  KLAS_OPTIONS,
  type ObservatieOption,
  PERIODE_OPTIONS,
  sectieOptions,
  ZONDER_OBSERVATIE,
} from './filter-labels';
import type { FilterGroup, MultiGroup, MultiGroupId } from './filter-model';
import type { ScreenName } from './nav';

/** The filter state the groups show (`filter-bar.ts` owns it). */
interface GroupState {
  adminSubject: string | null;
  schoolsoorten: ReadonlySet<string>;
  jaarlagen: ReadonlySet<string>;
  /** The vakken that are on, of a sectie with several. */
  vakken: ReadonlySet<string>;
  periodes: ReadonlySet<string>;
  eigenOnly: boolean;
  observaties: ReadonlySet<string> | null;
  alleVakken: boolean;
  toetstype: 'alle' | 'toets' | 'po';
}

export interface GroupInputs {
  state: GroupState;
  schoolsoortOptions: readonly string[];
  /** The vakken of the sectie, when it has several. */
  vakOpts: readonly FilterOption[];
  observatieOptions: readonly ObservatieOption[];
  /** Every observatie key, "Zonder observatie" first (all on when nothing is chosen). */
  allObservatieKeys: string[];
}

/** The search field's legend (and label) per tab. */
export const SEARCH_LEGENDS: Partial<Record<ScreenName, string>> = {
  leerlingen: 'Zoek leerling',
  groepen: 'Zoek groep',
  toetsen: 'Zoek toets',
  rubrics: 'Zoek rubric',
  observaties: 'Zoek observatie',
  opdrachten: 'Zoek opdracht',
};

function multi(
  id: MultiGroupId,
  legend: string,
  options: readonly FilterOption[],
  selected: ReadonlySet<string>,
  noneLabel: string,
): MultiGroup {
  return { kind: 'multi', id, legend, options, selected, noneLabel };
}

export function groupFor(id: string, screen: ScreenName, g: GroupInputs): FilterGroup | null {
  const { state } = g;
  switch (id) {
    case 'search':
      return { kind: 'slot', id: 'search', legend: SEARCH_LEGENDS[screen] ?? 'Zoeken' };
    case 'schooljaar':
      return { kind: 'slot', id: 'schooljaar', legend: 'Schooljaar' };
    case 'vak':
      return {
        kind: 'single',
        id: 'vak',
        legend: 'Vak',
        options: [{ key: '', label: 'Alle vakken' }, ...sectieOptions()],
        value: state.adminSubject ?? '',
        defaultValue: '',
        chipLabels: Object.fromEntries(sectieOptions().map((o) => [o.key, o.label])),
      };
    case 'vakscope':
      return {
        kind: 'single',
        id: 'vakscope',
        legend: 'Vak',
        options: [
          { key: 'mijn', label: 'Mijn vak' },
          { key: 'alle', label: 'Alle vakken' },
        ],
        value: state.alleVakken ? 'alle' : 'mijn',
        defaultValue: 'mijn',
        chipLabels: { alle: 'Alle vakken' },
      };
    case 'toetstype':
      return {
        kind: 'single',
        id: 'toetstype',
        legend: 'Toetstype',
        options: [
          { key: 'alle', label: 'Alle toetstypes' },
          { key: 'toets', label: 'Toets' },
          { key: 'po', label: 'PO' },
        ],
        value: state.toetstype,
        defaultValue: 'alle',
        chipLabels: { toets: 'Alleen toetsen', po: 'Alleen PO' },
      };
    case 'eigen': {
      const labels = EIGEN_LABELS[screen];
      if (!labels) return null;
      return {
        kind: 'single',
        id: 'eigen',
        legend: 'Eigen',
        options: [
          { key: 'alle', label: labels[0] },
          { key: 'eigen', label: labels[1] },
        ],
        value: state.eigenOnly ? 'eigen' : 'alle',
        defaultValue: 'alle',
        chipLabels: {},
      };
    }
    case 'schoolsoort':
      return multi(
        'schoolsoort',
        'Schoolsoort',
        g.schoolsoortOptions.map((s) => ({ key: s, label: s })),
        state.schoolsoorten,
        'Geen schoolsoort',
      );
    // The vakken of a sectie with several (user, 2026-12-10: "Subvak").
    case 'subvak':
      return multi('subvak', 'Subvak', g.vakOpts, state.vakken, 'Geen subvak');
    case 'jaarlaag':
      return multi('jaarlaag', 'Jaarlaag', KLAS_OPTIONS, state.jaarlagen, 'Geen jaarlaag');
    case 'periode':
      return multi('periode', 'Periode', PERIODE_OPTIONS, state.periodes, 'Geen periode');
    case 'observatie': {
      const keys = g.allObservatieKeys;
      return {
        kind: 'multi',
        id: 'observatie',
        legend: 'Observatie',
        options: g.observatieOptions.map((o) => ({
          key: o.id,
          label: o.naam ?? '',
          ...(o.icon ? { icon: o.icon } : {}),
        })),
        pinned: { key: ZONDER_OBSERVATIE, label: 'Zonder observatie' },
        selected: state.observaties ?? new Set(keys),
        noneLabel: 'Observatie: geen',
        search: true,
      };
    }
    default:
      return null;
  }
}
