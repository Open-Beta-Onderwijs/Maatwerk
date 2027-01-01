// SPDX-License-Identifier: AGPL-3.0-or-later

// The exam overview modal (F-11; design spec 4.6, board 46; PLAN-2 decisions 35, 36): tabs
// Resultaten, Cijferverdeling, Boxplot cijfers, Vraaganalyse, RTTI-analyse (or Bloom-analyse, OBIT-analyse),
// Onderwerpen (step M5.9) and Observaties, each rendered when first opened. The verzameloverzicht (best attempt over the
// original and its resits, computed by the caller) is the same modal with Vraaganalyse,
// RTTI-analyse and Onderwerpen disabled.
// R-05: was modals/toets-overzicht.js.

import {
  closeModal,
  modalRefresher,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../../shell/modals';
import type { Dialog } from '../../components/dialog';
import { skelBlock, skelRegion, skelRows } from '../../components/skeleton';
import { isFail } from '../../domain/core';
import { examFailCountText, formatFixed } from '../../domain/format';
import { gradeBarColor } from '../../domain/grade-colors';
import { stats } from '../../domain/statistics';
import { metNiveaus, TAXONOMIEEN, taxonomieVan } from '../../domain/taxonomie';
import type { Exam, Group, Niveau, ScoreRecord, Student } from '../../domain/types';
import { examTakers, takesExam } from '../../domain/vakken';
import { houdPassend, inkortbaar } from '../../utils/krap';
import { applyStyleData } from '../../utils/style-data';
import {
  emptyHtml,
  examBadgeHtml,
  LOAD_FAILED,
  peersInView,
  studentCount,
} from '../../overview/common';
import { keepNameColumnFitted } from '../../overview/fit-name';
import { clickedHistStep, type HistStep } from '../../overview/histogram';
import { installGradeTips } from '../../overview/tooltip';
import { focusWissel, gekozenWissel } from '../../overview/wissel';
import { Store } from '../../store';
import { examGroups, groupStudentsOf } from '../../screens/scores/roster';
import { openProfielModal } from '../profile';
import { allHistHtml, boxHtml, verdelingHtml, vraagHtml } from './charts';
import {
  gradedCount,
  loadExamOverview,
  markSets,
  reloadExamOverview,
  type BestEntry,
  type ExamOverviewData,
} from './data';
import { tellingVan } from '../../domain/onderwerp-resultaten';
import type { OnderwerpStand } from '../../store/onderwerpen';
import { laadExamOnderwerpen, onderwerpenHtml } from './onderwerpen';
import { gradeTip, resultatenHtml, type Section } from './resultaten';
import {
  observatiesHtml,
  obsGradeGroupsHtml,
  rttiGradeGroupsHtml,
  rttiHtml,
  verloopHtml,
  verloopPoints,
} from './rtti-obs';
import { compareStudents, fullName } from '../../domain/ids';
import { isTotalExam } from '../../domain/total-exam';

type TabId =
  | 'resultaten'
  | 'cijferverdeling'
  | 'boxplots'
  | 'vraaganalyse'
  | 'rtti-analyse'
  | 'onderwerpen'
  | 'observaties';

const ONLY_INDIVIDUAL =
  'Dit tabblad is alleen beschikbaar voor individuele toetsen, niet voor het verzameloverzicht.';
/**
 * Off in the verzameloverzicht: the attempts' questions differ. Observaties stay on: every attempt
 * shares them, so the tab counts those of the attempt that counts (user 2026-11-22).
 */
const SUMMARY_DISABLED = new Set<TabId>(['vraaganalyse', 'rtti-analyse', 'onderwerpen']);
const ONLY_QUESTIONS =
  'Dit tabblad is niet beschikbaar voor een toets met alleen een puntentotaal: die heeft geen losse vragen, geen RTTI en geen onderwerpen.';
const EXAM_DELETED = 'Deze toets is verwijderd door een collega.';

export interface OverviewTab {
  id: TabId;
  label: string;
  disabled?: boolean;
  title?: string;
}

/**
 * The tabs, with Vraaganalyse, RTTI-analyse and Onderwerpen greyed out for the verzameloverzicht and
 * for an "alleen puntentotaal" exam (F-37, decision 99); the tooltip says why. RTTI-analyse has the
 * name of the taxonomie, and is not there without levels (M6 decision 53).
 */
export function overviewTabs(exam: Exam, isSummary: boolean): OverviewTab[] {
  const reason = isTotalExam(exam) ? ONLY_QUESTIONS : isSummary ? ONLY_INDIVIDUAL : null;
  const taxonomie = taxonomieVan(exam);
  return (
    [
      { id: 'resultaten', label: 'Resultaten' },
      { id: 'cijferverdeling', label: 'Cijferverdeling' },
      { id: 'boxplots', label: 'Boxplot cijfers' },
      { id: 'vraaganalyse', label: 'Vraaganalyse' },
      ...(metNiveaus(taxonomie)
        ? [{ id: 'rtti-analyse', label: `${TAXONOMIEEN[taxonomie].naam}-analyse` }]
        : []),
      { id: 'onderwerpen', label: 'Onderwerpen' },
      { id: 'observaties', label: 'Observaties' },
    ] as OverviewTab[]
  ).map((t) =>
    reason && SUMMARY_DISABLED.has(t.id) ? { ...t, disabled: true, title: reason } : t,
  );
}

/** How the sectie lets a question with several onderwerpen count (M5 decision 51). */
const telling = (exam: Exam) => tellingVan(Store.getSchoolSync().secties?.[exam.subject ?? '']);

/** What the teacher chose in the window; a refresh keeps it. */
interface Keuzes {
  step: HistStep;
  /** By which of two marks the cijfergroepen go, per tab; null: not chosen. */
  groep: Niveau | null;
  obs: Niveau | null;
}

/** The window that a refresh replaces. */
interface Voor {
  keuzes: Keuzes;
  /** The tab Onderwerpen: its lists, read again, and its place. */
  onderwerpen: { stand: OnderwerpStand; links: number } | null;
}

function summaryHtml(data: ExamOverviewData): string {
  const sets = markSets(data);
  if (!sets.length) return '<p class="hint xo-summary">Nog geen scores ingevoerd.</p>';
  // One item per text between the dots: the line is a flex row.
  const voor = (niveau: Niveau | null) => ` ·${niveau ? ` ${inkortbaar(niveau)}` : ''}`;
  const cijfers = sets.map(({ grades }, i) => {
    const s = stats(grades)!;
    const volgende = sets[i + 1];
    const fails = examFailCountText(grades.filter((g) => isFail(g)).length, s.fails);
    return (
      `<span class="xo-summary__dot" data-bg="${gradeBarColor(s.mean)}"></span> <b>${formatFixed(s.mean)}</b> ` +
      `<span>± ${formatFixed(s.sd)} · ${inkortbaar(fails)}${volgende ? voor(volgende.niveau) : ''}</span>`
    );
  });
  return (
    `<p class="xo-summary" data-krap="0"><span>${studentCount(gradedCount(data))}${voor(sets[0]!.niveau)}</span> ` +
    `${cijfers.join(' ')}</p>`
  );
}

/**
 * @param scoreOverride per student: the attempt that counts (the verzameloverzicht).
 * @param prefetched a background refresh loaded the data first, so the new window shows it at
 *   once instead of placeholders (review 29 m4).
 */
export async function openExamOverviewModal(
  examId: string,
  year: string,
  scoreOverride: Record<string, BestEntry> | null = null,
  isSummary = false,
  initialTab: TabId = 'resultaten',
  prefetched?: ExamOverviewData,
  voor: Voor | null = null,
): Promise<void> {
  // With prefetched data (a refresh) nothing is awaited before openModal (review 43 M1).
  const exam =
    prefetched?.exam ?? ((await Store.getExams(year)) as Exam[]).find((e) => e.id === examId);
  if (!exam) return;
  const nameOf = (s: Student) => fullName(s) as string;
  const tabs = overviewTabs(exam, isSummary);
  // A colleague may have changed the taxonomie: then the tab can be gone.
  const first = tabs.find((t) => t.id === initialTab);
  const start: TabId = first && !first.disabled ? initialTab : 'resultaten';
  const gevonden = taxonomieVan(exam);
  const taxonomie = metNiveaus(gevonden) ? gevonden : 'rtti';

  const panes = tabs
    .map(
      (t) =>
        `<div class="tab-pane xo-pane${t.id === start ? '' : ' hidden'}" id="tab-${t.id}" role="tabpanel">` +
        skelRegion(
          t.id === 'resultaten'
            ? `<div class="ov-stack">${skelRows(12, 29)}</div>`
            : `<div class="ov-stack">${skelBlock(240)}${skelBlock(180)}</div>`,
        ) +
        `</div>`,
    )
    .join('');

  let data: ExamOverviewData | null = null;
  let root: HTMLElement | null = null;
  const keuzes: Keuzes = voor?.keuzes ?? { step: 0.5, groep: null, obs: null };
  let onderwerpenVoor = voor?.onderwerpen ?? null;
  const rendered = new Set<TabId>();

  function sectionsOf(d: ExamOverviewData): Section[] {
    const sections = examGroups(exam!, year).map((g) => ({
      name: `Groep ${g.name}`,
      students: groupStudentsOf(g, d.students),
    }));
    // Nobody in its groups: everyone counts (M3 decision 98), so everyone with data is listed.
    if (!sections.some((s) => s.students.length))
      sections.push({
        name: 'Niet in een groep van deze toets',
        students: d.students.filter((s) => d.byStudent.has(String(s.id))).sort(compareStudents),
      });
    return sections;
  }

  /** How far the table of the tab Onderwerpen is scrolled sideways. */
  const linksVan = (el: HTMLElement) => el.querySelector('.xo-ow-scroll')?.scrollLeft ?? 0;
  function toonOnderwerpen(pane: HTMLElement, html: string, links = linksVan(pane)): void {
    pane.innerHTML = html;
    applyStyleData(pane);
    const tabel = pane.querySelector('.xo-ow-scroll');
    if (tabel) tabel.scrollLeft = links;
  }

  let onderwerpLezing = 0;
  /** Reads the lists first; of two readings the last one is shown. */
  async function renderOnderwerpen(pane: HTMLElement, d: ExamOverviewData): Promise<void> {
    const maak = (stand: OnderwerpStand) =>
      onderwerpenHtml(d, sectionsOf(d), stand, telling(d.exam), nameOf);
    const nr = ++onderwerpLezing;
    // A refresh has read them already: at once, so the window keeps its place.
    if (onderwerpenVoor) {
      const { stand, links } = onderwerpenVoor;
      onderwerpenVoor = null;
      return toonOnderwerpen(pane, maak(stand), links);
    }
    const html = await laadExamOnderwerpen(d.exam, year)
      .then(maak)
      .catch(() => emptyHtml(LOAD_FAILED));
    if (nr === onderwerpLezing && pane.isConnected) toonOnderwerpen(pane, html);
  }

  function render(tab: TabId) {
    if (!data || !root || rendered.has(tab)) return;
    const pane = root.querySelector<HTMLElement>(`#tab-${tab}`);
    if (!pane) return;
    rendered.add(tab);
    const d = data;
    if (tab === 'resultaten') {
      pane.innerHTML = resultatenHtml(d, sectionsOf(d), nameOf);
      keepNameColumnFitted(pane);
    } else if (tab === 'cijferverdeling') pane.innerHTML = verdelingHtml(d, keuzes.step);
    else if (tab === 'boxplots') pane.innerHTML = boxHtml(d, nameOf);
    else if (tab === 'vraaganalyse') pane.innerHTML = vraagHtml(d);
    else if (tab === 'onderwerpen') void renderOnderwerpen(pane, d);
    else if (tab === 'observaties') pane.innerHTML = observatiesHtml(d, keuzes.obs);
    else {
      pane.innerHTML = rttiHtml(d, taxonomie, keuzes.groep);
      const host = pane.querySelector<HTMLElement>('.xo-verloop__chart');
      if (host) {
        const width = host.clientWidth;
        const current = exam!.parent_id ?? exam!.id;
        const groups = Store.getGroupsSync(year) as Group[];
        void verloopPoints(
          Store.getExamsSync(year) as Exam[],
          String(exam!.jaarlaag ?? ''),
          Store.getStudentsSync(year) as Student[],
          async (s) => (await Store.getStudentScores(s.id, year)) as ScoreRecord | null,
          (e) => examTakers(e, groups),
          groups.filter((g) => takesExam(g, exam!)),
          current,
        )
          .then((points) => {
            if (!host.isConnected) return;
            host.innerHTML = verloopHtml(points, width, current, taxonomie);
            applyStyleData(host);
          })
          .catch(() => {
            if (host.isConnected) host.innerHTML = emptyHtml(LOAD_FAILED);
          });
      }
    }
    applyStyleData(pane);
    houdPassend(pane);
  }

  /** The cijfergroepen by the other mark: only that part is drawn again. */
  function toonIndeling(el: HTMLElement, d: ExamOverviewData, soort: 'groep' | 'obs'): void {
    const host = el.querySelector<HTMLElement>(`[data-per="${soort}"]`);
    if (!host) return;
    host.innerHTML =
      soort === 'groep'
        ? rttiGradeGroupsHtml(d, taxonomie, keuzes.groep)
        : obsGradeGroupsHtml(d, keuzes.obs);
    applyStyleData(host);
    focusWissel(host, soort);
  }

  function show(tab: TabId) {
    root
      ?.querySelectorAll<HTMLElement>('.xo-pane')
      .forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tab}`));
    render(tab);
  }

  const dialog = openModal({
    key: 'exam-overview',
    leadHtml: exam.volgnummer ? examBadgeHtml(exam) : '',
    title: `Overzicht: ${exam.title ?? ''}`,
    subtitle: `Jaarlaag ${exam.jaarlaag ?? ''} · ${year}`,
    size: 'xl',
    fixedHeight: true,
    grow: true,
    className: 'modal-exam-overview',
    tabs,
    activeTab: start,
    body: `<div class="xo-summary-host"><p class="xo-summary">&nbsp;</p></div>${panes}`,
    onTab: (id: string) => show(id as TabId),
    onShow: (el: HTMLElement, dlg: Dialog) => {
      root = el;
      dlg.onCleanup(
        installGradeTips(el, (id, cell) =>
          gradeTip(data?.byStudent.get(id), (cell.dataset.niveau as Niveau | undefined) ?? null),
        ),
      );
      el.addEventListener('click', (e) => {
        const t = e.target as HTMLElement;
        const name = t.closest<HTMLButtonElement>('[data-action="open-student-from-exam"]');
        if (name?.dataset.id) {
          const byId = new Map((data?.students ?? []).map((s) => [String(s.id), s]));
          const peers = peersInView(name, 'open-student-from-exam', (id) => byId.get(id));
          void openProfielModal(name.dataset.id, peers);
          return;
        }
        const wissel = gekozenWissel(t);
        if (wissel && data && (wissel.soort === 'groep' || wissel.soort === 'obs')) {
          keuzes[wissel.soort] = wissel.waarde as Niveau;
          return toonIndeling(el, data, wissel.soort);
        }
        const clicked = clickedHistStep(t);
        if (clicked && data) {
          keuzes.step = clicked;
          const host = el.querySelector<HTMLElement>('.xo-hist-all');
          if (host) {
            host.innerHTML = allHistHtml(data, keuzes.step);
            applyStyleData(host);
            houdPassend(host);
          }
        }
      });
      // The lists of the sectie: another name, a moved onderwerp, or one that came in.
      const onderwerpenOpnieuw = () => {
        const pane = el.querySelector<HTMLElement>('#tab-onderwerpen');
        if (pane && data && rendered.has('onderwerpen')) void renderOnderwerpen(pane, data);
      };
      onModalSync('other', (ev) => {
        if (ev.relPath.startsWith('eindtermen/')) onderwerpenOpnieuw();
      });
      // How a question with several onderwerpen counts.
      onModalSync('school', onderwerpenOpnieuw);
      // Background changes: new scores or edits of this exam refresh the overview silently on
      // the same tab. (The verzameloverzicht is computed by the caller, so it is not refreshed.)
      if (!scoreOverride) {
        const currentTab = () => (dialog.activeTab ?? 'resultaten') as TabId;
        // Load first, then swap the window (review 29 m4); a failed load keeps the current one.
        // The exam is read again: its N-term or maxima may have changed (review 1.0 M10).
        const refresh = modalRefresher(async () => {
          const fresh = await reloadExamOverview(examId, year, isSummary).catch(() => null);
          if (fresh === 'gone') return () => showReloadNotice(EXAM_DELETED, closeModal);
          if (!fresh) return null;
          const stand =
            currentTab() === 'onderwerpen'
              ? await laadExamOnderwerpen(fresh.exam, year).catch(() => null)
              : null;
          return () => {
            const onderwerpen = stand && { stand, links: linksVan(el) };
            const nu = { keuzes, onderwerpen };
            return openExamOverviewModal(examId, year, null, isSummary, currentTab(), fresh, nu);
          };
        });
        onModalSync('scores', (ev) => {
          if (ev.year === year && ev.subject === Store.getActiveSubject()) refresh();
        });
        onModalSync('exam', (ev) => {
          if (ev.id !== examId || ev.year !== year) return;
          if (ev.after) refresh();
          else showReloadNotice(EXAM_DELETED, closeModal);
        });
      }
    },
  });

  try {
    data = prefetched ?? (await loadExamOverview(exam, year, scoreOverride, isSummary));
  } catch {
    if (dialog.isOpen)
      dialog.el
        .querySelectorAll<HTMLElement>('.xo-pane')
        .forEach((p) => (p.innerHTML = emptyHtml(LOAD_FAILED)));
    return;
  }
  if (!dialog.isOpen) return;
  const summary = dialog.el.querySelector<HTMLElement>('.xo-summary-host');
  if (summary) {
    summary.innerHTML = summaryHtml(data);
    applyStyleData(summary);
    houdPassend(summary);
  }
  render(dialog.activeTab as TabId);
}
