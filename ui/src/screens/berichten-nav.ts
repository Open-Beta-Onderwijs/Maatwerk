// SPDX-License-Identifier: AGPL-3.0-or-later

// From a row of the message menu to the thread at its place (step 48b, PLAN-2 48.4): an exam
// thread opens the Toetsen tab (a resit's stack opened, decision 126), the exam (or PO) overview
// and its Scores invoeren on top with the Berichten panel open; an opdracht (rubric, step 51)
// thread opens the Opdrachten (Rubrics) tab, the item's preview and its Berichten drawer.
// Opening the thread marks it read (the panel does).
//
// When that place cannot show it, the thread opens in a dialog of its own: an exam of another
// vak than the one logged in with (a tagged colleague, the admin; the screens list one vak), or
// an opdracht or rubric the filters hide (the admin has no Rubrics tab). The admin has no Toetsen tab: the modals open over the current
// screen.

import type { ThreadSummary } from '../bridge/api';
import { opdrachtThreadContext, type OpdrachtLike } from '../components/berichten/opdracht';
import { rubricThreadContext } from '../components/berichten/rubric';
import { colleagueLabel } from '../components/berichten/people';
import { clearThreadOpen, requestThreadOpen } from '../components/berichten/signals';
import { BerichtenThread, type ThreadContext } from '../components/berichten/thread';
import { parseThreadId, type Suggestion } from '../domain/berichten';
import { testBadgeClass } from '../domain/test-type';
import type { Rubric } from '../domain/rubric';
import type { Exam } from '../domain/types';
import { openExamOverviewModal } from '../modals/exam-overview';
import { openPoGrading } from '../modals/po-beoordelen';
import { openPoOverviewModal } from '../modals/po-overview';
import { openPoScoresModal } from '../modals/po-scores';
import { openExamModal } from '../modals/toets-edit';
import { modalOpen, openModal } from '../shell/modals';
import { activeScreenName, confirmLeave, navigateTo, screenReady } from '../shell/nav';
import { toast } from '../shell/toast';
import { Store } from '../store';
import * as Sync from '../sync';
import { esc } from '../utils/html';
import { showOpdrachtThread } from './opdrachten';
import { showRubricThread } from './rubrics';
import { openScoreModal } from './scores/modal';
import { renderToetsenList, revealAttempt } from './toetsen';

/** A request that found no panel is dropped after this (the modal did not open). */
const REQUEST_MS = 8000;

const tabVisible = (screen: string): boolean => {
  const btn = document.querySelector<HTMLElement>(`.nav-btn[data-screen="${screen}"]`);
  return !!btn && !btn.classList.contains('hidden');
};

/** Switches to `screen` (asking first about unsaved input) and waits for its render. */
async function goTo(screen: 'toetsen' | 'opdrachten' | 'rubrics'): Promise<boolean> {
  if (activeScreenName() === screen) return true;
  if (!(await confirmLeave())) return false;
  navigateTo(screen);
  await screenReady();
  return true;
}

