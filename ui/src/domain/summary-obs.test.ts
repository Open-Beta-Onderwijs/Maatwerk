// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { summaryObservaties } from './summary-obs';

describe('summaryObservaties (review 33 m4)', () => {
  const obs: Record<string, string[]> = { t1: ['a', 'b'], t1h: ['b', 'c'] };
  const of = (id: string) => obs[id] ?? [];

  it('takes the observaties of the attempt that counts', () => {
    expect(summaryObservaties(of, 't1h', ['t1', 't1h'])).toEqual(['b', 'c']);
  });

  it('without a grade, those of every attempt, each once', () => {
    expect(summaryObservaties(of, null, ['t1', 't1h'])).toEqual(['a', 'b', 'c']);
    expect(summaryObservaties(of, null, [])).toEqual([]);
  });
});
