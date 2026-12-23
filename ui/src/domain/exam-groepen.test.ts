// SPDX-License-Identifier: AGPL-3.0-or-later

// M3 decisions 47, 62, 72, 78, 85: the groups of an exam.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TEST_SCHOOL, useTestSchool } from '../../tests/test-school';
import { soortOptions } from './categories';
import { fittingGroups, newExamNumber, renumberFor } from './renumber';
import type { Exam, Group } from './types';
import { examTakers, setVakSources, takesExam } from './vakken';

const [A, B, C] = ['1024', '1025', '1026'] as const;

const group = (id: string, vak: string | undefined, soort: string[], ids: string[], jl = '5') =>
  ({
    id,
    name: id,
    subject: 'wi',
    vak,
    jaarlaag: jl,
    schoolsoort: soort,
    student_ids: ids,
  }) as unknown as Group;

const groups = [
  group('a1', A, ['Vwo'], ['1', '2']),
  group('a2', A, ['Gymnasium'], ['3']),
  group('c1', C, ['Vwo', 'Gymnasium'], ['4']),
  group('b1', B, ['Vwo'], ['5']),
  group('h1', A, ['Havo'], ['6']),
  group('v4', A, ['Vwo'], ['7'], '4'),
];

const exam = (fields: Partial<Exam> = {}): Exam => ({
  id: 'e',
  subject: 'wi',
  jaarlaag: '5',
  schoolsoort: ['Vwo', 'Gymnasium'],
  vakken: [A],
  questions: [],
  ...fields,
});

beforeEach(() => {
  useTestSchool();
  setVakSources({ groups: (ids) => groups.filter((g) => ids.includes(g.id)) as never });
});
afterEach(() => setVakSources({ groups: () => [] }));

const ids = (gs: readonly Group[]) => gs.map((g) => g.id);

describe('the groups of an exam', () => {
  it('its groepen take it; without them every matching group (M3 decision 78)', () => {
    const taking = (e: Exam) => ids(groups.filter((g) => takesExam(g, e)));
    expect(taking(exam({ groepen: ['a1', 'weg'] }))).toEqual(['a1']);
    expect(taking(exam({ groepen: [] }))).toEqual([]);
    expect(taking(exam())).toEqual(['a1', 'a2']);
    expect(taking(exam({ schoolsoort: [] }))).toEqual(['a1', 'a2', 'h1']);
  });

  it('counts the students of its groups, a PO those in a projectgroep too', () => {
    expect([...examTakers(exam({ groepen: ['a1'] }), groups)!]).toEqual(['1', '2']);
    // Nobody left: nobody is left out.
    expect(examTakers(exam({ groepen: [] }), groups)).toBeNull();
    const po = exam({
      kind: 'po',
      groepen: ['a2'],
      projectgroepen: [{ id: 'p', student_ids: ['9'] }],
    });
    expect([...examTakers(po, groups)!]).toEqual(['3', '9']);
  });

  it('offers a new exam the groups of its category only', () => {
    const of = (e: Exam, fresh = true) => ids(fittingGroups(e, e, groups, fresh));
    expect(of(exam())).toEqual(['a1', 'a2']);
    expect(of(exam({ vakken: [A, C] }))).toEqual(['a1', 'a2', 'c1']);
    expect(of(exam({ schoolsoort: ['Havo'], vakken: [C] }))).toEqual([]);
    // An older exam of two uncombined soorten: whoever shares one.
    const old = exam({ schoolsoort: ['Havo', 'Vwo'] });
    expect(of(old)).toEqual([]);
    expect(of(old, false)).toEqual(['a1', 'h1']);
  });
});

describe('numbers', () => {
  it('names the letters of the chosen groups; the number stays in its category', () => {
    const e = exam({ vakken: [A, C], groepen: ['a1', 'c1'], volgnummer: 502 });
    const r = renumberFor(e, { vakken: [A, C], groepen: ['a1'] }, [], groups);
    expect(r).toMatchObject({ before: 'VG5AC02', after: 'VG5A02', volgnummer: 502 });
    expect(r.groepen).toEqual(['a1']);
  });

  it('shows the number a new exam gets', () => {
    const others = [exam({ id: 'x', groepen: ['a1'], volgnummer: 502 })];
    expect(newExamNumber(exam({ vakken: [A, C], groepen: ['a1', 'c1'] }), others)).toBe('VG5AC03');
    expect(newExamNumber(exam({ schoolsoort: ['Havo'], groepen: ['h1'] }), others)).toBe('H5A01');
  });
});

describe('soortOptions', () => {
  it('has a combination once and the soorten of a mixed group', () => {
    const labels = (mixes: string[][], offered = ['Havo', 'Vwo', 'Gymnasium']) =>
      soortOptions(TEST_SCHOOL, 'wi', offered, mixes).map((o) => o.label);
    expect(labels([])).toEqual(['Havo', 'Vwo & gymnasium']);
    expect(labels([['Vwo', 'Havo'], ['Havo'], ['Gymnasium']])).toEqual([
      'Havo',
      'Havo / vwo',
      'Vwo & gymnasium',
    ]);
    expect(soortOptions(TEST_SCHOOL, 'nat', ['Vwo'], [['Havo', 'Vwo']])).toEqual([
      { soorten: ['Havo', 'Vwo'], label: 'Havo / vwo', mix: true },
      { soorten: ['Vwo'], label: 'Vwo', mix: false },
    ]);
  });
});
