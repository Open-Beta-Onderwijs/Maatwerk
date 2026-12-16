// SPDX-License-Identifier: AGPL-3.0-or-later

// The theme and accent in the app's own iframes: the opdracht editor (editor.html) and the PDF
// viewer (pdf-viewer.html), review 1.0 M18. They are served from the app's origin, so a frame
// reads the look of the main window's <html> directly: no message, and no wait in the wrong look.

import { applyLook, currentLook } from '../theme';

/** In a frame: takes the main window's look, also when the teacher changes it later. */
export function followParentLook(): void {
  if (window.parent === window) return; // opened on its own (development)
  const parentRoot = window.parent.document.documentElement;
  const take = () => applyLook(currentLook(parentRoot));
  take();
  parentRoot.addEventListener('maatwerk:look', take);
  // The main window outlives the frame.
  window.addEventListener('pagehide', () => parentRoot.removeEventListener('maatwerk:look', take));
}

/**
 * In the main window: a frame is see-through (`iframe:not([data-loaded])` in style.css) until its
 * script ran, so a dark theme does not flash white first. A `load` event does not bubble, hence
 * the capture phase.
 */
export function revealLoadedFrames(doc: Document = document): void {
  doc.addEventListener(
    'load',
    (e) => {
      if (e.target instanceof HTMLIFrameElement) e.target.dataset.loaded = '';
    },
    true,
  );
}
