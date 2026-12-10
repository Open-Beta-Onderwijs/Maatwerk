// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { attemptCode, examNumber } from './exam-info';
import { nextVolgnummer } from './ids';

const wi = (volgnummer: number, subcategory: string | null, jaarlaag = '4') => ({
  subject: 'wi',
  subcategory,
  jaarlaag,
  volgnummer,
});

describe('wiskunde numbers per variant (user, 2026-12-10)', () => {
  it('shows jaarlaag, variant letter and two digits', () => {
    expect(examNumber(wi(401, 'wisa'))).toBe('4A01');
    expect(examNumber(wi(512, 'wisB', '5'))).toBe('5B12');
    expect(attemptCode({ ...wi(403, 'wisd'), parent_id: 'p', description: 'HERKANSING' })).toBe(
      '4D03-H',
    );
  });

  it('keeps the plain number for onderbouw, an unknown variant and other vakken', () => {
    expect(examNumber(wi(301, 'onderbouw', '3'))).toBe('301');
    expect(examNumber(wi(401, null))).toBe('401');
    expect(examNumber({ subject: 'nat', jaarlaag: '4', volgnummer: 401 })).toBe('401');
    expect(examNumber({})).toBe('');
  });

  it('numbers a new exam after the highest of its own variant', () => {
    const existing = [wi(401, 'wisa'), wi(402, 'wisb'), wi(403, 'wisa'), wi(501, 'wisb', '5')];
    expect(nextVolgnummer(existing, '4', { subject: 'wi', subcategory: 'wisb' })).toBe(403);
    expect(nextVolgnummer(existing, '4', { subject: 'wi', subcategory: 'wisa' })).toBe(404);
    expect(nextVolgnummer(existing, '4', { subject: 'wi', subcategory: 'wisc' })).toBe(401);
    // Without a variant: over the whole jaarlaag, as before.
    expect(nextVolgnummer(existing, '4')).toBe(404);
  });
});
