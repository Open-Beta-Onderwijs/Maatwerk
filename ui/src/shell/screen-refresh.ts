// SPDX-License-Identifier: AGPL-3.0-or-later

// Background changes of colleagues (split from app.js in step 44b): the visible list is redrawn
// when data it shows changes in the background. Filters, the selected year and the scroll
// position are kept. While a modal or an exam menu is open the redraw waits, so nothing moves
// under the teacher's hands. The school screen is left alone: it is edited inline.

import { type ChangeType, Store } from '../store';
import * as Sync from '../sync';
import { modalOpen, setAfterLastModal } from './modals';
import { type ScreenName, activeScreenName, markRendered, onNavigate, screenElement } from './nav';
import { pageScroller } from '../utils/scrollbar-gutter';

export interface ScreenRefresh {
  /** The change types the screen shows. */
  types: ChangeType[];
  /** The files without a type of their own that it shows. */
  paths?: RegExp;
  /** The year it shows, if it shows one year: changes of other years are ignored. */
  year?: () => string | null;
  render: () => unknown;
}

const REFRESH_DELAY_MS = 750;
const MENU_RETRY_MS = 2000;

let config: Partial<Record<ScreenName, ScreenRefresh>> = {};
let pending = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function schedule(): void {
  pending = true;
  clearTimeout(timer);
  timer = setTimeout(() => void run(), REFRESH_DELAY_MS);
}

async function run(): Promise<void> {
  timer = undefined;
  if (!pending) return;
  if (modalOpen()) return; // closing the last modal picks it up
  if (document.querySelector('.exam-menu')) {
    timer = setTimeout(() => void run(), MENU_RETRY_MS);
    return;
  }
  pending = false;
  const name = activeScreenName();
  const cfg = name ? config[name] : undefined;
  const screen = name ? screenElement(name) : null;
  if (!name || !cfg || !screen) return;
  const page = pageScroller();
  const pageY = page?.scrollTop ?? 0;
  const screenY = screen.scrollTop;
  markRendered(name);
  await cfg.render();
  if (page) page.scrollTop = pageY;
  screen.scrollTop = screenY;
}

/** Called once at start with the screens that follow background changes. */
export function installScreenRefresh(screens: Partial<Record<ScreenName, ScreenRefresh>>): void {
  config = screens;
  // A navigation renders the new screen itself.
  onNavigate(() => {
    pending = false;
  });
  // A refresh that waited for the modals runs once the last one closes.
  setAfterLastModal(() => {
    if (pending) schedule();
  });
  Sync.on('*', (ev) => {
    const name = activeScreenName();
    const cfg = name ? config[name] : undefined;
    if (!cfg || !(cfg.types.includes(ev.type) || cfg.paths?.test(ev.relPath))) return;
    const shownYear = cfg.year?.();
    if (ev.year && shownYear && ev.year !== shownYear) return;
    const subject = Store.getActiveSubject();
    if (ev.subject && subject && ev.subject !== subject) return;
    schedule();
  });
}
