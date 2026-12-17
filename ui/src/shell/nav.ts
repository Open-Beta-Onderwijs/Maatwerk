// SPDX-License-Identifier: AGPL-3.0-or-later

// Navigation between the screens (split from app.js in step 44b). The screens register their
// render function at start (app.ts), so this module imports none of them: a screen can import
// `navigateTo` without an import loop.
//
// Kept screens (step 7c): a list screen keeps its DOM between visits and is rendered again only
// when what it shows may have changed: cached data (Store.generation: own writes and colleagues'
// changes), the filter bar (`invalidateViews`), or who is logged in. The other screens (forms,
// checks, the startup screen) render on every visit.

import { askBeforeLeaving } from '../services/quit-guard';
import { Store } from '../store';
import { afterPaint, perfSpan } from '../utils/perf';
import { pageScroller } from '../utils/scrollbar-gutter';

export type ScreenName =
  | 'startup'
  | 'leerlingen'
  | 'groepen'
  | 'toetsen'
  | 'rubrics'
  | 'observaties'
  | 'opdrachten'
  | 'gebruikers'
  | 'instellingen';

export type ScreenRender = () => unknown;

const KEPT_SCREENS = new Set<ScreenName>([
  'leerlingen',
  'groepen',
  'toetsen',
  'rubrics',
  'observaties',
  'opdrachten',
  'gebruikers',
]);

const renderers = new Map<ScreenName, ScreenRender>();
const renderedAs = new Map<ScreenName, string>(); // screen -> view key of its last render
const navigateListeners = new Set<(name: ScreenName) => void>();
let viewGeneration = 0;
/** The render the last navigation started (resolved when it needed none). */
let lastRender: Promise<unknown> = Promise.resolve();

/** Called once at start with every screen's render function. */
export function registerScreens(map: Record<ScreenName, ScreenRender>): void {
  for (const [name, render] of Object.entries(map) as [ScreenName, ScreenRender][]) {
    renderers.set(name, render);
  }
}

/** Runs after every navigation, once the screen is active (the filter bar follows it). */
export function onNavigate(listener: (name: ScreenName) => void): () => void {
  navigateListeners.add(listener);
  return () => navigateListeners.delete(listener);
}

/** Something every kept screen shows changed (the filter bar): render them again on a visit. */
export function invalidateViews(): void {
  viewGeneration++;
}

function viewKey(): string {
  return JSON.stringify([
    Store.generation(),
    viewGeneration,
    Store.getActiveUser()?.id ?? null,
    Store.getActiveRole(),
    Store.getActiveSubject(),
  ]);
}

/** The screen counts as rendered for the current view (a redraw outside `renderScreen`). */
export function markRendered(name: ScreenName): void {
  renderedAs.set(name, viewKey());
}

function needsRender(name: ScreenName): boolean {
  return !KEPT_SCREENS.has(name) || renderedAs.get(name) !== viewKey();
}

export function screenElement(name: ScreenName): HTMLElement | null {
  return document.getElementById(`screen-${name}`);
}

export function activeScreenName(): ScreenName | null {
  const id = document.querySelector('.screen.active')?.id;
  return id ? (id.replace('screen-', '') as ScreenName) : null;
}

export function renderScreen(name: ScreenName): unknown {
  // Taken before rendering: a change while an async render runs renders again next visit.
  markRendered(name);
  return renderers.get(name)?.();
}

export function navigateTo(name: ScreenName): void {
  document.querySelectorAll<HTMLElement>('.nav-btn').forEach((b) => {
    const on = b.dataset.screen === name;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  document.getElementById('topbar')?.classList.toggle('hidden', name === 'startup');

  const screen = screenElement(name);
  if (!screen) return;
  const end = perfSpan(`tab:${name}`);
  if (needsRender(name)) {
    // Render content (may be async; the screen shows at once).
    lastRender = Promise.resolve(renderScreen(name));
    void lastRender.finally(() => afterPaint().then(end));
  } else {
    lastRender = Promise.resolve();
    void afterPaint().then(end);
  }
  screen.classList.add('active');
  pageScroller().scrollTo(0, 0);
  for (const listener of navigateListeners) listener(name);
}

/** Resolves when the screen of the last navigation has rendered (the message menu waits). */
export function screenReady(): Promise<void> {
  return lastRender.then(
    () => {},
    () => {},
  );
}

let leaveGuard: (() => Promise<boolean>) | null = null;
let offQuit: (() => void) | null = null;

/**
 * A screen with unsaved input that a visit rebuilds (Instellingen, step 45; the save bar, step
 * 53b): leaving it (a tab click, also on its own tab) asks first, and so do the window close and
 * the logout (the registry in services/quit-guard.ts, review 1.0 M8). `guard` asks (and saves or
 * drops the changes) and resolves true when the teacher may leave.
 */
export function setLeaveGuard(guard: (() => Promise<boolean>) | null): void {
  leaveGuard = guard;
  offQuit?.();
  // Asked, not cleared: when the close is called off later, the screen still guards its input.
  offQuit = guard ? askBeforeLeaving(guard) : null;
}

/**
 * Asks before unsaved input is dropped; true when the caller may go on. The guard is cleared
 * once the teacher may leave, so it never outlives its screen.
 */
export async function confirmLeave(): Promise<boolean> {
  if (leaveGuard && !(await leaveGuard())) return false;
  setLeaveGuard(null);
  return true;
}

/** The tab buttons in the top bar. */
export function wireNavButtons(): void {
  document.querySelectorAll<HTMLElement>('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      // Also a click on the active tab: a screen that is not kept renders again (review 45 M1).
      if (!(await confirmLeave())) return;
      navigateTo(btn.dataset.screen as ScreenName);
    });
  });
}
