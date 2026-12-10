// SPDX-License-Identifier: AGPL-3.0-or-later

// Decision 188: a wiskunde test or PO for several subcategories.

import { describe, expect, it } from 'vitest';
import { examNumber } from './exam-info';
import { nextVolgnummer } from './ids';
import { obsLockedValues } from './obs-locks';
import { opdrachtMatchesExam } from './opdrachten';
import { studentAdviesVariant, rttiExplFileCandidates } from './rapport';
import { groupFitsExam } from './rights';
import type { Exam, Group, Opdracht } from './types';
import { renumberFor } from './wis-renumber';
import {
  examWisSubs,
  examWiVariants,
  fitsWiVariants,
  missingVariants,
  withWisSubs,
} from './wis-subs';

const wi = (id: string, volgnummer: number, subs: string | string[], jaarlaag = '5'): Exam =>
  withWisSubs({ id, subject: 'wi', jaarlaag, volgnummer, questions: [] }, subs);

describe('reading and writing the subcategories', () => {
  it('reads one or several, the list first, in A-D order, any case', () => {
    expect(examWisSubs({ subcategory: 'wisB' })).toEqual(['wisb']);
    expect(examWisSubs({ subcategories: ['wisc', 'WisA'] })).toEqual(['wisa', 'wisc']);
    expect(examWisSubs({ subcategory: 'wisd', subcategories: ['wisa', 'wisc'] })).toEqual([
      'wisa',
      'wisc',
    ]);
    // A list without a known subcategory falls back to the single field.
    expect(examWisSubs({ subcategory: 'wisd', subcategories: ['x'] })).toEqual(['wisd']);
    expect(examWisSubs({ subcategory: 'onderbouw' })).toEqual([]);
    expect(examWisSubs(null)).toEqual([]);
  });

  it('stores one as subcategory and several as subcategories, overriding the old field', () => {
    const one = withWisSubs({ subcategories: ['wisa', 'wisc'] }, ['wisc']);
    expect(one).toEqual({ subcategory: 'wisc', subcategories: undefined });
    // `{ ...old, ...edit }` as the Store merges: the old list must not survive.
    expect(examWisSubs({ ...{ subcategories: ['wisa', 'wisc'] }, ...one })).toEqual(['wisc']);
    const two = withWisSubs({ subcategory: 'wisa' }, ['wisc', 'wisa']);
    expect(JSON.parse(JSON.stringify(two))).toEqual({ subcategories: ['wisa', 'wisc'] });
    expect(withWisSubs({}, 'onderbouw').subcategory).toBe('onderbouw');
  });

  it('names the variants items must match: bovenbouw subcategories, Wis OB, or any', () => {
    expect(examWiVariants({ subcategories: ['wisa', 'wisc'] })).toEqual(['wisa', 'wisc']);
    expect(examWiVariants({ subcategory: 'onderbouw' })).toEqual(['wisob']);
    expect(examWiVariants({ subcategory: null })).toEqual([]);
  });
});

describe('groups, numbers and badges', () => {
  it('a group fits when its subcategory is one of the exam', () => {
    const ac = { subcategories: ['wisa', 'wisc'] };
    expect(groupFitsExam({ name: '5wisA1' }, ac)).toBe(true);
    expect(groupFitsExam({ subcategory: 'wisc', name: 'x' }, ac)).toBe(true);
    expect(groupFitsExam({ name: '5wisB1' }, ac)).toBe(false);
    // Lenient as before: a group whose subcategory is unknown fits.
    expect(groupFitsExam({ name: '5awi' }, ac)).toBe(true);
  });

  it('shows the letters in A-D order', () => {
    expect(examNumber(wi('x', 503, ['wisc', 'wisa']))).toBe('5AC03');
    expect(examNumber(wi('x', 512, ['wisa', 'wisb', 'wisd']))).toBe('5ABD12');
  });

  it('counts the exams of any of its subcategories (the user example)', () => {
    const existing = [wi('a1', 501, 'wisa'), wi('a2', 502, 'wisa'), wi('c1', 501, 'wisc')];
    const ac = { subject: 'wi', subcategories: ['wisa', 'wisc'] };
    expect(nextVolgnummer(existing, '5', ac)).toBe(503);
    const withAc = [...existing, wi('ac', 503, ['wisa', 'wisc'])];
    expect(nextVolgnummer(withAc, '5', { subject: 'wi', subcategory: 'wisa' })).toBe(504);
    expect(nextVolgnummer(withAc, '5', { subject: 'wi', subcategory: 'wisb' })).toBe(501);
  });

  it('renumbers on a change: 5A03 + C with 5C03 present becomes 5AC04', () => {
    const a3 = wi('a3', 503, 'wisa');
    const others = [wi('a1', 501, 'wisa'), wi('a2', 502, 'wisa'), wi('c3', 503, 'wisc')];
    expect(renumberFor(a3, ['wisa', 'wisc'], others)).toEqual({
      volgnummer: 504,
      before: '5A03',
      after: '5AC04',
    });
    // Unchanged subcategories keep the number.
    expect(renumberFor(a3, ['wisa'], others).volgnummer).toBe(503);
    // A new exam has no number yet: the Store gives it one when saving.
    expect(renumberFor({ ...a3, volgnummer: undefined }, ['wisc'], others).volgnummer).toBe(
      undefined,
    );
  });
});

