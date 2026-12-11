// SPDX-License-Identifier: AGPL-3.0-or-later

// The PO overview modal (F-24; design spec 4.14, board 43): tabs Resultaten (Per klas / Per
// projectgroep), Cijferverdeling, Boxplot, Categorieën and Observaties, each rendered when first
// opened. Opened from "Overzicht openen" on a PO card; a PO herkansing opens it for its own
// attempt. The verzameloverzicht (F-32, decision 86; the Verzamelkaart) is the same modal over the
// attempt that counts per student (the best grade), with the I/H dot right of the grade; every tab
// stays on, as all attempts share the rubric and the observaties (user 2026-11-22).

import {
  closeModal,
  modalRefresher,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../../shell/modals';
import type { Dialog } from '../../components/dialog';
import { skelBlock, skelRegion, skelRows } from '../../components/skeleton';
import { checkRubric, totalsText } from '../../domain/rubric';
import { bestAttemptMany } from '../../domain/attempts';
import type { Exam, Observatie } from '../../domain/types';
import { applyStyleData } from '../../utils/style-data';
import { examBadgeHtml, examFailsText, peersInView } from '../../overview/common';
import { keepNameColumnFitted } from '../../overview/fit-name';
import { clickedHistStep, type HistStep } from '../../overview/histogram';
import { installGradeTips } from '../../overview/tooltip';
import { Store } from '../../store';
import { loadPoContext, type PoContext } from '../po-scores';
import { openProfielModal } from '../profile';
import { allHistHtml, boxHtml, categorieenHtml, observatiesHtml, verdelingHtml } from './charts';
import { buildPoModel, gradesOf, type PoModel } from './model';
import { poCellTip, resultatenHtml, type PoView } from './resultaten';

type TabId = 'resultaten' | 'cijferverdeling' | 'boxplot' | 'categorieen' | 'observaties';

const TABS: { id: TabId; label: string }[] = [
  { id: 'resultaten', label: 'Resultaten' },
  { id: 'cijferverdeling', label: 'Cijferverdeling' },
  { id: 'boxplot', label: 'Boxplot' },
  { id: 'categorieen', label: 'Categorieën' },
  { id: 'observaties', label: 'Observaties' },
];

function subtitle(m: PoModel, year: string): string {
  const parts = [`Jaarlaag ${m.exam.jaarlaag ?? ''}`, year];
  if (m.rubric)
    parts.push(`rubric ${m.rubric.naam}`, totalsText(checkRubric(m.rubric).totals, 'card'));
  const g = m.groups.length;
  parts.push(`${g} ${g === 1 ? 'projectgroep' : 'projectgroepen'}`);
  parts.push(`${m.placed.length} ${m.placed.length === 1 ? 'leerling' : 'leerlingen'}`);
  // Decision 195 (user, 2026-12-11): the fails of the placed students, as the exam overview.
  const fails = examFailsText(gradesOf(m.placed));
  if (fails) parts.push(fails);
  return parts.join(' · ');
}

export async function openPoOverviewModal(
  examId: string,
  year: string,
  initialTab: TabId = 'resultaten',
  initialView: PoView = 'klas',
  isSummary = false,
  prefetched?: PoContext,
): Promise<void> {
  // With prefetched data (a refresh) nothing is awaited before openModal (review 43 M1).
  const ctx = prefetched ?? (await loadPoContext(examId, year, { withResits: isSummary }));
  if (!ctx) return;
  const resits = isSummary ? (Store.getResitsSync(examId, year) as Exam[]) : [];
  const attempts = [ctx.exam, ...resits];
  const best = new Map<string, Exam>();
  if (isSummary) {
    const ids = [...ctx.records.keys()];
    bestAttemptMany(
      ids.map((id) => ctx.records.get(id)),
      attempts,
    ).forEach((b, i) => {
      if (b) best.set(ids[i]!, b.exam);
    });
  }
  const model = buildPoModel({
    exam: ctx.exam,
    rubric: ctx.rubric,
    students: ctx.students,
    records: ctx.records,
    classTag: ctx.classTag,
    name: ctx.name,
    results: (rec, attempt) => Store.examResults(rec, attempt),
    ...(isSummary ? { summary: { resits, best } } : {}),
  });
  const allObs = Store.getObservatiesSync() as Observatie[];
  let view: PoView = initialView;
  let step: HistStep = 0.5;
  const rendered = new Set<TabId>();
  let root: HTMLElement | null = null;

  const panes = TABS.map(
    (t) =>
      `<div class="tab-pane po-ov-pane${t.id === initialTab ? '' : ' hidden'}" id="tab-${t.id}" role="tabpanel">` +
      skelRegion(
        t.id === 'resultaten'
          ? `<div class="ov-stack">${skelRows(10, 30)}</div>`
          : `<div class="ov-stack">${skelBlock(240)}${skelBlock(180)}</div>`,
      ) +
      `</div>`,
  ).join('');

  function render(tab: TabId, force = false) {
    if (!root || (rendered.has(tab) && !force)) return;
    const pane = root.querySelector<HTMLElement>(`#tab-${tab}`);
    if (!pane) return;
    rendered.add(tab);
    if (tab === 'resultaten') {
      pane.innerHTML = resultatenHtml(model, view);
      keepNameColumnFitted(pane);
    } else if (tab === 'cijferverdeling') pane.innerHTML = verdelingHtml(model, step);
    else if (tab === 'boxplot') pane.innerHTML = boxHtml(model);
    else if (tab === 'categorieen') pane.innerHTML = categorieenHtml(model);
    else pane.innerHTML = observatiesHtml(model, allObs);
    applyStyleData(pane);
  }

  function show(tab: TabId) {
    root
      ?.querySelectorAll<HTMLElement>('.po-ov-pane')
      .forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tab}`));
    render(tab);
  }

  const { exam } = ctx;
  const dialog = openModal({
    key: 'po-overview',
    leadHtml: exam.volgnummer ? examBadgeHtml(exam) : '',
    title: exam.title ?? '',
    badge: exam.type === 'pta' ? 'SE · praktische opdracht' : 'Praktische opdracht',
    subtitle: subtitle(model, year),
    size: 'xl',
    fixedHeight: true,
    grow: true,
    className: 'modal-po-overview',
    tabs: TABS,
    activeTab: initialTab,
    body: panes,
    onTab: (id: string) => show(id as TabId),
    onShow: (el: HTMLElement, dlg: Dialog) => {
      root = el;
      // Removed with the modal, also when a refresh replaces it (review 29 n4).
      dlg.onCleanup(installGradeTips(el, (key) => poCellTip(model, allObs, key)));
      el.addEventListener('click', (e) => {
        const t = e.target as HTMLElement;
        const name = t.closest<HTMLElement>('[data-action="open-student-from-po"]');
        if (name?.dataset.id) {
          const peers = peersInView(name, 'open-student-from-po', (id) => ctx.students.get(id));
          void openProfielModal(name.dataset.id, peers);
          return;
        }
        const v = t.closest<HTMLElement>('.po-ov-view');
        if (v && v.dataset.view !== view) {
          view = v.dataset.view === 'groep' ? 'groep' : 'klas';
          render('resultaten', true);
          return;
        }
        const clicked = clickedHistStep(t);
        if (clicked) {
          step = clicked;
          const host = el.querySelector<HTMLElement>('.po-ov-hist-all');
          if (host) {
            host.innerHTML = allHistHtml(model, step);
            applyStyleData(host);
          }
        }
      });
      const currentTab = () => (dialog.activeTab ?? 'resultaten') as TabId;
      const refresh = modalRefresher(async () => {
        const fresh = await loadPoContext(examId, year, { withResits: isSummary });
        return fresh
          ? () => openPoOverviewModal(examId, year, currentTab(), view, isSummary, fresh)
          : null;
      });
      onModalSync('scores', (ev) => {
        if (ev.year === year && ev.subject === ctx.subject && ctx.records.has(ev.id)) refresh();
      });
      onModalSync('exam', (ev) => {
        if (ev.year !== year) return;
        // The verzameloverzicht also follows its resits, and a new one (its parent_id).
        const after = ev.after as Exam | undefined;
        const mine =
          ev.id === examId ||
          (isSummary && (attempts.some((a) => a.id === ev.id) || after?.parent_id === examId));
        if (!mine) return;
        if (ev.after || ev.id !== examId) refresh();
        else showReloadNotice('Deze PO is verwijderd door een collega.', closeModal);
      });
      onModalSync('rubric', () => refresh());
    },
  });
  render(initialTab);
}
