// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { User } from '../../store/types';
import { authorName } from './people';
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
