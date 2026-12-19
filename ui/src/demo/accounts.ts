// SPDX-License-Identifier: AGPL-3.0-or-later

// The demo's role picker (decision 25): three accounts of the demo vak, no PIN. Pure: the
// picker (role-picker.ts) draws them.

import type { LoginRole, LoginUser } from '../domain/login';

/** The demo is the wiskunde sectie of the `demo` fixture (decision 24). */
export const DEMO_VAK = 'wi';

export interface DemoAccount {
  role: Extract<LoginRole, 'docent' | 'voorzitter' | 'beheer'>;
  user: LoginUser;
  /** The card's title. */
  title: string;
  /** What this role sees, one line. */
  text: string;
}

const TEXT: Record<DemoAccount['role'], { title: string; text: string }> = {
  docent: {
    title: 'Docent',
    text: 'Scores invoeren, RTTI-analyses en opdrachten voor je eigen groepen.',
  },
  voorzitter: {
    title: 'Sectievoorzitter',
    text: 'Alles van de sectie wiskunde: ook de groepen en scores van collega’s.',
  },
  beheer: {
    title: 'Beheer',
    text: 'Schoolinstellingen, docenten en secties, zoals de beheerder ze ziet.',
  },
};

/**
 * Docent: the first active teacher of the vak who is not in the sectiebestuur; voorzitter:
 * the vak's voorzitter; beheer: the admin. A role without a user is left out.
 */
export function demoAccounts(
  users: readonly LoginUser[],
  voorzitter: string | null,
  secretaris: string | null,
): DemoAccount[] {
  const active = users.filter((u) => u.actief !== false);
  const picks: [DemoAccount['role'], LoginUser | undefined][] = [
    [
      'docent',
      active.find(
        (u) =>
          !u.isAdmin &&
          u.id !== voorzitter &&
          u.id !== secretaris &&
          (u.vakken ?? []).includes(DEMO_VAK),
      ),
    ],
    ['voorzitter', active.find((u) => u.id === voorzitter)],
    ['beheer', active.find((u) => u.isAdmin)],
  ];
  return picks.flatMap(([role, user]) => (user ? [{ role, user, ...TEXT[role] }] : []));
}
