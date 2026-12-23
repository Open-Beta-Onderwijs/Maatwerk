// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 50.0b (user, 2026-12-07): a copy to a sectie with several vakken names its vakken (at
// least one), so Opdrachten genereren can match it to a toets. The chips for "Kopieer naar…" and
// the dialog of "Kopiëren naar mijn vak" (the vakken, and the versions of a group since step 52).

import { openDialog } from '../components/dialog';
import { sectieNaam, vakkenOf } from '../domain/vakken';
import { chipField, readChips, wireChips } from './obs-opd-fields';
import { readVersionPick, wireVersionPick } from './version-pick';

const GROUP = 'copy-vakken';
const ATTR = 'copyvak';

/** Whether a copy to the sectie asks for its vakken: it has several. */
export const asksVakken = (sectie: string): boolean => vakkenOf(sectie).length > 1;

/** The chips of the sectie's vakken (none on), with a hint; read them back with `readCopyVakken`. */
export function copyVakkenField(sectie: string): string {
  const items = vakkenOf(sectie).map(([key, vak]) => [key, vak.naam] as const);
  return `${chipField({ label: `Vakken van ${sectieNaam(sectie)}`, id: GROUP, attr: ATTR, items, selected: [] })}
    <p class="hint">Kies minstens één vak: daarmee past de kopie bij de toetsen van dat vak.</p>`;
}

/** The ticked vak keys. */
export function readCopyVakken(root: HTMLElement): string[] {
  return readChips(root, GROUP, ATTR);
}

/** Wires the chips; `onChange` after each flip. */
export function wireCopyVakken(root: HTMLElement, onChange: () => void): void {
  wireChips(root, [GROUP], onChange);
}

/** What "Kopiëren naar mijn vak" copies: the versions and the vakken. */
export interface OwnVakCopyPick {
  ids: string[];
  /** Empty when the sectie has one vak. */
  vakken: string[];
}

/**
 * "Kopiëren naar mijn vak": asks for the versions to copy (`versionsHtml`, step 52; '' for a
 * lone opdracht) and, in a sectie with several, the copy's vakken (at least one). Resolves the
 * pick, or null for Annuleren / Escape. Needs neither: resolves `[fallbackId]` at once.
 */
export function pickOwnVakCopy(
  naam: string,
  opts: { sectie: string; versionsHtml: string; fallbackId: string },
): Promise<OwnVakCopyPick | null> {
  const vakken = asksVakken(opts.sectie);
  if (!vakken && !opts.versionsHtml) return Promise.resolve({ ids: [opts.fallbackId], vakken: [] });
  return new Promise((resolve) => {
    let answer: OwnVakCopyPick | null = null;
    const read = (el: HTMLElement): OwnVakCopyPick => ({
      ids: readVersionPick(el, opts.fallbackId),
      vakken: vakken ? readCopyVakken(el) : [],
    });
    const valid = (a: OwnVakCopyPick) => a.ids.length > 0 && (!vakken || a.vakken.length > 0);
    openDialog({
      title: 'Kopiëren naar mijn vak',
      subtitle: naam,
      size: opts.versionsHtml ? 'md' : 'sm',
      className: 'dlg--copy-vakken',
      body: opts.versionsHtml + (vakken ? copyVakkenField(opts.sectie) : ''),
      footer: [
        { label: 'Annuleren', variant: 'secondary', id: 'cancel', onClick: 'close' },
        {
          label: 'Kopiëren',
          variant: 'primary',
          id: 'ok',
          onClick: (d) => {
            const a = read(d.el);
            if (!valid(a)) return;
            answer = a;
            d.close();
          },
        },
      ],
      onShow: (root) => {
        const ok = root.querySelector<HTMLButtonElement>('[data-action="ok"]')!;
        const update = () => {
          ok.disabled = !valid(read(root));
        };
        update();
        if (vakken) wireCopyVakken(root, update);
        wireVersionPick(root, update);
        (
          root.querySelector<HTMLElement>('input[name="vpick"]') ??
          root.querySelector<HTMLButtonElement>(`#${GROUP} button`)
        )?.focus();
      },
      onClose: () => resolve(answer),
    });
  });
}
