// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock of step 50c's sharing across vakken (`maatwerk_core::copy_to_sectie::share`): the
// rubric copy and an observatie's added vak. Pure, so the rules have unit tests.

import { stampMeta } from '../../domain/ids';

let seq = 0;

/** The observaties a rubric links (`obs_ids` at the top and per category), once each. */
export function linkedObs(rubric: Record<string, unknown>): string[] {
  const ids = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const cats = Array.isArray(rubric.categories) ? rubric.categories : [];
  return [
    ...new Set([
      ...ids(rubric.obs_ids),
      ...cats.flatMap((c) => ids((c as { obs_ids?: unknown }).obs_ids)),
    ]),
  ];
}

/** The copy of a rubric for `vak` (a new id, no `_meta`); without `share` the links go. */
export function rubricCopy(
  source: Record<string, unknown>,
  vak: string,
  share: boolean,
): { copy: Record<string, unknown>; linked: string[] } {
  const linked = linkedObs(source);
  const copy: Record<string, unknown> = structuredClone(source);
  delete copy._meta;
  seq = (seq + 1) % 1000;
  copy.id = `rubric-${Date.now().toString(36)}${seq.toString(36).padStart(2, '0')}`;
  copy.subject = vak;
  if (!share) {
    if ('obs_ids' in copy) copy.obs_ids = [];
    if (Array.isArray(copy.categories))
      copy.categories = copy.categories.map((c) =>
        c && typeof c === 'object' && 'obs_ids' in c ? { ...c, obs_ids: [] } : c,
      );
  }
  return { copy, linked };
}

/** The observatie with `codes` added to `subjects` (an older single `subject` becomes the list). */
export function withVak(
  obs: Record<string, unknown>,
  codes: readonly string[],
  by: string,
): Record<string, unknown> {
  const subjects = Array.isArray(obs.subjects)
    ? obs.subjects.filter((s): s is string => typeof s === 'string')
    : typeof obs.subject === 'string'
      ? [obs.subject]
      : [];
  const next = [...subjects];
  for (const c of codes) {
    if (!next.some((s) => s.toLowerCase() === c.toLowerCase())) next.push(c);
  }
  if (next.length === subjects.length && Array.isArray(obs.subjects)) return obs;
  return stampMeta({ ...obs, subjects: next }, obs as { _meta?: never }, by) as Record<
    string,
    unknown
  >;
}
