// SPDX-License-Identifier: AGPL-3.0-or-later

// The splash screen (F-06, design spec 4.1) lives in index.html so it paints
// before this bundle runs. The start-up code updates its status line and
// removes it once the first screen (login, folder choice, migration or an
// error) is rendered.

/** Sets the splash's status line ("Gegevens laden…"); a no-op once it is gone. */
export function setSplashStatus(text: string, doc: Document = document): void {
  const status = doc.getElementById('splash-status');
  if (status) status.textContent = text;
}

/**
 * The app cannot start (review 19 m8): the splash stays, without its progress bar, and its
 * status line becomes the message (read out as an alert).
 */
export function showSplashError(text: string, doc: Document = document): void {
  doc.getElementById('splash')?.classList.add('splash--failed');
  const status = doc.getElementById('splash-status');
  if (!status) return;
  status.textContent = text;
  status.setAttribute('role', 'alert');
}

/** The splash text for a start-up that failed before any screen could render. */
export function startFailureText(e: unknown): string {
  if ((e as Error | null)?.name === 'WasmStartError')
    return 'Maatwerk kan niet starten: deze computer kan de rekenmodule (WebAssembly) niet laden. Werk het besturingssysteem bij en probeer het opnieuw.';
  return `Maatwerk kan niet starten: ${(e as Error | null)?.message ?? String(e)}`;
}

/** Fades the splash out and removes it; safe to call more than once. */
export function hideSplash(doc: Document = document): void {
  const splash = doc.getElementById('splash');
  if (!splash || splash.dataset.leaving) return;
  splash.dataset.leaving = '1';
  splash.classList.add('splash--leaving');
  const done = () => splash.remove();
  const reduced = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced) {
    done();
    return;
  }
  splash.addEventListener('transitionend', done, { once: true });
  // In case no transition runs (hidden window, no layout).
  setTimeout(done, 400);
}
