// SPDX-License-Identifier: AGPL-3.0-or-later

// A group of toggle chips as elements (the forms of Instellingen, step M3.3): several can be on.
// The HTML version for the item modals is modals/obs-opd-fields.ts `chipField`.

import { h } from '../utils/dom';

export interface Chip {
  value: string;
  label: string;
  /** Why it cannot be changed now: the chip is disabled with this tooltip. */
  blocked?: string | null;
}

export interface ChipGroup {
  element: HTMLElement;
  /** The values that are on, in the order of the chips. */
  read(): string[];
  /** Other chips (or other reasons); `on` replaces what is on. */
  set(chips: readonly Chip[], on?: readonly string[]): void;
}

export function chipGroup(o: {
  id: string;
  label: string;
  chips: readonly Chip[];
  on: readonly string[];
  square?: boolean;
  onChange?: () => void;
}): ChipGroup {
  const element = h('div', {
    id: o.id,
    class: 'chip-group btn-toggle-group',
    role: 'group',
    'aria-label': o.label,
  });
  let chips = o.chips;
  let on = new Set(o.on);
  const draw = () => {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.value;
    const had = element.contains(document.activeElement);
    element.replaceChildren(
      ...chips.map((c) => {
        const sel = on.has(c.value);
        return h(
          'button',
          {
            type: 'button',
            class: `tog-btn chip-btn${o.square ? ' chip-btn--square' : ''}${sel ? ' selected' : ''}${c.blocked ? ' tog-btn-disabled' : ''}`,
            'data-value': c.value,
            'aria-pressed': String(sel),
            disabled: !!c.blocked,
            title: c.blocked,
          },
          c.label,
        );
      }),
    );
    if (had && focused)
      [...element.querySelectorAll<HTMLElement>('button')]
        .find((b) => b.dataset.value === focused)
        ?.focus();
  };
  element.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    const value = b?.dataset.value;
    if (value === undefined || b!.disabled) return;
    if (on.has(value)) on.delete(value);
    else on.add(value);
    draw();
    o.onChange?.();
  });
  draw();
  return {
    element,
    read: () => chips.map((c) => c.value).filter((v) => on.has(v)),
    set(next, values) {
      chips = next;
      if (values) on = new Set(values);
      draw();
    },
  };
}
