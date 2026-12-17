// SPDX-License-Identifier: AGPL-3.0-or-later

// MODAL: Rubric afdrukken (step 51, decision 129), from the rubric card's ⋮ menu: the empty
// rubric (the PO rapport's categories part without scores, `render_rubric` in rapport-po.typ) in
// the PDF viewer. The viewer's "Afdrukken" saves a named copy in rapporten/<schooljaar>/ and opens
// it, as for a rapport (`printOutput`; a gast only opens it).

import { userMessage } from '../bridge/errors';
import { esc } from '../components/dialog';
import { renderWarningsHtml } from '../components/render-warnings';
import type { Rubric } from '../domain/rubric';
import { buildRubricPrintData, rubricPrintName } from '../domain/rubric-print';
import { openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { Store } from '../store';
import { isPrintRequest } from '../utils/pdf-frame';
import { printOutput } from './rapport';

/** Opens the print view of one rubric. */
export function openRubricPrintModal(rubric: Rubric): void {
  let pdfPath: string | null = null;
  const name = rubricPrintName(rubric, Store.getConfigSync().activeYear);
  const onMessage = (e: MessageEvent) => {
    if (isPrintRequest(e) && pdfPath) void printOutput(pdfPath, name);
  };
  window.addEventListener('message', onMessage);

  const dialog = openModal({
    key: 'rubric-print',
    title: `Rubric afdrukken: ${rubric.naam || 'Naamloze rubric'}`,
    subtitle: 'Zonder scores, om uit te delen aan het begin van een PO',
    className: 'modal-pdf',
    fixedHeight: true,
    body: '<div class="rapport-modal-content"></div>',
    onShow: null,
    onClose: () => window.removeEventListener('message', onMessage),
  });
  const content = dialog.body.querySelector<HTMLElement>('.rapport-modal-content')!;
  content.innerHTML = '<div class="rapport-spinner" role="status">Rubric wordt gegenereerd…</div>';
  dialog.setLoading(true); // the header bar (decision 177)

  void (async () => {
    try {
      const res = await window.maatwerk.renderRubricPdf(
        buildRubricPrintData(rubric) as unknown as Record<string, unknown>,
      );
      if (!content.isConnected) return;
      dialog.setLoading(false);
      pdfPath = res.pdfPath;
      const viewerSrc = `pdf-viewer.html?file=${encodeURIComponent(window.maatwerk.pdfUrl(res.pdfPath))}`;
      content.innerHTML = `${renderWarningsHtml(res.warnings)}<iframe class="rapport-pdf-frame" src="${viewerSrc}"></iframe>`;
    } catch (err) {
      if (!content.isConnected) return;
      dialog.setLoading(false);
      content.innerHTML = `<pre class="hint rapport-error">${esc(userMessage(err))}</pre>`;
      toast('Compilatiefout bij het genereren van de rubric.', 'error');
    }
  })();
}
