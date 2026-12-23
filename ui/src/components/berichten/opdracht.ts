// SPDX-License-Identifier: AGPL-3.0-or-later

// The context of an opdracht thread (step 48, design 3.2 and 3.3), shared by the preview drawer
// and the editor column: the active teachers of the opdracht's vakken read it (decision 100,
// the admin too), `@` colleagues and `#` observaties of this opdracht only (decision 121).

import type { Suggestion, Tag } from '../../domain/berichten';
import { inSentence } from '../../domain/categories';
import type { Observatie } from '../../domain/types';
import { sectieOf, vakNaam } from '../../domain/vakken';
import { Store } from '../../store';
import { colleagueSuggestions, joinNl, observatieSuggestions, roleOf, type People } from './people';
import type { TagState, ThreadContext } from './thread';
import { versionName } from '../../domain/versies';

export interface OpdrachtLike {
  id: string;
  naam?: string;
  versie?: string;
  vakken?: string[];
  observaties?: string[];
}

export type OpdrachtThreadContext = Omit<
  ThreadContext,
  'thread' | 'onClose' | 'onRead' | 'compact' | 'header'
>;

/** "Docenten natuurkunde en scheikunde en wie getagd is". */
function opdrachtAudience(vakken: readonly string[]): string {
  return vakken.length
    ? `Docenten ${joinNl(vakken.map((v) => inSentence(vakNaam(v))))} en wie getagd is`
    : 'Wie getagd is';
}

export async function opdrachtThreadContext(
  o: OpdrachtLike,
  me: string,
): Promise<OpdrachtThreadContext> {
  const users = Store.getUsersSync() ?? (await Store.loadUsers());
  const vakken = o.vakken ?? [];
  // The teachers of a vak are those of its sectie.
  const secties = [...new Set(vakken.map((v) => (sectieOf(v) ?? v).toLowerCase()))];
  const linked = new Set(
    users
      .filter(
        (u) =>
          u.actief !== false &&
          (u.isAdmin || (u.vakken ?? []).some((v) => secties.includes(v.toLowerCase()))),
      )
      .map((u) => u.id),
  );
  // The observaties of the active vak (an admin: the sectie of the opdracht's first vak).
  const subject = Store.getActiveSubject() ?? secties[0] ?? null;
  const allObs = (
    subject ? await Store.getObservaties(subject).catch(() => []) : []
  ) as Observatie[];
  const obs = (o.observaties ?? [])
    .map((id) => allObs.find((x) => x.id === id))
    .filter((x): x is Observatie => !!x);
  const p: People = {
    users,
    groups: [],
    students: [],
    obs,
    vak: secties[0] ?? '',
    me,
    linked,
  };
  const tagState = (tag: Tag): TagState => {
    if (tag.kind === 'collega')
      return users.some((u) => u.id === tag.id && u.actief !== false)
        ? {}
        : { removed: 'Deze collega werkt hier niet meer' };
    if (tag.kind === 'observatie')
      return obs.some((x) => x.id === tag.id)
        ? {}
        : { removed: 'Deze observatie hoort niet meer bij de opdracht' };
    return {};
  };
  return {
    kind: 'opdracht',
    title: versionName(o),
    audience: opdrachtAudience(vakken),
    me,
    users: new Map(users.map((u) => [u.id, u])),
    roleOf: (id, l) => roleOf(p, id, l),
    suggestions: (t): Suggestion[] =>
      t === '@'
        ? colleagueSuggestions(p)
        : observatieSuggestions(p).map((s) => ({ ...s, section: 'Observaties van deze opdracht' })),
    tagState,
  };
}
