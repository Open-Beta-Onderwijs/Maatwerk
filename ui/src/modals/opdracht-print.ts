// SPDX-License-Identifier: AGPL-3.0-or-later

// MODAL: Opdracht afdrukken (0.23.1 hotfix), from the print button on the Opdrachten tab: one copy
// of the opdracht without the student block (`mode: 'plain'`, `maatwerk-main 3`), in the PDF
// viewer. "Met antwoorden" renders it again with the upside-down answers. The viewer's
// "Openen in PDF-viewer" opens the rendered PDF in the system viewer; no copy is saved in
// rapporten/ (there is no toets or class to name it after).

import { openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { isPrintRequest } from '../utils/pdf-frame';
import { esc } from '../components/dialog';
import { renderWarningsHtml } from '../components/render-warnings';
import type { Opdracht } from '../domain/types';
import type { RenderedBatch } from '../bridge/api';
import { userMessage } from '../bridge/errors';
import { versionName } from '../domain/versies';

/** The batch job for one plain copy of `opdracht`. */
function plainJob(opdracht: Pick<Opdracht, 'id' | 'naam' | 'versie'>) {
  return {
    key: opdracht.id,
    opdrachtId: opdracht.id,
    label: versionName(opdracht),
    mode: 'plain' as const,
    header: { title: versionName(opdracht) },
  };
}

/** Opens the print view of one opdracht. */
export function openOpdrachtPrintModal(opdracht: Opdracht): void {
  let pdfPath: string | null = null;
  // A newer render (the checkbox toggled while compiling) wins.
  let run = 0;

  const onMessage = (e: MessageEvent) => {
    if (!isPrintRequest(e) || !pdfPath) return;
    window.maatwerk
      .openPath(pdfPath)
      .catch((err) => toast(`Openen mislukt: ${userMessage(err)}`, 'error'));
  };
  window.addEventListener('message', onMessage);

  const dialog = openModal({
    key: 'opdracht-print',
    title: `Opdracht afdrukken: ${versionName(opdracht)}`,
    subtitle: 'Zonder leerling, klas en observaties',
    className: 'modal-pdf',
    fixedHeight: true,
    headerActionsHtml: `<label class="og-inline-check"><input type="checkbox" data-action="op-answers" /> Met antwoorden</label>`,
    body: '<div class="rapport-modal-content"></div>',
    onShow: null,
    onClose: () => window.removeEventListener('message', onMessage),
  });
  const content = dialog.body.querySelector<HTMLElement>('.rapport-modal-content')!;
  const answers = dialog.el.querySelector<HTMLInputElement>('[data-action="op-answers"]')!;

  const render = async () => {
    const mine = ++run;
    pdfPath = null;
    content.innerHTML =
      '<div class="rapport-spinner" role="status">Opdracht wordt gegenereerd…</div>';
    dialog.setLoading(true); // the header bar (decision 177)
    let res: RenderedBatch;
    try {
      res = await window.maatwerk.renderAssignmentBatch([plainJob(opdracht)], {
        includeAnswers: answers.checked,
        duplex: false,
        outputName: 'opdracht.pdf',
      });
    } catch (e) {
      if (mine !== run || !content.isConnected) return;
      dialog.setLoading(false);
      content.innerHTML = `<pre class="hint rapport-error">${esc(userMessage(e))}</pre>`;
      toast('Fout bij het genereren van de opdracht.', 'error');
      return;
    }
    if (mine !== run || !content.isConnected) return;
    dialog.setLoading(false);
    pdfPath = res.pdfPath;
    const pdfUrl = window.maatwerk.pdfUrl(res.pdfPath);
    content.innerHTML = `${renderWarningsHtml(res.warnings)}<iframe class="rapport-pdf-frame" src="pdf-viewer.html?file=${encodeURIComponent(pdfUrl)}"></iframe>`;
  };

  answers.addEventListener('change', () => void render());
  void render();
}
