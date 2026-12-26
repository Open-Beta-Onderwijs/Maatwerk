// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  type MultiGroup,
  type SingleGroup,
  afterChipRemoved,
  bulkKeys,
  chipsFor,
  groupIdsFor,
} from './filter-model';

const klas = (on: string[]): MultiGroup => ({
  kind: 'multi',
  id: 'jaarlaag',
  legend: 'Klas',
  options: ['1', '2', '3', '4', '5', '6'].map((k) => ({ key: k, label: `Klas ${k}` })),
  selected: new Set(on),
  noneLabel: 'Geen klas',
});

const obs = (on: string[]): MultiGroup => ({
  kind: 'multi',
  id: 'observatie',
  legend: 'Observatie',
  options: [
    { key: 'a', label: 'Rekenen', icon: '🧮' },
    { key: 'b', label: 'Formules' },
  ],
  pinned: { key: 'z', label: 'Zonder observatie' },
  selected: new Set(on),
  noneLabel: 'Observatie: geen',
  search: { label: 'Zoek observatie', meer: 'observaties', geen: 'Geen observatie gevonden' },
});

const toetstype = (value: string): SingleGroup => ({
  kind: 'single',
  id: 'toetstype',
  legend: 'Toetstype',
  options: [],
  value,
  defaultValue: 'alle',
  chipLabels: { toets: 'Alleen toetsen', po: 'Alleen PO' },
});

describe('chipsFor', () => {
  it('shows nothing when every option is on', () => {
    expect(chipsFor([klas(['1', '2', '3', '4', '5', '6'])])).toEqual([]);
  });
  it('one chip per option for 1-3 on, with the icon', () => {
    expect(chipsFor([klas(['2', '5'])]).map((c) => c.label)).toEqual(['Klas 2', 'Klas 5']);
    expect(chipsFor([obs(['a'])])).toEqual([
      { group: 'observatie', key: 'a', label: 'Rekenen', icon: '🧮' },
    ]);
  });
  it('one group chip for more than 3 on, counting the pinned option', () => {
    expect(chipsFor([klas(['1', '2', '3', '4'])])).toEqual([
      { group: 'jaarlaag', label: 'Klas: 4 van 6' },
    ]);
  });
  it('the none chip when nothing is on', () => {
    expect(chipsFor([klas([])])[0]!.label).toBe('Geen klas');
    expect(chipsFor([obs([])])[0]!.label).toBe('Observatie: geen');
  });
  it('the checkbox under a radio: a chip when it is off and in use', () => {
    const g = (value: string, checked: boolean): SingleGroup => ({
      ...toetstype(value),
      sub: {
        key: 's',
        under: 'alle',
        label: '',
        checked,
        title: '',
        disabledTitle: '',
        offLabel: 'Met groep',
      },
    });
    expect(chipsFor([g('alle', true)])).toEqual([]);
    expect(chipsFor([g('alle', false)])).toEqual([
      { group: 'toetstype', key: 's', label: 'Met groep' },
    ]);
    expect(chipsFor([g('x', false)])).toEqual([]);
  });
  it('a single group only off its default and when it has a chip label', () => {
    expect(chipsFor([toetstype('alle')])).toEqual([]);
    expect(chipsFor([toetstype('po')])).toEqual([{ group: 'toetstype', label: 'Alleen PO' }]);
  });
});

describe('afterChipRemoved', () => {
  it('an option chip turns that option off', () => {
    expect([
      ...afterChipRemoved(klas(['2', '5']), { group: 'jaarlaag', key: '2', label: '' }),
    ]).toEqual(['5']);
  });
  it('the last option chip or a group chip turns everything back on', () => {
    expect(afterChipRemoved(klas(['2']), { group: 'jaarlaag', key: '2', label: '' }).size).toBe(6);
    expect(afterChipRemoved(klas([]), { group: 'jaarlaag', label: 'Geen klas' }).size).toBe(6);
    expect([...afterChipRemoved(obs([]), { group: 'observatie', label: '' })]).toEqual([
      'z',
      'a',
      'b',
    ]);
  });
});

describe('bulkKeys', () => {
  it('includes the pinned option only with an empty search', () => {
    expect(bulkKeys(obs([]), '')).toEqual(['z', 'a', 'b']);
    expect(bulkKeys(obs([]), 'form')).toEqual(['b']);
    expect(bulkKeys(obs([]), 'xyz')).toEqual([]);
  });
});

describe('groupIdsFor', () => {
  const teacher = { isAdmin: false, gast: false, vakken: false };
  it('follows the spec order per tab', () => {
    expect(groupIdsFor('leerlingen', teacher)).toEqual([
      'search',
      'schooljaar',
      'eigen',
      'schoolsoort',
      'subvak',
      'jaarlaag',
    ]);
    expect(groupIdsFor('opdrachten', teacher)).toEqual([
      'search',
      'vakscope',
      'schoolsoort',
      'jaarlaag',
      'leerlijnperiode',
      'onderwerp',
      'observatie',
    ]);
  });
  it('the admin gets Vak and no Eigen; the gast neither Eigen nor the vak scope', () => {
    const admin = { isAdmin: true, gast: false, vakken: false };
    expect(groupIdsFor('groepen', admin)).toEqual([
      'search',
      'schooljaar',
      'vak',
      'schoolsoort',
      'subvak',
      'jaarlaag',
    ]);
    expect(groupIdsFor('gebruikers', admin)).toEqual(['vak']);
    expect(groupIdsFor('opdrachten', { isAdmin: false, gast: true, vakken: false })[1]).toBe(
      'schoolsoort',
    );
  });
  it('a sectie with several vakken adds their group; tabs without filters get none', () => {
    expect(groupIdsFor('toetsen', { ...teacher, vakken: true }).slice(-3)).toEqual([
      'subvak',
      'jaarlaag',
      'periode',
    ]);
    expect(groupIdsFor('rubrics', teacher)).not.toContain('subvak');
    expect(groupIdsFor('instellingen', teacher)).toEqual([]);
  });
});
