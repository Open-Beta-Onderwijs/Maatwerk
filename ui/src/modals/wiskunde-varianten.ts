// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 50.0b (user, 2026-12-07): a copy to wiskunde names its variants (Wis OB, WisA-D; at least
// one), never the bare `wi`, so Opdrachten genereren can match it to a wiskunde toets. The chips
// for "Kopieer naar…" and the dialog for a wiskunde teacher's "Kopiëren naar mijn vak".

import { openDialog } from '../components/dialog';
import { WI_VARIANT_CHIPS } from '../domain/vakken';
import { chipField, readChips, wireChips } from './obs-opd-fields';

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

/**
 * Asks a wiskunde teacher for the copy's variants. Resolves the ticked codes (at least one), or
 * null for Annuleren / Escape.
 */
export function pickWiskundeVarianten(naam: string): Promise<string[] | null> {
  return new Promise((resolve) => {
    let answer: string[] | null = null;
    openDialog({
      title: 'Kopiëren naar mijn vak',
      subtitle: naam,
      size: 'sm',
      className: 'dlg--wi-varianten',
      body: variantenField(),
      footer: [
        { label: 'Annuleren', variant: 'secondary', id: 'cancel', onClick: 'close' },
        {
          label: 'Kopiëren',
          variant: 'primary',
          id: 'ok',
          onClick: (d) => {
            answer = readVarianten(d.el);
            if (answer.length) d.close();
          },
        },
      ],
      onShow: (root) => {
        const ok = root.querySelector<HTMLButtonElement>('[data-action="ok"]')!;
        ok.disabled = true;
        wireVarianten(root, () => {
          ok.disabled = !readVarianten(root).length;
        });
        root.querySelector<HTMLButtonElement>(`#${GROUP} button`)?.focus();
      },
      onClose: () => resolve(answer?.length ? answer : null),
    });
  });
}
