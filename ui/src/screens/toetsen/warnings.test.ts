// SPDX-License-Identifier: AGPL-3.0-or-later

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Exam } from '../../domain/types';

// Review 1.0 m51: the warnings read every student's scores; they are kept per data generation.
const state = vi.hoisted(() => ({
  generation: 1,
  reads: 0,
  scores: {} as Record<string, Record<string, unknown>>,
  onRead: null as (() => void) | null,
}));

vi.mock('../../store', () => ({
  Store: {
    generation: () => state.generation,
    getActiveSubject: () => 'nat',
    getStudentsSync: () => [
      { id: '1', voornaam: 'Anna', achternaam: 'Jansen' },
      { id: '2', voornaam: 'Bram', achternaam: 'Smit' },
    ],
    getStudentScores: async (id: string) => {
      state.reads++;
      state.onRead?.();
      return { scores: { e1: state.scores[id] } };
    },
  },
}));
vi.mock('../../utils/idle', () => ({ yieldSlice: async () => {} }));
// The rules themselves are tested where they live; here only who is read when.
vi.mock('../../domain/scoregrid', () => ({
  invalidScoreIds: (_e: unknown, scores: Record<string, unknown>) =>
    Object.keys(scores).filter((id) => typeof scores[id] !== 'number'),
}));
vi.mock('../../domain/total-exam', () => ({
  entryState: (e: { questions: { id: string }[] }, has: (q: { id: string }) => boolean) => ({
    any: e.questions.some(has),
    complete: e.questions.every(has),
  }),
}));

const { examWarnings } = await import('./warnings');

const exam = { id: 'e1', questions: [{ id: 'q1' }, { id: 'q2' }] } as unknown as Exam;

const always = () => true;

describe('examWarnings cache (review 1.0 m51)', () => {
  beforeEach(() => {
    state.reads = 0;
    state.onRead = null;
    state.scores = { '1': { q1: 1 } };
  });

  it('reads the scores once per generation', async () => {
    state.generation = 10;
    const first = await examWarnings('2025-2026', exam, always);
    expect(first).toEqual([{ name: 'Anna Jansen', issue: 'onvolledig' }]);
    expect(state.reads).toBe(2);
    expect(await examWarnings('2025-2026', exam, always)).toEqual(first);
    expect(state.reads).toBe(2);

    state.generation = 11; // a change: read again
    state.scores = { '1': { q1: 1, q2: 2 } };
    expect(await examWarnings('2025-2026', exam, always)).toEqual([]);
    expect(state.reads).toBe(4);
  });

  it('does not keep what was read while the generation moved', async () => {
    state.generation = 20;
    state.onRead = () => {
      state.generation = 21;
      state.onRead = null;
    };
    await examWarnings('2025-2026', exam, always);
    expect(state.reads).toBe(2);
    await examWarnings('2025-2026', exam, always);
    expect(state.reads).toBe(4);
  });

  it('a draw that is no longer current stops and keeps nothing', async () => {
    state.generation = 30;
    let live = true;
    state.onRead = () => {
      live = false;
    };
    expect(await examWarnings('2025-2026', exam, () => live)).toBeNull();
    expect(state.reads).toBe(1);
    await examWarnings('2025-2026', exam, always);
    expect(state.reads).toBe(3);
  });
});
