// SPDX-License-Identifier: AGPL-3.0-or-later

// The choice Taxonomie in Nieuwe toets, Toets bewerken and Nieuwe poging (M6 decisions 53, 54, 66
// and 69).

import { LATER } from '../utils/beoordeling';
import { TAXONOMIE_KEUZES, TAXONOMIEEN, type TaxonomieKeuze } from '../domain/taxonomie';
import { confirmDialog } from '../components/dialog';
import { keuzeKnoppen } from './norm-blok';

/** Of a poging: all pogingen have the taxonomie of the original (decision 69). */
export const VIA_ORIGINEEL =
  'Je wijzigt de taxonomie via het origineel; ze geldt dan voor alle pogingen.';
export const ZONDER_VRAGEN = 'Een toets met alleen een puntentotaal heeft geen niveaus.';

/** Where the choice comes; `wireTaxonomie` fills it. */
export const TAXONOMIE_VELD = `<div class="norm-veld form-group" id="f-taxonomie">
        <label>Taxonomie</label>
        <div></div>
      </div>`;

/** Decision 69: the levels of another taxonomie are not converted, they go. */
export const wisNiveaus = (van: TaxonomieKeuze | null, pogingen: boolean): Promise<boolean> =>
  confirmDialog(
    `De vragen van deze toets hebben al een niveau${van ? ` in ${TAXONOMIEEN[van].naam}` : ''}. Met een andere taxonomie vervallen die niveaus${pogingen ? ', in alle pogingen van deze toets' : ''}. Wil je doorgaan?`,
    { okLabel: 'Doorgaan' },
  );

export interface TaxonomieOpties {
  /** null: a taxonomie in the file that this app does not know. */
  begin: TaxonomieKeuze | null;
  /** The new choices can be used (M6 decision 66). */
  open: boolean;
  /** Why nothing can be chosen now. */
  slot?: () => string | null;
  /** The default as long as nobody chose (decision 54). */
  volgt?: () => TaxonomieKeuze;
  /** Asks before the change. */
  mag?: (nu: TaxonomieKeuze) => Promise<boolean>;
  onChange?: (nu: TaxonomieKeuze) => void;
}

export interface TaxonomieControls {
  read(): TaxonomieKeuze | null;
  refresh(): void;
  /** Whether it was chosen by hand. */
  gekozen(): boolean;
}

export function wireTaxonomie(root: ParentNode, o: TaxonomieOpties): TaxonomieControls {
  const veld = root.querySelector<HTMLElement>('#f-taxonomie > div')!;
  let nu = o.begin;
  let zelf = !o.volgt;
  // One of the new ones in the file while the choices are closed: shown, and it stays as it is.
  const vast = !o.open && nu !== 'rtti';

  function teken(): void {
    const slot = o.slot?.() ?? null;
    veld.innerHTML = keuzeKnoppen(
      'tax-btn',
      'Taxonomie',
      TAXONOMIE_KEUZES.map((t) => [t, TAXONOMIEEN[t].naam] as const),
      nu,
      (t) => slot ?? ((o.open && !vast) || t === nu ? null : LATER),
    );
  }
  const refresh = () => {
    if (o.open && !zelf && o.volgt) nu = o.volgt();
    teken();
  };

  veld.addEventListener('click', async (e) => {
    const knop = (e.target as HTMLElement).closest<HTMLButtonElement>('.tax-btn');
    const keuze = knop?.dataset.v as TaxonomieKeuze | undefined;
    if (!knop || knop.disabled || !keuze) return;
    if (keuze !== nu) {
      if (o.mag && !(await o.mag(keuze))) return;
      nu = keuze;
      o.onChange?.(keuze);
    }
    zelf = true;
    teken();
    veld.querySelector<HTMLElement>(`[data-v="${keuze}"]`)?.focus();
  });
  refresh();
  return { read: () => nu, refresh, gekozen: () => zelf };
}
