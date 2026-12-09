// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 50.0b (user, 2026-12-07): a copy to wiskunde names its variants (Wis OB, WisA-D; at least
// one), never the bare `wi`, so Opdrachten genereren can match it to a wiskunde toets. The chips
// for "Kopieer naar…" and the dialog of "Kopiëren naar mijn vak" (variants for a wiskunde
// teacher, versions of a group since step 52).

import { openDialog } from '../components/dialog';
import { WI_VARIANT_CHIPS } from '../domain/vakken';
import { chipField, readChips, wireChips } from './obs-opd-fields';
import { readVersionPick, wireVersionPick } from './version-pick';

const GROUP = 'wi-varianten';
const ATTR = 'wivariant';

/** The variant chips (none on), with a hint; read them back with `readVarianten`. */
export function variantenField(): string {
  return `${chipField({ label: 'Wiskunde', id: GROUP, attr: ATTR, items: WI_VARIANT_CHIPS, selected: [] })}
    <p class="hint">Kies minstens één variant: daarmee past de kopie bij de toetsen van die variant.</p>`;
}

/** The ticked variant codes. */
export function readVarianten(root: HTMLElement): string[] {
  return readChips(root, GROUP, ATTR);
}

/** Wires the chips; `onChange` after each flip. */
export function wireVarianten(root: HTMLElement, onChange: () => void): void {
  wireChips(root, [GROUP], onChange);
}

/** What "Kopiëren naar mijn vak" copies: the versions and (wiskunde) the variants. */
export interface OwnVakCopyPick {
  ids: string[];
  variants: string[];
}

/**
 * "Kopiëren naar mijn vak": asks for the versions to copy (`versionsHtml`, step 52; '' for a
 * lone opdracht) and, for a wiskunde teacher, the copy's variants (at least one). Resolves the
 * pick, or null for Annuleren / Escape. Needs neither: resolves `[fallbackId]` at once.
 */
export function pickOwnVakCopy(
  naam: string,
  opts: { wiskunde: boolean; versionsHtml: string; fallbackId: string },
): Promise<OwnVakCopyPick | null> {
  if (!opts.wiskunde && !opts.versionsHtml)
    return Promise.resolve({ ids: [opts.fallbackId], variants: [] });
  return new Promise((resolve) => {
    let answer: OwnVakCopyPick | null = null;
    const read = (el: HTMLElement): OwnVakCopyPick => ({
      ids: readVersionPick(el, opts.fallbackId),
      variants: opts.wiskunde ? readVarianten(el) : [],
    });
    const valid = (a: OwnVakCopyPick) =>
      a.ids.length > 0 && (!opts.wiskunde || a.variants.length > 0);
    openDialog({
      title: 'Kopiëren naar mijn vak',
      subtitle: naam,
      size: opts.versionsHtml ? 'md' : 'sm',
      className: 'dlg--wi-varianten',
      body: opts.versionsHtml + (opts.wiskunde ? variantenField() : ''),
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
        if (opts.wiskunde) wireVarianten(root, update);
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
