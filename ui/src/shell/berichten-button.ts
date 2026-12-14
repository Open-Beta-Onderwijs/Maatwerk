// SPDX-License-Identifier: AGPL-3.0-or-later

// The message button left of the avatar (step 48b, design 4): a speech bubble with a red pill
// of the unread count over every thread the user reads ("12+" from 13), and the menu
// (components/berichten/menu.ts). A Gast sees no button (decision 100). The count follows the
// watcher (a colleague's message, a read on another PC of this user) and reads in this window.

import { userMessage } from '../bridge/errors';
import {
  closeBerichtenMenu,
  isBerichtenMenuOpen,
  toggleBerichtenMenu,
} from '../components/berichten/menu';
import { setThreadOpener } from '../components/berichten/signals';
import { invalidateThreads, onThreadsChanged, threadList } from '../components/berichten/threads';
import { pillText, totalUnread, unreadAria } from '../domain/berichten';
import { openThreadAt } from '../screens/berichten-nav';
import { Store } from '../store';
import { toast } from './toast';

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
  const rows = await threadList().catch(() => null);
  if (rows && mine === seq) setCount(btn, totalUnread(rows));
}

/** Set while the menu loads: a second click does not open it twice (review 48 m4). */
let loading = false;

async function toggleMenu(btn: HTMLButtonElement): Promise<void> {
  if (isBerichtenMenuOpen()) {
    closeBerichtenMenu(true);
    return;
  }
  const me = Store.getActiveUser()?.id;
  if (!me || loading) return;
  loading = true;
  let rows, users;
  try {
    invalidateThreads(); // fresh previews (own posts do not invalidate the list)
    [rows, users] = await Promise.all([threadList(), Store.getUsersSync() ?? Store.loadUsers()]);
  } catch (e) {
    // Review 48 M2: say so instead of a menu that silently does not open.
    toast(`Berichten konden niet worden gelezen. ${userMessage(e)}`, 'error');
    return;
  } finally {
    loading = false;
  }
  // A logout (or another login) during the load: not this user's menu any more.
  if (Store.getActiveUser()?.id !== me || !btn.isConnected) return;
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
  invalidateThreads(); // another user may have been logged in
  offs = [onThreadsChanged(() => void refreshBerichtenButton())];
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
