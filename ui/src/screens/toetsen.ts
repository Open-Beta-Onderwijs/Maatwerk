// SPDX-License-Identifier: AGPL-3.0-or-later

// The Toetsen screen (design spec 4.7, F-27): filtering, the cards and stacks (toetsen/cards.ts,
// toetsen/stack.ts), their numbers and warnings, and the ⋮ menu (exam-menu.ts).

import { entryState } from '../domain/total-exam';
import { esc } from '../utils/html';
import { yearSelects } from '../shell/year-selects';
import {
  getSchoolsoortFilter,
  getJaarlagFilter,
  getJaarlagKlasFilter,
  getEigenOnly,
  getAdminSubjectFilter,
  getPeriodeFilter,
} from '../shell/filter-bar';
import { matchesPeriode } from '../shell/filter-labels';
import { resitsOf } from '../domain/attempts';
import { attemptLabel, examNumber } from '../domain/exam-info';
import { gradeTextColor } from '../domain/grade-colors';
import { TEST_KINDS, testKindBadgeClass } from '../domain/test-type';
import type { Exam, Observatie, ScoreValue } from '../domain/types';
import { applyStyleData } from '../utils/style-data';
import { openExamOverviewModal } from '../modals/exam-overview';
import { openPoOverviewModal } from '../modals/po-overview';
import { openExamModal } from '../modals/toets-edit';
import { openBestGradesOverviewModal } from '../modals/herkansing';
import { openNewPoModal } from '../modals/po-gegevens';
import * as Presence from '../presence';
import { presenceUser } from '../domain/login';
import { Store } from '../store';
import { yieldSlice } from '../utils/idle';
import { afterPaint, perfSpan } from '../utils/perf';
import {
  cardSummary,
  miniHistogram,
  problemIssueText,
  topObservaties,
  type CardNumbers,
} from './toetsen/card-model';
import { invalidScoreIds } from '../domain/scoregrid';
import { examQuestionLabels } from '../domain/question-structure';
import type { ExamNumbers, VakNumbers } from '../domain/numbers';
import { vakNumbers } from '../services/vak-numbers';
import { emptyByFiltersHtml } from './cards/item-card';
import { emptyBySearchHtml, matchesQuery, searchQuery } from './cards/search';
import { COLUMNS, gridHtml, miniHistHtml, periodeNr, type CardKind } from './toetsen/cards';
import { initStacks, openStack, stackTabKey, toggleStack } from './toetsen/stack';
import { toggleExamMenu } from './exam-menu';
import { fullName } from '../domain/ids';
import { fillMarkers } from '../components/berichten/card-markers';
import { openThread } from '../components/berichten/signals';
import { onThreadsChanged } from '../components/berichten/threads';
import { examThreadId } from '../domain/berichten';
import { examWiVariants } from '../domain/wis-subs';

function currentYear(): string {
  return yearSelects().toetsenYear.getValue() || Store.getConfigSync().activeYear;
}

export function renderToetsen() {
  const cfg = Store.getConfigSync();
  const years = [...Store.listYearsSync()];
  if (!years.includes(cfg.activeYear)) years.unshift(cfg.activeYear);

  const selected = yearSelects().toetsenYear.getValue() || cfg.activeYear;
  yearSelects().toetsenYear.setOptions(years.map((y) => ({ value: y, label: y })));
  yearSelects().toetsenYear.setValue(years.includes(selected) ? selected : years[0]);

  document.getElementById('btn-add-exam')!.onclick = () => openExamModal(null);
  document.getElementById('btn-add-po')!.onclick = async () => {
    const year = currentYear();
    await Store.loadYear(year);
    openNewPoModal(year);
  };
  renderLegend();
  // Started first: the statistics wait for this one folder read (Step 7c).
  void Store.preloadScores(yearSelects().toetsenYear.getValue() || cfg.activeYear).catch(() => {});
  return renderToetsenList(); // the tab span ends when the list is in (review 7c n4)
}

/** The five test types, right in the filter row (spec 4.7). */
function renderLegend(): void {
  const legend = document.getElementById('toetsen-legend');
  if (!legend || legend.childElementCount) return;
  legend.innerHTML = TEST_KINDS.map(
    ({ kind, label }) =>
      `<span class="test-legend-item"><span class="${testKindBadgeClass(kind)} test-legend-swatch" aria-hidden="true"></span>${esc(label)}</span>`,
  ).join('');
}

interface ScoreProblem {
  name: string;
  issue: 'ongeldig' | 'onvolledig';
  /** The labels of the questions with an invalid score ("4", "1a"). */
  vragen?: string[];
}

