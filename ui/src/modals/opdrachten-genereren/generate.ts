// SPDX-License-Identifier: AGPL-3.0-or-later

// Generating the opdrachten (one block per student, each on an odd page) or the answer key, and
// showing the PDF. A failed batch lists every failed opdracht (T23).

import { countText } from '../../domain/format';
import type { Dialog } from '../../components/dialog';
import { esc } from '../../utils/html';
import { toast } from '../../shell/toast';
import type { BatchJob, RenderedBatch } from '../../bridge/api';
import { userMessage } from '../../bridge/errors';
import { printName } from '../../domain/print';
import type { Opdracht } from '../../domain/types';
import { renderWarningsHtml } from '../../components/render-warnings';
import { Store } from '../../store';
import { includedStudents, type OgState } from './state';
import { renderSummary } from './lists';
import { FIX_ERRORS_TEXT } from '../../editor/ai/model';
import { openEditor } from '../editor';
import { failureView, fixProvider, forAi, parseBatchFailures } from './failures';
import { fullName } from '../../domain/ids';
import { versionName } from '../../domain/versies';

export type GenerateKind = 'student' | 'key';

function studentJobs(state: OgState): BatchJob[] {
  const { exam } = state;
  return includedStudents(state).flatMap(({ student, group, items }) =>
    items.map(({ opdracht, obs }) => ({
      key: String(student.id),
      opdrachtId: opdracht.id,
      label: versionName(opdracht),
      mode: 'student' as const,
      header: {
        title: versionName(opdracht),
        student: fullName(student),
        group: group?.name ?? '',
        exam: exam.title ?? '',
        observaties: obs.map((o) => ({ icon: o.icon ?? '', name: o.naam ?? '' })),
      },
    })),
  );
}

function answerKeyJobs(state: OgState): BatchJob[] {
  const seen = new Map<string, Opdracht>();
  for (const { items } of includedStudents(state)) {
    for (const { opdracht } of items) seen.set(opdracht.id, opdracht);
  }
  return [...seen.values()]
    .sort((a, b) => versionName(a).localeCompare(versionName(b), 'nl'))
    .map((o) => ({
      key: o.id,
      opdrachtId: o.id,
      label: versionName(o),
      mode: 'answers' as const,
      header: { title: versionName(o) },
    }));
}

/**
 * The result view's footer (decision 168, board 107): "← Terug naar koppelingen" left (disabled
 * while generating), the status in --muted and Sluiten right.
 */
