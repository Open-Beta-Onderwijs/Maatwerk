// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten in the PO scores (step 48, design 3.1): the same side panel as Scores invoeren; `#`
// is a rubric categorie or an observatie (decision 121). A categorie chip marks its column. The
// modal rebuilds itself on a refresh, so whether the panel is open is kept per PO.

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
import type { Exam, Observatie } from '../domain/types';
import { examGroups } from '../screens/scores/roster';
import { Store } from '../store';

export const PO_BERICHTEN_BUTTON_HTML = berichtenButtonHtml('po-sc-berichten');

/** The PO whose panel was open: a refresh of its modal (not a new open) keeps it open. */
let openFor: string | null = null;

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
  const btn = el.querySelector<HTMLButtonElement>('#po-sc-berichten');
  if (!btn) return;
  const thread = examThreadId(year, Store.getExamsSync(year) as Exam[], exam.id);
  const me = Store.getActiveUser()?.id;
  const body =
    el.querySelector<HTMLElement>('.po-sc-body') ?? el.querySelector<HTMLElement>('.dlg-body');
  if (Store.isGast() || !thread || !me || !body) {
    btn.remove();
    return;
  }
  const dlg = el.closest<HTMLElement>('.dlg') ?? el;
  let marked: Tag | null = null;

  const mark = (tag: Tag | null) => {
    const same = tag && marked && tag.id === marked.id;
    marked = same || tag?.kind !== 'categorie' ? null : tag;
    const ci = marked ? (rubric?.categories.findIndex((c) => c.id === marked!.id) ?? -1) : -1;
    const col = ci < 0 ? -1 : FIRST_CAT_COL + ci;
    el.querySelectorAll('.po-sc-table tr').forEach((tr) => {
      if (tr.classList.contains('po-sc-ghead')) return;
      [...tr.children].forEach((cell, i) => cell.classList.toggle('sc-ber-mark', i === col));
    });
    side.refreshChips();
  };

  const allObs = Store.getObservatiesSync() as Observatie[];
  const obs = (exam.obs_ids ?? [])
    .map((id) => allObs.find((o) => o.id === id))
    .filter((o): o is Observatie => !!o);

  const side = wireSidePanel({
    btn,
    dlg,
    after: body,
    className: 'po-ber-side',
    thread,
    startOpen: refreshed && openFor === exam.id,
    onClosed: () => {
      openFor = null;
      mark(null);
    },
    context: async () => {
      openFor = exam.id;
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
        ...(exam.volgnummer ? { badge: String(exam.volgnummer) } : {}),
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
