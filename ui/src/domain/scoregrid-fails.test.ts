// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { failsText } from './scoregrid';

describe('failsText (Scores invoeren status line, user 2026-12-10)', () => {
  it('counts the grades below 5,5 among the students with a grade', () => {
    expect(failsText(['5,4', '5,5', '7,0', '3,2', '8,1'])).toBe('2 onvoldoendes (40%)');
  });
  it('skips students without a grade', () => {
    expect(failsText(['4,0', '', '—', '6,0'])).toBe('1 onvoldoende (50%)');
  });
  it('is empty when no student has a grade', () => {
    expect(failsText(['', '—'])).toBe('');
  });
  it('says 0 when nobody fails', () => {
    expect(failsText(['6,0'])).toBe('0 onvoldoendes (0%)');
  });
});
