// SPDX-License-Identifier: AGPL-3.0-or-later

// The Berichten button and side panel of a data modal (step 48, design 3.1): the pill with the
// unread count, opening and closing the 380 px panel next to the body, the live pill while it
// is closed, and the cleanup. Scores invoeren and the PO scores use it; each gives the thread's
// context. A modal that rebuilds itself (the PO scores) passes `startOpen` to keep it open.

import { pillText, unreadAria } from '../../domain/berichten';
import { onModalCleanup, onModalSync } from '../../shell/modals';
import * as Sync from '../../sync';
import { ICONS } from '../../utils/icons';
import { takeThreadOpen } from './signals';
import { threadList } from './threads';
import { BerichtenThread, type ThreadContext } from './thread';

/** The header button (secondary, speech bubble, the pill). */
export function berichtenButtonHtml(id: string): string {
  return `<button type="button" class="btn btn--secondary btn--sm ber-open-btn" id="${id}"
    aria-expanded="false" aria-label="${unreadAria(0)}">${ICONS.message}<span>Berichten</span><span class="ber-pill" aria-hidden="true"></span></button>`;
}

export interface SidePanelOptions {
  btn: HTMLButtonElement;
  /** The dialog: gets `ber-side-open` while the panel is open. */
  dlg: HTMLElement;
  /** The panel is inserted after this element (the scrolling body part). */
  after: HTMLElement;
  /** Extra class on the panel (`sc-ber-side`, `po-ber-side`). */
  className: string;
  thread: string;
  /** The thread's context, built when the panel opens. */
  context(): Promise<Omit<ThreadContext, 'thread' | 'onClose' | 'onRead' | 'compact'>>;
  /** After the panel closed (clear a marked column). */
  onClosed?(): void;
  startOpen?: boolean;
}

export interface SidePanel {
  isOpen(): boolean;
  /** Re-renders the chips (the marked column changed). */
  refreshChips(): void;
  close(): void;
}

/**
 * Opens or closes the panel space in one step (step 53b, 034): the dialog's width transition is
 * off for this change, so a large table next to the panel lays out once instead of on every
 * frame of a 300 ms width animation. The panel itself slides in with a transform (CSS).
 */
function toggleOpenClass(dlg: HTMLElement, open: boolean): void {
  // Inline, not a class: a class on the dialog would restyle everything in it twice.
  dlg.style.transition = 'none';
  // A width the dialog grew to for a wide table (decision 122) is dropped: the dialog measures
  // again (its grow observer sees the panel come or go), so it shrinks back when the panel
  // closes (0.46.3, user).
  dlg.style.width = '';
  dlg.classList.toggle('ber-side-open', open);
  void dlg.offsetWidth; // the new width, laid out now without a transition
  // Two frames: the grow measure runs in the next one and must not animate either.
  requestAnimationFrame(() => requestAnimationFrame(() => (dlg.style.transition = '')));
}

export function wireSidePanel(o: SidePanelOptions): SidePanel {
  const api = window.maatwerk;
  const pill = o.btn.querySelector<HTMLElement>('.ber-pill')!;
  let panel: { aside: HTMLElement; view: BerichtenThread } | null = null;

  const setUnread = (n: number) => {
    pill.textContent = pillText(n);
    o.btn.setAttribute('aria-label', unreadAria(n));
  };
  const refreshPill = async () => {
    const rows = await threadList().catch(() => []);
    if (!panel) setUnread(rows.find((r) => r.thread === o.thread)?.unread ?? 0);
  };

  const close = () => {
    if (!panel) return;
    panel.view.destroy();
    panel.aside.remove();
    panel = null;
    toggleOpenClass(o.dlg, false);
    o.btn.setAttribute('aria-expanded', 'false');
    o.btn.classList.remove('is-pressed');
    o.onClosed?.();
    void refreshPill();
    o.btn.focus();
  };

  // Set while an open awaits its context: a double click, or a click right after the menu's
  // auto-open, must not make a second panel (review 48 m4).
  let opening = false;
  let cleaned = false;
  const open = async (focus = true) => {
    if (panel || opening) return;
    opening = true;
    let ctx: Awaited<ReturnType<typeof o.context>>;
    try {
      ctx = await o.context();
    } finally {
      opening = false;
    }
    // The modal closed meanwhile, or another open won: nothing to show.
    if (cleaned || panel || !o.dlg.isConnected) return;
    const view = new BerichtenThread(
      {
        ...ctx,
        thread: o.thread,
        compact: true,
        onClose: close,
        onRead: () => setUnread(0),
        subscribe: (changed) => Sync.on('bericht', (ev) => ev.id === o.thread && changed()),
      },
      api,
    );
    const aside = document.createElement('aside');
    aside.className = `ber-side ${o.className}`;
    aside.append(view.el);
    o.after.after(aside);
    panel = { aside, view };
    toggleOpenClass(o.dlg, true);
    o.btn.setAttribute('aria-expanded', 'true');
    o.btn.classList.add('is-pressed');
    await view.load();
    if (focus) view.focus();
  };

  o.btn.addEventListener('click', () => (panel ? close() : opening ? undefined : void open()));
  onModalSync('bericht', (ev) => {
    if (ev.id === o.thread && !panel) void refreshPill();
  });
  onModalCleanup(() => {
    cleaned = true;
    panel?.view.destroy();
    panel = null;
  });
  // The message menu asked for this thread (step 48b): open with the focus in the composer.
  if (takeThreadOpen(o.thread)) void open();
  else if (o.startOpen) void open(false);
  else void refreshPill();
  return {
    isOpen: () => panel !== null,
    refreshChips: () => panel?.view.refreshChips(),
    close,
  };
}
