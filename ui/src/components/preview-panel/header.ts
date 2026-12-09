// SPDX-License-Identifier: AGPL-3.0-or-later

// The preview panel's header pieces as HTML (step 52 spec 5-6): the top bar's icon buttons, the
// version part (switch A | B | C and "+ Versie") and the loading page shape. Pure: no DOM access,
// so the unit tests need no browser environment.

import { esc } from '../dialog';

/** An icon button in the panel's top bar. */
export interface PreviewButton {
  action: string;
  icon: string;
  /** The tooltip and `aria-label`. */
  label: string;
  /** Hidden for a read-only session (`data-write`). */
  write?: boolean;
}

/** One version of a group in the top bar's switch. */
export interface PreviewVersion {
  id: string;
  letter: string;
}

/** The top bar's version part (opdrachten; step 52 spec 4-5). */
export interface PreviewVersions {
  /** The group's versions in letter order; fewer than two: no switch. */
  list: PreviewVersion[];
  /** "+ Versie" is shown (the session may edit the item). */
  add: boolean;
  /** The group has a Versie Z: "+ Versie" is disabled with a tooltip (decision 152, review 52 n3). */
  full?: boolean;
}

/** The tooltip of "+ Versie" after Z (as the ⋮ menu and the tray tile say). */
export const VERSIONS_FULL = 'Er kan geen versie meer bij: Versie Z bestaat al.';

const PLUS_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';

/** The button of the top bar: an icon with the label as tooltip and accessible name. */
export function previewButtonHtml(b: PreviewButton): string {
  return `<button type="button" class="btn btn--icon pv-btn" data-preview="${esc(b.action)}" title="${esc(b.label)}" aria-label="${esc(b.label)}"${b.write ? ' data-write' : ''}>${b.icon}</button>`;
}

/** The letter of `id` in the version part, or null. */
export function letterOf(v: PreviewVersions | null | undefined, id: string): string | null {
  return v?.list.find((x) => x.id === id)?.letter ?? null;
}

/** "Krachten ontbinden · Versie B" (spec 4: a version outside its card). */
export function versionedName(naam: string, letter: string | null): string {
  return letter ? `${naam} · Versie ${letter}` : naam;
}

/**
 * The version part of the top bar: a separator, the switch A | B | C (a radio group with one Tab
 * stop, when there are two or more) and "+ Versie".
 */
export function previewVersionsHtml(v: PreviewVersions, shownId: string, naam: string): string {
  const shown = letterOf(v, shownId);
  const sw =
    v.list.length >= 2
      ? `<div class="pv-switch" role="radiogroup" aria-label="Versie">${v.list
          .map((x) => {
            const on = x.id === shownId;
            return `<button type="button" class="pv-switch-opt" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-version="${esc(x.id)}" aria-label="Versie ${esc(x.letter)}">${esc(x.letter)}</button>`;
          })
          .join('')}</div>`
      : '';
  const add = !v.add
    ? ''
    : v.full
      ? `<button type="button" class="pv-add-version" disabled title="${esc(VERSIONS_FULL)}" aria-label="Versie toevoegen: ${esc(VERSIONS_FULL)}">${PLUS_ICON}<span>Versie</span></button>`
      : `<button type="button" class="pv-add-version" data-preview="add-version" data-write title="Versie toevoegen" aria-label="Versie toevoegen aan ${esc(versionedName(naam, shown))}">${PLUS_ICON}<span>Versie</span></button>`;
  if (!sw && !add) return '';
  return `<span class="pv-sep" aria-hidden="true"></span>${sw}${add}`;
}

/** The page shape with its caption while a render runs (spec 6, board 98 C). */
export function loadingHtml(text: string): string {
  // Seven grey lines; their widths are in item-cards.css (the CSP forbids style="").
  const lines = '<span class="pv-loading-line"></span>'.repeat(7);
  return `<div class="pv-loading"><span class="opd-page pv-loading-page" aria-hidden="true">${lines}</span><span class="pv-loading-text" role="status">${esc(text)}</span></div>`;
}
