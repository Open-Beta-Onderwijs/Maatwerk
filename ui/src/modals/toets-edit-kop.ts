// SPDX-License-Identifier: AGPL-3.0-or-later

// The heading of the toets window for its three uses (Toets bewerken, Nieuwe poging, Nieuwe toets),
// and the notice when a colleague changes the toets meanwhile.

import { testBadgeHtml } from '../components/test-badge';
import { attemptCode } from '../domain/exam-info';
import { nextVolgnummer } from '../domain/ids';
import type { Exam } from '../domain/types';
import { renderToetsen } from '../screens/toetsen';
import { closeModal, onModalSync, showReloadNotice } from '../shell/modals';
import { changedByName } from '../sync';
import { esc } from '../utils/html';

const badgeHtml = (e: Exam): string => testBadgeHtml(e, attemptCode(e));

/** `others`: the exams of the sectie outside the family, for the number of a new one. */
export function toetsKop(
  exam: Exam,
  withVak: Exam,
  o: { year: string; isEdit?: boolean; newAttemptOf?: Exam },
  others: Exam[],
): { title?: string; leadHtml?: string; subtitle?: string; subtitleHtml?: string } {
  const context = `Jaarlaag ${exam.jaarlaag} · ${(exam.schoolsoort ?? []).join(' / ') || '—'} · ${o.year}`;
  if (o.isEdit)
    return {
      title: exam.title,
      leadHtml: exam.volgnummer ? badgeHtml(exam) : '',
      subtitle: `Toets bewerken · ${context}`,
    };
  if (o.newAttemptOf)
    return {
      title: 'Nieuwe poging',
      subtitleHtml: `van ${badgeHtml(o.newAttemptOf)} ${esc(o.newAttemptOf.title)}`,
    };
  return {
    title: exam.title,
    // The number that it gets at the save.
    leadHtml: badgeHtml({ ...withVak, volgnummer: nextVolgnummer(others, withVak) }),
    subtitle: `Nieuwe toets · ${context}`,
  };
}

/**
 * Someone else changed or removed this exam while it is being edited (saving would be refused
 * anyway): the notice, and the window again with their version (`reopen`).
 */
export function meldWijziging(exam: Exam, year: string, reopen: () => Promise<void>): void {
  onModalSync('exam', async (ev) => {
    if (ev.id !== exam.id || ev.year !== year) return;
    const who = await changedByName(ev);
    if (!ev.after) {
      showReloadNotice(`Deze toets is verwijderd door een collega.`, () => {
        closeModal();
        void renderToetsen();
      });
    } else {
      showReloadNotice(
        `Deze toets is gewijzigd door ${who}. Het venster wordt opnieuw geladen.`,
        reopen,
      );
    }
  });
}
