// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { tagOf } from '../../domain/berichten';
import type { Exam, Observatie } from '../../domain/types';

const observaties = [
  { id: 'obs-b', naam: 'Netjes', subjects: ['nat'] },
  { id: 'obs-a', naam: 'Eenheden', subjects: ['nat'] },
  { id: 'obs-x', naam: 'Niet bij deze toets', subjects: ['nat'] },
] as Observatie[];

vi.mock('../../store', () => ({
  Store: {
    getActiveSubject: () => 'nat',
    // The cache is cold: the message menu opened Scores invoeren before anything read it.
    getObservatiesSync: () => [],
    getObservaties: vi.fn(async () => observaties),
    getGroupsSync: () => [],
    getUsersSync: () => [{ id: 'me', voornaam: 'Ik', achternaam: 'Zelf', actief: true }],
    getStudentsSync: () => [],
  },
}));

const { scoreThreadContext } = await import('./berichten');
const { session } = await import('./session');

const exam = {
  id: 'toets-1',
  title: 'H1',
  subject: 'nat',
  jaarlaag: 3,
  questions: [],
  obs_ids: ['obs-a', 'obs-b'],
} as unknown as Exam;

const marks = { onTagClick: () => {}, isMarked: () => false };

describe('scoreThreadContext (0.47.1, thread opened from the message menu)', () => {
  it('knows the exam observaties before the grid is built', async () => {
    expect(session.activeObs).toEqual([]);
    const ctx = await scoreThreadContext(exam, '2026-2027', 'me', marks);

    const tag = { kind: 'observatie', id: 'obs-a', label: 'Eenheden' } as const;
    expect(ctx.tagState?.(tag)).toEqual({});
    expect(ctx.tagState?.({ ...tag, id: 'obs-x' }).removed).toBeTruthy();

    const hash = ctx.suggestions('#').filter((s) => s.kind === 'observatie');
    expect(hash.map((s) => s.id)).toEqual(['obs-a', 'obs-b']);
  });

  it('a vraag tag has the level in OBIT or Bloom, and is changed when that moved', async () => {
    const toets = (niveau?: string, rtti = '') =>
      ({
        ...exam,
        taxonomie: 'obit',
        questions: [{ id: 'q1', max_points: 4, rtti, ...(niveau ? { niveau } : {}) }],
      }) as unknown as Exam;
    const ctx = (e: Exam) => scoreThreadContext(e, '2026-2027', 'me', marks);
    const met = await ctx(toets('I'));
    const [vraag] = met.suggestions('#');
    expect(vraag!.sub).toBe('4 pt · I');
    const tag = tagOf(vraag!);
    expect(tag).toMatchObject({ kind: 'vraag', id: 'q1', maxPoints: 4, niveau: 'I' });
    expect(tag).not.toHaveProperty('rtti');
    expect(met.tagState?.(tag)).toEqual({});
    const nu = 'Gewijzigd sinds dit bericht: nu 4 pt';
    expect((await ctx(toets('T'))).tagState?.(tag).changed).toBe(`${nu} · T`);
    expect((await ctx(toets())).tagState?.(tag).changed).toBe(nu);
    expect((await ctx(toets(undefined, 'R'))).tagState?.(tag).changed).toBe(`${nu} · R`);
    // A bericht of before 1.6, on an ordinary toets.
    const oud = { kind: 'vraag', id: 'q1', label: '1', maxPoints: 4, rtti: 'R' } as const;
    expect((await ctx(toets(undefined, 'R'))).tagState?.(oud)).toEqual({});
  });
});
