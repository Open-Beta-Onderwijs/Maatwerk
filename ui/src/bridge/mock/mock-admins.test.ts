// SPDX-License-Identifier: AGPL-3.0-or-later

// Several admins in the mock backend (M2.1): the same flows, refusals and texts as
// `maatwerk-core::auth` and `auth::admins` (crates/maatwerk-core/src/auth/admins/tests.rs).

import { beforeEach, describe, expect, it } from 'vitest';
import seed from 'virtual:maatwerk-fixtures';
import { MockApi } from './mock-api';

const TEACHER = 'gebr-1756713600001';
const NEW_ADMIN = {
  voornaam: ' Bea ',
  tussenvoegsel: '',
  achternaam: 'Beheer',
  afkorting: 'BB',
  kleur: '#336699',
};

let api: MockApi;
beforeEach(async () => {
  api = new MockApi(seed);
  await api.setFirstPin('admin', '12345', 'beheer');
});

type U = Record<string, unknown> & { id: string };

async function secondAdmin(): Promise<string> {
  const made = (await api.createAdmin(NEW_ADMIN, '24680')) as U;
  return made.id;
}

describe('MockApi several admins (M2.1)', () => {
  it('adds an admin with a temporary PIN, never through a write', async () => {
    const made = (await api.createAdmin(NEW_ADMIN, '24680')) as U;
    expect(made).toMatchObject({
      voornaam: 'Bea',
      isAdmin: true,
      actief: true,
      hasPin: true,
      hasTemporaryPin: true,
      vakken: ['nat', 'bio', 'schk', 'wi'],
    });
    expect(made).not.toHaveProperty('pinTemporary');
    await expect(api.createAdmin({ ...NEW_ADMIN, voornaam: ' ' }, '24680')).rejects.toThrow(
      'Vul een voornaam in.',
    );
    await expect(api.createAdmin({ ...NEW_ADMIN, kleur: 'blauw' }, '24680')).rejects.toThrow(
      'Kies een kleur.',
    );
    await expect(
      api.writeJson('gebruikers/gebr-x.json', { id: 'gebr-x', voornaam: 'X', isAdmin: true }),
    ).rejects.toThrow('Beheerder toevoegen');
    await expect(
      api.writeJson(`gebruikers/${TEACHER}.json`, {
        ...((await api.readJson(`gebruikers/${TEACHER}.json`)) as U),
        isAdmin: true,
      }),
    ).rejects.toThrow('Een docent wordt geen beheerder');
    await expect(api.deleteFile(`gebruikers/${made.id}.json`)).rejects.toThrow(
      'Een beheerder wordt niet verwijderd',
    );
  });

  it('a temporary PIN logs in only after an own PIN, which brings recovery codes', async () => {
    const id = await secondAdmin();
    await api.logout();
    expect((await api.verifyPin(id, '24680')).outcome).toBe('mustChange');
    expect(api.loggedIn).toBeNull();
    await expect(api.changeTemporaryPin(id, '24680', '24680')).rejects.toThrow(
      'niet de tijdelijke',
    );
    expect((await api.changeTemporaryPin(id, '11111', '13579')).outcome).toBe('wrong');
    const done = await api.changeTemporaryPin(id, '24680', '13579');
    expect(done.outcome).toBe('ok');
    expect(done.recoveryCodes).toHaveLength(10);
    expect(done.user).toMatchObject({ hasTemporaryPin: false });
    expect(api.loggedIn).toBe(id);
    await api.logout();
    expect((await api.verifyPin(id, '13579')).outcome).toBe('ok');
    await expect(api.changeTemporaryPin(id, '13579', '97531')).rejects.toThrow(
      'niet tijdelijk (meer)',
    );
  });

  it('resets another admin to a temporary PIN, a teacher as before', async () => {
    const id = await secondAdmin();
    await expect(api.resetPin(id)).rejects.toThrow('Geef een tijdelijke pincode');
    await api.setFirstPin(TEACHER, '12345');
    await api.logout();
    await api.verifyPin('admin', '12345', 'beheer');
    await expect(api.resetPin(TEACHER, '24680')).rejects.toThrow(
      'Alleen een beheerder krijgt een tijdelijke pincode',
    );
    expect(await api.resetPin(TEACHER)).toMatchObject({ hasPin: false });
    expect(await api.resetPin(id, '86420')).toMatchObject({ hasTemporaryPin: true });
  });

  it('keeps one active admin with an own PIN (M2 decision 33)', async () => {
    const own = (await api.readJson('gebruikers/admin.json')) as U;
    // The new admin has only a temporary PIN: it does not count yet.
    const id = await secondAdmin();
    await expect(
      api.writeJson('gebruikers/admin.json', { ...own, actief: false }),
    ).rejects.toMatchObject({ code: 'edit_locked' });
    await api.logout();
    await api.verifyPin(id, '24680');
    await api.changeTemporaryPin(id, '24680', '13579');
    // Now the other admin counts: deactivating `admin` is fine, and back again.
    await api.writeJson('gebruikers/admin.json', { ...own, actief: false });
    const other = (await api.readJson(`gebruikers/${id}.json`)) as U;
    await expect(
      api.writeJson(`gebruikers/${id}.json`, { ...other, actief: false }),
    ).rejects.toThrow('Er moet minstens één andere actieve beheerder');
    await expect(api.resetPin('admin', '86420')).resolves.toBeTruthy();
  });
});