async function computeExamWarnings(
  year: string,
  exam: Exam,
  current: () => boolean,
): Promise<ScoreProblem[] | null> {
  const students = Store.getStudentsSync(year);
  const problems: ScoreProblem[] = [];
  let labels: Map<string, string> | undefined; // once per exam, when needed (review 53e n4)
  for (const s of students) {
    await yieldSlice();
    if (!current()) return null; // a newer draw took over (review 33b m1)
    const rec = await Store.getStudentScores(s.id, year);
    const examScores: Record<string, ScoreValue> | undefined = rec?.scores?.[exam.id];
    if (!examScores || Object.keys(examScores).length === 0) continue;
    // By the grid's rule, the crate's (decision 192: a decimal comma reads as a number).
    const invalid = invalidScoreIds(exam, examScores);
    // Step 47: a total exam is complete with P; bonus and diag. points may stay empty.
    const { any, complete } = entryState(exam, (q) => examScores[q.id] !== undefined);
    if (invalid.length) {
      const byId = (labels ??= examQuestionLabels(exam));
      const vragen = invalid.map((id) => byId.get(id) ?? id);
      problems.push({ name: fullName(s), issue: 'ongeldig', vragen });
    } else if (any && !complete) problems.push({ name: fullName(s), issue: 'onvolledig' });
  }
  return problems.length > 0 ? problems : null;
}

/** The Subvak filter key of each wiskunde variant (`examWiVariants`). */
const VARIANT_TO_FILTER: Record<string, string> = {
  wisob: 'OB',
  wisa: 'WisA',
  wisb: 'WisB',
  wisc: 'WisC',
  wisd: 'WisD',
};

// ── Presence: colleagues working in an exam's score modal ────────────────────
async function fillExamPresence(): Promise<void> {
  const container = document.getElementById('exam-list');
  const spans = container?.querySelectorAll<HTMLElement>('[data-presence-exam]');
  if (!spans?.length) return;
  const year = currentYear();
  const subject = Store.getActiveSubject();
  const users = await Store.loadUsers();
  spans.forEach((span) => {
    span.innerHTML = Presence.inScoreModal(year, subject, span.dataset.presenceExam)
      .map((o) => {
        const user = presenceUser(users, o.userId);
        if (!user) return '';
        const title = `${Presence.statusLine(fullName(user), o)}\nheeft Scores invoeren van deze toets open`;
        return Presence.badgeHtml(user, o.status, title, 26);
      })
      .join('');
    void Presence.loadPhotos(span);
  });
}
Presence.onChange(fillExamPresence);

/** The thread markers on the cards (step 48b, design 5). */
function fillExamMarkers(): void {
  const container = document.getElementById('exam-list');
  if (!container) return;
  const year = currentYear();
  const all = Store.getExamsSync(year) as Exam[];
  void fillMarkers({
    container,
    menuSelector: '[data-action="exam-menu"]',
    threadOf: (btn) => examThreadId(year, all, btn.dataset.id ?? ''),
    // A closed stack's Verzamelkaart sums its attempts' threads (review 48 M1).
    familyOf: (btn) => {
      if (btn.dataset.kind !== 'summary') return null;
      const id = btn.dataset.id ?? '';
      const threads = [id, ...resitsOf(all, id).map((e) => e.id)]
        .map((a) => examThreadId(year, all, a))
        .filter((t): t is string => t !== null);
      return { threads, open: () => toggleStack(container, id) };
    },
    onOpen: openThread,
  });
}
onThreadsChanged(fillExamMarkers);

/**
 * Shows the card of attempt `examId` (a message menu row, decision 126): a resit's stack opens and
 * scrolls into view. Nothing when the list does not show its stack (another year, a filter).
 */
export function revealAttempt(year: string, examId: string): void {
  const container = document.getElementById('exam-list');
  if (!container || year !== currentYear()) return;
  const all = Store.getExamsSync(currentYear()) as Exam[];
  const byId = new Map(all.map((e) => [e.id, e]));
  let root = byId.get(examId);
  for (let i = 0; root?.parent_id && i < 16; i++) root = byId.get(root.parent_id);
  if (!root || root.id === examId) return;
  const cell = container.querySelector<HTMLElement>(
    `.tgrid-cell--stack[data-stack="${CSS.escape(root.id)}"]`,
  );
  if (!cell) return;
  openStack(container, root.id);
  cell.scrollIntoView({ block: 'nearest' });
}

