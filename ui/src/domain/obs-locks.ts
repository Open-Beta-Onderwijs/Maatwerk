// SPDX-License-Identifier: AGPL-3.0-or-later

// Which scope values of an observatie stay locked in Observatie bewerken (edit-locks.md decision
// 12): a jaarlaag, schoolsoort or vak that a linked test or rubric uses. The core refuses the same
// change (`maatwerk_core::locks::guard_obs`); only what the edit would take away is locked, so a
// link that already did not fit leaves the chips free (Gegevenscontrole reports it).

import { WI_VARIANTS } from './opdrachten';

/** The scope of a test that links the observatie. */
export interface TestScope {
  jaarlaag?: string | number | null;
  schoolsoort?: readonly string[] | null;
  subject?: string | null;
  /**
   * A wiskunde test's variants (`examWiVariants`, decision 188): the observatie keeps one of
   * them. Empty or absent: any wiskunde variant.
   */
  variants?: readonly string[] | null;
}

/** The scope of a rubric that links the observatie. */
export interface RubricScope {
  jaarlagen?: readonly (string | number)[] | null;
  schoolsoort?: readonly string[] | null;
  subject?: string | null;
}

export interface ObsLinkScopes {
  tests: readonly TestScope[];
  rubrics: readonly RubricScope[];
}

/** The observatie's scope as the form holds it. */
export interface ObsScope {
  jaarlagen: readonly string[];
  schoolsoort: readonly string[];
  subjects: readonly string[];
}

export interface ObsLocked {
  jaarlagen: string[];
  schoolsoort: string[];
  vakken: string[];
}

const isWi = (v: string): boolean => WI_VARIANTS.has(v);

/**
 * The chips that stay on. `initial` is the saved scope (what counts as taken away), `current`
 * the form's selection: of the wiskunde variants a `wi` test or rubric fits, the last one left
 * stays, whichever it is. A test of given variants (decision 188) keeps the last of those, when
 * the observatie fitted it.
 */
export function obsLockedValues(
  links: ObsLinkScopes,
  initial: ObsScope,
  current: ObsScope = initial,
): ObsLocked {
  const all = [...links.tests, ...links.rubrics];
  const jl = new Set<string>();
  for (const t of links.tests) if (t.jaarlaag != null) jl.add(String(t.jaarlaag));
  for (const r of links.rubrics) for (const j of r.jaarlagen ?? []) jl.add(String(j));
  const ss = new Set(all.flatMap((l) => l.schoolsoort ?? []));
  const subjects = new Set(all.map((l) => l.subject ?? '').filter(Boolean));

  const vakken = initial.subjects.filter((v) => !isWi(v) && subjects.has(v));
  const keepLast = (fits: (v: string) => boolean) => {
    if (!initial.subjects.some(fits)) return; // did not fit before: Gegevenscontrole's
    const left = current.subjects.filter(fits);
    if (left.length === 1 && !vakken.includes(left[0]!)) vakken.push(left[0]!);
  };
  const anyWi = all.some((l) => l.subject === 'wi' && !('variants' in l && l.variants?.length));
  if (anyWi) keepLast(isWi);
  for (const t of links.tests) {
    const variants = t.variants ?? [];
    if (t.subject === 'wi' && variants.length) keepLast((v) => variants.includes(v));
  }
  return {
    jaarlagen: initial.jaarlagen.filter((j) => jl.has(j)),
    // An empty list allows every schoolsoort: nothing selected, nothing to lock.
    schoolsoort: initial.schoolsoort.filter((s) => ss.has(s)),
    vakken,
  };
}

/** The tooltip of a locked chip. */
export const OBS_LOCK_TITLE = 'Een gekoppelde toets of rubric gebruikt dit; het blijft erin.';

/**
 * Review 41 m1: an observatie saved without jaarlagen or schoolsoorten ("all", older data) locks
 * no chip, yet the form needs at least one, so picking one would leave out a value a linked test
 * or rubric uses (the core refuses that). Such an empty list starts with the used values
 * selected, which then lock as usual.
 */
export function withUsedValues(links: ObsLinkScopes, initial: ObsScope): ObsScope {
  const jl = new Set<string>();
  for (const t of links.tests) if (t.jaarlaag != null) jl.add(String(t.jaarlaag));
  for (const r of links.rubrics) for (const j of r.jaarlagen ?? []) jl.add(String(j));
  const ss = new Set([...links.tests, ...links.rubrics].flatMap((l) => l.schoolsoort ?? []));
  const byNumber = (a: string, b: string) => Number(a) - Number(b) || a.localeCompare(b);
  return {
    ...initial,
    jaarlagen: initial.jaarlagen.length ? initial.jaarlagen : [...jl].sort(byNumber),
    schoolsoort: initial.schoolsoort.length ? initial.schoolsoort : [...ss].sort(),
  };
}

/**
 * Review 37 m2: when not every school year could be read, any value may be in use; the form
 * then locks everything saved (fail closed), as if every test used the whole scope.
 */
export function lockAll(initial: ObsScope): ObsLinkScopes {
  return {
    tests: [],
    rubrics: initial.subjects.map((subject) => ({
      jaarlagen: initial.jaarlagen,
      schoolsoort: initial.schoolsoort,
      subject,
    })),
  };
}
