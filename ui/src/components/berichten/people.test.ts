// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { User } from '../../store/types';
import { authorName, colleagueSuggestions, type People } from './people';
import { filterSuggestions } from '../../domain/berichten';
import { shortName } from './menu';

describe('authorName', () => {
  const mila = { id: 'admin', voornaam: 'Mila', achternaam: 'Kramer' } as User;

  it('marks the admin account as the Beheerder (user 2026-12-07)', () => {
    expect(authorName({ ...mila, isAdmin: true })).toBe('Mila Kramer (Beheerder)');
    expect(authorName({ ...mila, isAdmin: true }, shortName)).toBe('M. Kramer (Beheerder)');
  });

  it('leaves a teacher as is', () => {
    expect(authorName({ ...mila, id: 'g1', isAdmin: false })).toBe('Mila Kramer');
    expect(authorName({ ...mila, id: 'g1' }, shortName)).toBe('M. Kramer');
  });
});

describe('colleagueSuggestions (hotfix, user 2026-12-08)', () => {
  const u = (id: string, voornaam: string, achternaam: string, afkorting: string) =>
    ({ id, voornaam, tussenvoegsel: 'de', achternaam, afkorting, actief: true }) as User;
  const p: People = {
    users: [
      u('me', 'Ik', 'Zelf', 'ZLF'),
      u('v', 'Jan', 'Vries', 'VRI'),
      u('b', 'Anna', 'Boer', 'BOE'),
    ],
    groups: [],
    students: [],
    obs: [],
    vak: 'nat',
    me: 'me',
    linked: new Set(['v']),
  };

  it('lists the full name, the afkorting in the sub line; the chip the full name (decision 165)', () => {
    const list = colleagueSuggestions(p);
    expect(list.map((s) => s.name)).toEqual(['Anna de Boer', 'Jan de Vries']);
    const jan = list.find((s) => s.id === 'v')!;
    expect(jan.label).toBe('Jan de Vries'); // decision 165 (was "J. de Vries (VRI)")
    expect(jan.sub).toBe('VRI · docent');
    expect(jan.dim).toBeUndefined();
  });

  it('dims a colleague who is not linked to the thread', () => {
    const anna = colleagueSuggestions(p).find((s) => s.id === 'b')!;
    expect(anna.dim).toBe(true);
    expect(anna.sub).toBe('BOE · niet gekoppeld, leest mee na tag');
  });

  it('matches the first name, the achternaam and the afkorting', () => {
    const list = colleagueSuggestions(p);
    expect(filterSuggestions(list, 'jan').map((s) => s.id)).toEqual(['v']);
    expect(filterSuggestions(list, 'vries').map((s) => s.id)).toEqual(['v']);
    expect(filterSuggestions(list, 'boe').map((s) => s.id)).toEqual(['b']);
    expect(filterSuggestions(list, 'ann').map((s) => s.id)).toEqual(['b']);
  });
});
