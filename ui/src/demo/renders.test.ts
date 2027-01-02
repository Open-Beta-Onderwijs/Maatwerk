// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it, vi } from 'vitest';
import type { MockApi } from '../bridge/mock/mock-api';
import { batchName, installRenders, pageKeys, rapportName } from './renders';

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

  it('shows the sample rapport of the kind of toets', () => {
    expect(rapportName({ total: false, n_term: 1 })).toBe('rapport');
    expect(rapportName({ taxonomie: 'OBIT' })).toBe('rapport-obit');
    expect(rapportName({ norm: { methode: 'cesuur', percentage: 55, cijfer: 5.5 } })).toBe(
      'rapport-cesuur',
    );
    expect(rapportName({ norms: { havo: {}, vwo: {} }, taxonomie: 'OBIT' })).toBe(
      'rapport-twee-cijfers',
    );
    // No such toets in the demo.
    expect(rapportName({ norm: { methode: 'goed', punten: 4 } })).toBe('rapport');
    expect(rapportName({ taxonomie: 'Bloom' })).toBe('rapport');
  });

  it('replaces the PDF of a rapport and of a PO rapport by its sample (M1.1 m1)', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(url);
      return Promise.resolve(new Response(new Uint8Array([1])));
    });
    const replaced: string[] = [];
    const render = () => Promise.resolve({ pdfPath: 'x.pdf', warnings: [] });
    const mock = {
      renderAssignmentSvg: render,
      renderAssignmentBatch: render,
      renderRubricSvg: render,
      renderRubricPdf: render,
      renderRapportPdf: render,
      renderPoRapportPdf: render,
      editorOpen: render,
      editor: {},
      replacePdf: (path: string) => replaced.push(path),
    } as unknown as MockApi;
    try {
      installRenders(mock);
      await mock.renderRapportPdf('t', [], { taxonomie: 'OBIT' });
      await mock.renderPoRapportPdf('po', [], {});
    } finally {
      vi.unstubAllGlobals();
    }
    expect(asked.map((u) => u.replace(/^.*\//, '').replace(/\?.*$/, ''))).toEqual([
      'rapport-obit.pdf',
      'rapport-po.pdf',
    ]);
    expect(replaced).toEqual(['x.pdf', 'x.pdf']);
  });
});