/** The exams of the year that pass the filter bar, in list order. */
function filteredExams(year: string): Exam[] {
  let exams: Exam[] = Store.getExamsSync(year);
  const activeSubject = Store.isAdminActive() ? getAdminSubjectFilter() : Store.getActiveSubject();
  const schoolsoortFilter = getSchoolsoortFilter();
  const jaarlagFilter = getJaarlagFilter();
  const jaarlagKlasFilter = getJaarlagKlasFilter();
  const activeUser = Store.getActiveUser();

  // Schoolsoort filter: always applied; exams without schoolsoort always pass
  exams = exams.filter(
    (e) =>
      !(e.schoolsoort ?? []).length ||
      (e.schoolsoort ?? []).some((ss) => schoolsoortFilter.has(ss)),
  );

  if (activeSubject === 'wi') {
    // Klas 1-6 filter (by numeric jaarlaag)
    exams = exams.filter((e) => jaarlagKlasFilter.has(String(e.jaarlaag ?? '')));
    // Subcategory filter (OB / WisA / WisB / WisC / WisD); an exam of several shows when any of
    // its subcategories is on (decision 188).
    exams = exams.filter((e) => {
      const keys = examWiVariants(e).map((v) => VARIANT_TO_FILTER[v]!);
      return !keys.length || keys.some((k) => jaarlagFilter.has(k));
    });
  } else {
    exams = exams.filter((e) => jaarlagFilter.has(String(e.jaarlaag ?? '')));
  }

  // Periode filter (user, 2026-12-10).
  const periodeFilter = getPeriodeFilter();
  exams = exams.filter((e) => matchesPeriode(e.periode, periodeFilter));

  // Eigen filter: exam overlaps with at least one of teacher's groups
  if (getEigenOnly() && activeUser && !Store.isAdminActive()) {
    const myGroups: { docenten?: string[]; jaarlaag?: unknown; schoolsoort?: string[] }[] =
      Store.getGroupsSync(year).filter((g: { docenten?: string[] }) =>
        (g.docenten ?? []).includes(activeUser.id),
      );
    exams = exams.filter((e) =>
      myGroups.some(
        (g) =>
          String(g.jaarlaag) === String(e.jaarlaag) &&
          (g.schoolsoort ?? []).some((ss) => (e.schoolsoort ?? []).includes(ss)),
      ),
    );
  }

  const byId = new Map(exams.map((e) => [e.id, e]));
  return exams.sort(
    (a, b) =>
      String(a.jaarlaag).localeCompare(String(b.jaarlaag), undefined, { numeric: true }) ||
      // The periodes in reading order (decision 41); the attempts follow their original.
      periodeNr(a.parent_id ? (byId.get(a.parent_id) ?? a) : a) -
        periodeNr(b.parent_id ? (byId.get(b.parent_id) ?? b) : b) ||
      (a.volgnummer ?? 0) - (b.volgnummer ?? 0) ||
      (a.attempt ?? 1) - (b.attempt ?? 1),
  );
}

const problemText = (p: ScoreProblem) => `${p.name} — ${problemIssueText(p)}`;

function applyWarning(el: HTMLElement, lines: string[]): void {
  if (!lines.length) {
    el.remove();
    return;
  }
  el.title = lines.join('\n');
  el.hidden = false;
}

/** Bumped on every draw: fills of an older draw must not touch the new list (review 33 m2). */
let generation = 0;

/** Fills the bottom of a card and its mini histogram. */
function fillCard(card: HTMLElement, numbers: CardNumbers, best: boolean, diagnostic: boolean) {
  const sum = cardSummary(numbers, best);
  card.querySelector('[data-count]')!.textContent = sum.countText;
  const obs = topObservaties(numbers.obs, Store.getObservatiesSync() as Observatie[]);
  card.querySelector('[data-obs]')!.innerHTML = obs
    .map(
      (o) =>
        `<span class="tcard-obs-item" title="${esc(o.title)}"><span aria-hidden="true">${esc(o.icon)}</span><b>${o.count}</b></span>`,
    )
    .join('');
  const avg = card.querySelector<HTMLElement>('[data-avg]')!;
  const mean = document.createElement('span');
  mean.className = 'tcard-mean';
  const b = document.createElement('b');
  b.textContent = sum.meanText;
  // A diagnostic test counts for nothing: its mean stays grey (spec 4.7).
  if (sum.mean !== null && !diagnostic) b.style.color = gradeTextColor(sum.mean);
  mean.append(b);
  if (sum.mean !== null) mean.append(` ± ${sum.sdText}`);
  const fail = document.createElement('span');
  fail.className = 'tcard-fail';
  fail.textContent = sum.failText;
  avg.replaceChildren(mean, fail);
  const hist = card.querySelector<HTMLElement>('[data-hist]')!;
  const model = miniHistogram(numbers.grades, numbers.histogram);
  hist.innerHTML = miniHistHtml(model.bars, model.passPct);
  applyStyleData(hist);
}

