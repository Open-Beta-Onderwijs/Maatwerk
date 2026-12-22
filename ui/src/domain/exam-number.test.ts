// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { attemptCode, examNumber } from './exam-info';
import { nextVolgnummer } from './ids';

const wi = (volgnummer: number, vakken: string[], jaarlaag = '4') => ({
  subject: 'wi',
  vakken,
  schoolsoort: ['Havo'],
  jaarlaag,
  volgnummer,
});

describe('exam numbers per category (M3 decisions 40, 41, 77)', () => {
  it('shows schoolsoort, jaarlaag, vak letter and two digits', () => {
    expect(examNumber(wi(401, ['1024']))).toBe('H4A01');
    expect(examNumber(wi(512, ['1025'], '5'))).toBe('H5B12');
    expect(attemptCode({ ...wi(403, ['1027']), parent_id: 'p', description: 'HERKANSING' })).toBe(
      'H4D03-H',
    );
    expect(examNumber({ ...wi(503, ['1026', '1024'], '5'), schoolsoort: ['Vwo'] })).toBe('VG5AC03');
  });

  it('has no vak letter in the onderbouw, without a vak and in a sectie with one vak', () => {
    expect(examNumber(wi(301, ['x-wisob'], '3'))).toBe('H301');
    expect(examNumber(wi(401, []))).toBe('H401');
    expect(examNumber({ subject: 'nat', jaarlaag: '4', volgnummer: 401 })).toBe('401');
    expect(examNumber({})).toBe('');
  });

  it('numbers a new exam after the highest of its own category', () => {
    const existing = [
      wi(401, ['1024']),
      wi(402, ['1025']),
      wi(403, ['1024']),
      wi(501, ['1025'], '5'),
      { ...wi(409, ['1025']), schoolsoort: ['Vwo'] },
    ];
    const next = (vakken: string[], schoolsoort = ['Havo']) =>
      nextVolgnummer(existing, { subject: 'wi', jaarlaag: '4', vakken, schoolsoort });
    expect(next(['1025'])).toBe(403);
    expect(next(['1024'])).toBe(404);
    expect(next(['1027'])).toBe(401);
    expect(next(['1025'], ['Vwo'])).toBe(410);
    // Vwo and gymnasium are one category.
    expect(next(['1025'], ['Gymnasium'])).toBe(410);
  });
});
