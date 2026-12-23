// SPDX-License-Identifier: AGPL-3.0-or-later

/** Start-up and loading a school year (students, groups, exams) for a vak. */

import { orFallback } from '../bridge/errors';
import { cache, changed, invalidate, load } from './cache';
import { loadObservaties, loadRubrics } from './catalog';
import { loadExams } from './exams';
import { loadGroups } from './groups';
import {
  addYear,
  getActiveSubject,
  getConfigSync,
  isAdminActive,
  setActiveSubject,
  setYears,
  ypStudents,
} from './session';

/**
 * Loads a year's students, and its groups and exams of `subject`: `null` is the admin (every
 * vak's groups, no exams), `undefined` no vak yet (students only).
 */
export async function loadYear(
  year: string,
  subject: string | null | undefined = getActiveSubject(),
): Promise<void> {
  await window.maatwerk.ensureYear(year);
  const tasks: Promise<unknown>[] = [load(ypStudents(year))];
  if (subject !== undefined) tasks.push(loadGroups(year, subject));
  if (subject) tasks.push(loadExams(year, subject));
  await Promise.all(tasks);
  addYear(year);
}

/** After the core wrote `school.json` and exams itself (new toetsnummers): reads both again. */
export async function reloadSchoolAndExams(): Promise<void> {
  invalidate('school.json');
  cache.exams.clear();
  changed();
  await load('school.json');
  const subject = getActiveSubject();
  if (subject && !isAdminActive()) await loadExams(getConfigSync().activeYear, subject);
}

/** Warms config, school and the year list before the start-up screen. */
export async function preload(): Promise<void> {
  setYears(await orFallback(window.maatwerk.listYears(), [], 'store'));
  await load('config.json');
  await load('school.json');
}

/** After the login: the vak's year data, observaties and rubrics (the admin: every group). */
export async function initSubject(subject: string): Promise<void> {
  const year = getConfigSync().activeYear;
  // The watcher polls the year this teacher works in (ADR-0003 C7).
  void window.maatwerk.setWatchYear(year);
  if (isAdminActive()) {
    await loadYear(year, null);
  } else {
    setActiveSubject(subject);
    await Promise.all([loadYear(year, subject), loadObservaties(subject), loadRubrics(subject)]);
  }
}
