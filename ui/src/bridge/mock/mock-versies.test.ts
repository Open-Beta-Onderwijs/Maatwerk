// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock backend handles opdracht versions as the core (step 52, `maatwerk_core::versies`):
// "Versie toevoegen", the write guard (bad value, taken letter) and the minAppVersion raise.

import { describe, expect, it } from 'vitest';
import seed from 'virtual:maatwerk-fixtures';
import { MockApi } from './mock-api';
import { VERSIES_MIN_APP_VERSION } from '../../domain/versies';

type O = { id: string; naam?: string; versie?: string; versieGroep?: string };

async function opdrachten(api: MockApi): Promise<O[]> {
  return (await api.readOpdrachten()) as O[];
}

async function minAppVersion(api: MockApi): Promise<unknown> {
  return ((await api.readJson('school.json')) as { minAppVersion?: unknown } | null)?.minAppVersion;
}

describe('MockApi opdracht versions', () => {
  it('Versie toevoegen: a lone opdracht becomes A, the copy B, then C; the name stays', async () => {
    const api = new MockApi(seed);
    await api.writeJson('school.json', { naam: 'S', minAppVersion: '0.9.0' });
    const lone = (await opdrachten(api)).find((o) => !o.versie)!;
    const b = (await api.addOpdrachtVersion(lone.id)) as O;
    expect(b).toMatchObject({ naam: lone.naam, versie: 'B', versieGroep: lone.id });
    expect(b.id).not.toBe(lone.id);
    const after = await opdrachten(api);
    expect(after.find((o) => o.id === lone.id)).toMatchObject({
      versie: 'A',
      versieGroep: lone.id,
    });
    // The folder came along.
    expect(await api.readTextFileVersioned(`opdrachten/${b.id}/opdracht.typ`)).toEqual(
      await api.readTextFileVersioned(`opdrachten/${lone.id}/opdracht.typ`),
    );
    expect(await minAppVersion(api)).toBe(VERSIES_MIN_APP_VERSION);
    // From B: the next letter after the highest (C), in the same group.
    const c = (await api.addOpdrachtVersion(b.id)) as O;
    expect(c).toMatchObject({ versie: 'C', versieGroep: lone.id });
  });

  it('a lone opdracht with a letter keeps it (decision 153)', async () => {
    const api = new MockApi(seed);
    const lone = (await opdrachten(api)).find((o) => !o.versie)!;
    await api.writeJson(`opdrachten/${lone.id}/opdracht.json`, { ...lone, versie: 'C' });
    const d = (await api.addOpdrachtVersion(lone.id)) as O;
    expect(d.versie).toBe('D');
    const src = (await opdrachten(api)).find((o) => o.id === lone.id)!;
    expect(src).toMatchObject({ versie: 'C', versieGroep: lone.id });
  });

  it('refuses a bad letter and a letter taken in the group', async () => {
    const api = new MockApi(seed);
    const lone = (await opdrachten(api)).find((o) => !o.versie)!;
    const rel = `opdrachten/${lone.id}/opdracht.json`;
    await expect(api.writeJson(rel, { ...lone, versie: 'b' })).rejects.toMatchObject({
      code: 'invalid_argument',
    });
    const b = (await api.addOpdrachtVersion(lone.id)) as O;
    const a = (await opdrachten(api)).find((o) => o.id === lone.id)!;
    await expect(api.writeJson(rel, { ...a, versie: 'B' })).rejects.toMatchObject({
      message: 'Versie B bestaat al in deze groep. Kies een andere letter, bijvoorbeeld C.',
    });
    // Its own letter again, or a free one, passes.
    await api.writeJson(`opdrachten/${b.id}/opdracht.json`, { ...b, naam: 'Nieuw' });
    await api.writeJson(rel, { ...a, versie: 'E' });
  });
});
