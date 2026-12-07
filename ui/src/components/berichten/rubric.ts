// SPDX-License-Identifier: AGPL-3.0-or-later

// The context of a rubric thread (step 51, decision 129): the active teachers of the rubric's vak
// read it (the admin too; user 2026-12-07, as an opdracht thread), `@` colleagues and `#` the
// rubric's categorieën.

import type { Suggestion, Tag } from '../../domain/berichten';
import { formatNumber } from '../../domain/format';
import type { Rubric } from '../../domain/rubric';
import { Store } from '../../store';
import { subjectDisplayName } from '../../domain/rapport';
import type { OpdrachtThreadContext } from './opdracht';
import { colleagueSuggestions, roleOf, type People } from './people';
import type { TagState } from './thread';

export type RubricLike = Pick<Rubric, 'id' | 'naam' | 'subject'> & {
  categories?: Pick<Rubric['categories'][number], 'id' | 'naam' | 'max'>[];
};

/** The `#` suggestions: the rubric's categorieën in order. */
export function categorieSuggestions(r: RubricLike): Suggestion[] {
  return (r.categories ?? []).map((c) => ({
    kind: 'categorie',
    id: c.id,
    label: c.naam,
    ...(c.max == null ? {} : { sub: `${formatNumber(c.max)} pt` }),
    section: 'Categorieën van deze rubric',
  }));
}

/** "Docenten natuurkunde en wie getagd is" (`wi`: wiskunde). */
export function rubricAudience(vak: string): string {
  return vak
    ? `Docenten ${subjectDisplayName(vak).toLowerCase()} en wie getagd is`
    : 'Wie getagd is';
}

export async function rubricThreadContext(
  r: RubricLike,
  me: string,
): Promise<OpdrachtThreadContext> {
  const users = Store.getUsersSync() ?? (await Store.loadUsers());
  const vak = (r.subject ?? '').toLowerCase();
  const linked = new Set(
    users
      .filter(
        (u) =>
          u.actief !== false &&
          (u.isAdmin || (u.vakken ?? []).some((v) => v.toLowerCase() === vak)),
      )
      .map((u) => u.id),
  );
  const p: People = { users, groups: [], students: [], obs: [], vak, me, linked };
  const tagState = (tag: Tag): TagState => {
    if (tag.kind === 'collega')
      return users.some((u) => u.id === tag.id && u.actief !== false)
        ? {}
        : { removed: 'Deze collega werkt hier niet meer' };
    if (tag.kind === 'categorie')
      return (r.categories ?? []).some((c) => c.id === tag.id)
        ? {}
        : { removed: 'Deze categorie staat niet meer in de rubric' };
    return {};
  };
  return {
    kind: 'rubric',
    title: r.naam ?? '',
    audience: rubricAudience(vak),
    me,
    users: new Map(users.map((u) => [u.id, u])),
    roleOf: (id, l) => roleOf(p, id, l),
    suggestions: (t): Suggestion[] =>
      t === '@' ? colleagueSuggestions(p) : categorieSuggestions(r),
    tagState,
  };
}
