// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { Dialog, openDialog } from './dialog';

afterEach(() => {
  document.body.replaceChildren();
});

describe('Dialog', () => {
  it('mounts, and close runs the cleanups and onClose once', () => {
    const onClose = vi.fn();
    const cleanup = vi.fn();
    const d = openDialog({ title: 'Toets', body: '<p>x</p>', onClose });
    d.onCleanup(cleanup);
    expect(document.body.contains(d.el)).toBe(true);
    expect(d.isOpen).toBe(true);
    expect(d.isTop).toBe(true);

    d.close();
    d.close();
    expect(d.isOpen).toBe(false);
    expect(document.body.contains(d.el)).toBe(false);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('runs a cleanup registered after the close at once', () => {
    const d = openDialog({ body: '' });
    d.close();
    const late = vi.fn();
    d.onCleanup(late);
    expect(late).toHaveBeenCalledTimes(1);
  });

  it('gives focus back to the dialog underneath', () => {
    const lower = openDialog({ title: 'Onder', body: '<input id="f">' });
    const input = lower.el.querySelector<HTMLInputElement>('#f')!;
    input.focus();
    const upper = openDialog({ title: 'Boven', body: '' });
    expect(lower.isTop).toBe(false);
    upper.close();
    expect(lower.isTop).toBe(true);
    expect(document.activeElement).toBe(input);
  });

  it('Escape closes only the top dialog', () => {
    const lower = openDialog({ body: '' });
    const upper = openDialog({ body: '' });
    upper.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(upper.isOpen).toBe(false);
    expect(lower.isOpen).toBe(true);
  });

  it('requestClose refuses a dialog that is not on top or not dismissible', async () => {
    const lower = openDialog({ body: '' });
    const upper = openDialog({ body: '', dismissible: false });
    expect(await lower.requestClose()).toBe(false);
    expect(await upper.requestClose()).toBe(false);
    expect(lower.isOpen && upper.isOpen).toBe(true);
    upper.close();
    expect(await lower.requestClose()).toBe(true);
  });

  it('a discarded dialog is never shown and never calls onClose (review 14 m2)', () => {
    const before = document.activeElement;
    const onClose = vi.fn();
    const d = Dialog.discarded({ title: 'Weg', body: '', onClose });
    expect(d.isOpen).toBe(false);
    expect(document.body.contains(d.el)).toBe(false);
    const cleanup = vi.fn();
    d.onCleanup(cleanup);
    expect(cleanup).toHaveBeenCalledTimes(1);
    d.close();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(before);
  });
});
