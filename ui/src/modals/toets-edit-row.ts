// SPDX-License-Identifier: AGPL-3.0-or-later

// The markup of the question table (design spec 4.11; M5 decisions 58 and 59): the heading row of an
// opgave and one row per question. `toets-edit-vragen.ts` holds what they do.

import { opgaveSummary } from '../domain/exam-info';
import { formatNumber } from '../domain/format';
import { maxRefusal } from '../domain/question-locks';
import { MAX_OPGAVEN, type NumberedQuestion, type Opgave } from '../domain/question-structure';
import { rttiLabel } from '../domain/rtti-names';
import type { QuestionKind } from '../domain/types';
import { esc } from '../utils/html';
import { ICONS } from '../utils/icons';

export const RTTI_KEUZES = (['R', 'T1', 'T2', 'I'] as const).map(
  (value) => [value, rttiLabel(value)] as const,
);
export const SOORT_KEUZES: readonly (readonly [QuestionKind, string])[] = [
  ['normal', 'Normaal'],
  ['bonus', 'Bonus'],
  ['diag', 'Diagnostisch'],
];
/** `open`, or the number of opties of a meerkeuzevraag (M5 decision 66). */
export const TYPE_KEUZES: readonly (readonly [string, string])[] = [
  ['open', 'Open vraag'],
  ...['2', '3', '4', '5', '6'].map((n) => [n, `MC ${n} opties`] as const),
];
export const typeOf = (q: NumberedQuestion): string =>
  q.type === 'mc' ? String(q.opties ?? '') : 'open';

export const HOOGSTENS = `Een toets heeft hoogstens ${MAX_OPGAVEN} opgaven.`;
const NIET_WEG =
  'Er zijn scores ingevoerd voor deze toets, bestaande vragen kunnen dus niet worden verwijderd.';
const LAATSTE = 'Een toets heeft minstens één vraag.';

/** The lowest and highest maximum that a question can get. */
export interface PuntenGrens {
  min: number;
  max: number;
}

export interface RijOpties {
  /** Its label: `II3`, `1a`, `4`. */
  label: string;
  grens: PuntenGrens;
  hasScores: boolean;
  highest: Readonly<Record<string, number>>;
  chosen: boolean;
  /** Numbered through (`seq`): no opgaven, so nothing to split. */
  seq: boolean;
  /** The first question of its opgave. */
  first: boolean;
  /** The exam has as many opgaven as it can have. */
  full: boolean;
  /** The only question of the exam. */
  only: boolean;
}

const off = (why: string | null, title: string) =>
  why ? ` disabled title="${esc(why)}"` : ` title="${esc(title)}"`;

/** The heading of an opgave; `previous` is the one before it. */
export function opgaveRow(
  o: Opgave,
  questions: readonly NumberedQuestion[],
  previous: Opgave | undefined,
): string {
  const merge = previous
    ? `<button type="button" class="btn btn--text btn--sm q-samen" data-qi="${o.start}" aria-label="Samenvoegen met vorige: opgave ${esc(o.label)} bij opgave ${esc(previous.label)}">Samenvoegen met vorige</button>`
    : '';
  return `
    <tr class="q-kop">
      <th scope="rowgroup" colspan="8"><div class="q-kop__rij">
        <span class="q-kop__naam">Opgave ${esc(o.label)}</span>
        <span class="q-kop__som">${esc(opgaveSummary(questions))}</span>
        ${merge}
        <button type="button" class="btn btn--text btn--sm q-erbij" data-qi="${o.end - 1}" aria-label="+ Vraag toevoegen aan opgave ${esc(o.label)}">+ Vraag</button>
      </div></th>
    </tr>`;
}

const buttons = (
  cls: string,
  name: string,
  keuzes: readonly (readonly [string, string])[],
  text: (value: string) => string,
  value: string,
) =>
  `<div class="btn-toggle-group q-seg" role="group" aria-label="${esc(name)}">${keuzes
    .map(
      ([v, label]) =>
        `<button type="button" class="tog-btn ${cls}${v === value ? ' selected' : ''}" data-v="${v}" aria-pressed="${v === value}" aria-label="${esc(label)}" title="${esc(label)}">${text(v)}</button>`,
    )
    .join('')}</div>`;

