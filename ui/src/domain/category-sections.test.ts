// SPDX-License-Identifier: AGPL-3.0-or-later

import { beforeAll, describe, expect, it } from 'vitest';
import { useTestSchool } from '../../tests/test-school';
import {
  categorySections,
  classVak,
  examPlace,
  groupPlace,
  studentPlace,
  type PlacedGroup,
} from './category-sections';

beforeAll(useTestSchool);

const wi = (jaarlaag: number, soort: string[], vak?: string): PlacedGroup => ({
  subject: 'wi',
  jaarlaag,
  schoolsoort: soort,
  ...(vak ? { vak } : {}),
});
const headings = (groups: PlacedGroup[], everySectie = false) =>
  categorySections(groups, groupPlace, { everySectie }).map(
    (s) => `${s.newJaarlaag ? '# ' : ''}${s.heading} (${s.items.length})`,
  );

describe('category sections (M3 decisions 42, 63)', () => {
  it('jaarlaag, schoolsoort, vak in the order of the sectie; an unknown vak last', () => {
    expect(
      headings([
        wi(5, ['Havo'], '1024'),
        wi(4, ['Vwo'], '1025'),
        wi(4, ['Havo']),
        wi(4, ['Havo'], '1025'),
        wi(4, ['Havo'], '1024'),
        wi(4, ['Havo'], '1025'),
      ]),
    ).toEqual([
      '# Havo 4 wiskunde A (1)',
      'Havo 4 wiskunde B (2)',
      'Havo 4 vak onbekend (1)',
      'Vwo & gymnasium 4 wiskunde B (1)',
      '# Havo 5 wiskunde A (1)',
    ]);
  });

  it('a combination is one section', () => {
    expect(
      headings([
        wi(4, ['Gymnasium'], '1024'),
        wi(4, ['Vwo'], '1026'),
        wi(4, ['Vwo', 'Gymnasium'], '1024'),
      ]),
    ).toEqual(['# Vwo & gymnasium 4 wiskunde A & wiskunde C (3)']);
  });

  it('a jaarlaag with one vak: no vak named, a group without one stands with the others', () => {
    expect(headings([wi(1, ['Havo', 'Vwo']), wi(1, ['Havo', 'Vwo'], 'x-wisob')])).toEqual([
      '# Havo / vwo 1 (2)',
    ]);
    expect(classVak(wi(1, ['Havo']))).toBe('x-wisob');
    expect(classVak(wi(4, ['Havo']))).toBe('unknown');
  });

  it('exams: without a vak as the groups', () => {
    const exam = (vakken: string[], jaarlaag: string) =>
      ({ subject: 'wi', jaarlaag, schoolsoort: ['Havo'], vakken }) as never;
    const list = [exam([], '1'), exam(['x-wisob'], '1'), exam([], '4'), exam(['1024'], '4')];
    expect(categorySections(list, examPlace).map((s) => [s.heading, s.items.length])).toEqual([
      ['Havo 1', 2],
      ['Havo 4 wiskunde A', 1],
      ['Havo 4 vak onbekend', 1],
    ]);
  });

  it('several secties in one list: by sectie within the schoolsoort, the vak always named', () => {
    const nat = (vak?: string): PlacedGroup => ({
      subject: 'nat',
      jaarlaag: 4,
      schoolsoort: ['Havo'],
      ...(vak ? { vak } : {}),
    });
    const list = [wi(4, ['Havo']), wi(4, ['Havo'], '1024'), nat(), wi(4, ['Vwo'], '1025')];
    expect(headings(list, true)).toEqual([
      '# Havo 4 natuurkunde (1)',
      'Havo 4 wiskunde A (1)',
      'Havo 4 wiskunde, vak onbekend (1)',
      'Vwo & gymnasium 4 wiskunde B (1)',
    ]);
  });

  it('students: jaarlaag and schoolsoort, no vak; an unknown jaarlaag last', () => {
    expect(
      categorySections(['4'], (j) => studentPlace('wi', j, ['Vwo'])).map((s) => s.heading),
    ).toEqual(['Vwo & gymnasium 4']);
    const list: [string, string[]][] = [
      ['', ['Havo']],
      ['', []],
      ['2', ['Vwo']],
      ['2', ['Havo']],
    ];
    expect(
      categorySections(list, ([j, s]) => studentPlace(null, j, s)).map((s) => s.heading),
    ).toEqual(['Havo 2', 'Vwo 2', 'Jaarlaag onbekend', 'Havo · jaarlaag onbekend']);
  });
});
