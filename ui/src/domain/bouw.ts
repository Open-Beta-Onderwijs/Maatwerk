// SPDX-License-Identifier: AGPL-3.0-or-later

// Onderbouw and bovenbouw in the leerlingprofiel (M5 decision 173): on the vmbo the bovenbouw starts
// in klas 3, elsewhere in klas 4. The SE averages on the cards and in the groepsoverzicht do not use
// this: they go by `isUpperSchool`.

export type Bouw = 'onderbouw' | 'bovenbouw';

/**
 * The bouw of a jaarlaag; null when that is not 1 to 6.
 * @param soorten the schoolsoorten that can decide, the first that is not empty does. A vmbo class
 *   with havo in it counts as havo.
 */
export function bouwVan(
  jaarlaag: string | number | null | undefined,
  ...soorten: readonly (readonly string[] | null | undefined)[]
): Bouw | null {
  const jl = parseInt(String(jaarlaag ?? ''), 10);
  if (!(jl >= 1 && jl <= 6)) return null;
  const van = soorten.find((s) => s?.length) ?? [];
  const vmbo = van.length > 0 && van.every((s) => s.startsWith('Vmbo-'));
  return jl >= (vmbo ? 3 : 4) ? 'bovenbouw' : 'onderbouw';
}
