// SPDX-License-Identifier: AGPL-3.0-or-later

// The reference's display golden (tests/golden/logic/display.json) against today's format
// functions (step 42 audit). The parts that still apply: formatGrade, isFail, the grade group and
// its labels and midpoints. The colour and HTML cases (gradeColor, rttiPctColor, stdDevGradeColor,
// examTypeColor, lerpColor, gradeCell, gradeStatHtml) are the reference's look, replaced by the
// design spec (step 13 tokens, domain/grade-colors.ts); their tests are in grade-colors.test.ts.

import { describe, expect, it } from 'vitest';
import { formatGrade } from '../../src/domain/format';
import { isFail } from '../../src/domain/grade-colors';
import { GRADE_GROUP_LABELS, GRADE_GROUP_MIDPOINTS, gradeGroupIdx } from '../../src/utils/grades';
import { goldenCase, inputOf, loadGolden } from '../golden';

const golden = loadGolden('display');

interface Shown {
  formatGrade: string;
  isFail: boolean | null;
  gradeGroupIdx: number | null;
}

/** Where the app intentionally differs from the reference, with the decision. */
const CHANGED: Record<string, Partial<Shown>> = {
  // Decision 3: exact half-up. The reference's toFixed rounded the float just below 8,65 down.
  '8.649999999999999': { formatGrade: '8,7' },
};

describe('display golden', () => {
  it('formatGrade, isFail and the grade group as the reference, except the decided changes', () => {
    const c = goldenCase(golden, 'grade-boundaries');
    const { grades } = inputOf<{ grades: (number | null | undefined)[] }>(c);
    const out = c.output as Shown[];
    expect(grades).toHaveLength(out.length);
    const used = new Set<string>();
    grades.forEach((g, i) => {
      const change = CHANGED[String(g)];
      if (change) used.add(String(g));
      const was = out[i]!;
      const expected: Shown = {
        formatGrade: was.formatGrade,
        isFail: was.isFail,
        gradeGroupIdx: was.gradeGroupIdx,
        ...change,
      };
      const actual: Shown = {
        formatGrade: formatGrade(g),
        isFail: typeof g === 'number' ? isFail(g) : null,
        gradeGroupIdx: typeof g === 'number' ? gradeGroupIdx(g) : null,
      };
      expect(actual, `grade ${String(g)}`).toEqual(expected);
    });
    expect([...used]).toEqual(Object.keys(CHANGED));
  });

  it('grade group labels and midpoints as the reference, with ≥8 for >8 (step 19)', () => {
    const { labels, midpoints } = goldenCase(golden, 'grade-groups').output as {
      labels: string[];
      midpoints: number[];
    };
    expect(GRADE_GROUP_LABELS).toEqual(labels.map((l) => (l === '>8' ? '≥8' : l)));
    expect(GRADE_GROUP_MIDPOINTS).toEqual(midpoints);
  });
});
