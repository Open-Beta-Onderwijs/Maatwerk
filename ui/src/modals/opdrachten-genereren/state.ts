// SPDX-License-Identifier: AGPL-3.0-or-later

// The state of the Opdrachten genereren modal, kept while it is open (also across silent
// refreshes by colleagues' changes).

import type { Assignment, Assignments } from '../../domain/opdrachten';
import type { PrintName } from '../../domain/print';
import { savedOpdrachtenFilter } from '../../domain/opdrachten-filter';
import type { CijferCard, Exam, OpdrachtenFilter, VraagCard } from '../../domain/types';
import { formatFixed, formatNumber } from '../../domain/format';

export interface OgState {
  exam: Exam;
  /** { obsId: [opdrachtId] } */
  coupling: Record<string, string[]>;
  /** "Cijfer onder …" cards. */
  cijfer: CijferCard[];
  /** "Vraag … onder … punten" cards (F-14). */
  vraag: VraagCard[];
  /** The coupling as last saved (or loaded), to detect changes. */
  savedJson: string;
  /** "Negeer jaarlaag & schoolsoort", "Negeer observatie" (F-36): saved with the coupling. */
  filter: Required<OpdrachtenFilter>;
  /** The (student, opdracht) rows unticked for this run, as {@link pairKey}s. */
  excluded: Set<string>;
  includeAnswers: boolean;
  assignments: Assignments | null;
  busy: boolean;
  printPath?: string;
  printName?: PrintName;
  /** Collapsed classes in the student list (by group name; variant B, decision 167). */
  collapsed: Set<string>;
  /** The student search text (lower case). */
  search: string;
}

/** The saved part of the state, as one string. */
export const couplingJson = (state: OgState): string =>
  JSON.stringify({
    obs: state.coupling,
    cijfer: state.cijfer,
    vraag: state.vraag,
    filter: savedOpdrachtenFilter(state.filter) ?? null,
  });

export const countLabel = (n: number | undefined): string =>
  n === undefined ? '' : n === 1 ? '1 leerling' : `${n} leerlingen`;

export const fmtOnder = (onder: number): string => formatFixed(Number(onder));

/** Points as typed in a question card: `2`, `1,5`. */
export const fmtPunten = (onder: number): string => formatNumber(Number(onder));

/** One row of the student list: a student and one of their opdrachten (user, 2026-12-10). */
export const pairKey = (studentId: string | number, opdrachtId: string): string =>
  JSON.stringify([String(studentId), opdrachtId]);

/** The students with their ticked opdrachten; a student with none left is dropped. */
export function includedStudents(state: OgState): Assignment[] {
  return (state.assignments?.students ?? []).flatMap((e) => {
    const items = e.items.filter(
      (it) => !state.excluded.has(pairKey(e.student.id, it.opdracht.id)),
    );
    return items.length ? [{ ...e, items }] : [];
  });
}
