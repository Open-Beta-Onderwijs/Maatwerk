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

/** How long the dialog takes to its new width (0.47.1, user). */
const RESIZE_MS = 220;

const widthOf = (el: HTMLElement): number => el.getBoundingClientRect().width;
const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Sets or drops the open class. The dialog's CSS width transition is off for it (step 53b, 034):
 * the width is animated by `resizeDialog` with the content pinned, never by the transition. A
 * width the dialog grew to for a wide table (decision 122) is dropped: the dialog measures again
 * (its grow observer sees the panel come or go), so it shrinks back when the panel closes
 * (0.46.3, user).
 */
function setOpenClass(dlg: HTMLElement, open: boolean): void {
  // Inline, not a class: a class on the dialog would restyle everything in it twice.
  dlg.style.transition = 'none';
  dlg.style.width = '';
  dlg.classList.toggle('ber-side-open', open);
}

/** The transition back on, after the grow measure of the next frame (which must not animate). */
function restoreTransition(dlg: HTMLElement): void {
  requestAnimationFrame(() => requestAnimationFrame(() => (dlg.style.transition = '')));
}

/**
 * Pins the content beside the panel at `width` px, so animating the dialog's width lays out the
 * dialog's frame only, never a large table inside it (034: a width animation relaid the whole
 * grid on every frame). Returns the undo.
 */
function pinContent(dlg: HTMLElement, content: HTMLElement, aside: HTMLElement, width: number) {
  content.style.flex = '0 0 auto';
  content.style.width = `${width}px`;
  // The PO and rubric dialogs are a grid while the panel is open: pin the content's column; the
  // panel's column takes what is left, the panel (380 px) keeps its place and the dialog's edge
  // passes over it, while the header and footer follow the edge.
  if (getComputedStyle(dlg).display === 'grid') {
    dlg.style.gridTemplateColumns = `${width}px minmax(0, 1fr)`;
    aside.style.width = `${widthOf(aside)}px`;
  }
  return () => {
    content.style.flex = '';
    content.style.width = '';
    dlg.style.gridTemplateColumns = '';
    aside.style.width = '';
  };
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

  // The running width animation and what ends it (unpin, and on close remove the panel).
  let resize: { anim: Animation; end(): void } | null = null;
  const endResize = () => {
    const r = resize;
    resize = null;
    if (!r) return;
    r.anim.cancel();
    r.end();
  };
  /**
   * Animates the dialog from `from` to `to`, the content pinned meanwhile; resolves when it
   * ended (or was cut short).
   */
  const animateWidth = (
    from: number,
    to: number,
    unpin: () => void,
    end: () => void,
  ): Promise<void> => {
    let resolve!: () => void;
    const ended = new Promise<void>((r) => (resolve = r));
    const done = () => {
      unpin();
      end();
      // Something that scrolled the overflowing panel into view meanwhile is undone.
      o.dlg.scrollLeft = 0;
      if (o.after.parentElement) o.after.parentElement.scrollLeft = 0;
      restoreTransition(o.dlg);
      resolve();
    };
    if (reducedMotion() || Math.abs(to - from) < 2 || typeof o.dlg.animate !== 'function') {
      done();
      return ended;
    }
    const anim = o.dlg.animate([{ width: `${from}px` }, { width: `${to}px` }], {
      duration: RESIZE_MS,
      easing: 'ease-out',
    });
    resize = { anim, end: done };
    anim.onfinish = () => {
      if (resize?.anim === anim) endResize();
    };
    return ended;
  };

  const close = () => {
    if (!panel) return;
    endResize();
    const { aside, view } = panel;
    view.destroy();
    panel = null;
    // The width it closes to, measured with the content pinned (one cheap layout); then back to
    // the open layout, and the dialog narrows over the panel, which fades.
    const from = widthOf(o.dlg);
    const unpin = pinContent(o.dlg, o.after, aside, widthOf(o.after));
    aside.style.display = 'none';
    setOpenClass(o.dlg, false);
    const to = widthOf(o.dlg);
    aside.style.display = '';
    o.dlg.classList.add('ber-side-open');
    if (!reducedMotion())
      aside.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(24px)' }], {
        duration: RESIZE_MS,
        easing: 'ease-in',
        fill: 'forwards',
      });
    void animateWidth(from, to, unpin, () => {
      aside.remove();
      setOpenClass(o.dlg, false);
    });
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
    endResize();
    const from = widthOf(o.dlg);
    o.after.after(aside);
    panel = { aside, view };
    // The open layout once (the content at its final width), then the dialog widens to it.
    setOpenClass(o.dlg, true);
    const to = widthOf(o.dlg);
    const widened = animateWidth(
      from,
      to,
      pinContent(o.dlg, o.after, aside, widthOf(o.after)),
      () => {},
    );
    o.btn.setAttribute('aria-expanded', 'true');
    o.btn.classList.add('is-pressed');
    await view.load();
    // After the animation: focusing the composer while the panel still overflows the dialog
    // would scroll the content sideways.
    await widened;
    if (focus && panel?.view === view) view.focus();
  };

  o.btn.addEventListener('click', () => (panel ? close() : opening ? undefined : void open()));
  onModalSync('bericht', (ev) => {
    if (ev.id === o.thread && !panel) void refreshPill();
  });
  onModalCleanup(() => {
    cleaned = true;
    resize?.anim.cancel();
    resize = null;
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
