// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  dayLabel,
  examThreadId,
  filterSuggestions,
  filterThreads,
  firstLine,
  menuRowAria,
  menuTimeLabel,
  messageParts,
  newDividerIndex,
  newDividerText,
  parseThreadId,
  rubricThreadId,
  pillText,
  plainText,
  TAG_MARK,
  totalUnread,
  unreadLine,
  tagOf,
  timeLabel,
  triggerAt,
  unreadAria,
  type Suggestion,
} from './berichten';
import type { Message } from './berichten';

const local = (y: number, mo: number, d: number, h = 10, mi = 0) =>
  new Date(y, mo - 1, d, h, mi).toISOString();

describe('berichten domain', () => {
  it('every attempt has its own thread (review 48 M1)', () => {
    const exams = [{ id: 't1' }, { id: 't1h', parent_id: 't1' }, { id: 't1hh', parent_id: 't1h' }];
    expect(examThreadId('2025-2026', exams, 't1hh')).toBe('toets_2025-2026_t1hh');
    expect(examThreadId('2025-2026', exams, 't1')).toBe('toets_2025-2026_t1');
    expect(examThreadId('2025-2026', exams, 'weg')).toBeNull();
  });

  it('splits a message at its tag marks and writes the tags out', () => {
    const m = {
      text: `Kijk ${TAG_MARK} bij ${TAG_MARK}\nen verder`,
      tags: [
        { kind: 'collega' as const, id: 'u', label: 'J. de Vries (VRI)' },
        { kind: 'vraag' as const, id: 'q3', label: '3' },
      ],
    };
    expect(messageParts(m).map((p) => p.kind)).toEqual(['text', 'tag', 'text', 'tag', 'text']);
    expect(plainText(m)).toBe('Kijk @J. de Vries (VRI) bij #3\nen verder');
    expect(firstLine(m)).toBe('Kijk @J. de Vries (VRI) bij #3');
    expect(firstLine({ text: '\n  \nTweede', tags: [] })).toBe('Tweede');
  });

  it('a time just past midnight on a fast clock is today; a bad time shows nothing (review 1.0 n40)', () => {
    const now = new Date(2026, 11, 5, 23, 58);
    expect(dayLabel(local(2026, 12, 6, 0, 1), now)).toBe('vandaag');
    expect(menuTimeLabel(local(2026, 12, 6, 0, 1), now)).toBe('00:01');
    expect(dayLabel('geen datum', now)).toBe('');
    expect(menuTimeLabel('geen datum', now)).toBe('');
  });

  it('day and time labels in Dutch', () => {
    const now = new Date(2026, 11, 5, 15, 0);
    expect(dayLabel(local(2026, 12, 5, 8), now)).toBe('vandaag');
    expect(dayLabel(local(2026, 12, 4, 23), now)).toBe('gisteren');
    expect(dayLabel(local(2026, 12, 2), now)).toBe('woensdag 2 december');
    expect(dayLabel(local(2025, 12, 2), now)).toBe('dinsdag 2 december 2025');
    expect(timeLabel(local(2026, 12, 5, 9, 7))).toBe('09:07');
    expect(menuTimeLabel(local(2026, 12, 5, 10, 42), now)).toBe('10:42');
    expect(menuTimeLabel(local(2026, 12, 4), now)).toBe('gisteren');
    expect(menuTimeLabel(local(2026, 12, 3), now)).toBe('3 dec.');
    expect(menuTimeLabel(local(2026, 3, 3), now)).toBe('3 mrt.');
  });

  it('pill text and aria label', () => {
    expect([0, 1, 12, 13].map(pillText)).toEqual(['', '1', '12', '12+']);
    expect(unreadAria(0)).toBe('Berichten, geen ongelezen');
    expect(unreadAria(3)).toBe('Berichten, 3 ongelezen');
    expect(unreadAria(13)).toBe('Berichten, meer dan 12 ongelezen');
  });

  it('the Nieuw divider sits above the first unread message by someone else', () => {
    const msg = (id: string, author: string, at: string, deleted = false): Message => ({
      id,
      author,
      createdAt: at,
      text: 'x',
      deleted,
    });
    const list = [
      msg('1', 'b', '2026-12-05T09:00:00.000Z'),
      msg('2', 'a', '2026-12-05T10:00:00.000Z'),
      msg('3', 'b', '2026-12-05T10:30:00.000Z', true),
      msg('4', 'b', '2026-12-05T11:00:00.000Z'),
    ];
    expect(newDividerIndex(list, 'a', '2026-12-05T09:30:00.000Z')).toBe(3);
    expect(newDividerIndex(list, 'a', null)).toBe(0);
    expect(newDividerIndex(list, 'b', null)).toBe(1);
    expect(newDividerIndex(list, 'a', '2026-12-05T12:00:00.000Z')).toBe(-1);
    // The core's unread ids win (the grace window, review 48 m3).
    expect(newDividerIndex(list, 'a', '2026-12-05T12:00:00.000Z', [list[2]?.id ?? ''])).toBe(2);
    expect(newDividerText(1)).toBe('Nieuw · 1 bericht');
    expect(newDividerText(2)).toBe('Nieuw · 2 berichten');
  });

  it('a trigger opens only at the start or after a space', () => {
    const all = ['@', '#', '&'] as const;
    expect(triggerAt('@', 1, all)).toEqual({ trigger: '@', query: '', start: 0 });
    expect(triggerAt('hoi #II', 7, all)).toEqual({ trigger: '#', query: 'II', start: 4 });
    expect(triggerAt('a@b', 3, all)).toBeNull();
    expect(triggerAt('hoi &Sem van', 12, all)).toEqual({
      trigger: '&',
      query: 'Sem van',
      start: 4,
    });
    expect(triggerAt('&Sem\nx', 6, all)).toBeNull();
    expect(triggerAt(`${TAG_MARK}#2`, 3, all)).toEqual({ trigger: '#', query: '2', start: 1 });
    expect(triggerAt('hoi &Sem', 8, ['@', '#'])).toBeNull();
  });

  it('suggestions match any word and ignore accents; a vraag tag keeps points and RTTI', () => {
    const items: Suggestion[] = [
      {
        kind: 'collega',
        id: 'v',
        label: 'J. de Vries (VRI)',
        sub: 'sectievoorzitter',
        section: 'Collega’s',
      },
      { kind: 'leerling', id: '1', label: 'Sem van den Dekker', sub: '3a', section: 'Leerlingen' },
      { kind: 'leerling', id: '2', label: 'Zoë Jansen', sub: '3b', section: 'Leerlingen' },
      {
        kind: 'vraag',
        id: 'q2',
        label: 'II.2',
        sub: '4 pt · T1',
        section: 'Vragen',
        maxPoints: 4,
        rtti: 'T1',
      },
    ];
    expect(filterSuggestions(items, 'dek').map((s) => s.id)).toEqual(['1']);
    expect(filterSuggestions(items, 'zoe').map((s) => s.id)).toEqual(['2']);
    expect(filterSuggestions(items, 'vri').map((s) => s.id)).toEqual(['v']);
    expect(filterSuggestions(items, 'II').map((s) => s.id)).toEqual(['q2']);
    expect(filterSuggestions(items, '').length).toBe(4);
    expect(tagOf(items[3]!)).toEqual({
      kind: 'vraag',
      id: 'q2',
      label: 'II.2',
      maxPoints: 4,
      rtti: 'T1',
    });
    expect(tagOf(items[0]!)).toEqual({ kind: 'collega', id: 'v', label: 'J. de Vries (VRI)' });
  });
});

