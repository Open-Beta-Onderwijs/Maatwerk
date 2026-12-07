// SPDX-License-Identifier: AGPL-3.0-or-later

// The empty rubric (step 51, decision 129): the data for `render_rubric` in rapport-po.typ (field
// contract at the top of that file), and the name of its printed copy. The categories and their
// level boxes as on the PO rapport, without scores or student data.

import type { PrintName } from './print';
import type { Rubric } from './rubric';
import { subjectDisplayName } from './rapport';

export interface RubricPrintInfo {
  name: string;
  subject_display: string;
  /** "Havo, Vwo · jaarlaag 3, 4"; "" when the rubric has neither. */
  meta: string;
  categories: {
    name: string;
    soort: string;
    max: number | null;
    levels: { min: number | null; max: number | null; title: string; text: string }[];
  }[];
}

/** The template's `rubric_info` for `r`, in the rubric's own category order. */
export function buildRubricPrintData(r: Rubric): RubricPrintInfo {
  const jl = r.jaarlagen.length ? `jaarlaag ${r.jaarlagen.join(', ')}` : '';
  return {
    name: r.naam,
    subject_display: subjectDisplayName(r.subject) ?? '',
    meta: [r.schoolsoort.join(', '), jl].filter(Boolean).join(' · '),
    categories: r.categories.map((c) => ({
      name: c.naam,
      soort: c.soort,
      max: c.max,
      levels: c.niveaus.map((n) => ({
        min: n.min,
        max: n.max,
        title: n.titel?.trim() ?? '',
        text: n.uitleg,
      })),
    })),
  };
}

/** The printed copy: "<stamp> Rubric <vak> <naam>.pdf" in rapporten/<schooljaar>/. */
export function rubricPrintName(r: Pick<Rubric, 'naam' | 'subject'>, year: string): PrintName {
  return { schooljaar: year, soort: 'Rubric', vak: r.subject, groep: '', toets: r.naam };
}
