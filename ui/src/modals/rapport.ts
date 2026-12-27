// SPDX-License-Identifier: AGPL-3.0-or-later

// MODAL: Rapport (opened from the Toetsen screen): the toets rapport, or for a PO the PO rapport
// (step 24), in the PDF viewer. Report data: src/domain/rapport.ts and po-rapport.ts; loading
// and compiling: src/services/rapport.ts. Converted from modals/rapport.js in step 24 (R-05);
// the RTTI uitleg moved to Instellingen (screens/instellingen/rtti-uitleg.ts).

import { toast } from '../shell/toast';
import { isPrintRequest } from '../utils/pdf-frame';
import { openModal } from '../shell/modals';
import { esc, type Dialog } from '../components/dialog';
import { renderWarningsHtml } from '../components/render-warnings';
import { tellingVan } from '../domain/onderwerp-resultaten';
import { isPo } from '../domain/po';
import { isTotalExam } from '../domain/total-exam';
import { skippedNoticeHtml } from './po-rapport-notice';
import { printName } from '../domain/print';
import type { Exam, Observatie } from '../domain/types';
import type { RenderedPdf } from '../bridge/api';
import { userMessage } from '../bridge/errors';
import { compilePoRapport, compileRapport } from '../services/rapport';
import { Store } from '../store';
import { laadVoorToetsen } from '../store/onderwerpen';
import { loadPoContext } from './po-scores';

/** What a render gives the viewer: the PDF (or why not), and the classes for the file name. */
interface Outcome {
  result: RenderedPdf | null;
  /** Why there is no PDF: a compile error (Typst's text) or a failed load. */
  error?: string;
  groupNames: (string | null | undefined)[];
  /** HTML above the PDF (the PO's students without a rapport, no block Onderwerpen). */
  notice?: string;
  /** Shown instead of a PDF when there is nothing to render. */
  empty?: string;
}

let printListener: ((e: MessageEvent) => void) | null = null;

function stopListening(): void {
  if (printListener) window.removeEventListener('message', printListener);
  printListener = null;
}

/** Saves a named copy of a render output in rapporten/ and opens it; toasts a failure. */
export async function printOutput(outputId: string, name: unknown): Promise<void> {
  if (Store.isGast()) {
    // Step 36 (user): a gast previews only; the PDF opens, nothing goes into rapporten/.
    try {
      await window.maatwerk.openPath(outputId);
    } catch (err) {
      toast(`Openen mislukt: ${userMessage(err)}`, 'error');
    }
    return;
  }
  try {
    await window.maatwerk.printPdf(
      outputId,
      name as Parameters<typeof window.maatwerk.printPdf>[1],
    );
  } catch (err) {
    toast(`Afdrukken mislukt: ${userMessage(err)}`, 'error');
  }
}

const ZONDER_ONDERWERPEN =
  '<p class="rapport-skipped">Het blok Onderwerpen staat niet in dit rapport: een lijst met onderwerpen kon niet worden gelezen. Sluit het venster en probeer het opnieuw.</p>';

/** What the block Onderwerpen needs; null for an exam without links, `leesbaar` false without a list. */
async function rapportOnderwerpen(exam: Exam, year: string) {
  if (isTotalExam(exam) || !exam.questions.some((q) => q.onderwerpen?.length)) return null;
  const [stand] = await laadVoorToetsen([{ exam, year }]);
  return {
    // Without a list its onderwerpen would all be unknown.
    leesbaar: stand!.compleet,
    onderwerpen: stand!.onderwerpen,
    telling: tellingVan(Store.getSchoolSync().secties?.[exam.subject ?? '']),
  };
}

async function toetsOutcome(exam: Exam, year: string, histogram: boolean): Promise<Outcome> {
  let groupNames: (string | null | undefined)[] = [];
  const api = {
    readJson: (relPath: string) => window.maatwerk.readJson(relPath),
    renderRapportPdf: (examId: string, students: unknown[], examInfo: Record<string, unknown>) => {
      // The group names of the students in the rapport, for the printed file name.
      groupNames = students.map((s) => (s as { group?: string } | null)?.group);
      // "Cijferhistogram weergeven" (decisions 166, 178): the template leaves out the histogram,
      // the ranking lines stay. Every render has its own output id, so nothing is cached.
      return window.maatwerk.renderRapportPdf(examId, students, {
        ...examInfo,
        show_histogram: histogram,
      });
    },
  };
  const blok = await rapportOnderwerpen(exam, year);
  const result = await compileRapport(exam, year, { Store, api }, blok?.leesbaar ? blok : null);
  return { result, groupNames, notice: blok && !blok.leesbaar ? ZONDER_ONDERWERPEN : '' };
}

