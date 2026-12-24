// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 44 review m1: a save whose read fails reports "onleesbaar" as before the compat layer
// went, whatever the backend's code (a tampered file too), with the hash only for corrupt JSON.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { backendError } from '../bridge/errors';
import { loadVersioned, queuedPathCount, serialize, update } from './io';
import { saveFilterState, saveLastSession } from './users';

afterEach(() => {
  vi.unstubAllGlobals();
});

function bridgeReading(error: ReturnType<typeof backendError>) {
  const bridge = {
    readJsonVersioned: vi.fn(async () => {
      throw error;
    }),
    writeJson: vi.fn(async () => 'h'),
  };
  vi.stubGlobal('window', { maatwerk: bridge });
  return bridge;
}

describe('store reads before a save', () => {
  it('a tampered file: a plain Dutch error without a code or path; nothing is written', async () => {
    const bridge = bridgeReading(
      backendError('tampered', 'file does not open', { path: 'groups/a.json' }),
    );
    const e = await update('groups/a.json', (x) => x).catch((e: unknown) => e);
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toMatch(/^Dit bestand is gewijzigd buiten Maatwerk/);
    expect((e as Error).message).not.toMatch(/groups|does not open/);
    expect((e as { code?: unknown }).code).toBeUndefined();
    expect((e as { unreadableHash?: unknown }).unreadableHash).toBeNull();
    expect(bridge.writeJson).not.toHaveBeenCalled();
  });

  it('corrupt JSON: the hash of the unreadable bytes for a confirmed overwrite (4a m4)', async () => {
    bridgeReading(backendError('corrupt_json', 'bad json', { found: 'f00d' }));
    await expect(loadVersioned('rtti.json')).rejects.toMatchObject({
      message: 'Het bestand is onleesbaar.',
      unreadableHash: 'f00d',
    });
  });
});

describe('serialised work per path', () => {
  it('a settled queue is forgotten, also after a failure (review 1.0 n33)', async () => {
    const order: string[] = [];
    const first = serialize('a.json', async () => {
      await new Promise((r) => setTimeout(r, 5));
      order.push('first');
    });
    const second = serialize('a.json', async () => {
      order.push('second');
      throw new Error('x');
    });
    await first;
    await expect(second).rejects.toThrow('x');
    expect(order).toEqual(['first', 'second']);
    await new Promise((r) => setTimeout(r, 0));
    expect(queuedPathCount()).toBe(0);
  });

  it('a login and a filter change at once both reach the session file (review 1.0 n34)', async () => {
    let file: Record<string, unknown> = {};
    vi.stubGlobal('window', {
      maatwerk: {
        readLocalSession: vi.fn(async () => {
          await new Promise((r) => setTimeout(r, 5));
          return structuredClone(file);
        }),
        writeLocalSession: vi.fn(async (data: Record<string, unknown>) => {
          file = structuredClone(data);
        }),
      },
    });
    await Promise.all([
      saveLastSession('nat', 'jan'),
      saveFilterState('jan', {
        schoolsoorten: new Set(['havo']),
        jaarlagen: [],
        vakken: [],
        eigenOnly: true,
        lijsten: { schoolsoort: 'Vwo+Gymnasium', vak: '', eigen: false },
        tabs: { toetsen: { soorten: ['po'] } },
      }),
    ]);
    expect(file).toMatchObject({
      lastSubject: 'nat',
      lastUserId: 'jan',
      filtersByUser: {
        jan: {
          schoolsoorten: ['havo'],
          eigenOnly: true,
          lijsten: { schoolsoort: 'Vwo+Gymnasium', vak: '', eigen: false },
          tabs: { toetsen: { soorten: ['po'] } },
        },
      },
    });
  });
});
