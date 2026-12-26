// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest';
import { opdrachtRegels, toetsRegels } from './plekken';

const q = (id: string, section: string, number: string | number) =>
  ({ id, section, number }) as never;

it('names the toetsen with their questions, newest school year first', () => {
  const toetsen = [
    {
      schooljaar: '2025-2026',
      toets: {
        title: 'Krachten',
        structureMode: 'alpha',
        questions: [q('q1', '1', 'a'), q('q2', '1', 'b'), q('q3', '2', 'a')],
      },
      vragen: ['q2', 'q3'],
    },
    {
      schooljaar: '2026-2027',
      toets: {
        title: 'Krachten',
        parent_id: 't1',
        description: 'INHAAL',
        questions: [q('q1', 'I', 1)],
      },
      vragen: ['q1'],
    },
  ];
  // A question alone in its opgave reads 2, not 2a, as everywhere.
  expect(toetsRegels({ toetsen })).toEqual([
    { naam: 'Krachten · Inhaal', meer: '2026-2027 · vraag I1' },
    { naam: 'Krachten', meer: '2025-2026 · vragen 1b, 2' },
  ]);
});

it('names the opdrachten with their version, by name', () => {
  const opdrachten = [
    { id: 'c', naam: 'Remweg 10' },
    { id: 'b', naam: 'Remweg 2', versie: 'B', versieGroep: 'a' },
    { id: 'a', naam: 'Remweg 2', versie: 'A', versieGroep: 'a' },
  ];
  expect(opdrachtRegels({ opdrachten }).map((r) => r.naam)).toEqual([
    'Remweg 2 · Versie A',
    'Remweg 2 · Versie B',
    'Remweg 10',
  ]);
});
