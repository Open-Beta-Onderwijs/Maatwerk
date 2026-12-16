// SPDX-License-Identifier: AGPL-3.0-or-later

// Review 1.0 M5 and m10, decision 225: Groep bewerken writes only what the teacher changed, as a
// delta on the members on disk now, and a refusal half-way undoes what was written; Groepen
// importeren writes with the rev the teacher saw, never `force`.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { backendError } from '../bridge/errors';
import type { Group } from '../domain/types';

const YEAR = '2026-2027';
const path = (id: string) => `${YEAR}/groups/${id}.json`;

function group(id: string, student_ids: string[], rev = 1): Group {
  return {
    id,
    name: id,
    jaarlaag: '4',
    subject: 'nat',
    schoolsoort: ['havo'],
    docenten: [],
    student_ids,
    _meta: { rev },
  } as unknown as Group;
}

/** An in-memory store with CAS on a hash per file; `refuse` names paths whose write fails. */
function fakeBridge(files: Record<string, Group>, refuse: Set<string> = new Set()) {
  const disk = new Map(Object.entries(files).map(([k, v]) => [k, structuredClone(v)]));
  const hashes = new Map([...disk.keys()].map((k) => [k, 'h0']));
  let n = 0;
  const bridge = {
    disk,
    readAllJson: vi.fn(async () => [...disk.values()].map((g) => structuredClone(g))),
    readJsonVersioned: vi.fn(async (rel: string) => ({
      data: disk.has(rel) ? structuredClone(disk.get(rel)) : null,
      hash: hashes.get(rel) ?? null,
    })),
    writeJson: vi.fn(
      async (rel: string, data: Group, opts: { cas: boolean; expectedHash: string | null }) => {
        if (refuse.has(rel)) throw backendError('edit_locked', 'Bewerkt door een collega');
        if (opts.cas && (hashes.get(rel) ?? null) !== opts.expectedHash) {
          throw backendError('conflict', 'changed');
        }
        disk.set(rel, structuredClone(data));
        const h = `h${++n}`;
        hashes.set(rel, h);
        return h;
      },
    ),
  };
  vi.stubGlobal('window', { maatwerk: bridge });
  return bridge;
}

beforeAll(async () => {
  await import('./index');
}, 30_000);

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Store.saveGroupDeltas (Groep bewerken, decision 225)', () => {
  it("keeps a colleague's change to a sibling group the teacher did not touch", async () => {
    const bridge = fakeBridge({ [path('a')]: group('a', ['1']), [path('b')]: group('b', ['2']) });
    const { Store } = await import('./index');
    await Store.getGroups(YEAR, null); // the dialog's snapshot
    // A colleague adds student 9 to b after the dialog opened.
    bridge.disk.set(path('b'), group('b', ['2', '9'], 2));
    // The teacher moves 2 from b to a.
    await Store.saveGroupDeltas(YEAR, [
      { id: 'a', add: ['2'] },
      { id: 'b', remove: ['2'] },
    ]);
    expect(bridge.disk.get(path('a'))?.student_ids).toEqual(['1', '2']);
    expect(bridge.disk.get(path('b'))?.student_ids).toEqual(['9']);
    expect(bridge.disk.get(path('b'))?._meta?.rev).toBe(3);
  });

  it('sets only the fields given and keeps the rest as on disk', async () => {
    const bridge = fakeBridge({ [path('a')]: { ...group('a', ['1']), docenten: ['u1'] } });
    const { Store } = await import('./index');
    bridge.disk.set(path('a'), { ...group('a', ['1', '5'], 2), docenten: ['u1', 'u2'] });
    await Store.saveGroupDeltas(YEAR, [{ id: 'a', fields: { schoolsoort: ['vwo'] } }]);
    const saved = bridge.disk.get(path('a'));
    expect(saved?.schoolsoort).toEqual(['vwo']);
    expect(saved?.docenten).toEqual(['u1', 'u2']);
    expect(saved?.student_ids).toEqual(['1', '5']);
  });

  it('a refusal half-way undoes the groups already written (review 1.0 m10)', async () => {
    const bridge = fakeBridge(
      { [path('a')]: group('a', ['1']), [path('b')]: group('b', ['2']) },
      new Set([path('b')]),
    );
    const { Store } = await import('./index');
    await expect(
      Store.saveGroupDeltas(YEAR, [
        { id: 'a', add: ['2'], fields: { docenten: ['u7'] } },
        { id: 'b', remove: ['2'] },
      ]),
    ).rejects.toMatchObject({ code: 'save_failed' });
    expect(bridge.disk.get(path('a'))?.student_ids).toEqual(['1']);
    expect(bridge.disk.get(path('a'))?.docenten).toEqual([]);
    expect(bridge.disk.get(path('b'))?.student_ids).toEqual(['2']);
  });

  it('names the groups that stayed changed when the undo fails too (U6)', async () => {
    const refuse = new Set([path('b')]);
    const a = { ...group('a', ['1']), name: '4a nat' };
    const bridge = fakeBridge({ [path('a')]: a, [path('b')]: group('b', ['2']) }, refuse);
    const { Store } = await import('./index');
    await Store.getGroups(YEAR, null);
    const write = bridge.writeJson.getMockImplementation()!;
    bridge.writeJson.mockImplementation(async (rel, data, opts) => {
      const hash = await write(rel, data, opts);
      refuse.add(rel); // written once; the undo is refused
      return hash;
    });
    const save = Store.saveGroupDeltas(YEAR, [
      { id: 'a', add: ['2'] },
      { id: 'b', remove: ['2'] },
    ]);
    await expect(save).rejects.toThrow(
      /^Bewerkt door een collega Een deel van de wijziging .* van 4a nat\.$/,
    );
    expect(bridge.disk.get(path('a'))?.student_ids).toEqual(['1', '2']);
  });

  it('a group deleted meanwhile is a conflict, not a new file', async () => {
    const bridge = fakeBridge({ [path('a')]: group('a', ['1']) });
    const { Store } = await import('./index');
    await expect(Store.saveGroupDeltas(YEAR, [{ id: 'gone', add: ['1'] }])).rejects.toMatchObject({
      code: 'conflict',
    });
    expect(bridge.disk.has(path('gone'))).toBe(false);
  });
});

describe('Store.upsertGroups (Groepen importeren, decision 225)', () => {
  it('refuses a group a colleague changed after the preview, writes the others', async () => {
    const bridge = fakeBridge({ [path('a')]: group('a', ['1']), [path('b')]: group('b', ['2']) });
    const { Store } = await import('./index');
    bridge.disk.set(path('b'), group('b', ['2', '9'], 2));
    const failed = await Store.upsertGroups(
      [group('a', ['3']), group('b', ['4']), { ...group('c', ['5']), _meta: undefined }],
      YEAR,
    );
    expect(failed.map((f) => f.group.id)).toEqual(['b']);
    expect(failed[0]?.error).toMatchObject({ code: 'conflict' });
    expect(bridge.disk.get(path('a'))?.student_ids).toEqual(['3']);
    expect(bridge.disk.get(path('b'))?.student_ids).toEqual(['2', '9']);
    expect(bridge.disk.get(path('c'))?.student_ids).toEqual(['5']);
  });
});
