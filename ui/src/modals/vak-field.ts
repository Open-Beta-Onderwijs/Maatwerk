// SPDX-License-Identifier: AGPL-3.0-or-later

// The Vak field of a test or PO (decision 188, M3 decision 58): the vakken of its sectie, one or
// more when the sectie combines them (M3 decision 62). Only a sectie with several has it. In a new
// test it follows the jaarlaag and schoolsoort: a vak that is not taught there cannot be chosen. A
// change renumbers an existing test (`renumberFor`); the note under the buttons says so before
// saving. The core refuses removing a vak whose students have scores.

import { esc } from '../components/dialog';
import { renumberFor, type Renumbered, type ScopeChange } from '../domain/renumber';
import type { Exam, Group } from '../domain/types';
import { examVakken, onlyVak, vakkenOf, vakNaam, vakSchool, vakTaught } from '../domain/vakken';
import { inSentence, vakkenCombined } from '../domain/categories';

const VAK_TITLE = 'Een vak met scores van zijn leerlingen kan niet meer worden verwijderd.';
const VAK_SCORED = 'Er zijn al scores van leerlingen van dit vak: het blijft bij de toets.';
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

/** "één vak; wiskunde A & wiskunde C kunnen samen": what one exam can have. */
function samen(sectie: string | null | undefined, keys: readonly string[]): string {
  const sets = (vakSchool().secties?.[sectie ?? '']?.combinaties?.vakken ?? [])
    .map((set) => keys.filter((k) => set.includes(k)).map((k) => vakNaam(k)))
    .filter((names) => names.length > 1)
    .map((names) => names.map(inSentence).join(' & '));
  return sets.length ? `één vak; ${sets.join(' en ')} kunnen samen` : 'één vak';
}

/**
 * The field with the vakken `keys`; `locked` (a reason) disables it. `names`: their names, else
 * the letters.
 */
function fieldHtml(
  sectie: string | null | undefined,
  keys: readonly string[],
  chosen: readonly string[],
  locked: string | null,
  names = false,
) {
  const school = vakSchool();
  const buttons = keys.map((key) => {
    const vak = school.vakken?.[key];
    const naam = vak?.naam ?? key;
    const on = chosen.includes(key);
    const letter = names ? '' : vak?.letter;
    const cls = `tog-btn ${letter ? 'tog-btn--square' : `tog-btn--control${names ? ' exam-chip' : ''}`} vak-btn${on ? ' selected' : ''}${locked ? ' tog-btn-disabled' : ''}`;
    return `<button type="button" class="${cls}" data-vak="${esc(key)}" aria-pressed="${on}" aria-label="${esc(naam)}" title="${esc(naam)}"${locked ? ' disabled' : ''}>${esc(letter || naam)}</button>`;
  });
  return `
      <div class="u-flex-none u-mb-0 form-group vak-field" title="${esc(locked ?? VAK_TITLE)}">
        <label>Vak</label>
        <div class="${names ? 'exam-chips' : 'btn-toggle-group'}">${buttons.join('')}</div>
        ${names ? `<span class="vak-samen">${esc(samen(sectie, keys))}</span>` : ''}
        ${VAK_NOTE}
      </div>`;
}

/** The field of an existing exam; `locked` (a reason) disables it, `names` as in `fieldHtml`. */
export function vakFieldHtml(exam: VakExam, locked: string | null = null, names = false): string {
  return fieldHtml(exam.subject, offered(exam), examVakken(exam), locked, names);
}

/** The field of a form that also chooses the jaarlaag and schoolsoort: every vak of the sectie. */
export function openVakFieldHtml(exam: VakExam, locked: string | null = null): string {
  return fieldHtml(
    exam.subject,
    vakkenOf(exam.subject).map(([k]) => k),
    examVakken(exam),
    locked,
    true,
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
  /** The chosen groups (`wireGroepen`); without it they follow the vakken. */
  groepen?: () => string[] | undefined;
  /** Vakken that stay: students of theirs have scores. */
  fixed?: readonly string[];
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
  { others, groups, scope, groepen, fixed = [], onChange }: VakFieldOptions,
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
    const chosen = groepen?.();
    if (chosen) change.groepen = chosen;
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
  const combined = (a: string, b: string) =>
    a === b || vakkenCombined(vakSchool(), exam.subject ?? '', a, b);
  for (const b of btns) {
    const key = b.dataset.vak!;
    if (fixed.includes(key) || fixed.some((f) => !combined(f, key))) {
      b.disabled = true;
      b.dataset.fixed = '1';
      b.title = fixed.includes(key)
        ? VAK_SCORED
        : `${vakNaam(key)} is niet gecombineerd met ${fixed.map((f) => vakNaam(f)).join(', ')}, waar al scores van zijn.`;
      if (!fixed.includes(key)) b.classList.add('tog-btn-disabled');
    }
    b.addEventListener('click', () => {
      if (b.disabled) return;
      const on = !b.classList.contains('selected');
      setOn(b, on);
      // One category (M3 decision 62): a vak that is not combined with this one makes way.
      if (on) for (const x of btns) if (!combined(key, x.dataset.vak!)) setOn(x, false);
      onChange?.();
      update();
    });
  }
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
    // Scores decide this one (`wireVakField`).
    if (b.dataset.fixed) continue;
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
