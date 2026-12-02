// SPDX-License-Identifier: AGPL-3.0-or-later

// The live preview (step 8b; split from editor-init.js in step 44b). One compile session in
// Rust: every edit goes to it at once (it debounces and compiles the latest), results come
// back as `maatwerk-editor-update` with only the changed pages. Diagnostics go to CodeMirror's
// lint, the vragen to the panel; the preview follows the cursor and a click in it moves the
// cursor (replaces the old `<__maatwerk_cursor>` marker, ADR-0002 section 12).

import type {
  EditorClickJump,
  EditorCursorJump,
  EditorUpdateEvent,
  EditorVragen,
} from '../bridge/bindings';
import {
  type LiveHost,
  clickPoint,
  diagnosticsText,
  patchPages,
  renderVragen,
  showDiagnostics,
  showPoint,
  unmarkedWarnings,
  vragenSummary,
} from '../editor-live';
import { callEditor, onAppMessage } from './bridge';
import { editor, reveal } from './files';
import type { EditorFile } from './protocol';
import { setAbandoned, setCompiling, setRenderError, setRenderWarnings, setStatus } from './status';

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const PT_TO_PX = 96 / 72;
/** A4 width in pt, for a page without a viewBox. */
const A4_WIDTH_PT = 595.28;
const FIT_MARGIN = 32;
const WHEEL_STEP = 50;
/**
 * Compiles run without delay, so half-typed code (`#vraag(`) fails for a moment: new errors
 * are shown only after this long without typing, while a good result clears them at once
 * (user, 2026-11-01).
 */
const ERROR_DELAY_MS = 500;
const CURSOR_SYNC_MS = 250;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

const svgViewer = byId('svg-viewer');

// ── Zoom ──────────────────────────────────────────────────────────────────────
let zoomMode: 'fit' | 'fixed' = 'fit'; // 'fit': the page width
let zoomScale = 1;

function pageWidthPx(pageEl: Element): number {
  const vb = pageEl.querySelector('svg')?.viewBox?.baseVal;
  return (vb?.width || A4_WIDTH_PT) * PT_TO_PX;
}

function applyZoom(): void {
  const pages = [...svgViewer.querySelectorAll<HTMLElement>('.svg-page')];
  const first = pages[0];
  if (!first) return;
  if (zoomMode === 'fit') {
    zoomScale = Math.max(0.1, (svgViewer.clientWidth - FIT_MARGIN) / pageWidthPx(first));
  }
  for (const page of pages) page.style.width = `${pageWidthPx(page) * zoomScale}px`;
  byId('pv-zoom-label').textContent = `${Math.round(zoomScale * 100)}%`;
}

/** The layout changed (divider, AI panel): a fitted preview fits again. */
export function refit(): void {
  if (zoomMode === 'fit') applyZoom();
}

function zoomStep(dir: 1 | -1): void {
  zoomScale =
    dir > 0
      ? (ZOOM_STEPS.find((s) => s > zoomScale + 0.01) ?? ZOOM_STEPS.at(-1)!)
      : ([...ZOOM_STEPS].reverse().find((s) => s < zoomScale - 0.01) ?? ZOOM_STEPS[0]!);
  zoomMode = 'fixed';
  applyZoom();
}

// ── Session and compile status ────────────────────────────────────────────────
let session: number | null = null;
let lastSent = 0; // the newest generation handed to the session
let editSeq = 0; // edits sent, also those whose generation is not known yet
let previewGeneration: number | null = null;
let lastUpdate: EditorUpdateEvent | null = null;
// F-05: compiling while an edit is on its way or its result has not come back.
let inFlight = 0;
let lastResult = 0; // the newest generation a result came back for
let gotResult = false; // the pill says "Laden…" until the first compile result
let errorTimer: ReturnType<typeof setTimeout> | undefined;
let lastEditAt = 0;
let cursorTimer: ReturnType<typeof setTimeout> | undefined;

export function currentSession(): number | null {
  return session;
}

export function setSession(id: number): void {
  session = id;
}

function updateCompiling(): void {
  setCompiling(session !== null && (inFlight > 0 || lastSent > lastResult));
}

/** Hands the text of `file` to the compile session. */
export function sendText(file: EditorFile, text: string): void {
  if (session === null) return;
  editSeq += 1;
  inFlight += 1;
  updateCompiling();
  callEditor<number>('editorUpdate', session, file, text)
    .then((g) => (lastSent = Math.max(lastSent, g)))
    .catch((err: Error) => setStatus('Fout bij renderen', err.message))
    .finally(() => {
      inFlight -= 1;
      updateCompiling();
    });
}

/** An edit: an error shown later would be of older text, the next result decides. */
export function noteEdit(): void {
  lastEditAt = performance.now();
  clearTimeout(errorTimer);
}

/** Compiles again from disk (an image changed under the same name, review 8a m3). */
export function refreshPreview(onError?: (err: Error) => void): void {
  if (session === null) return;
  callEditor('editorRefresh', session).catch((err: Error) => onError?.(err));
}

/** The editor's own copy of `file` is dropped: the session reads it from disk again. */
export function forgetFile(file: EditorFile): void {
  if (session !== null) callEditor('editorUnset', session, file).catch(() => {});
}

/** Errors in the last result (the AI asks before it changes erroneous text). */
export function errorCount(): number {
  return lastUpdate ? lastUpdate.diagnostics.filter((d) => d.severity === 'error').length : 0;
}

export const liveHost: LiveHost = {
  session: () => session,
  file: () => editor.current,
  call: (method, ...args) => callEditor(method, ...args),
  reveal: (file, from, to) => void reveal(file, from, to),
};

