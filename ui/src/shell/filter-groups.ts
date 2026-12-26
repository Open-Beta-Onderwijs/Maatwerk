// SPDX-License-Identifier: AGPL-3.0-or-later

// The filter groups of a tab as the sidebar draws them, from the filter state (split from
// shell/filter-bar.ts in step 53, review 50 m6). Pure: no DOM.

import {
  EIGEN_LABELS,
  type FilterOption,
  KLAS_OPTIONS,
  type ObservatieOption,
  sectieOptions,
  type OnderwerpGroepen,
  ZONDER_OBSERVATIE,
  ZONDER_ONDERWERP,
} from './filter-labels';
import { TEST_KINDS, testKindBadgeClass, type TestKind } from '../domain/test-type';
import {
  type FilterGroup,
  type MultiGroup,
  type MultiGroupId,
  type SingleGroup,
  type SingleGroupId,
  type SubOption,
  isListTab,
} from './filter-model';
import type { TabGroups } from './filter-tabs';
import type { ScreenName } from './nav';

/** The filter state the groups show (`filter-state.ts` owns it). */
interface GroupState {
  adminSubject: string | null;
  schoolsoorten: ReadonlySet<string>;
  jaarlagen: ReadonlySet<string>;
  /** The vakken that are on, of a sectie with several. */
  vakken: ReadonlySet<string>;
  periodes: ReadonlySet<string>;
  eigenOnly: boolean;
  observaties: ReadonlySet<string> | null;
  /** Opdrachten (M5.8): null is every onderwerp; the periodes of the leerlijn. */
  onderwerpen: ReadonlySet<string> | null;
  leerlijnPeriodes: ReadonlySet<string>;
  alleVakken: boolean;
  toetstype: 'alle' | 'toets' | 'po';
}

/** The choices on a list tab, as they hold now: Schoolsoort, Vak and Eigen are of the three tabs. */
export interface TabState {
  /** Keys of `soortChoices` and `vakFilterChoices`; '': "Alle". */
  schoolsoort: string;
  vak: string;
  eigen: boolean;
  /** Leerlingen: students without a group show under "Alle leerlingen". */
  zonderGroep: boolean;
  /** Toetsen: the kinds of Soort resultaat that are on. */
  soorten: ReadonlySet<TestKind>;
}

