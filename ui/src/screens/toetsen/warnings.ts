// SPDX-License-Identifier: AGPL-3.0-or-later

// The score warnings of an exam card: who has an invalid or an incomplete entry. They read every
// student's scores of the year, so they are kept per data generation (Store.generation: any
// change to cached data starts a new one), as cards/student-grades.ts keeps the card HTML: a
// search keystroke or a filter change draws them at once instead of reading every student's
// scores again (review 1.0 m51).

import { entryState } from '../../domain/total-exam';
import { invalidScoreIds } from '../../domain/scoregrid';
import { examQuestionLabels } from '../../domain/question-structure';
import { fullName } from '../../domain/ids';
import type { Exam, ScoreValue } from '../../domain/types';
import { Store } from '../../store';
import { yieldSlice } from '../../utils/idle';

export interface ScoreProblem {
  name: string;
  issue: 'ongeldig' | 'onvolledig';
  /** The labels of the questions with an invalid score ("4", "1a"). */
  vragen?: string[];
}

const cache = { generation: -1, problems: new Map<string, ScoreProblem[]>() };

function cached(): Map<string, ScoreProblem[]> {
  const gen = Store.generation() as number;
  if (cache.generation !== gen) {
    cache.generation = gen;
    cache.problems = new Map();
  }
  return cache.problems;
}

/**
 * The problems of `exam` in `year` (empty when none), or null when `current()` turned false on
 * the way (a newer draw took over, review 33b m1).
 */
export async function examWarnings(
  year: string,
  exam: Exam,
  current: () => boolean,
): Promise<ScoreProblem[] | null> {
  const key = `${year}|${Store.getActiveSubject() ?? ''}|${exam.id}`;
  const hit = cached().get(key);
  if (hit) return hit;
  const generation = Store.generation() as number;
  const students = Store.getStudentsSync(year);
  const problems: ScoreProblem[] = [];
  let labels: Map<string, string> | undefined; // once per exam, when needed (review 53e n4)
  for (const s of students) {
    await yieldSlice();
    if (!current()) return null;
    const rec = await Store.getStudentScores(s.id, year);
    const examScores: Record<string, ScoreValue> | undefined = rec?.scores?.[exam.id];
    if (!examScores || Object.keys(examScores).length === 0) continue;
    // By the grid's rule, the crate's (decision 192: a decimal comma reads as a number).
    const invalid = invalidScoreIds(exam, examScores);
    // Step 47: a total exam is complete with P; bonus and diag. points may stay empty.
    const { any, complete } = entryState(exam, (q) => examScores[q.id] !== undefined);
    if (invalid.length) {
      const byId = (labels ??= examQuestionLabels(exam));
      const vragen = invalid.map((id) => byId.get(id) ?? id);
      problems.push({ name: fullName(s), issue: 'ongeldig', vragen });
    } else if (any && !complete) problems.push({ name: fullName(s), issue: 'onvolledig' });
  }
  // Problems read in an older generation are shown, never kept as current (review 38 M1).
  if (Store.generation() === generation) cached().set(key, problems);
  return problems;
}
