// SPDX-License-Identifier: AGPL-3.0-or-later

// The names of the toetsen, with their questions, and of the opdrachten that use an onderwerp (M5
// decision 141), for the panel in Instellingen › Eindtermen.

import type { OnderwerpPlekken } from '../../domain/eindtermen';
import { attemptLabel } from '../../domain/exam-info';
import { examQuestionLabels } from '../../domain/question-structure';
import { versionName } from '../../domain/versies';

export interface Regel {
  naam: string;
  /** Under the name, in grey. */
  meer?: string;
}

const opNaam = (a: string, b: string) => a.localeCompare(b, 'nl', { numeric: true });

/** The newest school year first, then by title. */
export function toetsRegels({ toetsen }: Pick<OnderwerpPlekken, 'toetsen'>): Regel[] {
  return [...toetsen]
    .sort(
      (a, b) =>
        b.schooljaar.localeCompare(a.schooljaar) ||
        opNaam(a.toets.title ?? '', b.toets.title ?? ''),
    )
    .map(({ schooljaar, toets, vragen }) => {
      const labels = examQuestionLabels(toets);
      const welke = vragen.map((id) => labels.get(id) || '?').join(', ');
      return {
        naam: [
          toets.title || 'Naamloze toets',
          ...(toets.parent_id ? [attemptLabel(toets)] : []),
        ].join(' · '),
        meer: `${schooljaar} · ${vragen.length === 1 ? 'vraag' : 'vragen'} ${welke}`,
      };
    });
}

export const opdrachtRegels = ({ opdrachten }: Pick<OnderwerpPlekken, 'opdrachten'>): Regel[] =>
  opdrachten
    .map((o) => versionName({ ...o, naam: o.naam || 'Naamloze opdracht' }))
    .sort(opNaam)
    .map((naam) => ({ naam }));