describe('observaties and opdrachten', () => {
  const ac = wi('t', 503, ['wisa', 'wisc']);

  it('fit when they name one of the subcategories; onderbouw takes Wis OB', () => {
    expect(fitsWiVariants(['wisa'], ac)).toBe(true);
    expect(fitsWiVariants(['wisb', 'wisc'], ac)).toBe(true);
    expect(fitsWiVariants(['wisb'], ac)).toBe(false);
    expect(fitsWiVariants(['wisob'], ac)).toBe(false);
    const ob = withWisSubs({ id: 'o', subject: 'wi', jaarlaag: '2', questions: [] }, 'onderbouw');
    expect(fitsWiVariants(['wisob'], ob)).toBe(true);
    expect(fitsWiVariants(['wisa'], ob)).toBe(false);
    expect(fitsWiVariants(['wisd'], { subject: 'wi' })).toBe(true);
    const opd = (vakken: string[]) => ({ id: 'x', vakken }) as Opdracht;
    expect(opdrachtMatchesExam(opd(['wisc']), ac)).toBe(true);
    expect(opdrachtMatchesExam(opd(['wisb']), ac)).toBe(false);
    expect(opdrachtMatchesExam(opd(['wisb']), { subject: 'wi', jaarlaag: '5' })).toBe(true);
  });

  it('names the subcategories an observatie misses', () => {
    expect(missingVariants(['wisa'], ac)).toEqual(['wisc']);
    expect(missingVariants(['WisA', 'wisc'], ac)).toEqual([]);
    expect(missingVariants(['nat'], { subject: 'nat' })).toEqual([]);
  });

  it('locks the last chip that fits a linked test of given subcategories', () => {
    const links = { tests: [{ subject: 'wi', variants: ['wisa', 'wisc'] }], rubrics: [] };
    const scope = (subjects: string[]) => ({ jaarlagen: [], schoolsoort: [], subjects });
    const initial = scope(['wisa', 'wisc', 'wisd']);
    expect(obsLockedValues(links, initial).vakken).toEqual([]);
    expect(obsLockedValues(links, initial, scope(['wisc', 'wisd'])).vakken).toEqual(['wisc']);
    // It did not fit before: Gegevenscontrole's, nothing locked.
    expect(obsLockedValues(links, scope(['wisb'])).vakken).toEqual([]);
  });
});

describe('leeradvies per student', () => {
  const ac = wi('t', 503, ['wisa', 'wisc']);
  const group = (id: string, name: string, students: string[]): Group =>
    ({ id, name, subject: 'wi', jaarlaag: '5', student_ids: students }) as Group;
  const groups = [group('ga', '5wisA1', ['s1', 's3']), group('gc', '5wisC1', ['s2', 's3'])];

  it("uses the student's own group's subcategory, the decision-17 group first", () => {
    expect(studentAdviesVariant('s1', ac, groups, 'ga')).toBe('wisa');
    expect(studentAdviesVariant('s2', ac, groups, null)).toBe('wisc');
    expect(studentAdviesVariant('s3', ac, groups, 'gc')).toBe('wisc');
    expect(studentAdviesVariant('s9', ac, groups, null)).toBe(null);
    expect(studentAdviesVariant('s1', wi('a', 501, 'wisa'), groups, 'ga')).toBe(null);
  });

  it('tries the variant files, then the wi file', () => {
    expect(rttiExplFileCandidates(ac)).toEqual([
      'templates/rtti/wisa_5.json',
      'templates/rtti/wisc_5.json',
      'templates/rtti/wi_5.json',
    ]);
    expect(rttiExplFileCandidates(ac, 'wisc')).toEqual([
      'templates/rtti/wisc_5.json',
      'templates/rtti/wi_5.json',
    ]);
  });
});
