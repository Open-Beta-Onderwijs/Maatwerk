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

  it('an image is used only when the text names its whole stem (review 1.0 n54)', async () => {
    const { ai, applier, applied } = setup();
    applied.pending = ['images/grafiek-1.png', 'images/grafiek-10.png'];
    await applier.saveWithImages('#image("images/grafiek-10.png")', async () => 'hash');
    expect(ai.commitImages).toHaveBeenCalledWith('claude', ['images/grafiek-10.png']);
    expect(applied.pending).toEqual(['images/grafiek-1.png']);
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
    // Only the images: the history keeps "applied" (review 40 n1).
    expect(ai.undoImages).toHaveBeenCalledWith('claude', ['images/ai-grafiek.png'], true);
    expect(applied.images).toEqual([]);
    expect(applied.pending).toEqual(['images/ai-grafiek.png', 'images/ai-ongebruikt.png']);
  });

  it("stores every provider's pending images the text names, and rolls both back (review 40 m9)", async () => {
    const { ai, applier, applied } = setup();
    const gemini = { ...applied, images: [] as string[], pending: ['images/ai-kaart.png'] };
    (applier as unknown as { applied: Map<string, unknown> }).applied.set('gemini', gemini);
    const text = '#image("images/ai-grafiek.png") #image("images/ai-kaart.png")';
    expect(await applier.saveWithImages(text, async () => 'hash')).toBe('hash');
    expect(ai.commitImages).toHaveBeenCalledWith('claude', ['images/ai-grafiek.png']);
    expect(ai.commitImages).toHaveBeenCalledWith('gemini', ['images/ai-kaart.png']);
    expect(gemini.images).toEqual(['images/ai-kaart.png']);
    expect(gemini.pending).toEqual([]);

    // A refused save takes both providers' images out again.
    gemini.images = [];
    gemini.pending = ['images/ai-kaart.png'];
    applied.images = [];
    applied.pending = ['images/ai-grafiek.png'];
    ai.undoImages.mockClear();
    const refused = Object.assign(new Error('conflict'), { code: 'conflict' });
    await expect(
      applier.saveWithImages(text, async () => {
        throw refused;
      }),
    ).rejects.toBe(refused);
    expect(ai.undoImages).toHaveBeenCalledWith('claude', ['images/ai-grafiek.png'], true);
    expect(ai.undoImages).toHaveBeenCalledWith('gemini', ['images/ai-kaart.png'], true);
    expect(gemini.pending).toEqual(['images/ai-kaart.png']);
  });
});

describe('Applier.apply', () => {
  it('a refused second file rolls the first back: never half applied (review 1.0 m55)', async () => {
    const base: Record<string, string> = { 'opdracht.typ': 'a\n', 'main.typ': 'b\n' };
    const buffers: Record<string, string> = { ...base };
    const ai = {
      apply: vi.fn(async () => ({
        files: {
          'opdracht.typ': { text: 'A\n', applied: [1], conflicts: [] },
          'main.typ': { text: 'B\n', applied: [2], conflicts: [] },
        },
        images: [],
      })),
      undoImages: vi.fn(async () => {}),
    };
    const host = {
      buffers: () => ({ ...buffers }),
      // The teacher typed in main.typ while opdracht.typ was being changed.
      applyText: vi.fn(async (file: string, text: string, expected?: string) => {
        if (file === 'main.typ') return false;
        if (expected !== undefined && buffers[file] !== expected) return false;
        buffers[file] = text;
        return true;
      }),
      save: vi.fn(async () => true),
    };
    const hooks = { markApplied: vi.fn(), changed: vi.fn() };
    const applier = new Applier(ai as never, host as never, hooks as never);
    await applier.apply('claude', { 'opdracht.typ': [1], 'main.typ': [2] }, []);
    expect(buffers).toEqual(base);
    expect(applier.cardState.get('claude')).toEqual({
      kind: 'error',
      message: 'Je typte tijdens het toepassen. Probeer het nog een keer.',
    });
    expect(ai.undoImages).toHaveBeenCalledWith('claude', []);
  });
});
