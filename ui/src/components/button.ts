// SPDX-License-Identifier: AGPL-3.0-or-later

// Busy state of a .btn (design spec 3.1): spinner plus a label such as
// "Bezig…", disabled while busy, the original label back afterwards.

/** The button's own content while it is busy (icons included, review 13 n6). */
const idle = new WeakMap<HTMLButtonElement, Node[]>();

export function setBusy(btn: HTMLButtonElement, busy: boolean, label = 'Bezig…'): void {
  if (busy) {
    if (btn.getAttribute('aria-busy') === 'true') return;
    idle.set(btn, [...btn.childNodes]);
    btn.setAttribute('aria-busy', 'true');
    btn.disabled = true;
    btn.textContent = label;
  } else {
    if (btn.getAttribute('aria-busy') !== 'true') return;
    btn.removeAttribute('aria-busy');
    btn.disabled = false;
    const nodes = idle.get(btn);
    if (nodes) btn.replaceChildren(...nodes);
    idle.delete(btn);
  }
}
