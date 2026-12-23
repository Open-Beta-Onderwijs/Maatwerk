// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// Saving a change of school.json with new toetsnummers (M3 decision 90): what is asked, when it
// is written, and what happens when the data changes under the list.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HernummerPlan } from '../domain/vak-catalogue';
import { doubleNumbers, repairNumbers, saveSchool } from './toetsnummers';

const store = vi.hoisted(() => ({
  school: { naam: 'S', _meta: { rev: 3 } } as Record<string, unknown>,
  reads: 0,
  reloads: 0,
}));
vi.mock('../store', () => ({
  Store: {
    invalidateSchool: () => {},
    loadSchool: async () => (store.reads++, store.school),
    reloadSchoolAndExams: async () => void store.reloads++,
  },
}));

const plan = (controle: string, ...rows: [string, string][]): HernummerPlan => ({
  schooljaar: '2025-2026',
  toetsen: rows.map(([oud, nieuw], i) => ({
    id: `e${i}`,
    titel: `<b>Toets ${i}</b>`,
    kop: 'Vwo & gymnasium 4',
    oud,
    nieuw,
  })),
  andereJaren: 0,
  controle,
});
const NONE = plan('leeg');

let plans: HernummerPlan[];
let applies: [unknown, string][];
let answers: (boolean | Error)[];
beforeEach(() => {
  document.body.replaceChildren();
  store.reads = 0;
  store.reloads = 0;
  applies = [];
  answers = [];
  (window as unknown as { maatwerk: object }).maatwerk = {
    renumberPlan: async () => plans.shift()!,
    renumberApply: async (school: unknown, controle: string) => {
      applies.push([school, controle]);
      const a = answers.shift()!;
      if (a instanceof Error) throw a;
      return { toegepast: a, plan: NONE };
    },
  };
});

const dialog = async () => {
  await vi.waitFor(() => {
    if (!document.querySelector('#toetsnummers')) throw new Error('no dialog');
  });
  return document.querySelector<HTMLElement>('#toetsnummers')!;
};
const press = async (label: string) => {
  const d = await dialog();
  const button = [...d.querySelectorAll('button')].find((b) => b.textContent === label);
  button!.click();
  d.remove();
};
const add = (s: object) => ({ ...s, extra: 1 });

describe('saveSchool', () => {
  it('saves without a question when no number changes, over the version it was made from', async () => {
    // Through the core all the same: exams can change category with the same badge, and then it
    // refuses a direct write (review M3.3 M1).
    plans = [NONE];
    answers = [true];
    expect(await saveSchool(add)).toBe(true);
    expect(applies).toEqual([[{ naam: 'S', _meta: { rev: 3 }, extra: 1 }, 'leeg']]);
    expect(document.querySelector('#toetsnummers')).toBeNull();
    // Only the school is read again: an unreadable exam must not turn this into a failure.
    expect([store.reads, store.reloads]).toEqual([2, 0]);
  });

  it('shows the old and new numbers and writes them once confirmed', async () => {
    plans = [plan('p1', ['V401', 'VG401'], ['G401', 'VG402'])];
    answers = [true];
    const done = saveSchool(add);
    const d = await dialog();
    expect([...d.querySelectorAll('tbody td')].map((c) => c.textContent)).toEqual([
      'V401',
      'VG401',
      '<b>Toets 0</b>',
      'G401',
      'VG402',
      '<b>Toets 1</b>',
    ]);
    expect(applies).toEqual([]);
    await press('Opslaan en nummeren');
    expect(await done).toBe(true);
    expect(applies).toEqual([[{ naam: 'S', _meta: { rev: 3 }, extra: 1 }, 'p1']]);
    expect(store.reloads).toBe(1);
  });

  it('cancelling writes nothing', async () => {
    plans = [plan('p1', ['V401', 'VG401'])];
    const done = saveSchool(add);
    await press('Annuleren');
    expect(await done).toBe(false);
    expect(applies).toEqual([]);
  });

  it('shows the new list when the data changed before the confirmation', async () => {
    const conflict = Object.assign(new Error('conflict'), { code: 'conflict' });
    plans = [
      plan('p1', ['V401', 'VG401']),
      plan('p2', ['V402', 'VG401']),
      plan('p3', ['V403', 'VG401']),
    ];
    answers = [false, conflict, true];
    const done = saveSchool(add);
    expect((await dialog()).textContent).not.toContain('intussen gewijzigd');
    await press('Opslaan en nummeren');
    const second = await dialog();
    expect(second.textContent).toContain('intussen gewijzigd');
    expect(second.textContent).toContain('V402');
    await press('Opslaan en nummeren');
    expect((await dialog()).textContent).toContain('V403');
    await press('Opslaan en nummeren');
    expect(await done).toBe(true);
    expect(applies.map(([, c]) => c)).toEqual(['p1', 'p2', 'p3']);
  });

  it('reads everything again after a failure halfway, and reports it', async () => {
    plans = [plan('p1', ['V401', 'VG401'])];
    answers = [new Error('halverwege')];
    const done = saveSchool(add);
    const failed = expect(done).rejects.toThrow('halverwege');
    await press('Opslaan en nummeren');
    await failed;
    expect(store.reloads).toBe(1);
  });
});

describe('Nummers herstellen', () => {
  it('has nothing to do without double numbers', async () => {
    plans = [NONE];
    expect(await doubleNumbers()).toBeNull();
  });

  it('writes the list without a school', async () => {
    plans = [plan('p1', ['VG401', 'VG402'])];
    answers = [true];
    const done = repairNumbers();
    await press('Herstellen');
    expect(await done).toBe(true);
    expect(applies).toEqual([[null, 'p1']]);
  });
});
