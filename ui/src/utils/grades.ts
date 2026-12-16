// SPDX-License-Identifier: AGPL-3.0-or-later

// Grade groups (histogram buckets), from the grade rules. Colours are in
// domain/grade-colors.ts, number formats in domain/format.ts.

import { coreCall } from '../domain/core';

/** The histogram buckets' labels, from the grade rules (one source with `gradeGroup`). */
export const GRADE_GROUP_LABELS: readonly string[] = coreCall('gradeGroupLabels');

export const gradeGroupIdx = (g: number): number => coreCall('gradeGroup', g);
