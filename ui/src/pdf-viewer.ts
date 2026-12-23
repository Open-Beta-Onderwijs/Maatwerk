// SPDX-License-Identifier: AGPL-3.0-or-later

// The PDF viewer (pdf-viewer.html, in an iframe of the rapport and opdracht modals; TS in step
// 44b): pages rendered lazily with pdf.js, zoom, page navigation and "Afdrukken" (the parent
// opens the file in the system viewer).

// The legacy build: pdf.js 6's modern build uses JS (Math.sumPrecise, Map#getOrInsertComputed)
// that older WebKit lacks (macOS 12+, WebKitGTK on Ubuntu 24.04); legacy carries the polyfills.
import { userMessage } from './bridge/errors';
import { byId } from './utils/dom';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { followParentLook } from './utils/frame-look';
import { blockFileDrops } from './utils/no-file-drop';
import { PRINT_PDF } from './utils/pdf-frame';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
followParentLook();
blockFileDrops();

const INITIAL_SCALE = 1.25;
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
/** Room around a page for the fit modes (px). */
const FIT_MARGIN = 32;
/** Ctrl+wheel distance that counts as one zoom step (a trackpad gesture sends many events). */
const WHEEL_STEP = 50;
/** Pages this far outside the view are rendered ahead. */
const RENDER_AHEAD = '500px 0px';
/** Quiet time after the last scroll event that ends a button-triggered scroll (ms): WebKit has no
 *  `scrollend`, and a jump to the page already shown fires no scroll at all. */
const SCROLL_SETTLE_MS = 150;

const viewer = byId<HTMLElement>('viewer');
const statusEl = byId<HTMLElement>('status');
const pageNumInput = byId<HTMLInputElement>('page-num');
const btnPrev = byId<HTMLButtonElement>('btn-prev');
const btnNext = byId<HTMLButtonElement>('btn-next');
const zoomSelect = byId<HTMLSelectElement>('zoom-select');

async function openDocument(): Promise<PDFDocumentProxy | null> {
  const fileUrl = new URLSearchParams(window.location.search).get('file');
  if (!fileUrl) {
    statusEl.textContent = 'Geen PDF opgegeven.';
    return null;
  }
  try {
    // pdf.js 6 has no eval path any more (its `isEvalSupported` option is gone); the CSP has no
    // 'unsafe-eval' either way (review 3a m8).
    return await pdfjsLib.getDocument({ url: fileUrl }).promise;
  } catch (err) {
    statusEl.textContent = 'Fout bij laden: ' + userMessage(err);
    console.error(err);
    return null;
  }
}

