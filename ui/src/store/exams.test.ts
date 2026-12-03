// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 46 (F-36, review 46 m5): the additive exam field `opdrachtenFilter` is saved by
// setExamOpdrachten into the latest version on disk, which keeps every other field (also ones
// this app does not know), and both switches off removes only that key.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const ON_DISK = {
  id: 'e1',
  title: 'H3',
  subject: 'nat',
  n_term: 1.2,
  questions: [],
  opdrachten: { o1: ['op1'] },
  opdrachtenVraag: [{ id: 'v1', vraag: 'q1', onder: 2, opdrachten: ['op2'] }],
  // A field of a later app: must survive.
  toekomstigVeld: { x: 1 },
  _meta: { rev: 3 },
};

function fakeBridge(onDisk: Record<string, unknown>) {
  const writes: unknown[] = [];
  return {
    writes,
    bridge: {
      readJsonVersioned: vi.fn(async () => ({ data: structuredClone(onDisk), hash: 'h1' })),
      writeJson: vi.fn(async (_path: string, data: unknown) => {
        writes.push(data);
      }),
    },
  };
}

// The first import transforms the Store's module graph (slow on a cold cache, as in
// opdrachten.test.ts).
beforeAll(async () => {
  await import('./index');
}, 30_000);

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function save(onDisk: Record<string, unknown>, filter: Record<string, boolean>) {
  const { bridge, writes } = fakeBridge(onDisk);
  vi.stubGlobal('window', { maatwerk: bridge });
  const { Store } = await import('./index');
  await Store.setExamOpdrachten(
    'e1',
    { o1: ['op1', 'op3'] },
    '2025-2026',
    'nat',
    [],
    [{ id: 'v1', vraag: 'q1', onder: 2, opdrachten: ['op2'] }],
    filter,
  );
  expect(writes).toHaveLength(1);
  return writes[0] as Record<string, unknown>;
}

describe('Store.setExamOpdrachten and opdrachtenFilter', () => {
  it('writes the switches that are on and keeps every other field', async () => {
    const written = await save(ON_DISK, { negeerJaarlaag: false, negeerObservatie: true });
    expect(written.opdrachtenFilter).toEqual({ negeerObservatie: true });
    expect(written.opdrachten).toEqual({ o1: ['op1', 'op3'] });
    expect(written.toekomstigVeld).toEqual({ x: 1 });
    expect(written.n_term).toBe(1.2);
    expect(written.opdrachtenVraag).toEqual(ON_DISK.opdrachtenVraag);
  });

  it('both off removes the key, and nothing else', async () => {
    const written = await save(
      { ...ON_DISK, opdrachtenFilter: { negeerJaarlaag: true } },
      { negeerJaarlaag: false, negeerObservatie: false },
    );
    expect('opdrachtenFilter' in written).toBe(false);
    expect(written.toekomstigVeld).toEqual({ x: 1 });
  });
});
