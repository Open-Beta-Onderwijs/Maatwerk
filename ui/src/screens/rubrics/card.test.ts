// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import type { Rubric } from '../../domain/rubric';
import { rubricCardHtml, rubricDeleteBlock, rubricMetaLine } from './card';

const rubric = (over: Partial<Rubric> = {}): Rubric => ({
  id: 'r1',
  naam: 'Practicum <verslag>',
  subject: 'nat',
  schoolsoort: ['Havo', 'Vwo'],
  jaarlagen: ['3', '4'],
  obs_ids: [],
  categories: [
    { id: 'c1', naam: 'Theorie', max: 8, soort: 'normaal', obs_ids: [], niveaus: [] },
    { id: 'c2', naam: 'Extra', max: 4, soort: 'bonus', obs_ids: [], niveaus: [] },
  ],
  ...over,
});

function dom(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  return host.firstElementChild as HTMLElement;
}

describe('rubricCardHtml', () => {
  it('has the item card layout: name and ⋮, chips, meta, jaarlagen and use', () => {
    const el = dom(rubricCardHtml(rubric(), 0));
    expect(el.classList.contains('icard')).toBe(true);
    expect(el.dataset.rubricId).toBe('r1');
    expect(el.querySelector('.icard-title')!.textContent).toBe('Practicum <verslag>');
    expect(el.querySelector('[data-action="rubric-menu"]')!.getAttribute('data-id')).toBe('r1');
    expect([...el.querySelectorAll('.rubric-chip')].map((c) => c.textContent)).toEqual([
      'Theorie 8',
      'Extra 4 · bonus',
    ]);
    expect(el.querySelectorAll('.icard-jl--on')).toHaveLength(2);
    expect(el.querySelector('.icard-use')!.textContent).toBe('nog niet gebruikt');
  });

  it('has no buttons besides the title and ⋮ (user, 2026-12-07)', () => {
    const el = dom(rubricCardHtml(rubric(), 2));
    expect([...el.querySelectorAll('button')].map((b) => b.dataset.action)).toEqual([
      'preview',
      'rubric-menu',
    ]);
  });

  it('shows the PO count with the lock tooltip when in use', () => {
    const use = dom(rubricCardHtml(rubric(), 2)).querySelector('.rubric-lock')!;
    expect(use.textContent).toBe("2 PO's");
    expect(use.getAttribute('title')).toMatch(/liggen vast/);
    expect(dom(rubricCardHtml(rubric(), 1)).querySelector('.rubric-lock')!.textContent).toBe(
      '1 PO',
    );
  });

  it('names a rubric without a name', () => {
    const el = dom(rubricCardHtml(rubric({ naam: '' }), 0));
    expect(el.querySelector('.icard-title')!.textContent).toBe('Naamloze rubric');
  });
});

describe('rubricMetaLine', () => {
  it('joins schoolsoort, vak and the points; missing parts are left out', () => {
    expect(rubricMetaLine(rubric())).toBe('Havo, Vwo · Natuurkunde · 8 punten + 4 bonus');
    expect(rubricMetaLine(rubric({ schoolsoort: [], subject: '' }))).toBe('8 punten + 4 bonus');
  });
});

describe('rubricDeleteBlock', () => {
  it('blocks a rubric a PO uses', () => {
    expect(rubricDeleteBlock(0)).toBeNull();
    expect(rubricDeleteBlock(1)).toMatch(/PO gebruikt/);
  });

  it('blocks when the use could not be read (fail closed, review 1.0 n43)', () => {
    expect(rubricDeleteBlock(null)).toMatch(/Kan niet nagaan/);
  });
});
