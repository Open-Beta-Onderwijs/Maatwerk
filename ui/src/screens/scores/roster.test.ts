// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest';
import type { Exam } from '../../domain/types';
import { gridMarks, onlyNormDiffers } from './roster';

const exam = (more: object) =>
  ({ id: 't', title: 'A', n_term: 1, questions: [], ...more }) as unknown as Exam;
const cesuur = (havo: number) => ({
  methode: 'cesuur',
  apart: { havo: { percentage: havo, cijfer: 5.5 }, vwo: { percentage: 60, cijfer: 5.5 } },
});

it('a colleague changed only the values of the norm', () => {
  expect(onlyNormDiffers(exam({}), exam({ n_term: 1.3, _meta: { rev: 2 } }))).toBe(true);
  expect(onlyNormDiffers(exam({ norm: cesuur(50) }), exam({ norm: cesuur(40) }))).toBe(true);
  expect(onlyNormDiffers(exam({}), exam({ title: 'B' }))).toBe(false);
  // Another cijferbepaling, or one mark instead of two: other columns and fields.
  expect(onlyNormDiffers(exam({}), exam({ norm: cesuur(50) }))).toBe(false);
  const een = { methode: 'cesuur', percentage: 50, cijfer: 5.5 };
  expect(onlyNormDiffers(exam({ norm: een }), exam({ norm: cesuur(50) }))).toBe(false);
  expect(onlyNormDiffers(exam({ norm: een }), exam({ norm: { methode: 'cesuur' } }))).toBe(false);
});

it('a column for every mark that a student has, the lower level first', () => {
  expect(gridMarks(null)).toBeUndefined();
  expect(gridMarks([['vwo'], ['havo', 'vwo']])?.niveaus).toEqual(['havo', 'vwo']);
  expect(gridMarks([['vwo'], []])?.niveaus).toEqual(['vwo']);
});
