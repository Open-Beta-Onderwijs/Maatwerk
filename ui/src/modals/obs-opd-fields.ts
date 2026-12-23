// SPDX-License-Identifier: AGPL-3.0-or-later

// The chip fields that Observatie bewerken and Opdracht bewerken share (design spec 4.12, board
// 15): Schoolsoort, Vakken and Jaarlagen as toggle buttons.

import { esc } from '../utils/html';
import { sectieEmoji } from '../domain/login';
import { sectieKeys, sectieNaam, vakkenOf } from '../domain/vakken';
import { Store } from '../store';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';

const JAARLAGEN = ['1', '2', '3', '4', '5', '6'] as const;

/** A labelled group of toggle buttons; `id` is the group's element id, `attr` its data key. */
export function chipField({
  label,
  id,
  attr,
  items,
  selected,
  disabled = [],
  locked = [],
  lockTitle = '',
  square = false,
}: {
  label: string;
  id: string;
  attr: string;
  items: readonly (readonly [string, string])[];
  selected: readonly string[];
  disabled?: readonly string[];
  /** Selected chips that stay on (disabled with `lockTitle` as the tooltip). */
  locked?: readonly string[];
  lockTitle?: string;
  square?: boolean;
}): string {
  const buttons = items
    .map(([key, text]) => {
      const on = selected.includes(key);
      const lock = on && locked.includes(key);
      const off = lock || disabled.includes(key);
      const title = lock && lockTitle ? ` title="${esc(lockTitle)}"` : '';
      return `<button type="button" class="tog-btn chip-btn${square ? ' chip-btn--square' : ''}${on ? ' selected' : ''}${off ? ' tog-btn-disabled' : ''}"
        data-${attr}="${esc(key)}" aria-pressed="${on}"${off ? ' disabled' : ''}${title}>${esc(text)}</button>`;
    })
    .join('');
  return `<div class="form-group">
      <span class="form-label" id="${id}-label">${esc(label)}</span>
      <div class="btn-toggle-group" id="${id}" role="group" aria-labelledby="${id}-label">${buttons}</div>
    </div>`;
}

/** Chips a linked test or rubric keeps on (Observatie bewerken), with their tooltip. */
export interface ChipLock {
  locked: readonly string[];
  lockTitle: string;
}

/** Schoolsoort chips; the school's own schoolsoorten only, when it set them. */
export function schoolsoortField(id: string, selected: readonly string[], lock?: ChipLock): string {
  const school = (Store.getSchoolSync().schoolsoort ?? []) as string[];
  return chipField({
    label: 'Schoolsoort',
    id,
    attr: 'ss',
    items: SCHOOLSOORTEN.map((s) => [s, s] as const),
    selected,
    disabled: school.length ? SCHOOLSOORTEN.filter((s) => !school.includes(s)) : [],
    ...lock,
  });
}

/** The own sectie of a teacher, whose items keep a vak of it; the admin has none. */
const ownSectie = (): string | null =>
  Store.isAdminActive() ? null : (Store.getActiveSubject() as string | null);

/**
 * The vakken, a heading per sectie with the own sectie first (M3 board 116 A). Wire it with
 * {@link wireVakken}: that keeps the own sectie's last vak on.
 */
export function vakkenField(id: string, selected: readonly string[]): string {
  const own = ownSectie();
  const keys = sectieKeys().filter((s) => vakkenOf(s).length);
  const secties = [...keys.filter((s) => s === own), ...keys.filter((s) => s !== own)];
  const groups = secties.map((s) => {
    const eigen = s === own;
    const buttons = vakkenOf(s).map(([key, vak]) => {
      const on = selected.includes(key);
      return `<button type="button" class="tog-btn chip-btn${on ? ' selected' : ''}" data-vak="${esc(key)}" aria-pressed="${on}">${esc(vak.naam)}</button>`;
    });
    return `<div class="vak-sectie${eigen ? ' vak-sectie--eigen' : ''}">
        <span class="vak-sectie__naam" id="${id}-${esc(s)}"><span aria-hidden="true">${esc(sectieEmoji(s))}</span> ${esc(sectieNaam(s))}${eigen ? ' · eigen sectie' : ''}</span>
        <div class="btn-toggle-group" role="group" aria-labelledby="${id}-${esc(s)}">${buttons.join('')}</div>
      </div>`;
  });
  const hint =
    own && secties.length > 1
      ? '<p class="form-line">Je eigen sectie blijft altijd gekozen. Een vak van een andere sectie mag erbij; die sectie kan dit dan ook gebruiken.</p>'
      : '';
  return `<div class="form-group">
      <span class="form-label" id="${id}-label">Vakken</span>
      <div class="vak-secties" id="${id}" role="group" aria-labelledby="${id}-label">${groups.join('')}</div>
      ${hint}
    </div>`;
}

/**
 * Wires the field: each chip flips on click, but the last vak of the own sectie stays on, and so
 * does what `locks` (after each flip) names with its reason.
 */
export function wireVakken(
  root: HTMLElement,
  id: string,
  { locks, onChange }: { locks?: () => ChipLock; onChange?: () => void } = {},
): void {
  const update = () => {
    const lock = locks?.();
    const own = root.querySelectorAll(`#${id} .vak-sectie--eigen .chip-btn.selected`);
    for (const b of root.querySelectorAll<HTMLButtonElement>(`#${id} .chip-btn`)) {
      const on = b.classList.contains('selected');
      const reason =
        on && lock?.locked.includes(b.dataset.vak ?? '')
          ? lock.lockTitle
          : own.length === 1 && own[0] === b
            ? 'Je eigen sectie blijft altijd gekozen.'
            : null;
      b.disabled = !!reason;
      b.classList.toggle('tog-btn-disabled', !!reason);
      if (reason) b.title = reason;
      else b.removeAttribute('title');
    }
  };
  update();
  wireChips(root, [id], () => {
    update();
    onChange?.();
  });
}

/** Why these vakken cannot be saved, or null. */
export function vakkenProblem(vakken: readonly string[]): string | null {
  if (!vakken.length) return 'Selecteer minstens één vak.';
  const own = ownSectie();
  if (own && !vakkenOf(own).some(([key]) => vakken.includes(key)))
    return `Selecteer minstens één vak van je eigen sectie (${sectieNaam(own)}).`;
  return null;
}

export function jaarlagenField(
  id: string,
  selected: readonly (string | number)[],
  lock?: ChipLock,
): string {
  return chipField({
    label: 'Jaarlagen',
    id,
    attr: 'jl',
    items: JAARLAGEN.map((j) => [j, j] as const),
    selected: selected.map(String),
    square: true,
    ...lock,
  });
}

/** Toggling: every enabled chip of the groups flips on click; `onChange` after each flip. */
export function wireChips(root: HTMLElement, groupIds: string[], onChange?: () => void): void {
  for (const id of groupIds) {
    root.querySelector(`#${id}`)?.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button.chip-btn');
      if (!b || b.disabled) return;
      b.classList.toggle('selected');
      b.setAttribute('aria-pressed', String(b.classList.contains('selected')));
      onChange?.();
    });
  }
}

/** The selected keys of a chip group. */
export function readChips(root: HTMLElement, id: string, attr: string): string[] {
  return [...root.querySelectorAll<HTMLElement>(`#${id} .chip-btn.selected`)].map(
    (b) => b.dataset[attr]!,
  );
}
