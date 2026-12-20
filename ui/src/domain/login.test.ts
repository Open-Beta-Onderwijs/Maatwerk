// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  backendRole,
  gastUser,
  loginGroups,
  loginInitials,
  tileCaption,
  tileName,
  rememberedTile,
  roleLabel,
  vakTiles,
  type LoginUser,
} from './login';

const DISPLAY = { nat: 'Natuurkunde', bio: 'Biologie', schk: 'Scheikunde', wi: 'Wiskunde' };

const users: LoginUser[] = [
  { id: 'tw', voornaam: 'Tom', actief: true, vakken: ['nat'] },
  { id: 'mk', voornaam: 'Mila', actief: true, vakken: ['nat', 'wi'] },
  { id: 'old', voornaam: 'Oud', actief: false, vakken: ['bio'] },
  { id: 'admin', voornaam: 'Beheerder', actief: true, isAdmin: true, vakken: [] },
];

describe('login screen model (V-04)', () => {
  it('disables a vak without active teachers', () => {
    const tiles = vakTiles(users, DISPLAY);
    // Alphabetical by name (step 49 design 1), whatever the display order.
    expect(tiles.map((t) => [t.key, t.disabled])).toEqual([
      ['bio', true],
      ['nat', false],
      ['schk', true],
      ['wi', false],
    ]);
    expect(tiles[1]?.emoji).toBe('⚡');
  });

  it('keeps every vak open when there are no teachers at all (the admin sets them up)', () => {
    const tiles = vakTiles(users.slice(3), DISPLAY);
    expect(tiles.every((t) => !t.disabled)).toBe(true);
  });

  const ids = (gs: ReturnType<typeof loginGroups>) =>
    gs.map((g) => [g.key, g.label, g.tiles.map((t) => `${t.role}:${t.user.id}`)]);

  it('puts teachers, voorzitter and secretaris, gast and beheer in their groups (step 49)', () => {
    expect(ids(loginGroups(users, 'nat', 'tw', 'mk', true))).toEqual([
      ['docenten', 'Docenten', ['docent:mk', 'docent:tw']],
      ['bestuur', 'Sectievoorzitter & -secretaris', ['voorzitter:tw', 'secretaris:mk']],
      ['gast', 'Gast', ['gast:gast-nat']],
      ['beheer', 'Beheer', ['beheer:admin']],
    ]);
  });

  it('shows a tile per active admin, by name (M2.1, decision 49)', () => {
    const admins: LoginUser[] = [
      ...users,
      { id: 'gebr-2', voornaam: 'Anna', actief: true, isAdmin: true, vakken: [] },
      { id: 'gebr-3', voornaam: 'Bert', actief: false, isAdmin: true, vakken: [] },
    ];
    expect(ids(loginGroups(admins, 'bio', null))).toEqual([
      ['beheer', 'Beheer', ['beheer:gebr-2', 'beheer:admin']],
    ]);
  });

  it('leaves out empty groups and a voorzitter who is not an active teacher of the vak', () => {
    expect(loginGroups(users, 'wi', 'tw').map((g) => g.key)).toEqual(['docenten', 'beheer']);
    expect(loginGroups(users, 'bio', 'old').map((g) => g.key)).toEqual(['beheer']);
    // The secretaris alone still makes the group; never the voorzitter twice.
    expect(ids(loginGroups(users, 'nat', null, 'mk'))[1]).toEqual([
      'bestuur',
      'Sectievoorzitter & -secretaris',
      ['secretaris:mk'],
    ]);
    expect(ids(loginGroups(users, 'nat', 'tw', 'tw'))[1]?.[2]).toEqual(['voorzitter:tw']);
  });

  it('sorts teachers on voornaam, then achternaam without the tussenvoegsel', () => {
    const jans: LoginUser[] = [
      {
        id: 'vri',
        voornaam: 'Jan',
        tussenvoegsel: 'de',
        achternaam: 'Vries',
        actief: true,
        vakken: ['nat'],
      },
      { id: 'jan', voornaam: 'Jan', achternaam: 'Jansen', actief: true, vakken: ['nat'] },
      { id: 'eva', voornaam: 'eva', achternaam: 'Boer', actief: true, vakken: ['nat'] },
      { id: 'ann', voornaam: 'Änne', achternaam: 'Zee', actief: true, vakken: ['nat'] },
    ];
    expect(loginGroups(jans, 'nat', null)[0]?.tiles.map((t) => t.user.id)).toEqual([
      'ann',
      'eva',
      'jan',
      'vri',
    ]);
  });

  it('captions and names a tile (design 2.3, 5)', () => {
    const jan: LoginUser = {
      id: 'vri',
      voornaam: 'Jan',
      tussenvoegsel: 'de',
      achternaam: 'Vries',
      afkorting: 'VRI',
    };
    // The title, not the afkorting (user 2026-12-07).
    expect(tileCaption({ user: jan, role: 'docent' })).toBe('Docent');
    expect(tileCaption({ user: { ...jan, afkorting: null }, role: 'docent' })).toBe('Docent');
    expect(tileCaption({ user: jan, role: 'voorzitter' })).toBe('Voorzitter');
    expect(tileCaption({ user: jan, role: 'secretaris' })).toBe('Secretaris');
    expect(tileCaption({ user: gastUser('nat'), role: 'gast' })).toBe('Gast');
    expect(tileCaption({ user: users[3]!, role: 'beheer' })).toBe('Beheerder');
    expect(tileName({ user: jan, role: 'docent' })).toBe('Jan de Vries, docent, VRI');
    expect(tileName({ user: { ...jan, afkorting: '' }, role: 'docent' })).toBe(
      'Jan de Vries, docent',
    );
    expect(tileName({ user: jan, role: 'voorzitter' })).toBe('Jan de Vries, sectievoorzitter');
    expect(tileName({ user: jan, role: 'secretaris' })).toBe('Jan de Vries, sectiesecretaris');
    expect(tileName({ user: gastUser('nat'), role: 'gast' })).toBe('Gast, gastaccount');
    expect(tileName({ user: users[3]!, role: 'beheer' })).toBe('Beheerder, beheer');
  });

  it('shows the afkorting, else two initials; the gast G (user 2026-12-07)', () => {
    const jan: LoginUser = { id: 'v', voornaam: 'jan', tussenvoegsel: 'de', achternaam: 'vries' };
    expect(loginInitials({ ...jan, afkorting: 'vri ' }, 'docent')).toBe('VRI');
    expect(loginInitials({ ...jan, afkorting: 'VRI' }, 'voorzitter')).toBe('VRI');
    expect(loginInitials({ ...jan, afkorting: '  ' }, 'docent')).toBe('JV');
    expect(loginInitials(jan, 'docent')).toBe('JV');
    expect(loginInitials({ id: 'x', voornaam: 'Sem' }, 'voorzitter')).toBe('S');
    expect(loginInitials(gastUser('nat'), 'gast')).toBe('G');
    expect(loginInitials({ ...users[3]!, afkorting: 'ADM' }, 'beheer')).toBe('ADM');
  });

  it('names the roles', () => {
    expect([roleLabel('docent'), roleLabel('voorzitter'), roleLabel('beheer')]).toEqual([
      'Docent',
      'Voorzitter',
      'Beheerder',
    ]);
    expect(roleLabel('secretaris')).toBe('Secretaris');
    expect(roleLabel('gast')).toBe('Gast');
  });

  it('maps the login role to the backend role', () => {
    expect(backendRole('docent', 'nat')).toBe('docent:nat');
    expect(backendRole('voorzitter', 'nat')).toBe('bestuur:nat');
    expect(backendRole('secretaris', 'bio')).toBe('bestuur:bio');
    expect(backendRole('beheer', 'nat')).toBe('beheer');
  });

  it('highlights the remembered vak only when it can be chosen', () => {
    const tiles = vakTiles(users, DISPLAY);
    expect(rememberedTile(tiles, 'wi')).toBe('wi');
    expect(rememberedTile(tiles, 'bio')).toBeNull();
    expect(rememberedTile(tiles, null)).toBeNull();
  });
});
