// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { batchName, pageKeys } from './renders';

describe('the demo pre-renders (M1.1h)', () => {
  it('takes the pages of one name in page order, not text order', () => {
    const keys = [
      './renders/opdracht-a-10.svg',
      './renders/opdracht-a-2.svg',
      './renders/opdracht-a-1.svg',
      './renders/opdracht-ab-1.svg',
      './renders/opdracht-a.pdf',
      './renders/rubric-1.svg',
    ];
    expect(pageKeys(keys, 'opdracht-a')).toEqual([
      './renders/opdracht-a-1.svg',
      './renders/opdracht-a-2.svg',
      './renders/opdracht-a-10.svg',
    ]);
    expect(pageKeys(keys, 'rubric')).toEqual(['./renders/rubric-1.svg']);
    expect(pageKeys(keys, 'nieuw')).toEqual([]);
  });

  it("shows an opdracht's own PDF for one job and the sample for more", () => {
    expect(batchName([{ opdrachtId: 'x' }])).toBe('opdracht-x');
    expect(batchName([{ opdrachtId: 'x' }, { opdrachtId: 'y' }])).toBe('opdrachten-genereren');
  });
});
