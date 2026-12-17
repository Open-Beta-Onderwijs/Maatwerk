// SPDX-License-Identifier: AGPL-3.0-or-later

// Why an exam or a PO cannot be deleted (the ⋮ item's tooltip), with the right noun (review 1.0
// n44: the PO's text was the toets text with "toets" replaced).

export type DeleteNoun = 'toets' | 'PO';

/** The reason, or null when nothing blocks the delete. */
export function deleteBlockText(
  noun: DeleteNoun,
  has: { resits: boolean; scores: boolean },
): string | null {
  if (has.resits) return `Er zijn herkansingen gekoppeld aan deze ${noun}, verwijder die eerst.`;
  if (has.scores)
    return `Er zijn scores ingevoerd voor deze ${noun}, de ${noun} kan dus niet worden verwijderd.`;
  return null;
}
