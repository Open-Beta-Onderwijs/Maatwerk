// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest';
import { openDialog } from '../components/dialog';
import {
  askBeforeLeaving,
  beforeQuit,
  confirmUnsavedWork,
  installQuitGuard,
  runBeforeQuit,
} from './quit-guard';

/** Installs the guard with a fixed answer; returns the close handler and the asked count. */
function install(answer: boolean, waitMs = 1000) {
  let close: (() => Promise<boolean>) | null = null;
  const asked = { n: 0 };
  installQuitGuard(
    {
      onCloseRequested: (cb) => {
        close = cb;
        return () => {};
      },
    },
    async () => {
      asked.n++;
      return answer;
    },
    waitMs,
  );
  return { close: () => close!(), asked };
}

describe('quit guard (step 37, review 23 m4)', () => {
  it('runs every registered task before the window closes, a failing one included', async () => {
    const ran: string[] = [];
    const offA = beforeQuit(async () => void ran.push('a'));
    const offB = beforeQuit(async () => {
      ran.push('b');
      throw new Error('disk full');
    });
    const { close } = install(true);
    expect(await close()).toBe(true);
    expect(ran.sort()).toEqual(['a', 'b']);
    offA();
    offB();
  });

  it('closes without asking when every task succeeds', async () => {
    const off = beforeQuit(async () => true);
    const { close, asked } = install(false);
    expect(await close()).toBe(true);
    expect(asked.n).toBe(0);
    off();
  });

  it('a task that resolves false asks; "Terug" keeps the window open (review 37 M1)', async () => {
    const off = beforeQuit(async () => false);
    const { close, asked } = install(false);
    expect(await close()).toBe(false);
    expect(asked.n).toBe(1);
    off();
  });

  it('a task that throws asks too; "Toch afsluiten" closes', async () => {
    const off = beforeQuit(async () => {
      throw new Error('conflict');
    });
    const { close, asked } = install(true);
    expect(await close()).toBe(true);
    expect(asked.n).toBe(1);
    off();
  });

  it('never keeps the window open longer than the wait; a late task counts as failed', async () => {
    vi.useFakeTimers();
    const off = beforeQuit(() => new Promise(() => {}));
    try {
      let result: boolean | undefined;
      void runBeforeQuit(30).then((ok) => (result = ok));
      await vi.advanceTimersByTimeAsync(29);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(result).toBe(false);
    } finally {
      off();
      vi.useRealTimers();
    }
  });

  it('a removed task does not run', async () => {
    let ran = false;
    beforeQuit(async () => {
      ran = true;
    })();
    expect(await runBeforeQuit(30)).toBe(true);
    expect(ran).toBe(false);
  });
});

describe('unsaved-work registry (review 1.0 M8)', () => {
  /** The single question at the end, counted; answers `answer`. */
  const counting = (answer: boolean) => {
    const asked = { n: 0 };
    const ask = async () => {
      asked.n++;
      return answer;
    };
    return { ask, asked };
  };

  it('the asks run first; one that says stay stops before any save', async () => {
    const order: string[] = [];
    const offAsk = askBeforeLeaving(async () => {
      order.push('ask');
      return false;
    });
    const offTask = beforeQuit(async () => void order.push('flush'));
    const { ask, asked } = counting(true);
    expect(await confirmUnsavedWork({ ask })).toBe(false);
    expect(order).toEqual(['ask']);
    expect(asked.n).toBe(0);
    offAsk();
    offTask();
  });

  it('an ask that lets go is followed by the flushes; all saved closes without a question', async () => {
    const order: string[] = [];
    const offAsk = askBeforeLeaving(async () => {
      order.push('ask');
      return true;
    });
    const offTask = beforeQuit(async () => void order.push('flush'));
    const { ask, asked } = counting(false);
    expect(await confirmUnsavedWork({ ask })).toBe(true);
    expect(order).toEqual(['ask', 'flush']);
    expect(asked.n).toBe(0);
    offAsk();
    offTask();
  });

  it('a dialog with unsaved input asks once, also one opened with openDialog', async () => {
    let dirty = true;
    const d = openDialog({ title: 'AI-instellingen', body: '<p>x</p>' });
    d.setGuard(() => dirty);
    const { ask, asked } = counting(false);
    expect(await confirmUnsavedWork({ ask })).toBe(false);
    expect(asked.n).toBe(1);
    dirty = false;
    expect(await confirmUnsavedWork({ ask })).toBe(true);
    expect(asked.n).toBe(1);
    d.close();
  });

  it('a failed flush and a dirty dialog together ask one question', async () => {
    const off = beforeQuit(async () => false);
    const d = openDialog({ title: 'Leerling', body: '<p>x</p>' });
    d.setGuard(() => true);
    const { ask, asked } = counting(true);
    expect(await confirmUnsavedWork({ ask })).toBe(true);
    expect(asked.n).toBe(1);
    d.close();
    off();
  });

  it('the window close goes through the registry', async () => {
    const off = askBeforeLeaving(async () => false);
    const { close, asked } = install(true);
    expect(await close()).toBe(false);
    expect(asked.n).toBe(0);
    off();
  });
});
