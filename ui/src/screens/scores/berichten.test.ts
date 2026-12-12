// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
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
});