function resultFooter(busy: boolean, status: string): string {
  return `
    <button type="button" class="btn btn--secondary" data-action="og-back" data-align="start"${busy ? ' disabled' : ''}>← Terug naar koppelingen</button>
    <span class="og-status muted" role="status">${esc(status)}</span>
    <button type="button" class="btn btn--primary" data-action="og-close"${busy ? ' disabled' : ''}>Sluiten</button>`;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Runs the batch and shows the result view. `save` stores the coupling first (so the PDF and the
 * saved links agree). While it runs: a determinate bar in the window and on the header's rule
 * (decision 168), "x van n opdrachten" in the footer.
 */
export async function generate(
  el: HTMLElement,
  dialog: Dialog,
  state: OgState,
  year: string,
  kind: GenerateKind,
  save: () => Promise<void>,
): Promise<void> {
  if (state.busy) return;
  const jobs = kind === 'key' ? answerKeyJobs(state) : studentJobs(state);
  const missing = jobs.filter((j) => !j.opdrachtId);
  if (missing.length) {
    toast(`Opdracht "${missing[0]!.label}" heeft geen Typst-bestand.`, 'error');
    return;
  }
  if (!jobs.length) return;

  state.busy = true;
  renderSummary(el, state);
  await save();

  const settings = el.querySelector<HTMLElement>('.og-settings')!;
  const result = el.querySelector<HTMLElement>('.og-result')!;
  const content = el.querySelector<HTMLElement>('.og-result-content')!;
  settings.hidden = true;
  result.hidden = false;

  const what = kind === 'key' ? 'Antwoordsleutel' : 'Opdrachten';
  const total = jobs.length;
  const counted = (done: number) => `${done} van ${plural(total, 'opdracht', 'opdrachten')}`;
  dialog.setFooterHtml(resultFooter(true, counted(0)));
  dialog.setProgress(0);
  content.innerHTML = `
    <div class="og-progress-view" role="status">
      <div class="og-progress-track"><div class="og-progress-fill"></div></div>
      <span>${kind === 'key' ? 'De antwoordsleutel wordt gemaakt…' : 'Opdrachten worden gemaakt…'} <b class="og-progress-count">0 / ${total}</b></span>
      <span class="og-progress-hint">Je kunt dit venster open laten; Maatwerk meldt het als het klaar is.</span>
    </div>`;
  const fill = content.querySelector<HTMLElement>('.og-progress-fill')!;
  const countEl = content.querySelector('.og-progress-count')!;
  const offProgress = window.maatwerk.onAssignmentProgress(({ done, total: n }) => {
    if (!fill.isConnected) return;
    const frac = n ? done / n : 0;
    fill.style.width = `${Math.round(frac * 100)}%`;
    countEl.textContent = `${done} / ${n}`;
    dialog.setProgress(frac);
    const status = el.querySelector('.og-status');
    if (status) status.textContent = `${done} van ${plural(n, 'opdracht', 'opdrachten')}`;
  });

  let res: RenderedBatch | null = null;
  let error = '';
  try {
    res = await window.maatwerk.renderAssignmentBatch(jobs, {
      includeAnswers: state.includeAnswers,
      duplex: kind !== 'key',
      outputName: kind === 'key' ? 'antwoordsleutel.pdf' : 'opdrachten.pdf',
    });
  } catch (e) {
    error = userMessage(e);
  } finally {
    offProgress();
    state.busy = false;
  }
  if (!el.isConnected) return;
  dialog.setProgress(null);
  dialog.setFooterHtml(
    resultFooter(
      false,
      res
        ? `${plural(total, 'opdracht', 'opdrachten')} · ${plural(res.pages, 'pagina', "pagina's")}`
        : 'Niet gelukt',
    ),
  );
  renderSummary(el, state);

  if (!res) {
    toast(`Fout bij het genereren van de ${what.toLowerCase()}.`, 'error');
    const failures = parseBatchFailures(error, jobs);
    if (!failures) {
      content.innerHTML = `<pre class="hint rapport-error">${esc(error)}</pre>`;
      return;
    }
    // Step 32c (board 63, decision 75): per opdracht, with "Laat AI dit oplossen".
    const user = Store.getActiveUser() as { id?: string } | null;
    const provider = await fixProvider(window.maatwerk.ai, user?.id ?? null);
    if (!el.isConnected) return;
    const opdracht = (id: string) =>
      (Store.getOpdrachtenSync() as Opdracht[]).find((o) => o.id === id) ?? null;
    content.replaceChildren(
      failureView(failures, {
        provider,
        fixWithAi(f, p) {
          const o = opdracht(f.opdrachtId);
          if (!o) return toast('Deze opdracht bestaat niet meer.', 'error');
          dialog.close();
          // Filled, not sent: the teacher sends it (decision 75). The batch is rerun by hand.
          openEditor(o, {
            provider: p.key,
            message: FIX_ERRORS_TEXT,
            starter: 'fixErrors',
            attachments: [
              {
                name: 'Foutmelding genereren.txt',
                text: `Fout in opdracht "${f.label}":\n\n${forAi(f)}`,
              },
            ],
            send: false,
          });
        },
        openInEditor(f) {
          const o = opdracht(f.opdrachtId);
          if (!o) return toast('Deze opdracht bestaat niet meer.', 'error');
          dialog.close();
          openEditor(o);
        },
      }),
    );
    return;
  }

  // Every run gets a new output ID, so pdfUrl() returns a fresh URL.
  const pdfUrl = window.maatwerk.pdfUrl(res.pdfPath);
  content.innerHTML = `${renderWarningsHtml(res.warnings)}<iframe class="rapport-pdf-frame" src="pdf-viewer.html?file=${encodeURIComponent(pdfUrl)}"></iframe>`;
  state.printPath = res.pdfPath;
  state.printName = printName(
    what,
    year,
    state.exam,
    includedStudents(state).map(({ group }) => group?.name),
  );
  toast(`${what} gegenereerd (${countText(res.pages, 'pagina', "pagina's")}).`, 'success');
}
