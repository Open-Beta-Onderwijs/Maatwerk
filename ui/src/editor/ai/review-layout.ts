// SPDX-License-Identifier: AGPL-3.0-or-later

// "Voorstel bekijken" layout (hotfix in step 45, decision 117): the separator between the hunks
// and the preview, and the preview's zoom. Both are kept in this module for the rest of the app
// session (not saved), so the next proposal opens as the teacher left the last one.

/** The preview's width in px: 380 as board 61, the hunks keep at least `HUNKS_MIN`. */
export const PREVIEW_WIDTH = { min: 280, initial: 380 } as const;
/** What the file list (260), the separator (8) and the hunks keep next to the preview. */
export const KEEP_FREE_PX = 260 + 8 + 360;
const KEY_STEP = 20;

/** The zoom steps in percent; 100 = the page as wide as the preview. */
export const ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 300] as const;

let previewWidth: number = PREVIEW_WIDTH.initial;
let zoom = 100;

/** `v` as a preview width for a body `bodyWidth` wide (0: not laid out yet, no upper bound). */
export function clampPreviewWidth(v: number, bodyWidth: number): number {
  const max =
    bodyWidth > 0
      ? Math.max(PREVIEW_WIDTH.min, bodyWidth - KEEP_FREE_PX)
      : Number.POSITIVE_INFINITY;
  return Math.round(Math.min(max, Math.max(PREVIEW_WIDTH.min, v)));
}

/** The next zoom step in or out from `current` (staying at the ends). */
export function nextZoom(current: number, direction: 1 | -1): number {
  if (direction > 0) return ZOOM_STEPS.find((z) => z > current) ?? ZOOM_STEPS.at(-1)!;
  return [...ZOOM_STEPS].reverse().find((z) => z < current) ?? ZOOM_STEPS[0];
}

/** The separator on `handle`: drag, arrow keys (20 px), Home/End, double click = 380 px. */
export function mountPreviewSplit(body: HTMLElement, handle: HTMLElement): () => void {
  const fit = (v: number) => clampPreviewWidth(v, body.getBoundingClientRect().width);
  const apply = (v: number) => {
    previewWidth = fit(v);
    body.style.setProperty('--ai-review-preview', `${previewWidth}px`);
    handle.setAttribute('aria-valuenow', String(previewWidth));
    handle.setAttribute('aria-valuetext', `${previewWidth} pixels`);
  };
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', 'Breedte voorbeeld');
  handle.setAttribute('aria-valuemin', String(PREVIEW_WIDTH.min));
  handle.title =
    'Sleep om het voorbeeld breder of smaller te maken; dubbelklik voor de standaardbreedte';
  handle.tabIndex = 0;
  apply(previewWidth);

  let drag: { x: number; width: number } | null = null;
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, width: previewWidth };
    body.classList.add('is-resizing');
  });
  handle.addEventListener('pointermove', (e) => {
    // The handle is the preview's left edge: dragging left makes it wider.
    if (drag) apply(drag.width + (drag.x - e.clientX));
  });
  const end = () => {
    drag = null;
    body.classList.remove('is-resizing');
  };
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('dblclick', () => apply(PREVIEW_WIDTH.initial));
  handle.addEventListener('keydown', (e) => {
    const target =
      e.key === 'ArrowLeft'
        ? previewWidth + KEY_STEP
        : e.key === 'ArrowRight'
          ? previewWidth - KEY_STEP
          : e.key === 'Home'
            ? PREVIEW_WIDTH.min
            : e.key === 'End'
              ? Number.POSITIVE_INFINITY
              : null;
    if (target === null) return;
    e.preventDefault();
    apply(target);
  });
  // A narrower window keeps the hunks their room. The caller disconnects it on close.
  const observer = new ResizeObserver(() => apply(previewWidth));
  observer.observe(body);
  return () => observer.disconnect();
}

/**
 * The zoom buttons ("Uitzoomen", the level, "Inzoomen") for `pages`; a click on the level resets
 * to 100 %, Ctrl + wheel over the pages zooms too.
 */
export function mountPreviewZoom(
  pages: HTMLElement,
  controls: { out: HTMLButtonElement; level: HTMLButtonElement; in: HTMLButtonElement },
): void {
  const apply = (z: number) => {
    zoom = z;
    pages.style.setProperty('--ai-review-zoom', `${zoom}%`);
    pages.classList.toggle('is-zoomed', zoom > 100);
    controls.level.textContent = `${zoom}%`;
    controls.out.disabled = zoom <= ZOOM_STEPS[0];
    controls.in.disabled = zoom >= ZOOM_STEPS.at(-1)!;
  };
  controls.out.addEventListener('click', () => apply(nextZoom(zoom, -1)));
  controls.in.addEventListener('click', () => apply(nextZoom(zoom, 1)));
  controls.level.addEventListener('click', () => apply(100));
  pages.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      apply(nextZoom(zoom, e.deltaY < 0 ? 1 : -1));
    },
    { passive: false },
  );
  apply(zoom);
}

/** Back to the defaults (tests). */
export function resetReviewLayout(): void {
  previewWidth = PREVIEW_WIDTH.initial;
  zoom = 100;
}
