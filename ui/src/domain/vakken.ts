// SPDX-License-Identifier: AGPL-3.0-or-later

// The vakken an observatie or opdracht can name (codes and UI labels; wiskunde per subcategory).
// The vak names live here once (review 1.0 n61); other tables build on them.

/** The vak keys a group, exam or gebruiker can have. */
export type VakKey = 'nat' | 'bio' | 'schk' | 'wi';

/** The full UI name of each vak, in chip order. */
export const VAK_NAMES: Readonly<Record<VakKey, string>> = {
  bio: 'Biologie',
  nat: 'Natuurkunde',
  schk: 'Scheikunde',
  wi: 'Wiskunde',
};

/** The full UI name of each wiskunde bovenbouw variant. */
export const WI_VARIANT_NAMES: Readonly<Record<string, string>> = {
  wisa: 'Wiskunde A',
  wisb: 'Wiskunde B',
  wisc: 'Wiskunde C',
  wisd: 'Wiskunde D',
};

export const VAK_CHIPS: readonly [code: string, label: string][] = [
  ['bio', VAK_NAMES.bio],
  ['nat', VAK_NAMES.nat],
  ['schk', VAK_NAMES.schk],
  ['wisob', 'Wis OB'],
  ['wisa', 'WisA'],
  ['wisb', 'WisB'],
  ['wisc', 'WisC'],
  ['wisd', 'WisD'],
];

/** The wiskunde variant codes (`wisob` onderbouw, `wisa`-`wisd` bovenbouw), in chip order. */
export const WI_VARIANT_CODES: readonly string[] = ['wisob', 'wisa', 'wisb', 'wisc', 'wisd'];

/** The wiskunde variant chips (code, label), for a copy to wiskunde (step 50.0b). */
export const WI_VARIANT_CHIPS = VAK_CHIPS.filter(([code]) => WI_VARIANT_CODES.includes(code));

/**
 * The `vakken` of a copy to sectie `vak` (step 50.0b, as `maatwerk_core::copy_to_sectie`):
 * wiskunde takes the picked variants (at least one, in chip order, once each), never the bare
 * `wi`; another vak takes no variants. A string is the error message.
 */
export function sectieCopyVakken(vak: string, variants: readonly string[]): string[] | string {
  if (vak !== 'wi') return variants.length ? 'Alleen wiskunde heeft varianten.' : [vak];
  const picked = variants.map((v) => v.toLowerCase());
  if (!picked.length || !picked.every((v) => WI_VARIANT_CODES.includes(v)))
    return 'Kies voor wiskunde minstens één variant: Wis OB, WisA, WisB, WisC of WisD.';
  return WI_VARIANT_CODES.filter((w) => picked.includes(w));
}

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
 * "Kopiëren naar mijn vak" (decision 136): the copy gets `vakken` (the own vak; for wiskunde the
 * picked variants, `sectieCopyVakken`), and keeps only the observatie links `keep` allows (the
 * own vak's); `dropped` counts the others, for the note.
 */
export function ownVakCopy(
  o: { observaties?: string[] },
  vakken: string[],
  keep: (observatieId: string) => boolean,
): { fields: { vakken: string[]; observaties: string[] }; dropped: number } {
  const all = o.observaties ?? [];
  const observaties = all.filter(keep);
  return { fields: { vakken, observaties }, dropped: all.length - observaties.length };
}

/** The secties a gast may copy an opdracht to: not its own, not one the opdracht is in yet. */
export function copyTargets(
  secties: readonly string[],
  own: string,
  vakken: readonly string[] | undefined,
): string[] {
  return secties.filter((v) => v !== own && !vakkenFit(vakken, v));
}
