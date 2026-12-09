// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The scrollbar jump (decision 160): `scrollbar-gutter: stable` on the page (style.css), the
 * growing dialog bodies and the score grid keeps the scrollbar's room, so content does not move
 * sideways when a scrollbar appears. A WebView without it (older WebKitGTK) gets option 3: the
 * scrollbar's width is measured once into `--scrollbar-w`, and while the page fits (no
 * scrollbar) the body is padded by that width (`html.sg-fallback.sg-fits`).
 */

let supported: boolean | null = null;

/** For tests: forget the cached answer. */
export function resetGutterSupport(): void {
  supported = null;
}

/** Whether the WebView supports `scrollbar-gutter: stable`. */
export function gutterSupported(): boolean {
  supported ??=
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('scrollbar-gutter', 'stable');
  return supported;
}

/** The width of a classic scrollbar in px (0 for overlay scrollbars). */
export function measureScrollbarWidth(doc: Document = document): number {
  const probe = doc.createElement('div');
  probe.style.cssText =
    'position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll;visibility:hidden';
  doc.body.append(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return Math.max(0, width);
}

/** Installs the fallback where needed; with native support it does nothing. */
export function installScrollbarGutter(): void {
  if (gutterSupported()) return;
  const root = document.documentElement;
  const width = measureScrollbarWidth();
  if (!width) return; // overlay scrollbars take no room: nothing jumps
  root.style.setProperty('--scrollbar-w', `${width}px`);
  root.classList.add('sg-fallback');
  let frame = 0;
  const check = () => {
    frame = 0;
    // A locked page (a dialog is open) keeps its state; dialog.ts pads it.
    if (root.classList.contains('dlg-open')) return;
    root.classList.toggle('sg-fits', root.scrollHeight <= root.clientHeight);
  };
  const soon = () => {
    frame ||= requestAnimationFrame(check);
  };
  new ResizeObserver(soon).observe(document.body);
  window.addEventListener('resize', soon);
  check();
}
