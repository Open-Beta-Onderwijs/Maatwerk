// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A tiny in-memory Sync: emit() plays a colleague's change.
const listeners = new Map<string, Set<(ev: unknown) => void>>();
vi.mock('../sync.js', () => ({
  on: (type: string, fn: (ev: unknown) => void) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type)!.add(fn);
    return () => listeners.get(type)!.delete(fn);
  },
}));
const emit = (type: string, ev: unknown = {}) => listeners.get(type)?.forEach((fn) => fn(ev));

import type { Dialog } from '../components/dialog';
import {
  closeModal,
  modalOpen,
  modalRefresher,
  onModalSync,
  openModal,
  setAfterLastModal,
} from './modals';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  while (modalOpen()) closeModal();
  document.body.replaceChildren();
  listeners.clear();
  setAfterLastModal(() => {});
  vi.useRealTimers();
});

/** A deferred: the "data load" of a refresh, resolved by the test. */
function gate() {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('openModal', () => {
  it('replaces a modal with the same key, which closes properly (U15)', () => {
    const onClose = vi.fn();
    const cleanup = vi.fn();
    const first = openModal({
      key: 'k',
      body: '',
      onClose,
      onShow: (_el, d) => d.onCleanup(cleanup),
    });
    const second = openModal({ key: 'k', body: '' });
    expect(first.isOpen).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(first.replacedBy).toBe(second);
    expect(second.isTop).toBe(true);
  });

  it('stacks a modal with another key and tells when the last one closed', () => {
    const afterLast = vi.fn();
    setAfterLastModal(afterLast);
    const a = openModal({ key: 'a', body: '' });
    const b = openModal({ key: 'b', body: '' });
    expect(a.isOpen && b.isOpen).toBe(true);
    b.close();
    expect(afterLast).not.toHaveBeenCalled();
    a.close();
    expect(afterLast).toHaveBeenCalledTimes(1);
  });
});

describe('onModalSync', () => {
  it('holds changes while a modal is covered and delivers them once it is on top', async () => {
    const seen: unknown[] = [];
    const lower = openModal({
      body: '',
      onShow: () => onModalSync('scores', (ev) => seen.push(ev)),
    });
    const upper = openModal({ body: '' });
    emit('scores', 1);
    expect(seen).toEqual([]);
    upper.close();
    await flush();
    expect(seen).toEqual([1]);
    lower.close();
    emit('scores', 2);
    expect(seen).toEqual([1]);
  });

  it('subscribes the dialog it is given, not the one on top (review 14 m2)', () => {
    const seen: unknown[] = [];
    const lower = openModal({ body: '' });
    openModal({ body: '' });
    onModalSync('exam', (ev) => seen.push(ev), lower);
    closeModal();
    emit('exam', 'x');
    expect(seen).toEqual(['x']);
    lower.close();
    emit('exam', 'y');
    expect(seen).toEqual(['x']);
  });
});

describe('modalRefresher (review 14 m2, review 43 M1)', () => {
  /** A refreshable modal: the refresh waits for `load`, then opens a fresh copy. */
  function refreshable(load: { p: Promise<void> }) {
    const shown: Dialog[] = [];
    const open = (body = '<div></div>') =>
      openModal({ key: 'ov', body, onShow: (_e, d) => shown.push(d) });
    const first = open();
    const refresh = modalRefresher(async () => {
      await load.p;
      return () => open('fresh');
    }, 100);
    return { first, refresh, shown, open };
  }

  it('replaces the modal and keeps its scroll position', async () => {
    const load = gate();
    const { first, refresh, shown } = refreshable(load);
    first.body.scrollTop = 40;
    refresh();
    vi.advanceTimersByTime(100);
    load.open();
    await flush();
    expect(shown).toHaveLength(2);
    expect(first.replacedBy).toBe(shown[1]);
    expect(shown[1]!.isTop).toBe(true);
    expect(shown[1]!.body.scrollTop).toBe(40);
  });

  it('does not reopen a modal that was closed during the load', async () => {
    const load = gate();
    const { first, refresh, shown } = refreshable(load);
    refresh();
    vi.advanceTimersByTime(100);
    first.close();
    load.open();
    await flush();
    expect(shown).toHaveLength(1);
    expect(modalOpen()).toBe(false);
  });

  it('does not stack a copy over a modal opened during the load; refreshes once on top', async () => {
    const load = gate();
    const { first, refresh, shown } = refreshable(load);
    refresh();
    vi.advanceTimersByTime(100);
    const profile = openModal({ key: 'profile', body: '' });
    load.open();
    await flush();
    expect(shown).toHaveLength(1);
    expect(profile.isTop).toBe(true);
    expect(first.isOpen).toBe(true);

    // Still covered: the refresher waits.
    vi.advanceTimersByTime(100);
    await flush();
    expect(shown).toHaveLength(1);

    profile.close();
    vi.advanceTimersByTime(100);
    await flush();
    expect(shown).toHaveLength(2);
    expect(first.replacedBy).toBe(shown[1]);
    expect(shown[1]!.isTop).toBe(true);
  });

  it('the teacher replacing the modal during the load (Volgende) keeps theirs (review 43 M1)', async () => {
    const load = gate();
    const { refresh, shown, open } = refreshable(load);
    refresh();
    vi.advanceTimersByTime(100);
    const mine = open('B');
    load.open();
    await flush();
    expect(mine.isTop).toBe(true);
    expect(shown).toHaveLength(2); // the first and the teacher's, no stale refresh
  });

  it('closing and opening the same modal again during the load shows the new one (review 43 M1)', async () => {
    const load = gate();
    const { first, refresh, shown, open } = refreshable(load);
    refresh();
    vi.advanceTimersByTime(100);
    first.close();
    const mine = open('C');
    load.open();
    await flush();
    expect(mine.isOpen && mine.isTop).toBe(true);
    expect(shown).toHaveLength(2);
  });

  it('a load that fails or finds nothing leaves the modal and does not retry', async () => {
    const d = openModal({ key: 'ov', body: '' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const failing = vi.fn(async (): Promise<null> => {
      throw new Error('kapot');
    });
    const empty = vi.fn(async () => null);
    modalRefresher(failing, 100)();
    modalRefresher(empty, 100)();
    vi.advanceTimersByTime(100);
    await flush();
    vi.advanceTimersByTime(1000);
    await flush();
    expect(failing).toHaveBeenCalledTimes(1);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(d.isOpen && d.isTop).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
