// SPDX-License-Identifier: AGPL-3.0-or-later

// The tab Gegevens en groepen of Toets bewerken (step M5.7, board 152 B): the form of a new test,
// with what cannot change after creation as text, and the groepen beside it.

import { STRUCTURE_OPTIONS } from '../domain/question-structure';
import { formatNTerm } from '../domain/format';
import type { Exam } from '../domain/types';
import { esc } from '../utils/html';
import { ICONS } from '../utils/icons';
import {
  DIAG_NOTE,
  LOCKED_TITLE,
  periodeField,
  soortKeuzeField,
  stepperField,
} from './exam-fields';
import { GROEPEN_FIELD } from './exam-groepen';
import { vakFieldHtml } from './vak-field';

const familie = (vakField: boolean) =>
  `Soort, ${vakField ? 'vak, ' : ''}periode, wegingen en groepen wijzig je via de verzamelkaart, voor alle pogingen tegelijk.`;

/** The panel. `family`: the fields that belong to all attempts are locked (decision 5). */
export function gegevensHtml(exam: Exam, o: { family: boolean; vakField: boolean }): string {
  const vast = [
    ['Schoolsoort', (exam.schoolsoort ?? []).join(' / ') || '—'],
    ['Jaarlaag', String(exam.jaarlaag ?? '—')],
    [
      'Nummering',
      STRUCTURE_OPTIONS.find((s) => s.value === (exam.structureMode ?? 'roman'))?.label ?? '—',
    ],
  ];
  const step = { step: 0.5, min: 0, max: 100 };
  return `
    <div class="exam-gegevens">
      <div class="exam-gegevens__form">
        ${o.family ? `<p class="exam-vast__uitleg">${ICONS.lock}${familie(o.vakField)}</p>` : ''}
        <div class="form-row exam-gegevens__rij">
          <div class="exam-gegevens__naam u-mb-0 form-group">
            <label for="f-etitle2">Naam</label>
            <input id="f-etitle2" type="text" value="${esc(exam.title)}" />
          </div>
          ${soortKeuzeField({ pta: exam.type === 'pta', diag: !!exam.diagnostic }, o.family)}
        </div>
        <div class="exam-vast">
          <dl>${vast.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
          <p class="exam-vast__uitleg">${ICONS.lock}Schoolsoort, jaarlaag en nummering kunnen na het maken van de toets niet meer veranderen.</p>
        </div>
        <div class="form-row exam-gegevens__rij">
          ${o.vakField ? vakFieldHtml(exam, o.family ? LOCKED_TITLE : null, true) : ''}
          ${periodeField(exam.periode, o.family, 'u-flex-none')}
        </div>
        <div class="form-row exam-gegevens__rij">
          ${stepperField('Weging', 'f-eweging2', { value: exam.weging ?? 1, ...step }, o.family)}
          ${stepperField('Weging SE', 'f-eweging-se2', { value: exam.weging_se ?? exam.weging ?? 1, ...step }, o.family)}
          ${stepperField('N-term', 'f-enterm2', { value: exam.n_term ?? 1, shown: formatNTerm(exam.n_term ?? 1), step: 0.1, min: 0, max: 3 })}
        </div>
        ${DIAG_NOTE}
      </div>
      ${GROEPEN_FIELD}
    </div>`;
}
