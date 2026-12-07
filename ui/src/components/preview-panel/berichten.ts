// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten in a preview panel (step 48, design 3.2, B1; shared by Opdrachten and Rubrics since
// step 51): an icon button with the unread pill before ✕, and a 400 px drawer that slides over
// the rendered pages under the panel header (the pages do not move). Escape or ✕ closes it; it
// closes with the panel or when the panel switches to another item.

import { takeThreadOpen } from '../berichten/signals';
import { BerichtenThread, type ThreadContext } from '../berichten/thread';
import { threadList } from '../berichten/threads';
import { pillText, unreadAria } from '../../domain/berichten';
import { Store } from '../../store';
import * as Sync from '../../sync';
import { ICONS } from '../../utils/icons';

/** The thread of the item in the panel: its id and how to build its context. */
export interface PreviewThread {
  id: string;
  context(me: string): Promise<Omit<ThreadContext, 'thread' | 'onClose' | 'onRead' | 'compact'>>;
}

let drawer: { el: HTMLElement; view: BerichtenThread; close: () => void } | null = null;
let offSync: (() => void) | null = null;

/** The button in the panel header: the message icon and its pill; none for a Gast (decision 100). */
export function previewBerichtenButtonHtml(): string {
  if (Store.isGast()) return '';
  return `<button type="button" class="btn btn--icon pv-btn ber-open-btn" data-preview="berichten"
    aria-expanded="false" title="Berichten" aria-label="${unreadAria(0)}">${ICONS.message}<span class="ber-pill" aria-hidden="true"></span></button>`;
}

/** Escape on the preview: closes an open drawer first (true), else leaves it to the panel. */
export function escapePreviewBerichten(): boolean {
  if (!drawer) return false;
  drawer.close();
  return true;
}

/** Closes the drawer (the panel closes or switches). */
export function closePreviewBerichten(): void {
  drawer?.view.destroy();
  drawer?.el.remove();
  drawer = null;
  offSync?.();
  offSync = null;
}

/** Wires the button of a freshly rendered panel `p` for the item whose thread is `t`. */
export function wirePreviewBerichten(p: HTMLElement, t: PreviewThread | null): void {
  closePreviewBerichten();
  const btn = p.querySelector<HTMLButtonElement>('[data-preview="berichten"]');
  const me = Store.getActiveUser()?.id;
  if (!btn || !me || !t) return;
  const thread = t.id;
  const pill = btn.querySelector<HTMLElement>('.ber-pill')!;
  const setUnread = (n: number) => {
    pill.textContent = pillText(n);
    btn.setAttribute('aria-label', unreadAria(n));
  };
  const refreshPill = async () => {
    const rows = await threadList().catch(() => []);
    if (!drawer && btn.isConnected) setUnread(rows.find((r) => r.thread === thread)?.unread ?? 0);
  };
  offSync = Sync.on('bericht', (ev) => {
    if (ev.id === thread && !drawer) void refreshPill();
  });
  void refreshPill();

  const close = () => {
    if (!drawer) return;
    drawer.view.destroy();
    drawer.el.remove();
    drawer = null;
    btn.setAttribute('aria-expanded', 'false');
    btn.classList.remove('is-pressed');
    void refreshPill();
    btn.focus({ preventScroll: true });
  };

  btn.addEventListener('click', async (e) => {
    e.stopPropagation(); // the panel's own click handler does not know this button
    if (drawer) {
      close();
      return;
    }
    const ctx = await t.context(me);
    if (!btn.isConnected) return;
    const view = new BerichtenThread(
      {
        ...ctx,
        thread,
        compact: true,
        onClose: close,
        onRead: () => setUnread(0),
        subscribe: (changed) => Sync.on('bericht', (ev) => ev.id === thread && changed()),
      },
      window.maatwerk,
    );
    const el = document.createElement('div');
    el.className = 'opd-ber-drawer';
    el.append(view.el);
    const head = p.querySelector<HTMLElement>('.opd-preview-head');
    if (head) el.style.setProperty('--opd-ber-top', `${head.offsetHeight}px`);
    p.querySelector('.opd-preview-panel')!.append(el);
    drawer = { el, view, close };
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('is-pressed');
    await view.load();
    view.focus();
  });
  // The message menu asked for this item's thread (step 48b).
  if (takeThreadOpen(thread)) btn.click();
}