async function poOutcome(exam: Exam, year: string): Promise<Outcome> {
  const ctx = await loadPoContext(exam.id, year);
  if (!ctx) return { result: null, groupNames: [], empty: 'Deze PO bestaat niet meer.' };
  if (!ctx.rubric)
    return {
      result: null,
      groupNames: [],
      empty: 'Deze PO heeft geen rubric, dus geen cijfers. Kies een rubric via PO bewerken.',
    };
  const observaties = (await Store.getObservaties(ctx.subject)) as Observatie[];
  // A herkansing or inhaal: who has no grade on the original counts as unplaced (review 24 m6).
  const original = exam.parent_id
    ? (Store.getExamsSync(year) as Exam[]).find((e) => e.id === exam.parent_id)
    : undefined;
  const { result, skipped, classes } = await compilePoRapport(
    { ...ctx, observaties, ...(original ? { original } : {}) },
    { renderPoRapportPdf: (...a) => window.maatwerk.renderPoRapportPdf(...a) },
  );
  return {
    result,
    groupNames: classes,
    notice: skippedNoticeHtml(skipped),
    empty:
      'Nog geen leerling van deze PO heeft een cijfer. Beoordeel eerst de projectgroepen via Scores invoeren.',
  };
}

/** Each render of a modal counts up; an older one that finishes late is dropped. */
let renderRun = 0;

/**
 * Compiles the rapport for `exam` and shows it in the PDF viewer inside `content`. While it
 * compiles the header shows the loading bar (decision 177) and the body a status text; a
 * re-render (the histogram checkbox) keeps the shown PDF under "Rapport wordt opnieuw gemaakt…"
 * (board 105). An error message on failure.
 */
async function showRapportPdf(
  content: HTMLElement,
  exam: Exam,
  year: string,
  dialog: Dialog | null,
  histogram = true,
): Promise<void> {
  const run = ++renderRun;
  const shown = content.querySelector('.rapport-pdf-frame');
  if (shown) {
    content.querySelector('.rapport-busy')?.remove();
    content.insertAdjacentHTML(
      'beforeend',
      '<div class="rapport-busy" role="status"><span>Rapport wordt opnieuw gemaakt…</span></div>',
    );
  } else {
    content.innerHTML =
      '<div class="rapport-spinner" role="status">Rapport wordt gegenereerd…</div>';
  }
  dialog?.setLoading(true);

  let outcome: Outcome;
  try {
    outcome = isPo(exam) ? await poOutcome(exam, year) : await toetsOutcome(exam, year, histogram);
  } catch (err) {
    outcome = { result: null, error: userMessage(err), groupNames: [] };
  }
  // The user may have navigated away / closed the modal, or asked for another render meanwhile.
  if (!content.isConnected || run !== renderRun) return;
  dialog?.setLoading(false);

  const { result } = outcome;
  if (outcome.error !== undefined) {
    content.innerHTML = `<pre class="hint rapport-error">${esc(outcome.error)}</pre>`;
    toast('Compilatiefout bij het genereren van het rapport.', 'error');
    return;
  }
  if (!result) {
    content.innerHTML = `${outcome.notice ?? ''}<p class="hint">${esc(outcome.empty ?? '')}</p>`;
    return;
  }

  // The bridge turns the output ID into a URL the viewer iframe can load
  // (the reference used 'file:///' + path, which a webview cannot load).
  const pdfUrl = window.maatwerk.pdfUrl(result.pdfPath);
  const outputId = result.pdfPath;
  const viewerSrc = `pdf-viewer.html?file=${encodeURIComponent(pdfUrl)}`;
  content.innerHTML = `${outcome.notice ?? ''}${renderWarningsHtml(result.warnings)}<iframe class="rapport-pdf-frame" src="${viewerSrc}"></iframe>`;

  // The embedded PDF viewer's "Afdrukken" button (postMessage): a named copy in
  // rapporten/<schooljaar>/, opened in the system viewer (ADR-0002 section 9).
  const name = printName('Rapport', year, exam, outcome.groupNames);
  stopListening();
  printListener = (e) => {
    if (isPrintRequest(e)) void printOutput(outputId, name);
  };
  window.addEventListener('message', printListener);

  toast('Rapport gegenereerd.', 'success');
}

/** Opens the rapport for one exam or PO in a modal overlay (used from the Toetsen screen). */
export function openRapportModal(examId: string, year: string): void {
  const exam = (Store.getExamsSync(year) as Exam[]).find((e) => e.id === examId);
  if (!exam) return;
  // "Cijferhistogram weergeven" (decision 166, board 105): checked for every new rapport, not
  // remembered. The PO rapport has no histogram, so no checkbox (decision 178).
  const toggle = isPo(exam)
    ? ''
    : `<label class="rapport-hist-toggle"><input type="checkbox" checked data-rapport-histogram> Cijferhistogram weergeven</label>`;
  const dialog = openModal({
    key: 'rapport',
    title: `Rapport: ${exam.title}`,
    subtitle: `Jaarlaag ${exam.jaarlaag} · ${year}`,
    className: 'modal-pdf',
    fixedHeight: true,
    headerActionsHtml: toggle,
    body: '<div class="rapport-modal-content"></div>',
    onShow: null,
    onClose: stopListening,
  });
  const content = dialog.body.querySelector('.rapport-modal-content') as HTMLElement;
  const box = dialog.el.querySelector<HTMLInputElement>('[data-rapport-histogram]');
  box?.addEventListener(
    'change',
    () => void showRapportPdf(content, exam, year, dialog, box.checked),
  );
  void showRapportPdf(content, exam, year, dialog);
}
