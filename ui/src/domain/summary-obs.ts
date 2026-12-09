// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The observaties a Verzamelkaart counts for one student (B-05): those of the attempt that
 * counts, like the grade; without a grade no attempt counts, so those of every attempt, each
 * once. One rule for the exam overview and the MockApi's numbers; the core's is
 * `maatwerk_core::numbers::compute` (the numbers golden keeps the mock on it; review 33 m4).
 */
export function summaryObservaties(
  obsOf: (examId: string) => readonly string[],
  counted: string | null,
  attemptIds: readonly string[],
): string[] {
  if (counted !== null) return [...obsOf(counted)];
  return [...new Set(attemptIds.flatMap((id) => obsOf(id)))];
}
