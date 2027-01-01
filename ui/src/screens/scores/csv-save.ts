// SPDX-License-Identifier: AGPL-3.0-or-later

// "Scores exporteren naar CSV" in a test's or PO's ⋮ menu (user, 2026-12-10): reads what the
// Scores invoeren table reads, builds the CSV (csv-export.ts) and asks where to save it.

import { userMessage } from '../../bridge/errors';
import { attemptCode } from '../../domain/exam-info';
import type { Exam, Student } from '../../domain/types';
import { loadPoContext, poCsvRows } from '../../modals/po-scores';
import { toast } from '../../shell/toast';
import { Store } from '../../store';
import { examScoresCsv, poScoresCsv, type CsvGroup } from './csv-export';
import { examGroups, examObservaties, groupStudentsOf, studentMarks } from './roster';

/** "H4A01 Mechanica.csv": the badge code and title, without characters a file name refuses. */
function csvFileName(
  exam: Pick<
    Exam,
    | 'title'
    | 'volgnummer'
    | 'parent_id'
    | 'description'
    | 'subject'
    | 'vakken'
    | 'groepen'
    | 'schoolsoort'
    | 'jaarlaag'
  >,
): string {
  const base = [attemptCode(exam), exam.title ?? '']
    .filter(Boolean)
    .join(' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim();
  return `${base || 'Scores'}.csv`;
}

async function save(exam: Exam, csv: string): Promise<void> {
  const path = await window.maatwerk.saveTextAs(csvFileName(exam), csv);
  if (path) toast(`Opgeslagen: ${path}`, 'success');
}

/** A test: every group the score modal lists, its students in table order. */
export async function exportExamScoresCsv(examId: string, year: string): Promise<void> {
  try {
    const exam = (Store.getExamsSync(year) as Exam[]).find((e) => e.id === examId);
    if (!exam) return;
    await Store.getObservaties(exam.subject ?? Store.getActiveSubject() ?? undefined);
    const all = Store.getStudentsSync(year) as Student[];
    const groups: CsvGroup[] = [];
    for (const g of examGroups(exam, year)) {
      const students = groupStudentsOf(g, all);
      if (!students.length) continue;
      const records = await Promise.all(students.map((s) => Store.getStudentScores(s.id, year)));
      groups.push({ name: g.name, students, records, marks: studentMarks(exam, students, year) });
    }
    await save(exam, examScoresCsv(exam, groups, examObservaties(exam)));
  } catch (e) {
    toast(userMessage(e), 'error');
  }
}

/** A PO: the PO's Scores invoeren table. */
export async function exportPoScoresCsv(examId: string, year: string): Promise<void> {
  try {
    const ctx = await loadPoContext(examId, year);
    if (!ctx) return;
    await save(ctx.exam, poScoresCsv(ctx.rubric?.categories ?? [], poCsvRows(ctx)));
  } catch (e) {
    toast(userMessage(e), 'error');
  }
}
