// SPDX-License-Identifier: AGPL-3.0-or-later

// The vakken an observatie or opdracht can name (codes and UI labels; wiskunde per subcategory).

export const VAK_CHIPS: readonly [code: string, label: string][] = [
  ['bio', 'Biologie'],
  ['nat', 'Natuurkunde'],
  ['schk', 'Scheikunde'],
  ['wisob', 'Wis OB'],
  ['wisa', 'WisA'],
  ['wisb', 'WisB'],
  ['wisc', 'WisC'],
  ['wisd', 'WisD'],
];

const WI_VARIANT_CODES = ['wisob', 'wisa', 'wisb', 'wisc', 'wisd'];

/**
 * Whether an item with these vakken belongs to `vak` (as `maatwerk_core::rights::vakken_fit`,
 * decision 136): `wi` also owns the wiskunde variants; any case. No vakken: no vak.
 */
export function vakkenFit(vakken: readonly string[] | undefined, vak: string): boolean {
  const own = vak.toLowerCase();
  return (vakken ?? []).some((v) => {
    const code = v.toLowerCase();
    return code === own || (own === 'wi' && WI_VARIANT_CODES.includes(code));
  });
}

/**
 * "Kopiëren naar mijn vak" (decision 136): the copy belongs to `vak` only (`wi` as the gast's
 * "Kopieer naar…" writes it), and keeps only the observatie links `keep` allows (the own vak's);
 * `dropped` counts the others, for the note.
 */
export function ownVakCopy(
  o: { observaties?: string[] },
  vak: string,
  keep: (observatieId: string) => boolean,
): { fields: { vakken: string[]; observaties: string[] }; dropped: number } {
  const all = o.observaties ?? [];
  const observaties = all.filter(keep);
  return { fields: { vakken: [vak], observaties }, dropped: all.length - observaties.length };
}

/** The secties a gast may copy an opdracht to: not its own, not one the opdracht is in yet. */
export function copyTargets(
  secties: readonly string[],
  own: string,
  vakken: readonly string[] | undefined,
): string[] {
  return secties.filter((v) => v !== own && !vakkenFit(vakken, v));
}