export interface GroupInputs {
  state: GroupState;
  schoolsoortOptions: readonly string[];
  /** The vakken of the sectie, when it has several. */
  vakOpts: readonly FilterOption[];
  periodeOpts: readonly FilterOption[];
  observatieOptions: readonly ObservatieOption[];
  /** Null: no opdracht on the tab has an onderwerp, so nothing to filter. */
  onderwerpen: OnderwerpGroepen | null;
  leerlijnPeriodeOpts: readonly FilterOption[];
  /** Of a list tab: its choices, and the options of its Schoolsoort and Vak (empty: no group). */
  tab: TabGroups | null;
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

/** A radio group with "Alle" on top, or null when there is nothing to choose. */
function radios(
  id: SingleGroupId,
  legend: string,
  options: readonly FilterOption[],
  value: string,
): SingleGroup | null {
  if (!options.length) return null;
  const chipLabels = Object.fromEntries(options.filter((o) => o.key).map((o) => [o.key, o.label]));
  return { kind: 'single', id, legend, options, value, defaultValue: '', chipLabels };
}

const ZONDER_GROEP: Omit<SubOption, 'checked'> = {
  key: 'zonder-groep',
  under: 'alle',
  label: 'Leerlingen zonder groep',
  title: 'Leerlingen die in geen groep van je sectie zitten',
  disabledTitle: 'Alleen bij Alle leerlingen',
  offLabel: 'Alleen leerlingen met een groep',
};

export function groupFor(id: string, screen: ScreenName, g: GroupInputs): FilterGroup | null {
  const { state, tab } = g;
  switch (id) {
    case 'search':
      return { kind: 'slot', id: 'search', legend: SEARCH_LEGENDS[screen] ?? 'Zoeken' };
    case 'schooljaar':
      return { kind: 'slot', id: 'schooljaar', legend: 'Schooljaar' };
    case 'vak': {
      // On Groepen the vakken of the chosen sectie are a group of their own, called Vak.
      const [legend, all] = isListTab(screen) ? ['Sectie', 'Alle secties'] : ['Vak', 'Alle vakken'];
      return {
        kind: 'single',
        id: 'vak',
        legend,
        options: [{ key: '', label: all }, ...sectieOptions()],
        value: state.adminSubject ?? '',
        defaultValue: '',
        chipLabels: Object.fromEntries(sectieOptions().map((o) => [o.key, o.label])),
      };
    }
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
        value: (tab ? tab.state.eigen : state.eigenOnly) ? 'eigen' : 'alle',
        defaultValue: 'alle',
        // On the list tabs a chip, as in mock 133; elsewhere none (spec step 50, 2.4).
        chipLabels: tab ? { eigen: labels[1] } : {},
        ...(tab && screen === 'leerlingen'
          ? { sub: { ...ZONDER_GROEP, checked: tab.state.zonderGroep } }
          : {}),
      };
    }
    // The five kinds with the colour of their badge: the legend of the cards too.
    case 'soort':
      return multi(
        'soort',
        'Soort resultaat',
        TEST_KINDS.map(({ kind, label }) => ({
          key: kind,
          label,
          swatch: testKindBadgeClass(kind),
        })),
        tab?.state.soorten ?? new Set(),
        'Geen soort resultaat',
      );
    case 'schoolsoort':
      if (tab) return radios('schoolsoort', 'Schoolsoort', tab.soorten, tab.state.schoolsoort);
      return multi(
        'schoolsoort',
        'Schoolsoort',
        g.schoolsoortOptions.map((s) => ({ key: s, label: s })),
        state.schoolsoorten,
        'Geen schoolsoort',
      );
    // The vakken of a sectie with several (user, 2026-12-10: "Subvak").
    case 'subvak':
      if (tab) return radios('subvak', 'Vak', tab.vakken, tab.state.vak);
      return multi('subvak', 'Subvak', g.vakOpts, state.vakken, 'Geen subvak');
    case 'jaarlaag':
      return multi('jaarlaag', 'Jaarlaag', KLAS_OPTIONS, state.jaarlagen, 'Geen jaarlaag');
    case 'periode':
      return multi('periode', 'Periode', g.periodeOpts, state.periodes, 'Geen periode');
    // Of the leerlijn, not of the opdracht: the legend says so.
    case 'leerlijnperiode':
      if (!g.onderwerpen?.periodes.length) return null;
      return multi(
        'leerlijnperiode',
        'Periode in de leerlijn',
        g.leerlijnPeriodeOpts,
        state.leerlijnPeriodes,
        'Geen periode',
      );
    case 'onderwerp': {
      if (!g.onderwerpen) return null;
      const options = g.onderwerpen.opties.map((o) => ({ key: o.id, label: o.naam }));
      return {
        kind: 'multi',
        id: 'onderwerp',
        legend: 'Onderwerp',
        options,
        pinned: { key: ZONDER_ONDERWERP, label: 'Zonder onderwerp' },
        selected: state.onderwerpen ?? new Set([ZONDER_ONDERWERP, ...options.map((o) => o.key)]),
        noneLabel: 'Onderwerp: geen',
        search: {
          label: 'Zoek onderwerp',
          meer: 'onderwerpen',
          geen: 'Geen onderwerp gevonden',
        },
      };
    }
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
        search: {
          label: 'Zoek observatie',
          meer: 'observaties',
          geen: 'Geen observatie gevonden',
        },
      };
    }
    default:
      return null;
  }
}
