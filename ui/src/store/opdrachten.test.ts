// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 44: a delete of an opdracht the core refuses (an edit lock, read-only, a gast) throws
// before the folder or the cache change, as for groups and exams (review 41 M3). Before, the
// refusal was ignored: the folder went and the list showed the opdracht as deleted.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { backendError } from '../bridge/errors';

const OPDRACHT = { id: 'o1', naam: 'Krachten', _meta: { rev: 1 } };

function fakeBridge(deleteRefusal: string | null) {
  return {
    readOpdrachten: vi.fn(async () => [OPDRACHT]),
    deleteFile: vi.fn(async () => {
      if (deleteRefusal !== null) throw backendError('edit_locked', deleteRefusal);
    }),
    deleteOpdrachtFolder: vi.fn(async () => {}),
  };
}

// The first import transforms the Store's whole module graph: on a cold cache in a full run that
// took over the 5 s test timeout (step 44 baseline). Later imports after resetModules are fast.
beforeAll(async () => {
  await import('./index');
}, 30_000);

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Store.deleteOpdracht', () => {
  it('throws on a refused delete and leaves the folder and the list alone', async () => {
    const bridge = fakeBridge('Bewerkt door een collega');
    vi.stubGlobal('window', { maatwerk: bridge });
    const { Store } = await import('./index');
    await Store.getOpdrachten();
    await expect(Store.deleteOpdracht('o1')).rejects.toMatchObject({ code: 'save_failed' });
    expect(bridge.deleteOpdrachtFolder).not.toHaveBeenCalled();
    expect(Store.getOpdrachtenSync().map((o) => o.id)).toEqual(['o1']);
  });

  it('deletes the file, then the folder, and reloads the list', async () => {
    const bridge = fakeBridge(null);
    vi.stubGlobal('window', { maatwerk: bridge });
    const { Store } = await import('./index');
    await Store.getOpdrachten();
    bridge.readOpdrachten.mockResolvedValueOnce([]);
    await Store.deleteOpdracht('o1');
    expect(bridge.deleteFile).toHaveBeenCalledWith('opdrachten/o1/opdracht.json');
    expect(bridge.deleteOpdrachtFolder).toHaveBeenCalledWith('o1');
    expect(Store.getOpdrachtenSync()).toEqual([]);
  });
});

// Review 1.0 m10 (09 m6): a new opdracht's record claims the id before its folder is made; a
// folder that fails removes the record again, so no orphan folder or record stays.
describe('Store.createOpdracht', () => {
  function createBridge(folderFails: boolean, recordFails = false) {
    const calls: string[] = [];
    const bridge = {
      readOpdrachten: vi.fn(async () => []),
      readJsonVersioned: vi.fn(async () => ({ data: null, hash: null })),
      writeJson: vi.fn(async (rel: string) => {
        calls.push(`write ${rel}`);
        if (recordFails) throw backendError('read_only', 'alleen lezen');
        return 'h1';
      }),
      createOpdrachtFolder: vi.fn(async (id: string) => {
        calls.push(`folder ${id}`);
        if (folderFails) throw new Error('disk full');
      }),
      deleteFile: vi.fn(async (rel: string) => void calls.push(`delete ${rel}`)),
      deleteOpdrachtFolder: vi.fn(async (id: string) => void calls.push(`rmdir ${id}`)),
    };
    vi.stubGlobal('window', { maatwerk: bridge });
    return { bridge, calls };
  }
  const NEW = { id: 'opdracht_1', naam: 'Nieuw' };

  it('writes the record first, then the folder', async () => {
    const { calls } = createBridge(false);
    const { Store } = await import('./index');
    await Store.createOpdracht(NEW);
    expect(calls).toEqual(['write opdrachten/opdracht_1/opdracht.json', 'folder opdracht_1']);
  });

  it('a failed folder removes the record again and throws', async () => {
    const { calls } = createBridge(true);
    const { Store } = await import('./index');
    await expect(Store.createOpdracht(NEW)).rejects.toThrow('disk full');
    expect(calls).toEqual([
      'write opdrachten/opdracht_1/opdracht.json',
      'folder opdracht_1',
      'delete opdrachten/opdracht_1/opdracht.json',
      'rmdir opdracht_1',
    ]);
  });

  it('a refused record makes no folder', async () => {
    const { bridge } = createBridge(false, true);
    const { Store } = await import('./index');
    await expect(Store.createOpdracht(NEW)).rejects.toBeTruthy();
    expect(bridge.createOpdrachtFolder).not.toHaveBeenCalled();
  });
});
