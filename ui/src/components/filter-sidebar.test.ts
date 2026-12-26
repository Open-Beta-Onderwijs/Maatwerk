// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FilterGroup, MultiGroup } from '../shell/filter-model';
import { clearFilterSearches, renderChipRow, renderFilterGroups } from './filter-sidebar';

const ss: MultiGroup = {
  kind: 'multi',
  id: 'schoolsoort',
  legend: 'Schoolsoort',
  options: [
    { key: 'Havo', label: 'Havo' },
    { key: 'Vwo', label: 'Vwo' },
  ],
  selected: new Set(['Vwo']),
  noneLabel: 'Geen schoolsoort',
};
const obs: MultiGroup = {
  kind: 'multi',
  id: 'observatie',
  legend: 'Observatie',
  options: [
    { key: 'a', label: 'Rekenen', icon: '🧮' },
    { key: 'b', label: 'Formules' },
  ],
  pinned: { key: 'z', label: 'Zonder observatie' },
  selected: new Set(['z', 'a', 'b']),
  noneLabel: 'Observatie: geen',
  search: { label: 'Zoek observatie', meer: 'observaties', geen: 'Geen observatie gevonden' },
};
const eigen: FilterGroup = {
  kind: 'single',
  id: 'eigen',
  legend: 'Eigen',
  options: [
    { key: 'alle', label: 'Alle toetsen' },
    { key: 'eigen', label: 'Eigen toetsen' },
  ],
  value: 'alle',
  defaultValue: 'alle',
  chipLabels: {},
};

function handlers() {
  return { setOptions: vi.fn(), choose: vi.fn(), toggleSub: vi.fn(), slot: vi.fn(() => null) };
}

beforeEach(() => {
  document.body.innerHTML = '<aside id="host"></aside>';
  clearFilterSearches();
});

const host = () => document.getElementById('host')!;

