// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 44 review m1: a save whose read fails reports "onleesbaar" as before the compat layer
// went, whatever the backend's code (a tampered file too), with the hash only for corrupt JSON.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { backendError } from '../bridge/errors';
import { loadVersioned, update } from './io';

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
  it('a tampered file: a plain "onleesbaar" error without a code; nothing is written', async () => {
    const bridge = bridgeReading(
      backendError('tampered', 'file does not open', { path: 'groups/a.json' }),
    );
    const e = await update('groups/a.json', (x) => x).catch((e: unknown) => e);
    expect(e).toBeInstanceOf(Error);
    expect((e as Error).message).toBe('Bestand groups/a.json is onleesbaar: file does not open');
    expect((e as { code?: unknown }).code).toBeUndefined();
    expect((e as { unreadableHash?: unknown }).unreadableHash).toBeNull();
    expect(bridge.writeJson).not.toHaveBeenCalled();
  });

  it('corrupt JSON: the hash of the unreadable bytes for a confirmed overwrite (4a m4)', async () => {
    bridgeReading(backendError('corrupt_json', 'bad json', { found: 'f00d' }));
    await expect(loadVersioned('rtti.json')).rejects.toMatchObject({
      message: 'Bestand rtti.json is onleesbaar: bad json',
      unreadableHash: 'f00d',
    });
  });
});
