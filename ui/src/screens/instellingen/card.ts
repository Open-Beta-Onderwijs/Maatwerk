// SPDX-License-Identifier: AGPL-3.0-or-later

// The building blocks of an Instellingen page (step 53b, decision 170, board 109): a card with a
// heading (15/600), an optional grey line under it and optional actions right; form rows as a
// 200 px label column and the control.

import { el } from '../../utils/dom';

export interface CardHead {
  title: string;
  /** The grey line under the heading. */
  line?: string;
  /** Buttons right of the heading. */
  actions?: HTMLElement[];
  className?: string;
}

/** A settings card; fill `body` (the card itself holds the head first). */
export function settingsCard({ title, line, actions = [], className = '' }: CardHead): {
  card: HTMLElement;
  body: HTMLElement;
} {
  const card = el('section', `card inst-card${className ? ` ${className}` : ''}`);
  const head = el('div', 'inst-card__head');
  const text = el('div', 'inst-card__text');
  text.append(el('h4', 'inst-card__title', title));
  if (line) text.append(el('p', 'inst-card__line', line));
  head.append(text);
  if (actions.length) {
    const right = el('div', 'inst-card__actions');
    right.append(...actions);
    head.append(right);
  }
  const body = el('div', 'inst-card__body');
  card.append(head, body);
  return { card, body };
}

/** A form row: the label in the 200 px column, the control (and an optional hint) right. */
export function formRow(
  label: string,
  control: HTMLElement,
  { forId, hint }: { forId?: string; hint?: string } = {},
): HTMLElement {
  const row = el('div', 'inst-row');
  const lab = el(forId ? 'label' : 'span', 'inst-row__label', label);
  if (forId) (lab as HTMLLabelElement).htmlFor = forId;
  const right = el('div', 'inst-row__control');
  right.append(control);
  if (hint) right.append(el('p', 'inst-row__hint', hint));
  row.append(lab, right);
  return row;
}

/** A small secondary button for a card's head. */
export function cardButton(
  label: string,
  className = 'btn btn--secondary btn--sm',
): HTMLButtonElement {
  const b = el('button', className, label) as HTMLButtonElement;
  b.type = 'button';
  return b;
}
