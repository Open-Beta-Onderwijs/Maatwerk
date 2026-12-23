// SPDX-License-Identifier: AGPL-3.0-or-later

// The preview panel's rendered pages, per item until it changes (its `_meta.rev`, or `forget`):
// blob URLs of the SVG pages, the least recently shown dropped first.

import { userMessage } from '../../bridge/errors';

export interface Rendered {
  rev: unknown;
  urls?: string[];
  error?: string;
}

interface Item {
  id: string;
  _meta?: unknown;
}

/** Rendered items kept (their pages as blob URLs). */
const CACHE_MAX = 8;

function revOf(o: Item | undefined): unknown {
  return (o?._meta as { rev?: unknown } | undefined)?.rev ?? null;
}

export class RenderCache<T extends Item> {
  private readonly cache = new Map<string, Rendered>();
  private readonly pending = new Map<string, Promise<Rendered>>();
  /** Bumped when an item's pages are forgotten: a render started before must not be cached. */
  private readonly generation = new Map<string, number>();

  constructor(private readonly renderPages: (item: T) => Promise<string[]>) {}

  /** The item's pages are cached for its current revision. */
  current(o: T): boolean {
    return this.cache.get(o.id)?.rev === revOf(o);
  }

  private drop(id: string): void {
    this.cache.get(id)?.urls?.forEach((u) => URL.revokeObjectURL(u));
    this.cache.delete(id);
  }

  private forgetOne(id: string): void {
    this.drop(id);
    this.pending.delete(id);
    this.generation.set(id, (this.generation.get(id) ?? 0) + 1);
  }

  /** Forgets rendered pages: one item, or all. */
  forget(id?: string): void {
    if (id) this.forgetOne(id);
    else new Set([...this.cache.keys(), ...this.pending.keys()]).forEach((x) => this.forgetOne(x));
  }

  /** The item's pages: cached, the render already running, or a new render. */
  async get(o: T): Promise<Rendered> {
    const rev = revOf(o);
    const hit = this.cache.get(o.id);
    if (hit && hit.rev === rev) {
      this.cache.delete(o.id); // most recently shown last
      this.cache.set(o.id, hit);
      return hit;
    }
    const running = this.pending.get(o.id);
    if (running) return running;
    const gen = this.generation.get(o.id) ?? 0;
    const job = (async (): Promise<Rendered> => {
      let out: Rendered;
      try {
        const pages = await this.renderPages(o);
        out = {
          rev,
          urls: pages.map((svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))),
        };
      } catch (e) {
        out = { rev, error: userMessage(e) };
      }
      // Forgotten while rendering (the editor saved): show it this once, keep nothing.
      if ((this.generation.get(o.id) ?? 0) !== gen) return out;
      this.drop(o.id);
      this.cache.set(o.id, out);
      while (this.cache.size > CACHE_MAX) this.drop(this.cache.keys().next().value!);
      return out;
    })();
    this.pending.set(o.id, job);
    try {
      return await job;
    } finally {
      if (this.pending.get(o.id) === job) this.pending.delete(o.id);
    }
  }
}
