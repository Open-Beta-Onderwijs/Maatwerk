// SPDX-License-Identifier: AGPL-3.0-or-later

// The wiskunde bovenbouw Subcategorie field of an existing test or PO (decision 188): A-D, one
// or more. A change renumbers the test (`renumberFor`); the note under the buttons says so before
// saving. The core refuses removing a subcategory whose students have scores.

import { esc } from '../components/dialog';
import { renumberFor } from '../domain/wis-renumber';
import type { Exam } from '../domain/types';
import { examWisSubs, WIS_SUBS } from '../domain/wis-subs';

const LETTERS: Readonly<Record<string, string>> = { wisa: 'A', wisb: 'B', wisc: 'C', wisd: 'D' };

export const WIS_SUB_TITLE =
  'Eén of meer. Een subcategorie met scores van haar leerlingen kan niet meer worden verwijderd.';

/** Whether `exam` has the field: wiskunde, jaarlaag 4-6. */
export function hasWisSubField(exam: Pick<Exam, 'subject' | 'jaarlaag'>): boolean {
  return exam.subject === 'wi' && parseInt(String(exam.jaarlaag ?? ''), 10) >= 4;
}

/** The field; `locked` (a reason) disables it. */
export function wisSubFieldHtml(exam: Exam, locked: string | null = null): string {
  const chosen = examWisSubs(exam);
  const title = locked ?? WIS_SUB_TITLE;
  return `
      <div class="u-flex-none u-mb-0 form-group wis-sub-field" title="${esc(title)}">
        <label>Subcategorie</label>
        <div class="btn-toggle-group">
          ${WIS_SUBS.map((v) => {
            const on = chosen.includes(v);
            return `<button type="button" class="tog-btn tog-btn--square sub-btn${on ? ' selected' : ''}${locked ? ' tog-btn-disabled' : ''}" data-sub="${v}" aria-pressed="${on}"${locked ? ' disabled' : ''}>${LETTERS[v]}</button>`;
          }).join('')}
        </div>
        <p class="wis-sub-note" aria-live="polite" hidden></p>
      </div>`;
}

export interface WisSubControls {
  /** The chosen subcategories, A-D order. */
  read(): string[];
  /** The number after the change (`renumberFor`). */
  volgnummer(): number | undefined;
}

/**
 * Wires the field in `root`. `others`: the year's exams of the vak outside the family, for the
 * new number.
 */
export function wireWisSubs(root: ParentNode, exam: Exam, others: readonly Exam[]): WisSubControls {
  const btns = [...root.querySelectorAll<HTMLButtonElement>('.wis-sub-field .sub-btn')];
  const note = root.querySelector<HTMLElement>('.wis-sub-note');
  const read = () =>
    btns.filter((b) => b.classList.contains('selected')).map((b) => b.dataset.sub!);
  const update = () => {
    const r = renumberFor(exam, read(), others);
    if (!note) return;
    note.hidden = r.before === r.after || !r.before;
    note.textContent = note.hidden
      ? ''
      : `Het toetsnummer verandert bij het opslaan van ${r.before} in ${r.after}.`;
  };
  for (const b of btns)
    b.addEventListener('click', () => {
      if (b.disabled) return;
      const on = b.classList.toggle('selected');
      b.setAttribute('aria-pressed', String(on));
      update();
    });
  return { read, volgnummer: () => renumberFor(exam, read(), others).volgnummer };
}