/** Opens the thread of a menu row at its place. */
export async function openThreadAt(row: ThreadSummary): Promise<void> {
  const id = parseThreadId(row.thread);
  if (!id) return;
  try {
    if (id.kind === 'toets') await openExamThread(row, id.year, id.exam);
    else if (id.kind === 'rubric') await openRubricThread(row, id.id);
    else await openOpdrachtThread(row, id.id);
  } catch (e) {
    clearThreadOpen();
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
}

async function openExamThread(row: ThreadSummary, year: string, examId: string): Promise<void> {
  await Store.loadYear(year);
  const exams = (await Store.getExams(year)) as Exam[];
  const exam = exams.find((e) => e.id === examId);
  if (!exam || modalOpen()) {
    openThreadDialog(row);
    return;
  }
  if (tabVisible('toetsen')) {
    if (!(await goTo('toetsen'))) return;
    revealAttempt(year, exam.id);
  }
  requestThreadOpen(row.thread);
  setTimeout(() => clearThreadOpen(row.thread), REQUEST_MS);
  if (exam.kind === 'po') {
    await openPoOverviewModal(exam.id, year);
    await openPoScoresModal(exam.id, year, openPoGrading);
  } else {
    await openExamOverviewModal(exam.id, year);
    openScoreModal(exam.id, year, { openExamModal, renderToetsenList });
  }
}

async function openOpdrachtThread(row: ThreadSummary, opdrachtId: string): Promise<void> {
  if (!modalOpen() && tabVisible('opdrachten')) {
    if (!(await goTo('opdrachten'))) return;
    if (showOpdrachtThread(opdrachtId, row.thread)) return;
  }
  openThreadDialog(row);
}

async function openRubricThread(row: ThreadSummary, rubricId: string): Promise<void> {
  if (!modalOpen() && tabVisible('rubrics')) {
    if (!(await goTo('rubrics'))) return;
    if (showRubricThread(rubricId, row.thread)) return;
  }
  openThreadDialog(row);
}

/**
 * The thread in a dialog of its own. The `#` and `&` suggestions need the exam's questions and
 * groups at hand, so an exam thread here offers `@` (colleagues) only; an opdracht thread has its
 * full context. Existing tags show as they were stored.
 */
export function openThreadDialog(row: ThreadSummary): void {
  const me = Store.getActiveUser()?.id;
  const id = parseThreadId(row.thread);
  if (!me || !id) return;
  void (async () => {
    let ctx: Omit<ThreadContext, 'thread'>;
    if (id.kind === 'opdracht') {
      const o = (Store.getOpdrachtenSync() as OpdrachtLike[]).find((x) => x.id === id.id) ?? {
        id: id.id,
        naam: row.title,
        vakken: row.vak ? [row.vak] : [],
      };
      ctx = await opdrachtThreadContext(o, me);
    } else if (id.kind === 'rubric') {
      // The rubric's own vak: the admin or a tagged colleague of another vak (review 51 m1).
      const all: Rubric[] = row.vak ? await Store.getRubrics(row.vak).catch(() => []) : [];
      const r = all.find((x) => x.id === id.id) ?? {
        id: id.id,
        naam: row.title,
        subject: row.vak ?? '',
      };
      ctx = await rubricThreadContext(r, me);
    } else {
      const users = Store.getUsersSync() ?? (await Store.loadUsers());
      const colleagues: Suggestion[] = users
        .filter((u) => u.actief !== false && u.id !== me)
        .map((u) => ({
          kind: 'collega',
          id: u.id,
          label: colleagueLabel(u),
          section: 'Collega’s',
        }));
      ctx = {
        kind: row.po ? 'po' : 'toets',
        title: row.title,
        audience: 'Wie de toets leest en wie getagd is',
        me,
        users: new Map(users.map((u) => [u.id, u])),
        onlyColleagues: true,
        suggestions: (t) => (t === '@' ? colleagues : []),
      };
    }
    const view = new BerichtenThread(
      {
        ...ctx,
        thread: row.thread,
        header: false,
        compact: true,
        subscribe: (changed) => Sync.on('bericht', (ev) => ev.id === row.thread && changed()),
      },
      window.maatwerk,
    );
    const badge =
      row.code !== null
        ? `<span class="${testBadgeClass({ type: row.examType, kind: row.po ? 'po' : 'toets', diagnostic: row.diagnostic })}">${esc(row.code)}</span>`
        : '';
    openModal({
      title: 'Berichten',
      subtitleHtml: `${badge}<span>${esc(row.title)}</span>`,
      size: 'md',
      fixedHeight: true,
      className: 'dlg--ber-thread',
      bodyClass: 'ber-dlg-body',
      body: view.el,
      onClose: () => view.destroy(),
    });
    await view.load();
    view.focus();
  })().catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'));
}
