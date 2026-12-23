// SPDX-License-Identifier: AGPL-3.0-or-later

// The Vak field of a test or PO (decision 188, M3 decision 58): the vakken of its sectie, one or
// more. Only a sectie with several has it. In a new test it follows the jaarlaag and schoolsoort:
// a vak that is not taught there cannot be chosen. A change renumbers an existing test
// (`renumberFor`); the note under the buttons says so before saving. The core refuses removing a
// vak whose students have scores.

import { esc } from '../components/dialog';
import { renumberFor, type Renumbered, type ScopeChange } from '../domain/renumber';
import type { Exam, Group } from '../domain/types';
import { examVakken, onlyVak, vakkenOf, vakSchool, vakTaught } from '../domain/vakken';

const VAK_TITLE =
  'Eén of meer. Een vak met scores van zijn leerlingen kan niet meer worden verwijderd.';
/** Where the dialog says that the number changes. */
export const VAK_NOTE = '<p class="vak-note" aria-live="polite" hidden></p>';
export const VAK_MISSING = 'Selecteer minstens één vak.';

type VakExam = Pick<Exam, 'subject' | 'vakken' | 'jaarlaag' | 'schoolsoort'>;

/** The vakken an existing exam can have: those of its jaarlaag and schoolsoort, and its own. */
function offered(exam: VakExam): string[] {
  const own = examVakken(exam);
  return vakkenOf(exam.subject)
    .filter(([k, v]) => own.includes(k) || vakTaught(v, exam.jaarlaag, exam.schoolsoort))
    .map(([k]) => k);
}

/** Whether an existing exam has the field: its sectie has several vakken in its jaarlaag. */
export function hasVakField(exam: VakExam): boolean {
  return offered(exam).length > 1;
}

/** Whether a new exam of the sectie has the field. */
export const sectieHasVakField = (sectie: string | null | undefined): boolean =>
  vakkenOf(sectie).length > 1;

/** The field with the vakken `keys`; `locked` (a reason) disables it. */
function fieldHtml(keys: readonly string[], chosen: readonly string[], locked: string | null) {
  const school = vakSchool();
  const buttons = keys.map((key) => {
    const vak = school.vakken?.[key];
    const naam = vak?.naam ?? key;
    const on = chosen.includes(key);
    const cls = `tog-btn ${vak?.letter ? 'tog-btn--square' : 'tog-btn--control'} vak-btn${on ? ' selected' : ''}${locked ? ' tog-btn-disabled' : ''}`;
    return `<button type="button" class="${cls}" data-vak="${esc(key)}" aria-pressed="${on}" aria-label="${esc(naam)}" title="${esc(naam)}"${locked ? ' disabled' : ''}>${esc(vak?.letter || naam)}</button>`;
  });
  return `
      <div class="u-flex-none u-mb-0 form-group vak-field" title="${esc(locked ?? VAK_TITLE)}">
        <label>Vak</label>
        <div class="btn-toggle-group">${buttons.join('')}</div>
        ${VAK_NOTE}
      </div>`;
}

/** The field of an existing exam; `locked` (a reason) disables it. */
export function vakFieldHtml(exam: VakExam, locked: string | null = null): string {
  return fieldHtml(offered(exam), examVakken(exam), locked);
}

/** The field of a form that also chooses the jaarlaag and schoolsoort: every vak of the sectie. */
export function openVakFieldHtml(exam: VakExam, locked: string | null = null): string {
  return fieldHtml(
    vakkenOf(exam.subject).map(([k]) => k),
    examVakken(exam),
    locked,
  );
}

export interface VakControls {
  /** The chosen vak keys, in the order of the sectie; without a field the sectie's only vak. */
  read(): string[];
  /** The vakken, number and groups after the change (`renumberFor`), to put over the exam. */
  change(): Pick<Exam, 'vakken' | 'volgnummer' | 'groepen'>;
  /** Shows the new number after a change outside the field. */
  update(): void;
}

/** What {@link wireVakField} needs besides the exam. */
export interface VakFieldOptions {
  /** The year's exams of the sectie outside the family, for the new number. */
  others: readonly Exam[];
  /** The year's groups. */
  groups: readonly Group[];
  /** The jaarlaag and schoolsoort of a form that can change them. */
  scope?: () => { jaarlaag: string | null; schoolsoort: readonly string[] };
  /** Runs after each click. */
  onChange?: () => void;
}

const buttonsOf = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLButtonElement>('.vak-field .vak-btn'),
];

const setOn = (b: HTMLButtonElement, on: boolean) => {
  b.classList.toggle('selected', on);
  b.setAttribute('aria-pressed', String(on));
};

/** Wires the field in `root`. */
export function wireVakField(
  root: ParentNode,
  exam: Exam,
  { others, groups, scope, onChange }: VakFieldOptions,
): VakControls {
  const btns = buttonsOf(root);
  const note = root.querySelector<HTMLElement>('.vak-note');
  const read = () =>
    btns.length
      ? btns.filter((b) => b.classList.contains('selected')).map((b) => b.dataset.vak!)
      : onlyVak(exam.subject, scope?.().jaarlaag ?? exam.jaarlaag);
  /** Null while the form is not complete. */
  const renumbered = (): Renumbered | null => {
    const at = scope?.();
    const vakken = read();
    if ((btns.length && !vakken.length) || (at && (!at.jaarlaag || !at.schoolsoort.length)))
      return null;
    const change: ScopeChange = { vakken: vakken.length ? vakken : examVakken(exam) };
    if (at) Object.assign(change, at);
    return renumberFor(exam, change, others, groups);
  };
  const update = () => {
    if (!note) return;
    const r = renumbered();
    note.hidden = !r || r.before === r.after || !r.before;
    note.textContent = note.hidden
      ? ''
      : `Het toetsnummer verandert bij het opslaan van ${r!.before} in ${r!.after}.`;
  };
  const change = () => {
    const r = renumbered();
    if (!r) return {};
    const { vakken, groepen, volgnummer } = r;
    return { ...(vakken.length ? { vakken } : {}), ...(groepen ? { groepen } : {}), volgnummer };
  };
  for (const b of btns)
    b.addEventListener('click', () => {
      if (b.disabled) return;
      setOn(b, !b.classList.contains('selected'));
      update();
      onChange?.();
    });
  return { read, change, update };
}

/**
 * The field follows the form: vakken not taught in `jaarlaag` on `schoolsoorten` are off, and the
 * only one left is chosen. Returns the jaarlagen that the chosen vakken leave.
 */
export function followScope(
  root: ParentNode,
  sectie: string | null | undefined,
  scope: { jaarlaag: string | null; schoolsoorten: readonly string[] },
): string[] {
  const vakken = new Map(vakkenOf(sectie));
  const btns = buttonsOf(root);
  const fits: HTMLButtonElement[] = [];
  for (const b of btns) {
    const vak = vakken.get(b.dataset.vak ?? '');
    const ok = !!vak && vakTaught(vak, scope.jaarlaag, scope.schoolsoorten);
    b.disabled = !ok;
    b.classList.toggle('tog-btn-disabled', !ok);
    if (!ok) setOn(b, false);
    else fits.push(b);
  }
  if (scope.jaarlaag && fits.length === 1) setOn(fits[0]!, true);
  const chosen = btns.filter((b) => b.classList.contains('selected'));
  return ['1', '2', '3', '4', '5', '6'].filter((j) =>
    chosen.every((b) => vakken.get(b.dataset.vak!)!.jaarlagen.includes(j)),
  );
}
