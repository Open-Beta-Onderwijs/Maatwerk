// SPDX-License-Identifier: AGPL-3.0-or-later

// tests/golden/logic/onderwerpen.json: the approved examples of the results per onderwerp (M5
// decisions 143 and 144) through the WebAssembly, as crates/maatwerk-grades/tests/topics_golden.rs.

import { describe, expect, it } from 'vitest';
import { topicResults, type TopicLinks, type TopicResults } from '../../src/domain/statistics';
import type { Exam, QuestionScores } from '../../src/domain/types';
import { loadGolden } from '../golden';

interface Input {
  exam: Exam;
  links: TopicLinks[];
  students: { scores: QuestionScores; links: number }[];
  groups: number[][];
}
type Lines = Record<string, [number, number, number]>;
interface Expected {
  students: { items: Lines; totals: Lines }[];
  groups: { items: Lines; totals: Lines }[];
}

const lines = (of: TopicResults['items']) =>
  Object.fromEntries(
    Object.entries(of).map(([k, { points, pct }]) => [k, [points.scored, points.max, pct]]),
  );
const shown = (r: TopicResults) => ({ items: lines(r.items), totals: lines(r.totals) });

describe('results per onderwerp golden', () => {
  for (const c of loadGolden('onderwerpen').cases) {
    const { exam, links, students, groups } = c.input as Input;
    const output = c.output as Record<'verdeeld' | 'vol', Expected> & { vragen: object };
    for (const telling of ['verdeeld', 'vol'] as const)
      it(`${c.id}, ${telling}: ${c.rule}`, () => {
        const r = topicResults(
          exam,
          links,
          students.map((s) => ({ questionScores: s.scores, links: s.links })),
          groups,
          telling,
        );
        expect({ students: r.students.map(shown), groups: r.groups.map(shown) }).toEqual(
          output[telling],
        );
        expect(r.questions).toEqual(output.vragen);
      });
  }

  it('is Verdeelde punten when the sectie chose nothing', () => {
    const { exam, links, students } = loadGolden('onderwerpen').cases[0]!.input as Input;
    const list = students.map((s) => ({ questionScores: s.scores, links: s.links }));
    expect(topicResults(exam, links, list, [])).toEqual(
      topicResults(exam, links, list, [], 'verdeeld'),
    );
  });
});
