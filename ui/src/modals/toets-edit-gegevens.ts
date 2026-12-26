// SPDX-License-Identifier: AGPL-3.0-or-later

// The form of a test (step M5.7, board 152 B): the rows that Nieuwe toets and Toets bewerken share,
// and the tab Gegevens en groepen, with what cannot change after creation as text and the groepen
// beside it.

import { type StructureMode, STRUCTURE_OPTIONS } from '../domain/question-structure';
import { formatNTerm } from '../domain/format';
import type { Exam } from '../domain/types';
import { esc } from '../utils/html';
import { ICONS } from '../utils/icons';
import {
  DIAG_NOTE,
  LOCKED_TITLE,
  periodeField,
  soortKeuzeField,
  stepper,
  stepperField,
} from './exam-fields';
import { GROEPEN_FIELD } from './exam-groepen';
import { vakFieldHtml } from './vak-field';

const LATER = 'Komt in een volgende versie';

interface RijOpties {
  /** After the ids of the fields: `2` in Toets bewerken. */
  id?: string;
  /** The fields that belong to all attempts are locked (decision 5). */
  family?: boolean;
}

/** Naam and Soort. */
export function naamRij(exam: Exam, { id = '', family = false }: RijOpties = {}): string {
  return `<div class="form-row exam-gegevens__rij">
      <div class="exam-gegevens__naam u-mb-0 form-group">
        <label for="f-etitle${id}">Naam</label>
        <input id="f-etitle${id}" type="text" value="${esc(exam.title ?? '')}"${id ? '' : ' placeholder="PTA t.na-3 (H4, 9, 11, K3)"'} />
      </div>
      ${soortKeuzeField({ pta: exam.type === 'pta', diag: !!exam.diagnostic }, family)}
    </div>`;
}

/**
 * A choice of which only the first exists yet (M5 decision 61): the others hold their place until
 * M6 and store nothing.
 */
const eersteKeuze = (label: string, [nu, ...later]: readonly string[]) =>
  `<div class="u-flex-none u-mb-0 form-group">
        <label>${label}</label>
        <div class="btn-toggle-group exam-seg">
          <button type="button" class="tog-btn tog-btn--control selected">${nu}</button>
          ${later.map((l) => `<button type="button" class="tog-btn tog-btn--control tog-btn-disabled" title="${LATER}" disabled>${l}</button>`).join('')}
        </div>
      </div>`;

const cesuurVeld = (id: string, label: string) =>
  stepper(id, { label, value: 0, shown: '–', step: 1, min: 0, max: 0, disabled: true });

/** Weging, Weging SE and Taxonomie; Cijferbepaling, N-term and Cesuur (M5 decision 60). */
export function cijferRijen(exam: Exam, { id = '', family = false }: RijOpties = {}): string {
  const step = { step: 0.5, min: 0, max: 100 };
  const weging = exam.weging ?? 1;
  const nterm = exam.n_term ?? 1;
  return `<div class="form-row exam-gegevens__rij">
      ${stepperField('Weging', `f-eweging${id}`, { value: weging, ...step }, family)}
      ${stepperField('Weging SE', `f-eweging-se${id}`, { value: exam.weging_se ?? weging, ...step }, family)}
      ${eersteKeuze('Taxonomie', ['RTTI', 'OBIT', 'Bloom', 'Geen'])}
    </div>
    <div class="form-row exam-gegevens__rij">
      ${eersteKeuze('Cijferbepaling', ['N-term', 'Cesuur'])}
      ${stepperField('N-term', `f-enterm${id}`, { value: nterm, shown: formatNTerm(nterm), step: 0.1, min: 0, max: 3 })}
      <div class="u-flex-none u-mb-0 form-group" title="${LATER}">
        <label>Cesuur</label>
        <div class="btn-toggle-group exam-cesuur">${cesuurVeld('f-ecesuur-1', 'Cesuur, eerste veld')}${cesuurVeld('f-ecesuur-2', 'Cesuur, tweede veld')}</div>
      </div>
    </div>`;
}

