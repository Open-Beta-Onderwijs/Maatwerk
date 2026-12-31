// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten in Scores invoeren (step 48, design section 3.1): the side panel with the exam
// family's thread (`components/berichten/side-panel.ts`), the `#` suggestions (questions and
// observaties) and the column a `#` chip marks, through the grid's `decorate` hook.

import {
  audienceLine,
  colleagueSuggestions,
  observatieSuggestions,
  peopleOf,
  peopleTagState,
  roleOf,
  useThreadLinked,
  studentSuggestions,
  type People,
} from '../../components/berichten/people';
import { berichtenButtonHtml, wireSidePanel } from '../../components/berichten/side-panel';
import type { TagState, ThreadContext } from '../../components/berichten/thread';
import { examThreadId, type Suggestion, type Tag } from '../../domain/berichten';
import { formatNumber } from '../../domain/format';
import { examQuestionLabels } from '../../domain/question-structure';
import type { Exam, Observatie, Question } from '../../domain/types';
import { onModalCleanup } from '../../shell/modals';
import { Store } from '../../store';
import { esc } from '../../utils/html';
import { ICONS } from '../../utils/icons';
import { gridLayout } from './cells';
import { examGroups, examObservaties } from './roster';
import { session } from './session';
import { examNumber } from '../../domain/exam-info';

/** The header button, after the N-term stepper (design 3.1). */
export const BERICHTEN_BUTTON_HTML = berichtenButtonHtml('sc-berichten');

/** "4 pt · T1"; the level in OBIT or Bloom has a field of its own (M6 decision 88). */
const puntenEnNiveau = (q: Question): string =>
  [`${formatNumber(q.max_points)} pt`, q.rtti || q.niveau].filter(Boolean).join(' · ');

function suggestions(p: People, exam: Exam, trigger: string): Suggestion[] {
  if (trigger === '@') return colleagueSuggestions(p);
  if (trigger === '&') return studentSuggestions(p);
  const labels = examQuestionLabels(exam);
  const vragen: Suggestion[] = exam.questions.map((q) => ({
    kind: 'vraag',
    id: q.id,
    label: labels.get(q.id) ?? q.id,
    sub: puntenEnNiveau(q),
    section: 'Vragen',
    maxPoints: q.max_points,
    ...(q.rtti ? { rtti: q.rtti } : {}),
    ...(q.niveau ? { niveau: q.niveau } : {}),
  }));
  return [...vragen, ...observatieSuggestions(p)];
}

/** Decision 124: a vraag tag keeps its label; "gewijzigd" when points or the level moved. */
function tagState(p: People, exam: Exam, tag: Tag): TagState {
  const people = peopleTagState(p, tag);
  if (people) return people;
  if (tag.kind !== 'vraag') return {};
  const q = exam.questions.find((x) => x.id === tag.id);
  if (!q) return { removed: 'Deze vraag bestaat niet meer' };
  const pts = tag.maxPoints ?? q.max_points;
  const rtti = tag.rtti ?? q.rtti;
  const niveau = tag.niveau ?? q.niveau;
  if (pts === q.max_points && rtti === q.rtti && niveau === q.niveau) return {};
  return { changed: `Gewijzigd sinds dit bericht: nu ${puntenEnNiveau(q)}` };
}

/** The grid column of a `#` tag, or -1 (as `gridLayout` numbers them). */
function columnOf(exam: Exam, obs: Observatie[], tag: Tag): number {
  const layout = gridLayout(exam, obs.length, []);
  if (tag.kind === 'vraag') {
    const qi = exam.questions.findIndex((q) => q.id === tag.id);
    return qi < 0 ? -1 : layout.firstQCol + qi;
  }
  if (tag.kind === 'observatie') {
    const oi = obs.findIndex((o) => o.id === tag.id);
    return oi < 0 ? -1 : layout.obsStart + oi;
  }
  return -1;
}