describe('renderFilterGroups', () => {
  it('draws fieldsets with legends, checkboxes and radios', () => {
    renderFilterGroups(host(), [eigen, ss], handlers());
    const sets = host().querySelectorAll('fieldset');
    expect([...sets].map((f) => f.querySelector('legend')!.textContent)).toEqual([
      'Eigen',
      'Schoolsoort',
    ]);
    const boxes = host().querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect([...boxes].map((b) => b.checked)).toEqual([false, true]);
    expect(host().querySelectorAll('input[type="radio"]:checked')).toHaveLength(1);
    expect(host().querySelector('.fs-link')!.getAttribute('aria-label')).toBe(
      'Schoolsoort: alles aanvinken',
    );
  });

  it('reports a checkbox, a radio and Alles / Niets', () => {
    const h = handlers();
    renderFilterGroups(host(), [eigen, ss], h);
    const havo = host().querySelector<HTMLInputElement>('input[value="Havo"]')!;
    havo.click();
    expect(h.setOptions).toHaveBeenCalledWith('schoolsoort', ['Havo'], true);
    host().querySelector<HTMLInputElement>('input[value="eigen"]')!.click();
    expect(h.choose).toHaveBeenCalledWith('eigen', 'eigen');
    host().querySelectorAll<HTMLButtonElement>('.fs-link')[1]!.click();
    expect(h.setOptions).toHaveBeenLastCalledWith('schoolsoort', ['Havo', 'Vwo'], false);
  });

  it('the observatie search hides options, counts, and narrows Alles / Niets', () => {
    const h = handlers();
    renderFilterGroups(host(), [obs], h);
    const search = host().querySelector<HTMLInputElement>('.fs-search')!;
    expect(host().querySelector('.fs-search-count')!.textContent).toBe('2 van 2 observaties');
    search.value = 'form';
    search.dispatchEvent(new Event('input'));
    const hidden = [...host().querySelectorAll<HTMLElement>('.fs-list .fs-opt')].map(
      (r) => r.hidden,
    );
    expect(hidden).toEqual([true, false]);
    expect(host().querySelector('.fs-search-count')!.textContent).toBe('1 van 2 observaties');
    // "Zonder observatie" stays visible above the list.
    expect(host().querySelector<HTMLElement>('input[value="z"]')!.closest('label')!.hidden).toBe(
      false,
    );
    host().querySelector<HTMLButtonElement>('.fs-link')!.click();
    expect(h.setOptions).toHaveBeenCalledWith('observatie', ['b'], true);
    search.value = 'xyz';
    search.dispatchEvent(new Event('input'));
    expect(host().querySelector<HTMLElement>('.fs-empty')!.hidden).toBe(false);
  });

  it('a redraw keeps the search text and the focused control', () => {
    renderFilterGroups(host(), [eigen, obs], handlers());
    const search = host().querySelector<HTMLInputElement>('.fs-search')!;
    search.value = 'rek';
    search.dispatchEvent(new Event('input'));
    host().querySelector<HTMLInputElement>('input[value="a"]')!.focus();
    renderFilterGroups(host(), [eigen, obs], handlers());
    expect(host().querySelector<HTMLInputElement>('.fs-search')!.value).toBe('rek');
    expect((document.activeElement as HTMLInputElement).value).toBe('a');
  });

  it('a checkbox under a radio: its name, and disabled with the reason (M3 decision 44)', () => {
    const sub = {
      key: 'zonder-groep',
      under: 'alle',
      label: 'Leerlingen zonder groep',
      checked: true,
      title: 'Leerlingen die in geen groep zitten',
      disabledTitle: 'Alleen bij Alle leerlingen',
      offLabel: '',
    };
    const h = handlers();
    renderFilterGroups(host(), [{ ...eigen, sub } as FilterGroup], h);
    const rows = [...host().querySelectorAll('label')];
    expect(rows.map((r) => r.textContent)).toEqual([
      'Alle toetsen',
      'Leerlingen zonder groep',
      'Eigen toetsen',
    ]);
    const box = () => host().querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box().disabled).toBe(false);
    expect(box().hasAttribute('aria-describedby')).toBe(false);
    box().focus();
    box().click();
    expect(h.toggleSub).toHaveBeenCalledWith('eigen', false);
    renderFilterGroups(host(), [{ ...eigen, sub } as FilterGroup], h);
    expect(document.activeElement).toBe(box());
    renderFilterGroups(host(), [{ ...eigen, value: 'eigen', sub } as FilterGroup], h);
    expect(box().disabled).toBe(true);
    expect(box().closest('label')!.title).toBe('Alleen bij Alle leerlingen');
    // For a screen reader too (review M3.5 n2).
    const why = document.getElementById(box().getAttribute('aria-describedby') ?? '');
    expect(why?.textContent).toBe('Alleen bij Alle leerlingen');
    expect(why?.hidden).toBe(true);
  });

  it('a colour block is decoration: the label names the option', () => {
    const g: MultiGroup = {
      ...ss,
      id: 'soort',
      options: [{ key: 'po', label: 'Praktische opdracht', swatch: 'test-badge test-badge--po' }],
    };
    renderFilterGroups(host(), [g], handlers());
    const block = host().querySelector('.fs-swatch')!;
    expect(block.className).toContain('test-badge--po');
    expect(block.getAttribute('aria-hidden')).toBe('true');
    expect(block.closest('label')!.textContent).toBe('Praktische opdracht');
  });

  it('puts the screen control into a slot group', () => {
    const select = document.createElement('div');
    select.id = 'year';
    const h = { ...handlers(), slot: vi.fn(() => select) };
    renderFilterGroups(host(), [{ kind: 'slot', id: 'schooljaar', legend: 'Schooljaar' }], h);
    expect(host().querySelector('fieldset #year')).toBe(select);
  });
});

describe('renderChipRow', () => {
  beforeEach(() => {
    document.body.innerHTML =
      '<section class="screen"><div class="screen-header"><h2>Toetsen</h2></div><div id="row"></div></section>';
  });
  const row = () => document.getElementById('row')!;
  const chips = [
    { group: 'schoolsoort' as const, key: 'Vwo', label: 'Vwo' },
    { group: 'toetstype' as const, label: 'Alleen PO' },
  ];

  it('draws named chips and Wis filters; nothing when no filter is active', () => {
    const h = { remove: vi.fn(), clear: vi.fn() };
    renderChipRow(row(), chips, h);
    const buttons = row().querySelectorAll<HTMLButtonElement>('.filter-chip');
    expect([...buttons].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Filter Vwo verwijderen',
      'Filter Alleen PO verwijderen',
    ]);
    buttons[1]!.click();
    expect(h.remove).toHaveBeenCalledWith(chips[1]);
    row().querySelector<HTMLButtonElement>('.filter-clear')!.click();
    expect(h.clear).toHaveBeenCalled();
    renderChipRow(row(), [], h);
    expect(row().querySelector<HTMLElement>('.filter-chips')!.hidden).toBe(true);
  });

  it('after a removal the focus goes to the next chip, Wis filters, or the title', () => {
    const h = { remove: vi.fn(), clear: vi.fn() };
    renderChipRow(row(), chips.slice(1), h, 0);
    expect(document.activeElement?.textContent).toContain('Alleen PO');
    renderChipRow(row(), chips.slice(0, 1), h, 1);
    expect(document.activeElement?.textContent).toBe('Wis filters');
    renderChipRow(row(), [], h, 0);
    expect(document.activeElement?.tagName).toBe('H2');
  });
});
