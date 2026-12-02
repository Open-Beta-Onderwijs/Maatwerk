// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { defaultTabData, type AdviesData } from '../../domain/rapport';
import { normalTabData } from './rtti-uitleg';

describe('normalTabData (review 45 m3)', () => {
  it('fills a template without grenswaarden or leeradvies with the defaults', () => {
    const old = { uitleg: { R: 'Leren' } } as unknown as AdviesData;
    const n = normalTabData(old);
    expect(n.uitleg.R).toBe('Leren');
    expect(n.uitleg.T1).toBe('');
    expect(n.leeradvies.T2).toEqual({ laag: '', midden: '', hoog: '' });
    expect(n.grenswaarden).toEqual(defaultTabData().grenswaarden);
  });

  it('keeps stored values and makes the grenswaarden whole numbers from 0 to 100', () => {
    const stored = defaultTabData();
    stored.leeradvies.R = { laag: 'a', midden: 'b', hoog: 'c' };
    const g = stored.grenswaarden as unknown as Record<string, Record<string, unknown>>;
    g.R = { laag_midden: '35"><img src=x>', midden_hoog: 150 };
    g.T1 = { laag_midden: 33.4, midden_hoog: -5 };
    const n = normalTabData(stored);
    expect(n.leeradvies.R).toEqual({ laag: 'a', midden: 'b', hoog: 'c' });
    expect(n.grenswaarden.R).toEqual({ laag_midden: 40, midden_hoog: 100 });
    expect(n.grenswaarden.T1).toEqual({ laag_midden: 33, midden_hoog: 0 });
  });

  it('gives the defaults for no file', () => {
    expect(normalTabData(null)).toEqual(defaultTabData());
  });
});
