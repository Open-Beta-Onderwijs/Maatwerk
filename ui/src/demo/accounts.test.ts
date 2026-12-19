// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { LoginUser } from '../domain/login';
import { demoAccounts } from './accounts';

const user = (id: string, extra: Partial<LoginUser> = {}): LoginUser => ({
  id,
  voornaam: id,
  vakken: ['wi'],
  actief: true,
  ...extra,
});

describe('demoAccounts (M1.1b)', () => {
  const users = [
    user('admin', { isAdmin: true }),
    user('vz'),
    user('oud', { actief: false }),
    user('nat', { vakken: ['nat'] }),
    user('sec'),
    user('docent'),
  ];

  it('picks a plain wiskunde docent, the voorzitter and the admin, in that order', () => {
    expect(demoAccounts(users, 'vz', 'sec').map((a) => [a.role, a.user.id])).toEqual([
      ['docent', 'docent'],
      ['voorzitter', 'vz'],
      ['beheer', 'admin'],
    ]);
  });

  it('leaves out a role nobody has', () => {
    expect(demoAccounts([user('docent')], null, null).map((a) => a.role)).toEqual(['docent']);
  });
});
