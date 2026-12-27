// SPDX-License-Identifier: AGPL-3.0-or-later

// The Toetsen filters, pure (review 1.0 m50: they were inline in the screen; now beside
// observaties/filter.ts and opdrachten/filter.ts, and tested). An exam is in the
// Schoolsoort of its category (its groups', else its own); without one it always passes.

import { matchesPeriode } from '../../shell/filter-labels';
import { periodeNr } from '../../domain/exam-order';
import { testKind, type TestKind } from '../../domain/test-type';
import {
  examCategorie,
  examVakken,
  passesSoortFilter,
  passesVakFilter,
  type SoortFilter,
  takesExam,
  type TakerGroup,
  type VakFilter,
} from '../../domain/vakken';
import type { Exam } from '../../domain/types';

interface ExamGroup extends TakerGroup {
  docenten?: string[];
}

export interface ExamFilters {
  /** Null: "Alle". */
  schoolsoort: SoortFilter | null;
  /** Soort resultaat: the kinds that are on. */
  soorten: ReadonlySet<TestKind>;
  /** Jaarlagen 1-6. */
  jaarlagen: ReadonlySet<string>;
  vak: VakFilter | null;
  periodes: ReadonlySet<string>;
  /**
   * "Eigen": the teacher and the groups of the year; an exam shows when one of the teacher's
   * groups takes it (M3 decision 47). Null for all.
   */
  eigen: { userId: string; groups: readonly ExamGroup[] } | null;
}

/** The exams that pass the filter bar, in list order. */
export function filterExams<T extends Exam>(list: readonly T[], f: ExamFilters): T[] {
  let exams = list.filter((e) => {
    if (!f.soorten.has(testKind(e))) return false;
    if (!f.schoolsoort) return true;
    const { schoolsoorten } = examCategorie(e);
    return !schoolsoorten.length || passesSoortFilter(schoolsoorten, f.schoolsoort);
  });

  exams = exams.filter((e) => f.jaarlagen.has(String(e.jaarlaag ?? '')));
  // An exam of several vakken shows when any of them is on (decision 188).
  exams = exams.filter((e) =>
    passesVakFilter({ vakken: examVakken(e), jaarlagen: [e.jaarlaag] }, f.vak),
  );

  // Periode filter (user, 2026-12-10).
  exams = exams.filter((e) => matchesPeriode(e.periode, f.periodes));

  if (f.eigen) {
    const own = groupsOf(f.eigen.groups, f.eigen.userId);
    exams = exams.filter((e) => own.some((g) => takesExam(g, e)));
  }

  const byId = new Map(exams.map((e) => [e.id, e]));
  return exams.sort(
    (a, b) =>
      String(a.jaarlaag).localeCompare(String(b.jaarlaag), undefined, { numeric: true }) ||
      // The periodes in reading order (decision 41); the attempts follow their original.
      periodeNr(a.parent_id ? (byId.get(a.parent_id) ?? a) : a) -
        periodeNr(b.parent_id ? (byId.get(b.parent_id) ?? b) : b) ||
      (a.volgnummer ?? 0) - (b.volgnummer ?? 0) ||
      (a.attempt ?? 1) - (b.attempt ?? 1),
  );
}

/** The groups `userId` teaches. */
function groupsOf<G extends { docenten?: string[] }>(groups: readonly G[], userId: string): G[] {
  return groups.filter((g) => (g.docenten ?? []).includes(userId));
}
