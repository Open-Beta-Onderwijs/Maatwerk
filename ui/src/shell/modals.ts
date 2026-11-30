// SPDX-License-Identifier: AGPL-3.0-or-later

// The modal stack. Every modal is a dialog (components/dialog.ts), opened through openModal().
// The helpers below act on the current modal: the top one opened that way (confirms and notices
// do not count). Code that runs after an await passes its own dialog (`d`) instead, since another
// modal may be on top by then (review 14 m2). Re-exported by app.js.

import {
  Dialog,
  esc,
  openDialog,
  type CloseGuardText,
  type DialogOptions,
} from '../components/dialog';
import { applyStyleData } from '../legacy/style-data';
import * as Sync from '../sync.js';

export interface ModalOptions extends Omit<DialogOptions, 'onShow'> {
  /** Runs after the modal is on the stack, so the helpers inside act on it. */
  onShow?: ((el: HTMLElement, d: Dialog) => void) | null;
}

/** Modals opened through openModal, bottom first. */
let modals: Dialog[] = [];
/** Called when the last modal closes (app.js: a screen refresh that waited for it). */
let afterLast: () => void = () => {};

/** Modals a modalRefresher is re-opening, by key, while its data loads. */
const refreshing = new Map<string, Dialog>();
/** Refreshes dropped because another modal covered theirs during the load. */
const deferred = new WeakSet<Dialog>();

function currentModal(): Dialog | null {
  return modals[modals.length - 1] ?? null;
}

/** True while any modal is open. */
export function modalOpen(): boolean {
  return modals.length > 0;
}

/** `fn` runs whenever the last open modal closes. */
export function setAfterLastModal(fn: () => void): void {
  afterLast = fn;
}

/**
 * Structured modal (see DialogOptions in components/dialog.ts); stacks on whatever is open,
 * except that it replaces a current modal with the same `key` (a refresh re-opens the modal in
 * place).
 *
 * A refresh (modalRefresher) loads before it opens, and the modal may have been closed or covered
 * in the meantime (review 14 m2): then nothing opens and a never-shown dialog is returned
 * (`Dialog.discarded`; onShow is not called). A covered modal is refreshed again once it is on
 * top.
 */
export function openModal({ onShow, ...opts }: ModalOptions): Dialog {
  const prev = currentModal();
  const target = opts.key ? refreshing.get(opts.key) : undefined;
  if (target) {
    refreshing.delete(opts.key!); // one open per refresh
    if (!target.isOpen) return Dialog.discarded(opts);
    if (target !== prev) {
      deferred.add(target);
      return Dialog.discarded(opts);
    }
  }
  const replaced = opts.key && prev?.key === opts.key ? prev : null;
  // U15: the replaced modal closes properly (cleanups, its onClose).
  replaced?.close();
  const d = openDialog({
    ...opts,
    onClose: () => {
      modals = modals.filter((m) => m !== d);
      opts.onClose?.();
      if (!modals.length) afterLast();
      // The modal underneath is on top again: deliver what it missed.
      queueMicrotask(flushHeldSync);
    },
  });
  modals.push(d);
  if (replaced) replaced.replacedBy = d;
  // Before any measuring: see src/legacy/style-data.ts.
  applyStyleData(d.el);
  // After the push, so guardModalClose/onModalSync inside act on this modal.
  onShow?.(d.el, d);
  return d;
}

/** Close the current modal without its guard (after saving, Annuleren). */
export function closeModal(): void {
  currentModal()?.close();
}

/** Close the current modal through its close guard (like ✕). */
export function requestCloseModal(): Promise<boolean> {
  return currentModal()?.requestClose() ?? Promise.resolve(false);
}

// ── Unsaved changes ───────────────────────────────────────────────────────────
// A modal with a form registers guardModalClose(isDirty); closing it with ✕, Escape or a click
// next to it then asks for confirmation while isDirty() is true. Annuleren and closing after
// saving (closeModal()) are not guarded.

/** `text`: optional `{ message, title, okLabel }` instead of the unsaved-changes question. */
export function guardModalClose(
  isDirty: (() => boolean) | null,
  text: CloseGuardText | null = null,
  d: Dialog | null = currentModal(),
): void {
  d?.setGuard(isDirty, text);
}

/**
 * The state of every form control in `root` as a string, to compare against a snapshot taken
 * when the modal opened: input values, toggle buttons (.selected / data-checked) and
 * CustomSelect labels.
 */