/** The last result's diagnostics on the file shown. */
export function applyDiagnostics(): void {
  if (!editor.view || !lastUpdate) return;
  showDiagnostics(editor.view, lastUpdate.diagnostics, editor.current);
  const rest = lastUpdate.ok ? unmarkedWarnings(lastUpdate.diagnostics, editor.current) : [];
  setRenderWarnings(rest.length ? { count: rest.length, details: diagnosticsText(rest) } : null);
}

function showCompileResult(u: EditorUpdateEvent): void {
  clearTimeout(errorTimer);
  errorTimer = undefined;
  const show = () => {
    lastUpdate = u;
    applyDiagnostics();
    // The compile error of the current text; an action error (a failed save) stays apart.
    setRenderError(
      u.diagnostics.some((d) => d.severity === 'error') ? diagnosticsText(u.diagnostics) : null,
    );
  };
  if (u.ok) {
    show();
    return;
  }
  errorTimer = setTimeout(show, Math.max(0, lastEditAt + ERROR_DELAY_MS - performance.now()));
}

function applyUpdate(u: EditorUpdateEvent): void {
  if (!gotResult) {
    gotResult = true;
    setStatus('');
  }
  lastResult = Math.max(lastResult, u.generation);
  setAbandoned(u.abandoned ?? 0);
  updateCompiling();
  const placeholder = byId('pdf-placeholder');
  if (u.pages.length || u.pageCount !== svgViewer.querySelectorAll('.svg-page').length) {
    patchPages(svgViewer, u);
    if (u.pageCount > 0) {
      placeholder.style.display = 'none';
      svgViewer.style.display = '';
    }
    applyZoom();
  }
  // No good compile yet (the opdracht had an error when it was opened).
  if (u.previewGeneration === null) {
    placeholder.textContent = u.ok
      ? 'Bezig met renderen…'
      : 'Nog geen voorbeeld: de opdracht bevat een fout (zie "Fout bij renderen" bovenaan).';
  }
  previewGeneration = u.previewGeneration;
  // Positions refer to the text of this generation: newer edits are on their way.
  if (u.generation >= lastSent) showCompileResult(u);
  if (u.vragen) showVragen(u.vragen);
  if (u.ok && editor.view?.hasFocus) void syncPreviewToCursor();
}

// ── Cursor <-> preview ────────────────────────────────────────────────────────

/**
 * A jump answer fits the text on screen only when no edit went out since the question and the
 * preview is of the newest text (review 8b m2).
 */
function jumpFits<J extends { generation: number }>(j: J | null, seq: number): j is J {
  return !!j && seq === editSeq && j.generation === previewGeneration && j.generation >= lastSent;
}

async function syncPreviewToCursor(): Promise<void> {
  const view = editor.view;
  if (session === null || !view) return;
  const seq = editSeq;
  const j = await callEditor<EditorCursorJump | null>(
    'editorJumpFromCursor',
    session,
    editor.current,
    view.state.selection.main.head,
  ).catch(() => null);
  const point = jumpFits(j, seq) ? j.points[0] : undefined;
  if (point) showPoint(svgViewer, point);
}

export function scheduleCursorSync(): void {
  clearTimeout(cursorTimer);
  cursorTimer = setTimeout(() => void syncPreviewToCursor(), CURSOR_SYNC_MS);
}

// ── Vragen panel ──────────────────────────────────────────────────────────────
const vragenBtn = byId('pv-vragen');
const vragenPanel = byId('vragen-panel');

function showVragen(v: EditorVragen): void {
  vragenBtn.textContent = vragenSummary(v);
  vragenBtn.classList.toggle('has-checks', v.checks.length > 0);
  vragenBtn.style.display = '';
  renderVragen(vragenPanel, v, (item) =>
    showPoint(svgViewer, { page: item.page, x: 0, y: item.y }, true),
  );
}

/** The preview's own controls and the update messages; called once. */
export function wirePreview(): void {
  byId('pv-zoom-in').addEventListener('click', () => zoomStep(1));
  byId('pv-zoom-out').addEventListener('click', () => zoomStep(-1));
  byId('pv-fit-width').addEventListener('click', () => {
    zoomMode = 'fit';
    applyZoom();
  });
  new ResizeObserver(refit).observe(svgViewer);

  // Ctrl+scroll: accumulated, so a trackpad gesture counts as one step.
  let wheelAccum = 0;
  svgViewer.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      wheelAccum += e.deltaY;
      if (Math.abs(wheelAccum) > WHEEL_STEP) {
        zoomStep(wheelAccum < 0 ? 1 : -1);
        wheelAccum = 0;
      }
    },
    { passive: false },
  );

  // Preview -> source: a click in the preview puts the cursor on what was clicked.
  svgViewer.addEventListener('click', async (e) => {
    if ((e.target as Element).closest('a')) e.preventDefault(); // links must not navigate
    const point = clickPoint(e);
    if (!point || session === null) return;
    const seq = editSeq;
    const j = await callEditor<EditorClickJump | null>(
      'editorJumpFromClick',
      session,
      point.page,
      point.x,
      point.y,
    ).catch(() => null);
    if (!jumpFits(j, seq)) return;
    if (j.file !== null) void reveal(j.file, j.offset ?? 0);
    else if (j.point) showPoint(svgViewer, j.point, true);
  });

  vragenBtn.addEventListener('click', () => {
    const open = vragenPanel.style.display === 'none';
    vragenPanel.style.display = open ? '' : 'none';
    vragenBtn.setAttribute('aria-expanded', String(open));
  });

  onAppMessage((data) => {
    const msg = data as { type?: string; update?: EditorUpdateEvent } | null;
    if (msg?.type !== 'maatwerk-editor-update' || !msg.update) return;
    if (msg.update.session !== session) return;
    applyUpdate(msg.update);
  });
}