/** Opens what a card's title button names. */
function openFromCard(btn: HTMLElement): void {
  const id = btn.dataset.examid ?? '';
  const year = currentYear();
  switch (btn.dataset.action) {
    case 'exam-overview':
      void openExamOverviewModal(id, year);
      break;
    case 'po-overview':
      void openPoOverviewModal(id, year);
      break;
    case 'po-overview-best':
      void openPoOverviewModal(id, year, 'resultaten', 'klas', true);
      break;
    case 'exam-overview-best':
      openBestGradesOverviewModal(id, year);
      break;
  }
}

/** One listener for the whole list (it is redrawn often). */
function wireList(container: HTMLElement): void {
  if (container.dataset.wired) return;
  container.dataset.wired = '1';
  // Tab reaches an open stack's attempts right after its toggle (review 33 m3).
  container.addEventListener('keydown', (ev) => stackTabKey(container, ev));
  container.addEventListener('click', (ev) => {
    const target = ev.target as Element;
    const action = target.closest<HTMLElement>('[data-action]');
    if (action && container.contains(action)) {
      switch (action.dataset.action) {
        case 'exam-menu':
          void toggleExamMenu(action, currentYear());
          return;
        case 'exam-attempts':
          toggleStack(container, action.dataset.examid ?? '');
          return;
        default:
          openFromCard(action);
          return;
      }
    }
    // A click anywhere else on a card opens its overview (decision 41), not on a selection.
    const card = target.closest<HTMLElement>('.tcard--link');
    if (!card || target.closest('a, button, input') || window.getSelection()?.toString()) return;
    const title = card.querySelector<HTMLElement>('.tcard-title[data-action]');
    if (title) openFromCard(title);
  });
}

/**
 * 2 below 1000 px of results beside the filter sidebar (filter-sidebar.css), else 3. Toetsen
 * always has the sidebar from 1200 px; the window decides, as the sidebar's mode is set only
 * after a navigation's render.
 */
const NARROW = '(min-width: 1200px) and (max-width: 1319.98px)';
function gridColumns(): number {
  return window.matchMedia?.(NARROW).matches ? 2 : COLUMNS;
}

/** The rows are built for a column count: crossing it draws the list again (review 50 M1). */
let columnsDrawn = COLUMNS;
window.matchMedia?.(NARROW).addEventListener?.('change', () => {
  if (
    document.getElementById('screen-toetsen')?.classList.contains('active') &&
    gridColumns() !== columnsDrawn
  )
    void renderToetsenList();
});

/** Sections per jaarlaag: label and grid. */
function listHtml(exams: Exam[], attemptsOf: (e: Exam) => Exam[]): string {
  const columns = gridColumns();
  columnsDrawn = columns;
  const originals = exams.filter((e) => !e.parent_id);
  const byJl = new Map<string, Exam[]>();
  for (const e of originals) {
    const jl = String(e.jaarlaag ?? '—');
    if (!byJl.has(jl)) byJl.set(jl, []);
    byJl.get(jl)!.push(e);
  }
  return [...byJl]
    .map(
      ([jl, list]) =>
        `<section class="tsection"><h3 class="tsection-label">Jaarlaag ${esc(jl)}</h3>${gridHtml(list, attemptsOf, columns)}</section>`,
    )
    .join('');
}

/** Called at the start of every list render (shell/nav.ts: the kept-screen key, review 7c n2). */
let onListRender: () => void = () => {};

/** Sets what a list render reports, so a redraw from a modal also counts as rendered. */
export function setListRenderHook(hook: () => void): void {
  onListRender = hook;
}

