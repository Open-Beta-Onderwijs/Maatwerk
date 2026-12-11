// SPDX-License-Identifier: AGPL-3.0-or-later

// A wiskunde exam's subcategories (decision 188): one is stored as `subcategory: "wisa"`, several
// as `subcategories: ["wisa", "wisc"]` without `subcategory` (older versions then show the exam
// for every group). As `maatwerk_core::rights::scores::{exam_wis_subs, exam_wi_variants}`.

/** The wiskunde bovenbouw subcategories, in A-D order. */
export const WIS_SUBS = ['wisa', 'wisb', 'wisc', 'wisd'] as const;

export interface WisSubFields {
  subject?: string;
  subcategory?: string | null;
  subcategories?: readonly string[] | null;
}

/**
 * The exam's bovenbouw subcategories, lower case, in A-D order; empty: every group fits. The
 * list wins when it names any.
 */
export function examWisSubs(exam: WisSubFields | null | undefined): string[] {
  const listed = (Array.isArray(exam?.subcategories) ? exam.subcategories : [])
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.toLowerCase());
  const named = listed.some((s) => (WIS_SUBS as readonly string[]).includes(s))
    ? listed
    : typeof exam?.subcategory === 'string'
      ? [exam.subcategory.toLowerCase()]
      : [];
  return WIS_SUBS.filter((w) => named.includes(w));
}

/**
 * The wiskunde variant codes an observatie or opdracht must name one of to fit the exam: its
 * bovenbouw subcategories, `wisob` for an onderbouw exam; empty: any variant fits (no
 * subcategory, older data; another vak).
 */
export function examWiVariants(exam: WisSubFields | null | undefined): string[] {
  const subs = examWisSubs(exam);
  if (subs.length) return subs;
  return (exam?.subcategory ?? '').toLowerCase() === 'onderbouw' ? ['wisob'] : [];
}

/** The letters as the badges and texts show them: `AC` for wisa + wisc. */
export function wisLetters(subs: readonly string[]): string {
  return subs.map((s) => s.slice(3).toUpperCase()).join('');
}

/**
 * `exam` with its subcategories set as stored: one as `subcategory`, several as
 * `subcategories`. `onderbouw` and none go to `subcategory`. The other field is set to
 * `undefined`, not deleted: the Store merges an edit over the cached exam (`{ ...old, ...edit }`),
 * and only an own `undefined` key overrides the old value (JSON then drops it).
 */
export function withWisSubs<T extends WisSubFields>(exam: T, subs: readonly string[] | string): T {
  const sorted = typeof subs === 'string' ? [] : WIS_SUBS.filter((w) => subs.includes(w));
  if (sorted.length > 1) return { ...exam, subcategory: undefined, subcategories: sorted };
  const one = typeof subs === 'string' ? subs : (sorted[0] ?? null);
  return { ...exam, subcategory: one, subcategories: undefined };
}

/** Whether two exams have the same subcategories (as read, not as stored). */
export function sameWisSubs(a: WisSubFields, b: WisSubFields): boolean {
  return examWisSubs(a).join() === examWisSubs(b).join();
}

/**
 * The exam's variants (`examWiVariants`) that an observatie with vakken `subjects` does not name
 * yet, in A-D order (decision 188: saving the test adds them to the observatie). Empty for an
 * exam without variants or another vak.
 */
export function missingVariants(
  subjects: readonly string[],
  exam: WisSubFields | null | undefined,
): string[] {
  if (exam?.subject !== 'wi') return [];
  const have = subjects.map((s) => s.toLowerCase());
  return examWiVariants(exam).filter((v) => !have.includes(v));
}

/** Whether an item with vakken `subjects` fits the exam's variants (none: any wiskunde one). */
export function fitsWiVariants(
  subjects: readonly string[],
  exam: WisSubFields | null | undefined,
): boolean {
  const variants = exam?.subject === 'wi' ? examWiVariants(exam) : [];
  return !variants.length || subjects.some((s) => variants.includes(s.toLowerCase()));
}

/** A variant code as the UI names it: `WisA`, `Wis OB`. */
export function variantLabel(code: string): string {
  return code === 'wisob' ? 'Wis OB' : `Wis${code.slice(3).toUpperCase()}`;
}
