// SPDX-License-Identifier: AGPL-3.0-or-later

// The ⋮ menu of an opdracht card (split from screens/opdrachten.ts in step 53): a gast's
// (Kopieer naar…, Afdrukken), another vak's (Kopiëren naar mijn vak, Afdrukken) and the own
// vak's, in the order of spec 12 (user 2026-12-08).

import {
  closeCardMenu,
  isCardMenuOpen,
  showCardMenu,
  writeAction,
  type MenuAction,
} from '../../components/card-menu';
import { addLetter, groupOf, letterOf } from '../../domain/versies';
import { openOpdrachtPrintModal } from '../../modals/opdracht-print';
import { Store } from '../../store';
import { ICONS } from '../../utils/icons';
import type { OpdFields } from './card';

/** What the menu's items do (the screen keeps the state they need). */
export interface OpdrachtMenuActions {
  opdracht(id: string): OpdFields | undefined;
  owns(id: string): boolean;
  kopieerNaar(id: string): void;
  copy(id: string): void;
  openInEditor(id: string): void;
  edit(id: string): void;
  addVersion(id: string): void;
  remove(id: string): void;
}

export function toggleOpdrachtMenu(btn: HTMLElement, a: OpdrachtMenuActions): void {
  if (isCardMenuOpen(btn)) {
    closeCardMenu();
    return;
  }
  const id = btn.dataset.id ?? '';
  if (Store.isGast()) {
    void showCardMenu(btn, [
      { icon: ICONS.copy, label: 'Kopieer naar…', run: () => a.kopieerNaar(id) },
      {
        icon: ICONS.print,
        label: 'Afdrukken',
        run: () => {
          const o = a.opdracht(id);
          if (o) openOpdrachtPrintModal(o);
        },
      },
    ]);
    return;
  }
  if (!a.owns(id)) {
    // Another vak's opdracht: look, print, copy into the own vak (decision 136).
    void showCardMenu(btn, [
      { icon: ICONS.copy, label: 'Kopiëren naar mijn vak', run: () => a.copy(id) },
      {
        icon: ICONS.print,
        label: 'Afdrukken',
        run: () => {
          const o = a.opdracht(id);
          if (o) openOpdrachtPrintModal(o);
        },
      },
    ]);
    return;
  }
  void showCardMenu(btn, [
    { icon: ICONS.editor, label: 'Openen in de editor', run: () => a.openInEditor(id) },
    writeAction({ icon: ICONS.pen, label: 'Bewerken', run: () => a.edit(id) }),
    writeAction({ icon: ICONS.copy, label: 'Kopiëren', run: () => a.copy(id) }),
    {
      icon: ICONS.print,
      label: 'Afdrukken',
      run: () => {
        const o = a.opdracht(id);
        if (o) openOpdrachtPrintModal(o);
      },
    },
    writeAction(versionMenuItem(id, a)),
    'sep',
    writeAction({
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      run: () => a.remove(id),
    }),
  ]);
}

/**
 * ⋮ "Versie toevoegen" (spec 7, decisions 152-153): "Versie D toevoegen" in a group; on a lone
 * opdracht with the hint which letters both get; disabled after Z.
 */
function versionMenuItem(id: string, a: OpdrachtMenuActions): MenuAction {
  const o = a.opdracht(id);
  const letter = o ? addLetter(Store.getOpdrachtenSync(), o) : null;
  const inGroup = !!o && !!groupOf(o);
  return {
    icon: ICONS.plus,
    label: inGroup && letter ? `Versie ${letter} toevoegen` : 'Versie toevoegen',
    hint:
      !inGroup && letter
        ? `Deze opdracht wordt Versie ${(o && letterOf(o)) ?? 'A'}; de kopie wordt Versie ${letter}.`
        : undefined,
    disabled: letter ? null : 'Er kan geen versie meer bij: Versie Z bestaat al.',
    run: () => a.addVersion(id),
  };
}