/**
 * The thread's context. The observaties come from the exam and the Store, not from the grid
 * (`session.activeObs`): the message menu opens the panel before the grid is built, and then
 * every observatie tag showed as removed and `#` offered none (0.47.1, user).
 */
export async function scoreThreadContext(
  exam: Exam,
  year: string,
  me: string,
  marks: Pick<ThreadContext, 'onTagClick' | 'isMarked'>,
): Promise<Omit<ThreadContext, 'thread' | 'onClose' | 'onRead' | 'compact'>> {
  const vak = exam.subject ?? Store.getActiveSubject() ?? '';
  // The grid's list: the vak logged in with (the admin has none: the exam's).
  const obsVak = Store.getActiveSubject() ?? exam.subject;
  const obs = examObservaties(exam, obsVak ? await Store.getObservaties(obsVak) : []);
  const p = await peopleOf(examGroups(exam, year), year, obs, vak, me);
  return {
    kind: 'toets',
    title: exam.title ?? '',
    ...(exam.volgnummer ? { badge: { exam, code: examNumber(exam) } } : {}),
    audience: audienceLine(p),
    me,
    users: new Map(p.users.map((u) => [u.id, u])),
    roleOf: (id, linked) => roleOf(p, id, linked),
    onLinked: (linked) => useThreadLinked(p, linked),
    suggestions: (t) => suggestions(p, exam, t),
    tagState: (tag) => tagState(p, exam, tag),
    ...marks,
  };
}

/** Wires the button and the panel; call in the modal's `onShow`. */
export function wireScoreBerichten(el: HTMLElement, exam: Exam, year: string): void {
  const btn = el.querySelector<HTMLButtonElement>('#sc-berichten');
  if (!btn) return;
  const thread = examThreadId(year, Store.getExamsSync(year) as Exam[], exam.id);
  const me = Store.getActiveUser()?.id;
  if (Store.isGast() || !thread || !me) {
    btn.remove();
    return;
  }
  const dlg = el.closest<HTMLElement>('.dlg') ?? el;
  let marked: Tag | null = null;

  const footerMark = () => {
    const footer = dlg.querySelector<HTMLElement>('.dlg-footer');
    footer?.querySelector('.sc-ber-mark-note')?.remove();
    if (!footer || !marked) return;
    const note = document.createElement('span');
    note.className = 'sc-ber-mark-note';
    const what = marked.kind === 'vraag' ? 'vraag' : 'observatie';
    note.innerHTML = `Gemarkeerd: ${esc(what)} ${esc(marked.label)} <button type="button"
      class="sc-ber-mark-x" aria-label="Markering wissen">${ICONS.x}</button>`;
    note.querySelector('button')!.addEventListener('click', () => mark(null));
    footer.querySelector('#sc-saved')?.before(note);
  };

  const mark = (tag: Tag | null) => {
    // Nothing marked and nothing to mark: no grid render (034: closing the panel re-rendered
    // the whole table every time).
    if (!tag && !marked) return;
    const same = tag && marked && tag.kind === marked.kind && tag.id === marked.id;
    marked = same ? null : tag;
    session.berMarkCol = marked ? columnOf(exam, session.activeObs, marked) : -1;
    for (const table of el.querySelectorAll('.score-grid-table')) {
      table.querySelectorAll('thead th').forEach((th, i) => {
        th.classList.toggle('sc-ber-mark', i === session.berMarkCol);
      });
    }
    session.gridInstances.forEach((g) => g.render());
    footerMark();
    side.refreshChips();
  };

  const side = wireSidePanel({
    btn,
    dlg,
    after: el.querySelector<HTMLElement>('#sc-grid-container')!,
    className: 'sc-ber-side',
    thread,
    onClosed: () => mark(null),
    context: () =>
      scoreThreadContext(exam, year, me, {
        onTagClick: (tag) => mark(tag),
        isMarked: (tag) => !!marked && marked.kind === tag.kind && marked.id === tag.id,
      }),
  });
  onModalCleanup(() => {
    session.berMarkCol = -1;
  });
}
