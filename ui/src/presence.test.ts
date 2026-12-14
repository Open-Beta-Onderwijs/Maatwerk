// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Presence from './presence';
import type { ExternalChange } from './store';

const calls: unknown[][] = [];
const colleague = {
  userId: 'jan',
  online: true,
  heartbeatAt: new Date().toISOString(),
  scoreModal: {
    year: '2025-2026',
    subject: 'nat',
    examId: 'e1',
    cell: { studentId: 's1', questionId: 'q1' },
    lastEditAt: null,
  },
};

function scoreEvent(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  updatedBy = 'jan',
): ExternalChange<'scores'> {
  return {
    type: 'scores',
    kind: 'changed',
    relPath: '2025-2026/scores/nat/s2.json',
    year: '2025-2026',
    subject: 'nat',
    id: 's2',
    before,
    after: after ? { ...after, _meta: { rev: 2, updatedBy } } : null,
    meta: null,
    inScope: true,
  } as unknown as ExternalChange<'scores'>;
}

describe('presence (decisions 163, 164, 175)', () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    calls.length = 0;
    (window as unknown as { maatwerk: unknown }).maatwerk = {
      updatePresence: (...a: unknown[]) => {
        calls.push(a);
        return Promise.resolve();
      },
      readAllJson: () => Promise.resolve([structuredClone(colleague)]),
    };
    await Presence.start('me');
  });
  afterEach(() => {
    Presence.stop();
    vi.useRealTimers();
  });

  it('writes at login, once a minute, on opening the score modal; not on cursor moves', () => {
    expect(calls).toHaveLength(1);
    Presence.setScoreModal({ year: '2025-2026', subject: 'nat', examId: 'e1' });
    expect(calls).toHaveLength(2);
    Presence.setPosition('s1', 'q2');
    Presence.markEdit();
    vi.advanceTimersByTime(30_000);
    expect(calls).toHaveLength(2);
    vi.advanceTimersByTime(30_000);
    expect(calls).toHaveLength(3);
    const sent = calls[2]![1] as { scoreModal: { cell: unknown; lastEditAt: unknown } };
    expect(sent.scoreModal.cell).toEqual({ studentId: 's1', questionId: 'q2' });
    expect(sent.scoreModal.lastEditAt).not.toBeNull();
  });

  it('a colleague is offline after 2,5 minutes without a heartbeat', () => {
    expect(Presence.online().map((o) => o.userId)).toEqual(['jan']);
    vi.advanceTimersByTime(Presence.OFFLINE_AFTER_MS + 1);
    expect(Presence.online()).toEqual([]);
  });

  it('a colleague’s score makes them aanwezig and moves their cursor to the cell', () => {
    expect(Presence.online()[0]!.status).toBe('idle');
    const before = { scores: { e1: { q1: 1, q2: 2 } } };
    const after = { scores: { e1: { q1: 1, q2: 3 } } };
    Presence.receiveScore(scoreEvent(before, after));
    const jan = Presence.online()[0]!;
    expect(jan.status).toBe('active');
    expect(jan.scoreModal?.cell).toEqual({ studentId: 's2', questionId: 'q2' });
    // No heartbeat for 2,5 minutes either: offline.
    vi.advanceTimersByTime(Presence.ACTIVE_EDIT_MS + 1);
    expect(Presence.online()).toEqual([]);
  });

  it('own scores, other exams and unknown authors do not move a cursor', () => {
    const before = { scores: { e2: { q1: 1 } } };
    const after = { scores: { e2: { q1: 2 } } };
    Presence.receiveScore(scoreEvent(before, after));
    expect(Presence.online()[0]!.scoreModal?.cell).toEqual({ studentId: 's1', questionId: 'q1' });
    Presence.receiveScore(scoreEvent({ scores: {} }, { scores: { e1: { q9: 1 } } }, 'me'));
    expect(Presence.online()[0]!.scoreModal?.cell).toEqual({ studentId: 's1', questionId: 'q1' });
  });

  it('changedCell: a question, an observation, or nothing', () => {
    expect(
      Presence.changedCell({ scores: { e1: { a: 1 } } }, { scores: { e1: { a: null } } }, 'e1'),
    ).toBe('a');
    expect(
      Presence.changedCell({ observations: { e1: ['o1'] } }, { observations: { e1: [] } }, 'e1'),
    ).toBe('obs:o1');
    expect(Presence.changedCell(null, { overrides: { e1: { grade: 7 } } }, 'e1')).toBeNull();
  });

  it('badge: a status dot with a label, no ring; tooltip with status and minutes', () => {
    const html = Presence.badgeHtml({ id: 'jan', voornaam: 'Jan' }, 'idle', 'Jan · inactief', 32);
    expect(html).toContain('presence-badge--32');
    expect(html).toContain('role="img" aria-label="Inactief"');
    expect(Presence.statusLine('Jan Jansen', { status: 'active', sinceEditMin: 0 })).toBe(
      'Jan Jansen · aanwezig',
    );
    expect(Presence.statusLine('Jan Jansen', { status: 'idle', sinceEditMin: 4 })).toBe(
      'Jan Jansen · inactief, 4 min',
    );
  });

  // Review 1.0 m9 (10 m5).
  it('a logout during the start-up read leaves the colleague list empty', async () => {
    Presence.stop();
    let answer: (v: unknown) => void = () => {};
    (window as unknown as { maatwerk: { readAllJson: unknown } }).maatwerk.readAllJson = () =>
      new Promise((resolve) => (answer = resolve));
    const started = Presence.start('me');
    Presence.stop();
    answer([structuredClone(colleague)]);
    await started;
    expect(Presence.online()).toEqual([]);
  });

  it('a failed start-up read starts with an empty list, without a rejection', async () => {
    Presence.stop();
    (window as unknown as { maatwerk: { readAllJson: unknown } }).maatwerk.readAllJson = () =>
      Promise.reject(new Error('offline share'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(Presence.start('me')).resolves.toBeUndefined();
    expect(Presence.online()).toEqual([]);
    warn.mockRestore();
  });
});