/** The viewer for an opened document. */
async function startViewer(pdf: PDFDocumentProxy): Promise<void> {
  const numPages = pdf.numPages;
  const firstPage = await pdf.getPage(1);
  let currentScale = INITIAL_SCALE;
  let currentPage = 1;
  let isNavigating = false; // true while a button-triggered smooth scroll is in flight
  const activeRenders = new Map<number, RenderTask>();
  /** Per page: the number of the latest `renderPage` call; an older call stops after its await. */
  const renderSeq = new Map<number, number>();

  byId('page-total').textContent = `/ ${numPages}`;
  pageNumInput.max = String(numPages);
  statusEl.remove();

  // One wrapper per page, sized like the first page until it is rendered.
  const placeholder = firstPage.getViewport({ scale: INITIAL_SCALE });
  const pageWraps = Array.from({ length: numPages }, (_, i) => {
    const wrap = document.createElement('div');
    wrap.className = 'page-wrap';
    wrap.dataset.page = String(i + 1);
    wrap.style.width = `${Math.round(placeholder.width)}px`;
    wrap.style.height = `${Math.round(placeholder.height)}px`;
    viewer.appendChild(wrap);
    return wrap;
  });

  function cancelRender(pageNum: number): void {
    try {
      activeRenders.get(pageNum)?.cancel();
    } catch {
      // already finished
    }
    activeRenders.delete(pageNum);
  }

  async function renderPage(pageNum: number, scale: number): Promise<void> {
    const wrap = pageWraps[pageNum - 1];
    if (!wrap) return;
    const seq = (renderSeq.get(pageNum) ?? 0) + 1;
    renderSeq.set(pageNum, seq);
    cancelRender(pageNum);
    const dpr = window.devicePixelRatio || 1;
    const page: PDFPageProxy = await pdf.getPage(pageNum);
    // A later call for this page started during the await: it renders, this one must not touch
    // the same canvas (pdf.js refuses two renders into one canvas).
    if (renderSeq.get(pageNum) !== seq) return;
    const viewport = page.getViewport({ scale: scale * dpr });

    let canvas = wrap.querySelector('canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      wrap.appendChild(canvas);
    }
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const cssW = `${Math.round(viewport.width / dpr)}px`;
    const cssH = `${Math.round(viewport.height / dpr)}px`;
    canvas.style.width = wrap.style.width = cssW;
    canvas.style.height = wrap.style.height = cssH;

    const task = page.render({ canvas, viewport });
    activeRenders.set(pageNum, task);
    try {
      await task.promise;
      canvas.dataset.scale = String(scale);
    } catch (err) {
      if ((err as { name?: string } | null)?.name !== 'RenderingCancelledException') throw err;
    } finally {
      if (activeRenders.get(pageNum) === task) activeRenders.delete(pageNum);
    }
  }

  // ── Lazy rendering ──────────────────────────────────────────────────────────
  const renderObserver = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        const wrap = target as HTMLElement;
        if (wrap.querySelector('canvas')?.dataset.scale !== String(currentScale)) {
          renderPage(Number(wrap.dataset.page), currentScale).catch((err: unknown) => {
            console.error(err);
          });
        }
      }
    },
    { root: viewer, rootMargin: RENDER_AHEAD },
  );
  for (const wrap of pageWraps) renderObserver.observe(wrap);

  // ── Page tracking ───────────────────────────────────────────────────────────
  function showPage(n: number): void {
    currentPage = n;
    pageNumInput.value = String(n);
    btnPrev.disabled = n <= 1;
    btnNext.disabled = n >= numPages;
  }

  // The page whose top edge is nearest the top of the visible area: reliable during free
  // scrolling and smooth scrolls alike. While a button-triggered scroll is in flight the
  // counter is left alone (it would flicker back to the old page); `scrollend` ends it, or
  // SCROLL_SETTLE_MS without a scroll event where `scrollend` does not exist (WebKit).
  function updatePageFromScroll(): void {
    let best = 1;
    let bestDist = Infinity;
    for (const wrap of pageWraps) {
      const dist = Math.abs(wrap.offsetTop - viewer.scrollTop);
      if (dist < bestDist) {
        bestDist = dist;
        best = Number(wrap.dataset.page);
      }
    }
    if (best !== currentPage) showPage(best);
  }
  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  function endNavigation(): void {
    clearTimeout(settleTimer);
    settleTimer = undefined;
    if (!isNavigating) return;
    isNavigating = false;
    updatePageFromScroll();
  }
  function endNavigationWhenQuiet(): void {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(endNavigation, SCROLL_SETTLE_MS);
  }
  viewer.addEventListener(
    'scroll',
    () => {
      if (isNavigating) endNavigationWhenQuiet();
      else updatePageFromScroll();
    },
    { passive: true },
  );
  viewer.addEventListener('scrollend', endNavigation);

  function scrollToPage(n: number): void {
    showPage(n);
    isNavigating = true;
    endNavigationWhenQuiet();
    pageWraps[n - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ── Zoom ────────────────────────────────────────────────────────────────────
  function applyScale(scale: number): void {
    currentScale = scale;
    for (const pageNum of [...activeRenders.keys()]) cancelRender(pageNum);
    for (const wrap of pageWraps) {
      const canvas = wrap.querySelector('canvas');
      if (canvas) canvas.dataset.scale = 'stale';
      // Observed again: the visible pages report at once and render at the new scale.
      renderObserver.unobserve(wrap);
      renderObserver.observe(wrap);
    }
  }

  function scaleOf(value: string): number {
    const page = firstPage.getViewport({ scale: 1 });
    const fitWidth = (viewer.clientWidth - FIT_MARGIN) / page.width;
    if (value === 'fit-width') return fitWidth;
    if (value === 'fit-page') {
      return Math.min(fitWidth, (viewer.clientHeight - FIT_MARGIN) / page.height);
    }
    return parseFloat(value);
  }

  function zoomStep(direction: 1 | -1): void {
    const next =
      direction > 0
        ? (ZOOM_STEPS.find((s) => s > currentScale + 0.01) ?? ZOOM_STEPS.at(-1)!)
        : ([...ZOOM_STEPS].reverse().find((s) => s < currentScale - 0.01) ?? ZOOM_STEPS[0]!);
    const match = [...zoomSelect.options].find((o) => Math.abs(parseFloat(o.value) - next) < 0.01);
    if (match) zoomSelect.value = match.value;
    applyScale(next);
  }

  zoomSelect.addEventListener('change', () => applyScale(scaleOf(zoomSelect.value)));
  byId('btn-zoom-in').addEventListener('click', () => zoomStep(1));
  byId('btn-zoom-out').addEventListener('click', () => zoomStep(-1));

  let wheelAccum = 0;
  document.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      wheelAccum += e.deltaY;
      if (Math.abs(wheelAccum) > WHEEL_STEP) {
        zoomStep(wheelAccum > 0 ? -1 : 1);
        wheelAccum = 0;
      }
    },
    { passive: false },
  );

  // ── Navigation ──────────────────────────────────────────────────────────────
  btnPrev.addEventListener('click', () => scrollToPage(currentPage - 1));
  btnNext.addEventListener('click', () => scrollToPage(currentPage + 1));
  pageNumInput.addEventListener('change', () => {
    scrollToPage(Math.max(1, Math.min(numPages, Number(pageNumInput.value) || 1)));
  });
  pageNumInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') pageNumInput.dispatchEvent(new Event('change'));
  });
  document.addEventListener('keydown', (e) => {
    if (e.target === pageNumInput) return;
    if ((e.key === 'ArrowLeft' || e.key === 'PageUp') && currentPage > 1) {
      scrollToPage(currentPage - 1);
    } else if ((e.key === 'ArrowRight' || e.key === 'PageDown') && currentPage < numPages) {
      scrollToPage(currentPage + 1);
    }
  });

  // Printing from the webview prints the viewer, not the PDF: the parent page opens the file
  // in the system viewer instead, where it prints at full vector quality.
  byId('btn-print').addEventListener('click', () => {
    window.parent.postMessage({ type: PRINT_PDF }, window.location.origin);
  });

  showPage(1);
  zoomSelect.value = String(INITIAL_SCALE);
  applyScale(INITIAL_SCALE);
}

const pdf = await openDocument();
if (pdf) await startViewer(pdf);
