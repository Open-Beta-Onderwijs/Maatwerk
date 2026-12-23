// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { TestKind } from '../../domain/test-type';
import type { Exam } from '../../domain/types';
import { filterExams, type ExamFilters } from './filter';

const exam = (id: string, over: Partial<Exam> = {}): Exam => ({
  id,
  questions: [],
  jaarlaag: 3,
  schoolsoort: ['Havo'],
  periode: 1,
  ...over,
});

const ALL_PERIODES = new Set(['1', '2', '3', '4', '5', 'geen']);
const base: ExamFilters = {
  schoolsoort: null,
  soorten: new Set(['toets', 'po', 'se', 'se-po', 'diagnostic']),
  jaarlagen: new Set(['1', '2', '3', '4', '5', '6']),
  vak: null,
  periodes: ALL_PERIODES,
  eigen: null,
};
const ids = (list: Exam[]) => list.map((e) => e.id);

describe('Toetsen filters (review 1.0 m50)', () => {
  it('schoolsoort: Alle shows every exam; one without schoolsoort always passes', () => {
    const list = [
      exam('a', { schoolsoort: ['Vwo'] }),
      exam('b', { schoolsoort: ['Havo', 'Vwo'] }),
      exam('c', { schoolsoort: [] }),
      exam('d', { schoolsoort: undefined }),
    ];
    const on = (key: string) => ({ ...base, schoolsoort: { sectie: 'nat', key } });
    expect(ids(filterExams(list, base))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(filterExams(list, on('Vwo')))).toEqual(['a', 'c', 'd']);
    expect(ids(filterExams(list, on('Havo+Vwo')))).toEqual(['b', 'c', 'd']);
  });

  it('soort resultaat: the five kinds of the badges (M3 decision 44)', () => {
    const list = [
      exam('toets', { type: 'pto' }),
      exam('se', { type: 'pta' }),
      exam('po', { kind: 'po' }),
      exam('se-po', { kind: 'po', type: 'pta' }),
      exam('diagnostic', { diagnostic: true }),
    ];
    for (const e of list) {
      const f = { ...base, soorten: new Set([e.id as TestKind]) };
      expect(ids(filterExams(list, f))).toEqual([e.id]);
    }
    expect(ids(filterExams(list, { ...base, soorten: new Set() }))).toEqual([]);
  });

  it('jaarlaag: by the jaarlaag chips', () => {
    const list = [exam('a', { jaarlaag: 3 }), exam('b', { jaarlaag: '4' }), exam('c', {})];
    const f = { ...base, jaarlagen: new Set(['3']) };
    expect(ids(filterExams(list, f))).toEqual(['a', 'c']);
    expect(ids(filterExams([exam('x', { jaarlaag: undefined })], f))).toEqual([]);
  });

  it('jaarlaag and the vak chips; an exam of several vakken shows for any (decision 188)', () => {
    const list = [
      exam('ob', { jaarlaag: 2, vakken: ['x-wisob'] }),
      exam('a', { jaarlaag: 5, vakken: ['1024'] }),
      exam('bc', { jaarlaag: 5, vakken: ['1025', '1026'] }),
      exam('none', { jaarlaag: 5 }),
      exam('klas4', { jaarlaag: 4, vakken: ['1024'] }),
    ];
    const f: ExamFilters = {
      ...base,
      jaarlagen: new Set(['2', '5']),
      vak: { sectie: 'wi', on: new Set(['1026']) },
    };
    expect(ids(filterExams(list, f))).toEqual(['bc', 'none']);
    expect(
      ids(filterExams(list, { ...f, vak: { sectie: 'wi', on: new Set(['x-wisob', '1024']) } })),
    ).toEqual(['ob', 'a', 'none']);
  });

  it('periode: only the ticked ones; zonder periode by its own key', () => {
    const list = [
      exam('p1', { periode: 1 }),
      exam('p2', { periode: '2' }),
      exam('n', { periode: null }),
    ];
    expect(ids(filterExams(list, { ...base, periodes: new Set(['2']) }))).toEqual(['p2']);
    expect(ids(filterExams(list, { ...base, periodes: new Set(['geen']) }))).toEqual(['n']);
  });

  it('eigen: a group of the teacher takes the exam (M3 decision 47)', () => {
    const list = [
      exam('ok', { jaarlaag: 3, schoolsoort: ['Havo'] }),
      exam('jl', { jaarlaag: 4, schoolsoort: ['Havo'] }),
      exam('ss', { jaarlaag: 3, schoolsoort: ['Vwo'] }),
      // It names no schoolsoort: every group of its jaarlaag takes it.
      exam('none', { jaarlaag: 3, schoolsoort: [] }),
      // Review M3.4 m5: its groepen decide.
      exam('unticked', { groepen: ['g2'] }),
      exam('ticked', { schoolsoort: ['Vwo'], groepen: ['g1'] }),
    ];
    const groups = [
      { id: 'g1', docenten: ['t1'], jaarlaag: '3', schoolsoort: ['Havo'] },
      { id: 'g2', docenten: ['t2'], jaarlaag: 4, schoolsoort: ['Havo', 'Vwo'] },
    ];
    const own = { ...base, eigen: { userId: 't1', groups } };
    expect(ids(filterExams(list, own))).toEqual(['ok', 'none', 'ticked']);
    expect(ids(filterExams(list, { ...base, eigen: { userId: 't3', groups } }))).toEqual([]);
  });

  it('sorts by jaarlaag, the periode of the original, volgnummer, attempt', () => {
    const list = [
      exam('j4', { jaarlaag: 4, periode: 1 }),
      exam('p2', { jaarlaag: 3, periode: 2, volgnummer: 1 }),
      exam('p1b', { jaarlaag: 3, periode: 1, volgnummer: 2 }),
      exam('p1a', { jaarlaag: 3, periode: 1, volgnummer: 1 }),
      // A resit in periode 3 follows its original of periode 1.
      exam('p1a-h', { jaarlaag: 3, periode: 3, volgnummer: 1, parent_id: 'p1a', attempt: 2 }),
      exam('np', { jaarlaag: 3, periode: null }),
      exam('j10', { jaarlaag: 10, periode: 1 }),
    ];
    const f = { ...base, jaarlagen: new Set(['3', '4', '10']) };
    expect(ids(filterExams(list, f))).toEqual(['p1a', 'p1a-h', 'p1b', 'p2', 'np', 'j4', 'j10']);
  });
});
