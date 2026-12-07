// SPDX-License-Identifier: AGPL-3.0-or-later

// Which opdrachten Opdrachten genereren offers under an observatie, a grade card or a question
// card (step 46, F-36, decision 98): "Negeer jaarlaag & schoolsoort" and "Negeer observatie",
// both off by default, saved per exam with its opdrachten selection (`exam.opdrachtenFilter`).

import type { Exam, Opdracht, OpdrachtenFilter } from './types';

/** Both switches, read from the exam; anything but `true` is off (older exams have no key). */
export function opdrachtenFilterOf(
  exam: Pick<Exam, 'opdrachtenFilter'>,
): Required<OpdrachtenFilter> {
  const f = exam.opdrachtenFilter;
  const on = (v: unknown) => v === true;
  return {
    negeerJaarlaag: on(f && typeof f === 'object' ? f.negeerJaarlaag : undefined),
    negeerObservatie: on(f && typeof f === 'object' ? f.negeerObservatie : undefined),
  };
}

/** The value to save: only the switches that are on; `undefined` (no key) when both are off. */
export function savedOpdrachtenFilter(f: OpdrachtenFilter): OpdrachtenFilter | undefined {
  const out: OpdrachtenFilter = {};
  if (f.negeerJaarlaag) out.negeerJaarlaag = true;
  if (f.negeerObservatie) out.negeerObservatie = true;
  return Object.keys(out).length ? out : undefined;
}

export interface OfferedOpdracht {
  opdracht: Opdracht;
  /** Fits the exam's vak, jaarlaag and schoolsoort. */
  fits: boolean;
  /** Under an observatie: the opdracht lists it. Always true for grade and question cards. */
  linked: boolean;
}

/**
 * The opdrachten offered in one list. A ticked one is always shown (nothing disappears that is
 * still selected); otherwise it must fit the exam unless "Negeer jaarlaag & schoolsoort" is on,
 * and under an observatie (`obsId`) it must list that observatie unless "Negeer observatie" is
 * on. Another vak never comes through (`vakOk`, decision 137). Grade and question cards have no observatie: only the first switch applies.
 */
export function offeredOpdrachten(
  opdrachten: readonly Opdracht[],
  opts: {
    filter: OpdrachtenFilter;
    selected: readonly string[];
    fits: (o: Opdracht) => boolean;
    /**
     * The opdracht belongs to the exam's vak: no switch lets another vak through (decision 137).
     * Left out: every vak.
     */
    vakOk?: (o: Opdracht) => boolean;
    obsId?: string;
  },
): OfferedOpdracht[] {
  const { filter, selected, fits, vakOk = () => true, obsId } = opts;
  return opdrachten.flatMap((opdracht) => {
    const item = {
      opdracht,
      fits: fits(opdracht),
      linked: obsId === undefined || (opdracht.observaties ?? []).includes(obsId),
    };
    const shown =
      selected.includes(opdracht.id) ||
      (vakOk(opdracht) &&
        (filter.negeerJaarlaag || item.fits) &&
        (filter.negeerObservatie || item.linked));
    return shown ? [item] : [];
  });
}
