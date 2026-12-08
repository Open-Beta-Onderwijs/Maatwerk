// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { previewButtonHtml } from '../../components/preview-panel/panel';
import type { Rubric } from '../../domain/rubric';
import { rubricPreviewButtons, rubricPreviewMeta } from './preview';

const rubric: Rubric = {
  id: 'r1',
  naam: 'Verslag',
  subject: 'nat',
  schoolsoort: ['Havo'],
  jaarlagen: ['4', '3'],
  obs_ids: [],
  categories: [{ id: 'a', naam: 'Theorie', max: 8, soort: 'normaal', obs_ids: [], niveaus: [] }],
};

describe('rubric preview', () => {
  it('has the card meta line and the jaarlagen in the header', () => {
    expect(rubricPreviewMeta(rubric)).toBe('Havo · Natuurkunde · 8 punten · jaarlagen 3, 4');
  });

  it('top bar: Dupliceren, Afdrukken, Bewerken for a teacher; Kopieer naar…, Afdrukken for a Gast', () => {
    expect(rubricPreviewButtons(false).map((b) => [b.label, !!b.write])).toEqual([
      ['Bewerken', true],
      ['Dupliceren', true],
      ['Afdrukken', false],
    ]);
    expect(rubricPreviewButtons(true).map((b) => b.label)).toEqual(['Kopieer naar…', 'Afdrukken']);
  });

  it('draws each button as an icon with its label as tooltip and name', () => {
    const html = previewButtonHtml({
      action: 'edit',
      icon: '<svg></svg>',
      label: 'Bewerken',
      write: true,
    });
    expect(html).toContain('data-preview="edit"');
    expect(html).toContain('title="Bewerken"');
    expect(html).toContain('aria-label="Bewerken"');
    expect(html).toContain('data-write');
    expect(html).not.toMatch(/>Bewerken</);
  });
});
