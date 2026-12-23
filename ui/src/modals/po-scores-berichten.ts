// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten in the PO scores (step 48, design 3.1): the same side panel as Scores invoeren; `#`
// is a rubric categorie or an observatie (decision 121). A categorie chip marks its column. The
// modal rebuilds itself on a refresh, so whether the panel is open is kept per PO.
// PO beoordelen has the same button and thread (the PO's; step 53, user 2026-12-09); there a
// categorie chip marks the categorie's card, and Vorige / Volgende keep the panel open.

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
} from '../components/berichten/people';
import { berichtenButtonHtml, wireSidePanel } from '../components/berichten/side-panel';
import type { TagState } from '../components/berichten/thread';
import { examThreadId, type Suggestion, type Tag } from '../domain/berichten';
import { formatNumber } from '../domain/format';
import type { Rubric } from '../domain/rubric';
import type { Exam } from '../domain/types';
import { examGroups, examObservaties } from '../screens/scores/roster';
import { Store } from '../store';
import { examNumber } from '../domain/exam-info';

export const PO_BERICHTEN_BUTTON_HTML = berichtenButtonHtml('po-sc-berichten');
export const PO_GRADE_BERICHTEN_BUTTON_HTML = berichtenButtonHtml('po-gr-berichten');

/** Per modal, the PO whose panel was open: a refresh of that modal (not a new open) keeps it open. */
const openFor = new Map<'scores' | 'grade', string>();

interface Target {
  modal: 'scores' | 'grade';
  btnId: string;
  bodySelector: string;
  /** Marks the categorie `id` (null: none). */
  mark(el: HTMLElement, rubric: Rubric | null, id: string | null): void;
}

const SCORES: Target = {
  modal: 'scores',
  btnId: 'po-sc-berichten',
  bodySelector: '.po-sc-body',
  mark: (el, rubric, id) => {
    const ci = id ? (rubric?.categories.findIndex((c) => c.id === id) ?? -1) : -1;
    const col = ci < 0 ? -1 : FIRST_CAT_COL + ci;
    el.querySelectorAll('.po-sc-table tr').forEach((tr) => {
      if (tr.classList.contains('po-sc-ghead')) return;
      [...tr.children].forEach((cell, i) => cell.classList.toggle('sc-ber-mark', i === col));
    });
  },
};

const GRADE: Target = {
  modal: 'grade',
  btnId: 'po-gr-berichten',
  bodySelector: '.po-gr-body',
  mark: (el, _rubric, id) => {
    let hit: HTMLElement | null = null;
    el.querySelectorAll<HTMLElement>('.po-gr-cat').forEach((card) => {
      const on = card.dataset.cat === id;
      card.classList.toggle('sc-ber-mark', on);
      if (on) hit = card;
    });
    (hit as HTMLElement | null)?.scrollIntoView({ block: 'nearest' });
  },
};

/** The columns before the first categorie: #, Naam, Klas. */
const FIRST_CAT_COL = 3;

function suggestions(p: People, rubric: Rubric | null, trigger: string): Suggestion[] {
  if (trigger === '@') return colleagueSuggestions(p);
  if (trigger === '&') return studentSuggestions(p);
  const cats: Suggestion[] = (rubric?.categories ?? []).map((c) => ({
    kind: 'categorie',
    id: c.id,
    label: c.naam,
    sub: `${formatNumber(c.max ?? 0)} pt`,
    section: 'Categorieën',
  }));
  return [...cats, ...observatieSuggestions(p)];
}

function tagState(p: People, rubric: Rubric | null, tag: Tag): TagState {
  const people = peopleTagState(p, tag);
  if (people) return people;
  if (tag.kind === 'categorie' && !rubric?.categories.some((c) => c.id === tag.id))
    return { removed: 'Deze categorie staat niet meer in de rubric' };
  return {};
}

/** Wires the button and the panel; call in the PO scores' `onShow`. */
export function wirePoBerichten(
  el: HTMLElement,
  exam: Exam,
  year: string,
  rubric: Rubric | null,
  refreshed = false,
): void {
  wire(SCORES, el, exam, year, rubric, refreshed);
}

/** The same for PO beoordelen; `refreshed`: reopened by Vorige / Volgende or a reload. */
export function wirePoGradeBerichten(
  el: HTMLElement,
  exam: Exam,
  year: string,
  rubric: Rubric | null,
  refreshed = false,
): void {
  wire(GRADE, el, exam, year, rubric, refreshed);
}

function wire(
  t: Target,
  el: HTMLElement,
  exam: Exam,
  year: string,
  rubric: Rubric | null,
  refreshed: boolean,
): void {
  const btn = el.querySelector<HTMLButtonElement>(`#${t.btnId}`);
  if (!btn) return;
  const thread = examThreadId(year, Store.getExamsSync(year) as Exam[], exam.id);
  const me = Store.getActiveUser()?.id;
  const body =
    el.querySelector<HTMLElement>(t.bodySelector) ?? el.querySelector<HTMLElement>('.dlg-body');
  if (Store.isGast() || !thread || !me || !body) {
    btn.remove();
    return;
  }
  const dlg = el.closest<HTMLElement>('.dlg') ?? el;
  let marked: Tag | null = null;

  const mark = (tag: Tag | null) => {
    const same = tag && marked && tag.id === marked.id;
    marked = same || tag?.kind !== 'categorie' ? null : tag;
    t.mark(el, rubric, marked?.id ?? null);
    side.refreshChips();
  };

  const side = wireSidePanel({
    btn,
    dlg,
    after: body,
    className: 'po-ber-side',
    thread,
    startOpen: refreshed && openFor.get(t.modal) === exam.id,
    onClosed: () => {
      openFor.delete(t.modal);
      mark(null);
    },
    context: async () => {
      openFor.set(t.modal, exam.id);
      // Read now, not from a cold cache when the message menu opened the modal (0.47.1).
      const obsVak = Store.getActiveSubject() ?? exam.subject;
      const obs = examObservaties(exam, obsVak ? await Store.getObservaties(obsVak) : []);
      const p = await peopleOf(
        examGroups(exam, year),
        year,
        obs,
        exam.subject ?? Store.getActiveSubject() ?? '',
        me,
      );
      return {
        kind: 'po',
        title: exam.title ?? '',
        ...(exam.volgnummer ? { badge: { exam, code: examNumber(exam) } } : {}),
        audience: audienceLine(p),
        me,
        users: new Map(p.users.map((u) => [u.id, u])),
        roleOf: (id, linked) => roleOf(p, id, linked),
        onLinked: (linked) => useThreadLinked(p, linked),
        suggestions: (t) => suggestions(p, rubric, t),
        tagState: (tag) => tagState(p, rubric, tag),
        onTagClick: (tag) => mark(tag),
        isMarked: (tag) => !!marked && marked.id === tag.id,
      };
    },
  });
}
