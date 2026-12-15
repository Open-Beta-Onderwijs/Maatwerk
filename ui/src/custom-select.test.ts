// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomSelect } from './custom-select';

// jsdom has no layout: scrolling an option into view is a no-op here.
Element.prototype.scrollIntoView ??= () => {};

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

function key(target: Element, k: string): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { key: k, cancelable: true, bubbles: true });
  target.dispatchEvent(e);
  return e;
}

function makeMany(onChange?: (v: string) => void) {
  const host = document.createElement('div');
  const after = document.createElement('button');
  document.body.append(host, after);
  const sel = new CustomSelect(host, { onChange });
  sel.setOptions(
    ['Alfa', 'Bravo', 'Beta', 'Charlie', 'Delta'].map((l) => ({
      value: l.toLowerCase(),
      label: l,
    })),
  );
  sel.setValue('bravo');
  const trigger = host.querySelector<HTMLButtonElement>('.csel-trigger')!;
  const focused = () => (document.activeElement as HTMLElement | null)?.dataset.value ?? null;
  return { host, sel, trigger, after, focused };
}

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

  it('opening a second select closes the first (review 1.0 n56)', () => {
    const first = make();
    const second = make();
    first.trigger.click();
    // Focus left the list without a target (the focusout rule does not close it then).
    (document.activeElement as HTMLElement).blur();
    second.trigger.click();
    expect(first.host.classList.contains('csel--open')).toBe(false);
    expect(second.host.classList.contains('csel--open')).toBe(true);
    second.sel.destroy();
    first.sel.destroy();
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

  describe('keyboard (step 44b)', () => {
    it('ArrowDown on the trigger opens on the chosen option; arrows, Home and End move', () => {
      const { host, trigger, focused } = makeMany();
      trigger.focus();
      expect(key(trigger, 'ArrowDown').defaultPrevented).toBe(true);
      expect(host.classList.contains('csel--open')).toBe(true);
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      expect(focused()).toBe('bravo');
      key(document.activeElement!, 'ArrowDown');
      expect(focused()).toBe('beta');
      key(document.activeElement!, 'ArrowUp');
      key(document.activeElement!, 'ArrowUp');
      key(document.activeElement!, 'ArrowUp');
      expect(focused()).toBe('alfa');
      key(document.activeElement!, 'End');
      expect(focused()).toBe('delta');
      key(document.activeElement!, 'ArrowDown');
      expect(focused()).toBe('delta');
      key(document.activeElement!, 'Home');
      expect(focused()).toBe('alfa');
    });

    it('Enter and Space choose, close and give focus back to the trigger', () => {
      const onChange = vi.fn();
      const { host, sel, trigger, focused } = makeMany(onChange);
      trigger.click();
      expect(focused()).toBe('bravo');
      key(document.activeElement!, 'ArrowDown');
      key(document.activeElement!, 'Enter');
      expect(sel.getValue()).toBe('beta');
      expect(onChange).toHaveBeenCalledWith('beta');
      expect(host.classList.contains('csel--open')).toBe(false);
      expect(document.activeElement).toBe(trigger);
      trigger.click();
      key(document.activeElement!, 'ArrowDown');
      key(document.activeElement!, ' ');
      expect(sel.getValue()).toBe('charlie');
      // The chosen option again: closes, no change.
      trigger.click();
      key(document.activeElement!, 'Enter');
      expect(onChange).toHaveBeenCalledTimes(2);
    });

    it('Escape closes with focus back on the trigger, the value unchanged', () => {
      const { host, sel, trigger } = makeMany();
      trigger.click();
      key(document.activeElement!, 'ArrowDown');
      const e = key(document.activeElement!, 'Escape');
      expect(e.defaultPrevented).toBe(true);
      expect(host.classList.contains('csel--open')).toBe(false);
      expect(document.activeElement).toBe(trigger);
      expect(sel.getValue()).toBe('bravo');
    });

    it('typing jumps to the next option with those letters; one letter again cycles', () => {
      let now = 1_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => now);
      const { trigger, focused } = makeMany();
      trigger.click();
      key(document.activeElement!, 'd');
      expect(focused()).toBe('delta');
      now += 1000; // a new search
      key(document.activeElement!, 'b');
      expect(focused()).toBe('bravo');
      now += 100;
      key(document.activeElement!, 'b');
      expect(focused()).toBe('beta');
      now += 100;
      key(document.activeElement!, 'b');
      expect(focused()).toBe('bravo');
      now += 1000;
      key(document.activeElement!, 'c');
      expect(focused()).toBe('charlie');
    });

    it('typing several letters finds the option that starts with all of them', () => {
      const { trigger, focused } = makeMany();
      trigger.click();
      key(document.activeElement!, 'b');
      key(document.activeElement!, 'e');
      expect(focused()).toBe('beta');
    });

    it('Tab out of the list closes it', () => {
      const { host, trigger, after } = makeMany();
      trigger.click();
      const option = document.activeElement!;
      option.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: after }));
      expect(host.classList.contains('csel--open')).toBe(false);
    });

    it('Shift+Tab back onto the trigger closes it too (review 44 m2)', () => {
      const { host, trigger } = makeMany();
      trigger.click();
      const option = document.activeElement!;
      key(option, 'Tab');
      option.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: trigger }));
      expect(host.classList.contains('csel--open')).toBe(false);
      // Focus moving to the trigger without Tab (a click on it) leaves the toggle to the click.
      trigger.click();
      const again = document.activeElement!;
      again.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: trigger }));
      expect(host.classList.contains('csel--open')).toBe(true);
    });

    it('the options are focusable but not in the tab order; the trigger names the list', () => {
      const { host, trigger } = makeMany();
      const options = [...host.querySelectorAll('[role="option"]')];
      expect(options.every((o) => o.getAttribute('tabindex') === '-1')).toBe(true);
      const list = host.querySelector('[role="listbox"]')!;
      expect(trigger.getAttribute('aria-controls')).toBe(list.id);
    });
  });
});
