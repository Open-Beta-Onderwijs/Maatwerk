// SPDX-License-Identifier: AGPL-3.0-or-later

// Which scope values of an observatie stay locked in Observatie bewerken (edit-locks.md decision
// 12): a jaarlaag, schoolsoort or vak that a linked test or rubric uses. The core refuses the same
// change (`maatwerk_core::locks::guard_obs`); only what the edit would take away is locked, so a
// link that already did not fit leaves the chips free (Gegevenscontrole reports it).

import { WI_VARIANTS } from './opdrachten';
import { examWiVariants, type WisSubFields } from './wis-subs';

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

/**
 * Where every observatie is used, in every vak and year (`observatieUsage`, decision 217): only
 * the scopes of the linked tests and rubrics, never another vak's exams or rubrics themselves.
 * `complete` false: a year or the rubrics could not be read (the form fails closed).
 */
export interface ObsUsage {
  usage: Partial<Record<string, ObsLinkScopes>>;
  complete: boolean;
}

/** A test or rubric as `obsUsageOf` reads it. */
type Linking = WisSubFields & {
  obs_ids?: readonly string[] | null;
  jaarlaag?: string | number | null;
  jaarlagen?: readonly (string | number)[] | null;
  schoolsoort?: readonly string[] | null;
  subject?: string | null;
  categories?: readonly { obs_ids?: readonly string[] | null }[] | null;
};

/** As `maatwerk_core::locks::usage::observatie_usage` (the mock backend). */
export function obsUsageOf(exams: readonly Linking[], rubrics: readonly Linking[]): ObsUsage {
  const usage: Record<string, { tests: TestScope[]; rubrics: RubricScope[] }> = {};
  const of = (id: string) => (usage[id] ??= { tests: [], rubrics: [] });
  for (const e of exams)
    for (const id of new Set(e.obs_ids ?? []))
      of(id).tests.push({
        jaarlaag: e.jaarlaag == null ? '' : String(e.jaarlaag),
        schoolsoort: [...(e.schoolsoort ?? [])],
        subject: e.subject ?? '',
        variants: examWiVariants(e),
      });
  for (const r of rubrics) {
    const ids = new Set([
      ...(r.obs_ids ?? []),
      ...(r.categories ?? []).flatMap((c) => c.obs_ids ?? []),
    ]);
    for (const id of ids)
      of(id).rubrics.push({
        jaarlagen: (r.jaarlagen ?? []).map(String),
        schoolsoort: [...(r.schoolsoort ?? [])],
        subject: r.subject ?? '',
      });
  }
  return { usage, complete: true };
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