export async function renderToetsenList() {
  onListRender();
  const year = currentYear();
  // A stack holds every resit of the year, as the verzameloverzicht it opens (review 33 m5).
  const all: Exam[] = Store.getExamsSync(year);
  // The search (step 53): the title or number of the exam, a resit by its original's.
  const query = searchQuery('exam-search', renderToetsenList);
  const allById = new Map(all.map((e) => [e.id, e]));
  const unsearched = filteredExams(year);
  const exams = unsearched.filter((e) => {
    const o = (e.parent_id && allById.get(e.parent_id)) || e;
    return matchesQuery(query, o.title, o.volgnummer, examNumber(o));
  });
  const container = document.getElementById('exam-list')!;
  const gen = ++generation;
  const current = () => gen === generation;
  // Grouped once per draw (review 33 n3: was one filter over every exam per original).
  const byParent = new Map<string, Exam[]>();
  for (const e of all)
    if (e.parent_id) byParent.set(e.parent_id, [...(byParent.get(e.parent_id) ?? []), e]);
  const attemptsOf = (e: Exam) => resitsOf(byParent.get(e.id) ?? [], e.id);
  container.classList.add('tlist');
  wireList(container);

  if (exams.length === 0) {
    container.innerHTML =
      query && unsearched.length
        ? emptyBySearchHtml('toetsen')
        : all.length
          ? emptyByFiltersHtml('toetsen')
          : `<p class="hint">Geen toetsen voor ${esc(year)}.</p>`;
    return;
  }

  container.innerHTML = listHtml(exams, attemptsOf);
  applyStyleData(container);
  initStacks(container);
  void fillExamPresence();
  fillExamMarkers();
  // The cards with their placeholders paint first; the numbers follow in slices (perf hotfix
  // 0.24.1: computed at once they held the first paint back for seconds on a school laptop).
  void afterPaint()
    .then(() => (current() ? fillNumbers(year, exams, attemptsOf, container, current) : undefined))
    .catch((e) => console.warn('[toetsen] cijfers', e));
}

/**
 * Fills the numbers and warnings of the cards of one draw, in the background: one test after the
 * other in reading order, so the first cards fill first (review 33b n2). A failed read leaves the
 * rest going and no placeholder behind.
 */
async function fillNumbers(
  year: string,
  exams: Exam[],
  attemptsOf: (e: Exam) => Exam[],
  container: HTMLElement,
  current: () => boolean,
): Promise<void> {
  const endStats = perfSpan('toetsen:stats');
  const cardEl = (id: string, kind: CardKind) =>
    container.querySelector<HTMLElement>(
      `.tcard[data-exam-card="${CSS.escape(id)}"][data-kind="${kind}"]`,
    );
  // The card numbers are the core's (step 38): one call for the year and vak.
  const subject = Store.getActiveSubject() as string | null;
  let all: VakNumbers | null = null;
  try {
    if (subject) all = await vakNumbers(year, subject, Store.generation() as number);
  } catch (err) {
    console.warn('[toetsen] cijfers', err);
  }
  if (!current()) return;
  // The core's numbers as they are: no statistics computed again here (review 38 n4).
  const cardNumbers = (n: ExamNumbers | undefined): CardNumbers => ({
    grades: n?.grades ?? [],
    ...(n ? { stats: n.stats, histogram: n.histogram } : {}),
    obs: new Map(Object.entries(n?.obs ?? {})),
  });
  for (const e of exams.filter((x) => !x.parent_id)) {
    if (!current()) return;
    const resits = attemptsOf(e);
    const stack = resits.length > 0;
    if (all) {
      if (stack) {
        const card = cardEl(e.id, 'summary');
        if (card) fillCard(card, cardNumbers(all.summaries[e.id]), true, !!e.diagnostic);
      }
      for (const a of [e, ...resits]) {
        const card = cardEl(a.id, stack ? 'attempt' : 'solo');
        if (card) fillCard(card, cardNumbers(all.exams[a.id]), false, !!a.diagnostic);
      }
    }
    try {
      const list: { a: Exam; problems: ScoreProblem[] }[] = [];
      for (const a of [e, ...resits]) {
        const problems = await computeExamWarnings(year, a, current);
        if (!current()) return;
        list.push({ a, problems: problems ?? [] });
      }
      for (const { a, problems } of list) {
        const el = container.querySelector<HTMLElement>(
          `.exam-warning[data-examid="${CSS.escape(a.id)}"]`,
        );
        if (el) applyWarning(el, problems.map(problemText));
      }
      const summary = container.querySelector<HTMLElement>(
        `.exam-warning[data-summary-warning="${CSS.escape(e.id)}"]`,
      );
      if (summary)
        applyWarning(
          summary,
          list.flatMap(({ a, problems }) =>
            problems.map((p) => `${attemptLabel(a)}: ${problemText(p)}`),
          ),
        );
    } catch (err) {
      console.warn('[toetsen] waarschuwingen', e.id, err);
    }
  }
  if (!current()) return;
  // A read that failed leaves no placeholder behind.
  container.querySelectorAll('.tcard [data-avg]:has(> .skel)').forEach((el) => {
    el.replaceChildren();
  });
  container.querySelectorAll('.tcard [data-count]:has(> .skel)').forEach((el) => {
    el.replaceChildren();
  });
  endStats();
}
