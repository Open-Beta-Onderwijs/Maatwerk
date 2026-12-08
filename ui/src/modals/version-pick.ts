// SPDX-License-Identifier: AGPL-3.0-or-later

// The "Versies" fieldset of Kopieer naar… and Kopiëren naar mijn vak (step 52, board 93 A, spec
// section 9): one row per version (checkbox, letter badge, name, linked observaties), the clicked
// version checked. One version copies as a lone opdracht that keeps its letter; two or more as a
// new group with the same letters.

import { esc } from '../components/dialog';
import { letterOf } from '../domain/versies';
import type { Opdracht } from '../domain/types';

/** The versions to offer (lowest letter first), or none when `versions` is not a group. */
export function pickable(versions: readonly Opdracht[]): Opdracht[] {
  if (versions.length < 2) return [];
  return [...versions].sort((a, b) => (letterOf(a) ?? '').localeCompare(letterOf(b) ?? ''));
}

function obsText(o: Opdracht): string {
  const n = (o.observaties ?? []).length;
  if (!n) return 'geen observaties';
  return n === 1 ? '1 observatie' : `${n} observaties`;
}

/**
 * The fieldset html, or '' for a lone opdracht. `target`: where the copies go, for the hint
 * (review 52 n2: the own-vak copy adds " (kopie)" to the names, the gast's copy does not).
 */
export function versionPickHtml(
  versions: readonly Opdracht[],
  clickedId: string,
  target: 'sectie' | 'eigen-vak' = 'sectie',
): string {
  const list = pickable(versions);
  if (!list.length) return '';
  const rows = list
    .map((o) => {
      const l = letterOf(o) ?? '';
      const on = o.id === clickedId;
      return `<label class="vpick-row">
        <input type="checkbox" name="vpick" value="${esc(o.id)}"${on ? ' checked' : ''} />
        <span class="vbadge" aria-hidden="true">${esc(l)}</span>
        <span class="vpick-name">${esc(o.naam ?? '')}<span class="skel-sr"> · Versie ${esc(l)}</span></span>
        <span class="vpick-obs">${esc(obsText(o))}</span>
        ${on ? '<span class="vpick-clicked">aangeklikt</span>' : ''}
      </label>`;
    })
    .join('');
  return `<fieldset class="form-group vpick">
    <legend class="form-label">Versies</legend>
    ${rows}
    <p class="hint">${
      target === 'sectie'
        ? 'De kopieën komen in de andere sectie als nieuwe groep met dezelfde letters.'
        : 'De kopieën komen in je eigen vak als nieuwe groep met dezelfde letters, met “(kopie)” achter de naam.'
    } Kies je één versie, dan wordt het een losse opdracht die zijn letter houdt.</p>
  </fieldset>`;
}

/** The checked version ids, or `[fallback]` when the dialog has no fieldset. */
export function readVersionPick(root: Element, fallback: string): string[] {
  const boxes = [...root.querySelectorAll<HTMLInputElement>('input[name="vpick"]')];
  if (!boxes.length) return [fallback];
  return boxes.filter((b) => b.checked).map((b) => b.value);
}

/** Calls `onChange` whenever a version is (un)checked. */
export function wireVersionPick(root: Element, onChange: () => void): void {
  root
    .querySelectorAll<HTMLInputElement>('input[name="vpick"]')
    .forEach((b) => b.addEventListener('change', onChange));
}
