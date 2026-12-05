// SPDX-License-Identifier: AGPL-3.0-or-later

// The message button left of the avatar (step 48b, design 4): a speech bubble with a red pill
// of the unread count over every thread the user reads ("12+" from 13), and the menu
// (components/berichten/menu.ts). A Gast sees no button (decision 100). The count follows the
// watcher (a colleague's message, a read on another PC of this user) and reads in this window.

import {
  closeBerichtenMenu,
  isBerichtenMenuOpen,
  toggleBerichtenMenu,
} from '../components/berichten/menu';
import { onRead, setThreadOpener } from '../components/berichten/signals';
import { pillText, totalUnread, unreadAria } from '../domain/berichten';
import { openThreadAt } from '../screens/berichten-nav';
import { Store } from '../store';
import * as Sync from '../sync';

let offs: (() => void)[] = [];
/** Bumped per login and per refresh: an older answer does not overwrite a newer one. */
let seq = 0;

function button(): HTMLButtonElement | null {
  return document.getElementById('ber-btn') as HTMLButtonElement | null;
}

function setCount(btn: HTMLButtonElement, n: number): void {
  btn.querySelector<HTMLElement>('.ber-pill')!.textContent = pillText(n);
  btn.setAttribute('aria-label', unreadAria(n));
}

/** Reads the threads again and sets the pill. */
export async function refreshBerichtenButton(): Promise<void> {
  const btn = button();
  if (!btn || btn.classList.contains('hidden')) return;
  const mine = ++seq;
  const rows = await window.maatwerk.berichtenThreads().catch(() => null);
  if (rows && mine === seq) setCount(btn, totalUnread(rows));
}

async function toggleMenu(btn: HTMLButtonElement): Promise<void> {
  if (isBerichtenMenuOpen()) {
    closeBerichtenMenu(true);
    return;
  }
  const me = Store.getActiveUser()?.id;
  if (!me) return;
  const [rows, users] = await Promise.all([
    window.maatwerk.berichtenThreads(),
    Store.getUsersSync() ?? Store.loadUsers(),
  ]);
  setCount(btn, totalUnread(rows));
  toggleBerichtenMenu({
    anchor: btn,
    rows,
    users,
    me,
    onPick: (row) => void openThreadAt(row),
  });
}

/** Once at start. */
export function wireBerichtenButton(): void {
  setThreadOpener((row) => void openThreadAt(row));
  const btn = button();
  btn?.addEventListener('click', () => void toggleMenu(btn));
}

/** After a login: shown for everyone but a Gast, with the count of this user. */
export function showBerichtenButton(): void {
  const btn = button();
  if (!btn) return;
  hideBerichtenButton();
  if (Store.isGast()) return;
  btn.classList.remove('hidden');
  setCount(btn, 0);
  offs = [
    Sync.on('bericht', () => void refreshBerichtenButton()),
    // The read state lives in the user's own file: another PC of this user read a thread.
    Sync.on('gebruikers', () => void refreshBerichtenButton()),
    onRead(() => void refreshBerichtenButton()),
  ];
  void refreshBerichtenButton();
}

/** After a logout. */
export function hideBerichtenButton(): void {
  closeBerichtenMenu();
  for (const off of offs) off();
  offs = [];
  seq++;
  const btn = button();
  if (!btn) return;
  btn.classList.add('hidden');
  setCount(btn, 0);
}
