// SPDX-License-Identifier: AGPL-3.0-or-later

// The mock backend guards total exams like the core (step 47, decision 99):
// `maatwerk_core::rubrics::guard_write` (shape, minAppVersion) and `locks::guard_exam` (mode).

import { describe, expect, it } from 'vitest';
import seed from 'virtual:maatwerk-fixtures';
import { MockApi } from './mock-api';
import { TOTAL_EXAM_MIN_APP_VERSION, totalQuestions } from '../../domain/total-exam';
import type { Exam } from '../../domain/types';

const Y = '2025-2026';

function totalExam(id = 'pt-1', mode = 'total'): Exam {
  return {
    id,
    title: 'Puntentoets',
    subject: 'nat',
    vakken: ['1023'],
    kind: 'toets',
    structureMode: mode,
    n_term: 1,
    questions: totalQuestions(28, 4, 5),
  };
}

describe('MockApi total exam guards', () => {
  async function minAppVersion(api: MockApi): Promise<unknown> {
    return ((await api.readJson('school.json')) as { minAppVersion?: unknown } | null)
      ?.minAppVersion;
  }

  it('refuses a malformed total exam and raises minAppVersion on a good one', async () => {
    const api = new MockApi(seed);
    await api.writeJson('school.json', { naam: 'S', minAppVersion: '0.9.0' });
    const bad = totalExam();
    bad.questions[0]!.rtti = 'R';
    await expect(api.writeJson(`${Y}/exams/pt-1.json`, bad as never)).rejects.toMatchObject({
      code: 'invalid_argument',
    });
    expect(await minAppVersion(api)).toBe('0.9.0');
    await api.writeJson(`${Y}/exams/pt-1.json`, totalExam() as never);
    expect(await minAppVersion(api)).toBe(TOTAL_EXAM_MIN_APP_VERSION);
  });

  it('keeps the total mode once the exam has scores', async () => {
    const api = new MockApi(seed);
    await api.writeJson(`${Y}/exams/pt-1.json`, totalExam('pt-1', 'seq') as never);
    await api.writeJson(`${Y}/exams/pt-1.json`, totalExam() as never);
    await api.writeJson(`${Y}/scores/nat/pt-student.json`, { scores: { 'pt-1': { P: 20 } } });
    await expect(
      api.writeJson(`${Y}/exams/pt-1.json`, totalExam('pt-1', 'seq') as never),
    ).rejects.toMatchObject({ message: expect.stringMatching(/Alleen puntentotaal.*ligt vast/) });
  });

  // Review 47 n5: the other direction, as `locks::guard_exam`'s Rust test.
  it('keeps the ordinary mode once the exam has scores', async () => {
    const api = new MockApi(seed);
    await api.writeJson(`${Y}/exams/pt-2.json`, totalExam('pt-2', 'seq') as never);
    await api.writeJson(`${Y}/scores/nat/pt-student.json`, { scores: { 'pt-2': { P: 20 } } });
    await expect(
      api.writeJson(`${Y}/exams/pt-2.json`, totalExam('pt-2') as never),
    ).rejects.toMatchObject({ message: expect.stringMatching(/ligt vast/) });
  });
});
