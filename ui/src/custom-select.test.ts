// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomSelect } from './custom-select';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function make(onChange?: (v: string) => void) {
  const host = document.createElement('div');
  document.body.append(host);
  const sel = new CustomSelect(host, { placeholder: '— kies —', onChange });
  sel.setOptions([
    { value: 'a', label: 'Alfa' },
    { value: 'b', label: 'Bravo' },
  ]);
  const trigger = host.querySelector<HTMLButtonElement>('.csel-trigger')!;
  return { host, sel, trigger };
}

describe('CustomSelect', () => {
  it('takes the first option when the value is not among them, and picks by click', () => {
    const onChange = vi.fn();
    const { host, sel, trigger } = make(onChange);
    expect(sel.getValue()).toBe('a');
    trigger.click();
    expect(host.classList.contains('csel--open')).toBe(true);
    host.querySelector<HTMLElement>('[data-value="b"]')!.click();
    expect(sel.getValue()).toBe('b');
    expect(onChange).toHaveBeenCalledWith('b');
    expect(host.classList.contains('csel--open')).toBe(false);
    expect(trigger.textContent).toContain('Bravo');
  });

  it('closes on an outside click and on Escape, which it marks handled', () => {
    const { host, trigger } = make();
    trigger.click();
    document.body.click();
    expect(host.classList.contains('csel--open')).toBe(false);
    trigger.click();
    const esc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    document.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    expect(host.classList.contains('csel--open')).toBe(false);
  });

  it('listens on the document only while open (step 44: no listeners left behind)', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const { trigger } = make();
    expect(add).not.toHaveBeenCalled();
    trigger.click();
    expect(add.mock.calls.map((c) => c[0])).toEqual(['click', 'keydown']);
    trigger.click();
    expect(remove.mock.calls.map((c) => c[0])).toEqual(['click', 'keydown']);
    // A closed select leaves Escape to the dialog.
    const esc = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    document.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(false);
  });

  it('is found by its host until destroyed', () => {
    const { host, sel } = make();
    expect(CustomSelect.of(host)).toBe(sel);
    sel.destroy();
    expect(CustomSelect.of(host)).toBeUndefined();
    expect(host.classList.contains('csel')).toBe(false);
    expect(host.childElementCount).toBe(0);
  });

  it('a disabled select does not open', () => {
    const { host, sel, trigger } = make();
    sel.setDisabled(true);
    trigger.click();
    expect(host.classList.contains('csel--open')).toBe(false);
  });
});
