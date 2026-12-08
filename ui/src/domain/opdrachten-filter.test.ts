// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 46 (F-36, decision 98): the two switches of Opdrachten genereren.

import { describe, expect, it } from 'vitest';
import { offeredOpdrachten, opdrachtenFilterOf, savedOpdrachtenFilter } from './opdrachten-filter';
import type { Exam, Opdracht } from './types';

// fit = matches the exam's vak, jaarlaag and schoolsoort; obs = the observaties it lists.
const ops: Opdracht[] = [
  { id: 'fit-linked', observaties: ['o1'] },
  { id: 'fit-other', observaties: ['o2'] },
  { id: 'fit-none' },
  { id: 'misfit-linked', observaties: ['o1'] },
  { id: 'misfit-other', observaties: ['o2'] },
];
const fits = (o: Opdracht) => o.id.startsWith('fit');
const ids = (
  filter: Parameters<typeof offeredOpdrachten>[1]['filter'],
  obsId?: string,
  selected: string[] = [],
) => offeredOpdrachten(ops, { filter, selected, fits, obsId }).map((x) => x.opdracht.id);

describe('the opdrachten offered under an observatie', () => {
  it('both off (the default): only fitting opdrachten that list the observatie', () => {
    expect(ids({}, 'o1')).toEqual(['fit-linked']);
  });

  it('"Negeer observatie": also fitting opdrachten that do not list it, marked', () => {
    expect(ids({ negeerObservatie: true }, 'o1')).toEqual(['fit-linked', 'fit-other', 'fit-none']);
    const items = offeredOpdrachten(ops, {
      filter: { negeerObservatie: true },
      selected: [],
      fits,
      obsId: 'o1',
    });
    expect(items.map((x) => x.linked)).toEqual([true, false, false]);
  });

  it('"Negeer jaarlaag & schoolsoort": also linked opdrachten that do not fit, marked', () => {
    const items = offeredOpdrachten(ops, {
      filter: { negeerJaarlaag: true },
      selected: [],
      fits,
      obsId: 'o1',
    });
    expect(items.map((x) => [x.opdracht.id, x.fits])).toEqual([
      ['fit-linked', true],
      ['misfit-linked', false],
    ]);
  });

  it('both on: every opdracht', () => {
    expect(ids({ negeerJaarlaag: true, negeerObservatie: true }, 'o1')).toEqual(
      ops.map((o) => o.id),
    );
  });

  it('a ticked opdracht always shows, whatever the switches say', () => {
    expect(ids({}, 'o1', ['misfit-other'])).toEqual(['fit-linked', 'misfit-other']);
  });
});

describe('the opdrachten offered under a grade or question card', () => {
  it('no observatie: only "Negeer jaarlaag & schoolsoort" matters', () => {
    expect(ids({})).toEqual(['fit-linked', 'fit-other', 'fit-none']);
    expect(ids({ negeerObservatie: true })).toEqual(['fit-linked', 'fit-other', 'fit-none']);
    expect(ids({ negeerJaarlaag: true })).toEqual(ops.map((o) => o.id));
  });
});

describe('decision 137: another vak never comes through', () => {
  const vakOk = (o: Opdracht) => !o.id.endsWith('-other');
  const offered = (
    filter: Parameters<typeof offeredOpdrachten>[1]['filter'],
    selected: string[] = [],
  ) =>
    offeredOpdrachten(ops, { filter, selected, fits, vakOk, obsId: 'o1' }).map(
      (x) => x.opdracht.id,
    );
  it('"Negeer jaarlaag & schoolsoort" and "Negeer observatie" keep the vak check', () => {
    expect(offered({ negeerJaarlaag: true, negeerObservatie: true })).toEqual([
      'fit-linked',
      'fit-none',
      'misfit-linked',
    ]);
  });
  it('a ticked opdracht of another vak still shows (nothing selected disappears)', () => {
    expect(offered({}, ['misfit-other'])).toEqual(['fit-linked', 'misfit-other']);
  });
});

describe('the saved switches (exam.opdrachtenFilter, additive)', () => {
  it('an exam without the key (every exam before 0.39) has both off', () => {
    expect(opdrachtenFilterOf({} as Exam)).toEqual({
      negeerJaarlaag: false,
      negeerObservatie: false,
    });
  });

  it('reads what was saved; anything but true is off', () => {
    const exam = { opdrachtenFilter: { negeerObservatie: true } } as Exam;
    expect(opdrachtenFilterOf(exam)).toEqual({ negeerJaarlaag: false, negeerObservatie: true });
    const odd = { opdrachtenFilter: { negeerJaarlaag: 'ja', negeerObservatie: 1 } } as unknown;
    expect(opdrachtenFilterOf(odd as Exam)).toEqual({
      negeerJaarlaag: false,
      negeerObservatie: false,
    });
    expect(opdrachtenFilterOf({ opdrachtenFilter: 'x' } as unknown as Exam).negeerJaarlaag).toBe(
      false,
    );
  });

  it('writes only the switches that are on; both off writes no key', () => {
    expect(savedOpdrachtenFilter({ negeerJaarlaag: false, negeerObservatie: false })).toBe(
      undefined,
    );
    expect(savedOpdrachtenFilter({ negeerJaarlaag: true, negeerObservatie: false })).toEqual({
      negeerJaarlaag: true,
    });
  });
});