export function formSnapshot(root: ParentNode): string {
  const parts: unknown[] = [];
  root
    .querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'input, textarea, select',
    )
    .forEach((f) => {
      parts.push(
        f instanceof HTMLInputElement && (f.type === 'checkbox' || f.type === 'radio')
          ? f.checked
          : f.value,
      );
    });
  root.querySelectorAll<HTMLElement>('button').forEach((b) => {
    parts.push(`${b.classList.contains('selected')}${b.dataset.checked ?? ''}`);
  });
  root.querySelectorAll('.csel-trigger').forEach((t) => parts.push(t.textContent));
  return JSON.stringify(parts);
}

// ── Background changes while a modal is open ──────────────────────────────────
// Subscriptions made with onModalSync() end automatically when the modal closes or is replaced
// by another one, so modals never react to changes after they are gone.

// Background changes for a modal that has another modal stacked on it (a profile over a group
// overview) wait until it is on top again. Its handlers may show a reload notice whose OK closes
// or re-opens "the current modal"; that must be this one, not the one on top of it (review
// 14 M1).
const heldSync = new Map<Dialog, (() => void)[]>();

function flushHeldSync(): void {
  const top = currentModal();
  const held = top && heldSync.get(top);
  if (!held) return;
  heldSync.delete(top);
  held.forEach((run) => run());
}

/** Subscribe to background changes of `type` for as long as the modal `d` is open. */
export function onModalSync<E = never>(
  type: string,
  handler: (ev: E) => unknown,
  d: Dialog | null = currentModal(),
): void {
  if (!d?.isOpen) return;
  const off = Sync.on(type, (ev: E) => {
    if (!d.isOpen) return;
    if (currentModal() === d) return handler(ev);
    if (!heldSync.has(d)) heldSync.set(d, []);
    heldSync.get(d)!.push(() => handler(ev));
  });
  d.onCleanup(() => {
    off();
    heldSync.delete(d);
  });
}

/** Run fn when the modal `d` closes or is replaced by another one. */
export function onModalCleanup(fn: () => void, d: Dialog | null = currentModal()): void {
  if (d) d.onCleanup(fn);
  else fn();
}

/**
 * Returns a function that runs `reopen` (re-running the modal's open function) at most once per
 * `ms`, keeping the modal's scroll position. Does nothing if the modal has been closed or
 * replaced in the meantime, also while `reopen` loads (openModal drops that open, review 14 m2);
 * waits while another modal is stacked on it. Used for modals that only display data, so they
 * can refresh silently. The modal needs a `key` (that is how the refresh replaces it).
 */
export function modalRefresher(
  reopen: () => unknown,
  ms = 500,
  d: Dialog | null = currentModal(),
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(async function run() {
      if (!d?.isOpen) return;
      // Covered by a stacked modal (a profile over a group overview) or a notice: try again once
      // it is on top.
      if (currentModal() !== d || document.getElementById('reload-notice')) {
        timer = setTimeout(run, ms);
        return;
      }
      const y = d.body.scrollTop;
      const key = d.key;
      if (key) refreshing.set(key, d);
      try {
        await reopen();
      } finally {
        if (key && refreshing.get(key) === d) refreshing.delete(key);
      }
      // The scroll position goes to the modal that replaced this one, not to whatever is on top.
      if (d.replacedBy) d.replacedBy.body.scrollTop = y;
      else if (deferred.delete(d)) timer = setTimeout(run, ms);
    }, ms);
  };
}

/**
 * Blocking notice on top of an open modal whose data changed in the background. OK calls onOk
 * (typically: close and reopen the modal). Only one notice is shown at a time; the reload that
 * follows picks up any later changes too.
 */
export function showReloadNotice(message: string, onOk?: () => unknown): void {
  if (document.getElementById('reload-notice')) return;
  const d = openDialog({
    role: 'alertdialog',
    size: 'sm',
    className: 'dlg--confirm',
    dialogId: 'reload-notice',
    closeButton: false,
    backdropCloses: false,
    dismissible: false, // only OK: the modal underneath must be reloaded first
    body: `<h2 class="dlg-confirm-title">Gewijzigd door een collega</h2>
      <p class="dlg-confirm-msg">${esc(message)}</p>`,
    footer: [
      {
        label: 'OK',
        variant: 'primary',
        id: 'ok',
        onClick: async (dlg) => {
          dlg.close();
          await onOk?.();
        },
      },
    ],
  });
  // No Escape: the modal underneath must be reloaded first.
  d.el.addEventListener('keydown', (e) => e.stopPropagation());
  d.el.querySelector<HTMLElement>('[data-action="ok"]')!.focus();
}
