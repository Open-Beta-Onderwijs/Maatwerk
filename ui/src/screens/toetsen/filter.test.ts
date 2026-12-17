// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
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
  subject: 'nat',
  schoolsoort: new Set(['Havo', 'Vwo']),
  jaarlagen: new Set(['1', '2', '3', '4', '5', '6']),
  klassen: new Set(),
  periodes: ALL_PERIODES,
  eigen: null,
};
const ids = (list: Exam[]) => list.map((e) => e.id);

describe('Toetsen filters (review 1.0 m50)', () => {
  it('schoolsoort: one ticked is enough; an exam without passes', () => {
    const list = [
      exam('a', { schoolsoort: ['Vwo', 'Mavo'] }),
      exam('b', { schoolsoort: ['Mavo'] }),
      exam('c', { schoolsoort: [] }),
      exam('d', { schoolsoort: undefined }),
    ];
    expect(ids(filterExams(list, base))).toEqual(['a', 'c', 'd']);
  });

  it('jaarlaag (not wiskunde): by the jaarlaag chips', () => {
    const list = [exam('a', { jaarlaag: 3 }), exam('b', { jaarlaag: '4' }), exam('c', {})];
    const f = { ...base, jaarlagen: new Set(['3']) };
    expect(ids(filterExams(list, f))).toEqual(['a', 'c']);
    expect(ids(filterExams([exam('x', { jaarlaag: undefined })], f))).toEqual([]);
  });

  it('wiskunde: klas and the variant chips; an exam of several variants shows for any (decision 188)', () => {
    const list = [
      exam('ob', { jaarlaag: 2, subcategory: 'onderbouw' }),
      exam('a', { jaarlaag: 5, subcategory: 'wisa' }),
      exam('bc', { jaarlaag: 5, subcategories: ['wisb', 'wisc'] }),
      exam('none', { jaarlaag: 5 }),
      exam('klas4', { jaarlaag: 4, subcategory: 'wisa' }),
    ];
    const f: ExamFilters = {
      ...base,
      subject: 'wi',
      jaarlagen: new Set(['WisC']),
      klassen: new Set(['2', '5']),
    };
    expect(ids(filterExams(list, f))).toEqual(['bc', 'none']);
    expect(ids(filterExams(list, { ...f, jaarlagen: new Set(['OB', 'WisA']) }))).toEqual([
      'ob',
      'a',
      'none',
    ]);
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

  it("eigen: a group of the teacher with the exam's jaarlaag and a shared schoolsoort", () => {
    const list = [
      exam('ok', { jaarlaag: 3, schoolsoort: ['Havo'] }),
      exam('jl', { jaarlaag: 4, schoolsoort: ['Havo'] }),
      exam('ss', { jaarlaag: 3, schoolsoort: ['Vwo'] }),
      exam('none', { jaarlaag: 3, schoolsoort: [] }),
    ];
    const groups = [
      { docenten: ['t1'], jaarlaag: '3', schoolsoort: ['Havo'] },
      { docenten: ['t2'], jaarlaag: 4, schoolsoort: ['Havo', 'Vwo'] },
    ];
    expect(ids(filterExams(list, { ...base, eigen: { userId: 't1', groups } }))).toEqual(['ok']);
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