/** The numbering of a new test or attempt as one choice; "Alleen totaal" has no questions. */
export function nummeringField(mode: string): string {
  const buttons = STRUCTURE_OPTIONS.map(
    (s) =>
      `<button type="button" class="tog-btn tog-btn--control num-btn${s.value === mode ? ' selected' : ''}" data-mode="${s.value}" title="${esc(s.label)}">${esc(s.kort)}</button>`,
  ).join('');
  return `<div class="u-flex-none u-mb-0 form-group">
      <label>Nummering van de vragen</label>
      <div class="btn-toggle-group exam-seg">${buttons}</div>
    </div>`;
}

export const chosenNummering = (root: ParentNode): StructureMode =>
  (root.querySelector<HTMLElement>('.num-btn.selected')?.dataset.mode ?? 'roman') as StructureMode;

export function setNummering(root: ParentNode, mode: string): void {
  root
    .querySelectorAll<HTMLElement>('.num-btn')
    .forEach((b) => b.classList.toggle('selected', b.dataset.mode === mode));
}

/** Locks the choice with the reason; null opens it again. */
export function lockNummering(root: ParentNode, reason: string | null): void {
  const btns = root.querySelectorAll<HTMLButtonElement>('.num-btn');
  btns.forEach((b) => {
    b.disabled = !!reason;
    b.classList.toggle('tog-btn-disabled', !!reason);
  });
  const group = btns[0]?.closest<HTMLElement>('.form-group');
  if (group) group.title = reason ?? '';
}

/** `onChange` after each choice, and once at the start. */
export function wireNummering(root: ParentNode, onChange: (mode: StructureMode) => void): void {
  root.querySelectorAll<HTMLElement>('.num-btn').forEach((b) =>
    b.addEventListener('click', () => {
      setNummering(root, b.dataset.mode!);
      onChange(chosenNummering(root));
    }),
  );
  onChange(chosenNummering(root));
}

const familie = (vakField: boolean) =>
  `Soort, ${vakField ? 'vak, ' : ''}periode, wegingen en groepen wijzig je via de verzamelkaart, voor alle pogingen tegelijk.`;

/** The panel. `poging`: a new attempt, which has the schoolsoort and jaarlaag of its original. */
export function gegevensHtml(
  exam: Exam,
  o: { family: boolean; vakField: boolean; poging: boolean },
): string {
  const vast = [
    ['Schoolsoort', (exam.schoolsoort ?? []).join(' / ') || '—'],
    ['Jaarlaag', String(exam.jaarlaag ?? '—')],
    [
      'Nummering',
      STRUCTURE_OPTIONS.find((s) => s.value === (exam.structureMode ?? 'roman'))?.label ?? '—',
    ],
  ];
  const rij = { id: '2', family: o.family };
  return `
    <div class="exam-gegevens">
      <div class="exam-gegevens__form">
        ${o.family ? `<p class="exam-vast__uitleg">${ICONS.lock}${familie(o.vakField)}</p>` : ''}
        ${naamRij(exam, rij)}
        <div class="exam-vast">
          <dl>${vast.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
          <p class="exam-vast__uitleg">${ICONS.lock}${
            o.poging
              ? 'Schoolsoort en jaarlaag zijn die van het origineel.'
              : 'Schoolsoort, jaarlaag en nummering kunnen na het maken van de toets niet meer veranderen.'
          }</p>
        </div>
        <div class="form-row exam-gegevens__rij">
          ${o.vakField ? vakFieldHtml(exam, o.family ? LOCKED_TITLE : null, true) : ''}
          ${periodeField(exam.periode, o.family, 'u-flex-none')}
        </div>
        ${cijferRijen(exam, rij)}
        ${DIAG_NOTE}
      </div>
      ${GROEPEN_FIELD}
    </div>`;
}