/** Why the points stop above 0, for the tooltip. */
const puntenTitle = (q: NumberedQuestion, o: Pick<RijOpties, 'grens' | 'highest'>) =>
  o.grens.min > 0 ? maxRefusal(o.highest, q.id, o.grens.min - 1) : null;

/** One question. */
export function questionRow(q: NumberedQuestion, i: number, o: RijOpties): string {
  const l = esc(o.label);
  const why = puntenTitle(q, o);
  const split = o.first ? 'Hier begint al een opgave.' : o.full ? HOOGSTENS : null;
  const weg = o.hasScores ? NIET_WEG : o.only ? LAATSTE : null;
  return `
    <tr class="q-rij${o.chosen ? ' q-rij--gekozen' : ''}" data-qi="${i}">
      <td class="q-keuze"><input type="checkbox" class="q-kies" aria-label="Vraag ${l} kiezen"${o.chosen ? ' checked' : ''} /></td>
      <th scope="row" class="q-nr">${l}</th>
      <td>
        <div class="num-spinner q-punten"${why ? ` title="${esc(why)}"` : ''}>
          <button type="button" class="spin-btn spin-minus" aria-label="Punten van vraag ${l} lager"${q.max_points <= o.grens.min ? ' disabled' : ''}>−</button>
          <input class="spin-val" inputmode="numeric" value="${esc(formatNumber(q.max_points))}" aria-label="Punten van vraag ${l}" />
          <button type="button" class="spin-btn spin-plus" aria-label="Punten van vraag ${l} hoger"${q.max_points >= o.grens.max ? ' disabled' : ''}>+</button>
        </div>
      </td>
      <td><select class="q-type" aria-label="Type van vraag ${l}">${TYPE_KEUZES.map(
        ([v, label]) =>
          `<option value="${v}"${typeOf(q) === v ? ' selected' : ''}>${label}</option>`,
      ).join('')}</select></td>
      <td>${buttons('q-rtti', `RTTI van vraag ${o.label}`, RTTI_KEUZES, (v) => v, q.rtti)}</td>
      <td>${buttons('q-soort', `Bonus of diagnostisch, vraag ${o.label}`, SOORT_KEUZES, (v) => v[0]!.toUpperCase(), q.kind ?? 'normal')}</td>
      <td class="q-ow"><div>
        <ul class="q-chips" role="list" aria-label="Onderwerpen van vraag ${l}" hidden></ul>
        <button type="button" class="q-ow__plus" aria-label="+ Onderwerp bij vraag ${l}" aria-haspopup="dialog" aria-expanded="false" title="Onderwerp kiezen">+ Onderwerp</button>
      </div></td>
      <td class="q-acties"><div>
        ${o.seq ? '' : `<button type="button" class="btn btn--icon q-split" aria-label="Nieuwe opgave vanaf vraag ${l}"${off(split, 'Nieuwe opgave vanaf deze vraag')}>${ICONS.split}</button>`}
        <button type="button" class="btn btn--icon btn--icon-danger qi-del" aria-label="Vraag ${l} verwijderen"${off(weg, 'Vraag verwijderen')}>${ICONS.trash}</button>
      </div></td>
    </tr>`;
}

/** Shows the values of `q` in its row, without drawing it again: the focus stays. */
export function syncRow(tr: HTMLElement, q: NumberedQuestion, grens: PuntenGrens): void {
  tr.querySelector<HTMLInputElement>('.spin-val')!.value = formatNumber(q.max_points);
  tr.querySelector<HTMLButtonElement>('.spin-minus')!.disabled = q.max_points <= grens.min;
  tr.querySelector<HTMLButtonElement>('.spin-plus')!.disabled = q.max_points >= grens.max;
  tr.querySelector<HTMLSelectElement>('.q-type')!.value = typeOf(q);
  const press = (cls: string, value: string) =>
    tr
      .querySelectorAll<HTMLElement>(cls)
      .forEach((b) => b.classList.toggle('selected', b.dataset.v === value));
  press('.q-rtti', q.rtti);
  press('.q-soort', q.kind ?? 'normal');
}
