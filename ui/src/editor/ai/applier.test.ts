// SPDX-License-Identifier: AGPL-3.0-or-later

// Applier.saveWithImages (review 32 m4, 40 M2): since step 44b a refused text save rejects
// (a conflict carries `code`), so the stored images are taken out again and stay pending
// (review 44 m3).

import { describe, expect, it, vi } from 'vitest';
import { Applier } from './applier';

function setup() {
  const ai = {
    commitImages: vi.fn(async (_p: string, images: string[]) =>
      images.map((path) => ({ path, new: true })),
    ),
    undoImages: vi.fn(async () => {}),
  };
  const host = { refreshPreview: vi.fn() };
  const applier = new Applier(ai as never, host as never, { changed: vi.fn() } as never);
  const applied = {
    before: {},
    after: {},
    images: [] as string[],
    pending: ['images/ai-grafiek.png', 'images/ai-ongebruikt.png'],
    hunks: 1,
    conflicts: 0,
  };
  (applier as unknown as { applied: Map<string, unknown> }).applied.set('claude', applied);
  return { ai, host, applier, applied };
}

describe('Applier.saveWithImages', () => {
  it('stores the images the text names, then the text; they leave pending', async () => {
    const { ai, host, applier, applied } = setup();
    const write = vi.fn(async () => 'hash');
    expect(await applier.saveWithImages('#image("images/ai-grafiek.png")', write)).toBe('hash');
    expect(ai.commitImages).toHaveBeenCalledWith('claude', ['images/ai-grafiek.png']);
    expect(applied.images).toEqual(['images/ai-grafiek.png']);
    expect(applied.pending).toEqual(['images/ai-ongebruikt.png']);
    expect(host.refreshPreview).toHaveBeenCalled();
  });

  it('a rejected text save takes the images out again; they stay pending', async () => {
    const { ai, applier, applied } = setup();
    const conflict = Object.assign(new Error('conflict'), { code: 'conflict' });
    const write = vi.fn(async () => {
      throw conflict;
    });
    await expect(applier.saveWithImages('#image("images/ai-grafiek.png")', write)).rejects.toBe(
      conflict,
    );
    expect(ai.undoImages).toHaveBeenCalledWith('claude', ['images/ai-grafiek.png']);
    expect(applied.images).toEqual([]);
    expect(applied.pending).toEqual(['images/ai-grafiek.png', 'images/ai-ongebruikt.png']);
  });
});
