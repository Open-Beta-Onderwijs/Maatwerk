// SPDX-License-Identifier: AGPL-3.0-or-later

// Keyboard rules of a modal (design spec section 6): Tab and Shift+Tab stay inside, Escape
// closes, focus returns to where it was. The shared dialog (dialog.ts) uses `tabWithin`; the
// editor window's own dialogs (the diff and the AI review) use `trapModal` (review 1.0 m58).

/**
 * Moves focus to the next (Shift: previous) focusable element inside `container` for a Tab
 * `e`, wrapping around. The dialog moves focus itself instead of leaving it to the browser:
 * WebKit on macOS skips buttons on Tab (unless Full Keyboard Access is on), so the last button
 * is never focused and focus would leave the dialog from the last field (step 16a).
 */
export function tabWithin(container: HTMLElement, e: KeyboardEvent): void {
  const focusable = [
    ...container.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    ),
  ].filter(
    // tabIndex -1: inactive dialog tabs, the grid's observatie boxes (not in the Tab order).
    (x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null && x.tabIndex >= 0,
  );
  e.preventDefault();
  if (!focusable.length) {
    container.focus();
    return;
  }
  const active = document.activeElement;
  const at = active instanceof HTMLElement ? focusable.indexOf(active) : -1;
  let next: HTMLElement | undefined;
  if (at >= 0) {
    next = focusable[at + (e.shiftKey ? -1 : 1)];
  } else if (active && container.contains(active)) {
    // Focus on something the list leaves out (e.g. the dialog itself): the next or previous
    // element in document order.
    const after = (x: HTMLElement) =>
      (active.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    next = e.shiftKey ? focusable.filter((x) => !after(x)).pop() : focusable.find(after);
  }
  (next ?? (e.shiftKey ? focusable[focusable.length - 1]! : focusable[0]!)).focus();
}

/**
 * Keyboard handling for a modal `dialog` that is open now: Tab stays inside, Escape calls
 * `onEscape` (handled: nothing behind sees it), focus moves to `first` (else the dialog).
 * The returned function ends it and gives focus back to the element that had it, if that is
 * still in the page.
 */
export function trapModal(
  dialog: HTMLElement,
  onEscape: () => void,
  first?: HTMLElement | null,
): () => void {
  const before = document.activeElement;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onEscape();
    } else if (e.key === 'Tab' && !e.defaultPrevented) {
      tabWithin(dialog, e);
    }
  };
  document.addEventListener('keydown', onKey, true);
  if (!first && !dialog.hasAttribute('tabindex')) dialog.tabIndex = -1;
  (first ?? dialog).focus();
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    document.removeEventListener('keydown', onKey, true);
    if (before instanceof HTMLElement && before.isConnected) before.focus();
  };
}
