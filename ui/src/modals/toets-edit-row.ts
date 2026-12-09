// SPDX-License-Identifier: AGPL-3.0-or-later

// One question row of Toets bewerken (spec 4.11; split from toets-edit.ts in step 53): section,
// number, max points (refused below a score already entered, decision 11), soort and RTTI.

import { maxRefusal } from '../domain/question-locks';
import {
  type NumberedQuestion,
  questionLabel,
  secIndexOf,
  sectionLabels,
} from '../domain/question-structure';
import { rttiLabel } from '../domain/rtti-names';
import type { QuestionKind } from '../domain/types';
import { esc } from '../utils/html';
import { ICONS } from '../utils/icons';

/** Options of a question's row buttons: the row is one line (spec 4.11). */
export function questionRow(
  q: NumberedQuestion,
  i: number,
  mode: string,
  hasScores: boolean,
  highest: Readonly<Record<string, number>>,
): string {
  const sec = secIndexOf(q, mode);
  const seq = mode === 'seq';
  const secBtns = sectionLabels(mode)
    .map((label, si) => {
      const selected = sec === si + 1 && !seq;
      const locked = i === 0 || seq;
      return `<button type="button" class="sec-btn${selected ? ' selected' : ''}${locked ? ' locked' : ''}${seq ? ' sec-btn-inactive' : ''}" data-qi="${i}" data-sec="${si + 1}"${seq ? ' disabled' : ''}>${seq ? '' : esc(label)}</button>`;
    })
    .join('');
  const ptsBtns = Array.from({ length: 11 }, (_, n) => {
    // Below a score already entered: refused (decision 11), unless it is the saved max.
    const why = q.max_points === n ? null : maxRefusal(highest, q.id, n);
    const off = why ? ` disabled title="${esc(why)}"` : '';
    return `<button type="button" class="tog-btn pts-btn${q.max_points === n ? ' selected' : ''}${why ? ' tog-btn-disabled' : ''}" data-qi="${i}" data-pts="${n}"${off}>${n}</button>`;
  }).join('');
  const kind = q.kind ?? 'normal';
  const kindOpt = (value: QuestionKind, label: string) =>
    `<option value="${value}"${kind === value ? ' selected' : ''}>${label}</option>`;
  const rttiBtns = (['R', 'T1', 'T2', 'I'] as const)
    .map(
      (cat) =>
        `<button type="button" class="tog-btn rtti-btn${q.rtti === cat ? ' selected' : ''}" data-qi="${i}" data-rtti="${cat}" title="${rttiLabel(cat)}">${cat}</button>`,
    )
    .join('');
  const del = hasScores
    ? ' disabled title="Er zijn scores ingevoerd voor deze toets, bestaande vragen kunnen dus niet worden verwijderd."'
    : ' title="Vraag verwijderen"';
  return `
    <tr data-qi="${i}">
      <td><div class="sec-btn-group">${secBtns}</div></td>
      <td><span class="qi-nr-display">${esc(questionLabel(q, mode))}</span></td>
      <td><div class="btn-toggle-group">${ptsBtns}</div></td>
      <td>
        <select class="kind-sel" data-qi="${i}" aria-label="Soort vraag">
          ${kindOpt('normal', 'Normaal')}${kindOpt('bonus', 'Bonus')}${kindOpt('diag', 'Diagnostisch')}
        </select>
      </td>
      <td><div class="btn-toggle-group">${rttiBtns}</div></td>
      <td><button type="button" class="btn btn--icon btn--icon-danger qi-del" data-qi="${i}" aria-label="Vraag verwijderen"${del}>${ICONS.trash}</button></td>
    </tr>`;
}