describe('the message menu (design 4)', () => {
  const rows = [
    { thread: 'toets_2025-2026_t1', unread: 2, tagged: 1, taggedEver: true },
    { thread: 'opdracht_o1', unread: 1, tagged: 0, taggedEver: false },
    // Read, but tagged earlier: still under Getagd (review 48 m6).
    { thread: 'toets_2025-2026_t2', unread: 0, tagged: 0, taggedEver: true },
  ];

  it('filters Alles, Ongelezen and Getagd, keeping the order', () => {
    expect(filterThreads(rows, 'alles').map((r) => r.thread)).toEqual(rows.map((r) => r.thread));
    expect(filterThreads(rows, 'ongelezen').map((r) => r.thread)).toEqual([
      'toets_2025-2026_t1',
      'opdracht_o1',
    ]);
    expect(filterThreads(rows, 'getagd').map((r) => r.thread)).toEqual([
      'toets_2025-2026_t1',
      'toets_2025-2026_t2',
    ]);
  });

  it('counts the unread messages of every thread', () => {
    expect(totalUnread(rows)).toBe(3);
    expect(totalUnread([])).toBe(0);
    expect(unreadLine(3)).toBe('3 ongelezen');
    expect(unreadLine(0)).toBe('');
  });

  it('parses thread ids as the core writes them', () => {
    expect(parseThreadId('toets_2025-2026_exam_1')).toEqual({
      kind: 'toets',
      year: '2025-2026',
      exam: 'exam_1',
    });
    expect(parseThreadId('opdracht_opdracht_1')).toEqual({ kind: 'opdracht', id: 'opdracht_1' });
    expect(parseThreadId('toets_2025_x')).toBeNull();
    expect(parseThreadId('opdracht_../x')).toBeNull();
    // Step 51: a rubric's thread.
    expect(parseThreadId('rubric_rubric-1')).toEqual({ kind: 'rubric', id: 'rubric-1' });
    expect(parseThreadId(rubricThreadId('r1'))).toEqual({ kind: 'rubric', id: 'r1' });
    expect(parseThreadId('rubric_')).toBeNull();
  });

  it('labels a row for a screen reader', () => {
    expect(
      menuRowAria({
        code: '302',
        title: 'Toets H2',
        unread: 2,
        tagged: 1,
        by: 'A. Bakker',
        time: '10:42',
      }),
    ).toBe('302 Toets H2, 2 ongelezen, je bent getagd, laatste bericht van A. Bakker, 10:42');
    expect(
      menuRowAria({
        code: null,
        title: 'Eenheden',
        unread: 0,
        tagged: 0,
        by: null,
        time: '3 dec.',
      }),
    ).toBe('Opdracht Eenheden, 3 dec.');
    expect(
      menuRowAria({
        code: null,
        thread: 'rubric_r1',
        title: 'Verslag',
        unread: 1,
        tagged: 0,
        by: null,
        time: '3 dec.',
      }),
    ).toBe('Rubric Verslag, 1 ongelezen, 3 dec.');
  });
});
