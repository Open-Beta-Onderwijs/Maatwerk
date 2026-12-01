// SPDX-License-Identifier: AGPL-3.0-or-later

/** A year's students (one shared file) and groups (one file each). */

import { sortStudents, subjectFromGroupName } from '../domain/ids';
import type { Group, Student } from '../domain/types';
import { studentId as asStudentId } from '../domain/v2';
import { cache, cachedFile, listKey, load } from './cache';
import { deleteFile, saveEntity, update } from './io';
import { getActiveSubject, isAdminActive, ypGroup, ypStudents } from './session';

// ── Students ───────────────────────────────────────────────────────────────
export function getStudentsSync(year: string): Student[] {
  return cachedFile<Student[] | null>(ypStudents(year)) ?? [];
}

export async function getStudents(year: string): Promise<Student[]> {
  return (await load<Student[]>(ypStudents(year))) ?? [];
}

/**
 * The students file is one shared array per year, so every change is applied to the latest
 * version on disk (per student) instead of rewriting the cached list.
 */
async function updateStudents(year: string, mutator: (list: Student[]) => Student[]) {
  const rel = ypStudents(year);
  cache.files.set(
    rel,
    await update<Student[]>(
      rel,
      (list) => sortStudents(mutator(list)),
      () => [],
    ),
  );
}

function mergeStudent(list: Student[], student: Partial<Student>): void {
  const flat: Student = {
    id: asStudentId(student.id),
    voornaam: student.voornaam ?? '',
    tussenvoegsel: student.tussenvoegsel ?? '',
    achternaam: student.achternaam ?? student.name ?? '',
    stamklas: student.stamklas ?? '',
    geslacht: student.geslacht ?? '',
    jaarlaag: student.jaarlaag ?? '',
    schoolsoort: student.schoolsoort ?? [],
  };
  const i = list.findIndex((s) => s.id === flat.id);
  if (i >= 0) list[i] = { ...list[i], ...flat };
  else list.push(flat);
}

export async function upsertStudent(student: Partial<Student>, year: string): Promise<void> {
  await upsertStudents([student], year);
}

export async function upsertStudents(students: Partial<Student>[], year: string): Promise<void> {
  await updateStudents(year, (list) => {
    for (const student of students) mergeStudent(list, student);
    return list;
  });
}

export async function deleteStudent(id: string, year: string): Promise<void> {
  await updateStudents(year, (list) => list.filter((s) => s.id !== asStudentId(id)));
}

// ── Groups ─────────────────────────────────────────────────────────────────
/** The vak whose groups a caller sees by default: every vak (null) for the admin. */
const defaultGroupSubject = () => (isAdminActive() ? null : getActiveSubject());

/** A year's groups of `subject`, or of every vak when it is null (the admin). */
export async function loadGroups(year: string, subject: string | null): Promise<Group[]> {
  const key = listKey(year, subject);
  let groups = cache.groups.get(key);
  if (groups === undefined) {
    const all = (await window.maatwerk.readAllJson(`${year}/groups`)) as Group[];
    groups = subject ? all.filter((g) => g.subject === subject) : all;
    cache.groups.set(key, groups);
  }
  return groups;
}

export function getGroupsSync(year: string, subject = defaultGroupSubject()): Group[] {
  return cache.groups.get(listKey(year, subject)) ?? [];
}

export async function getGroups(year: string, subject = defaultGroupSubject()): Promise<Group[]> {
  return loadGroups(year, subject);
}

export async function upsertGroup(
  group: Group,
  year: string,
  { force = false }: { force?: boolean } = {},
): Promise<void> {
  const subj = group.subject ?? subjectFromGroupName(group.name) ?? getActiveSubject() ?? undefined;
  const updated: Group = { ...group, subject: subj };
  delete updated.academic_year;
  if (Array.isArray(updated.student_ids)) {
    updated.student_ids = [...new Set(updated.student_ids.map(asStudentId))]; // C8
  }
  const saved = await saveEntity(ypGroup(year, updated.id), updated, updated._meta?.rev, {
    force,
  });
  // The vak's own list exists from now on; the admin's list only when it was loaded.
  const keys = [listKey(year, null)];
  if (subj) {
    const key = listKey(year, subj);
    if (!cache.groups.has(key)) cache.groups.set(key, []);
    keys.unshift(key);
  }
  for (const k of keys) {
    const list = cache.groups.get(k);
    if (!list) continue;
    const i = list.findIndex((g) => g.id === saved.id);
    if (i >= 0) list[i] = saved;
    else list.push(saved);
  }
}

/** Bulk import: replaces existing groups with the same id. */
export async function upsertGroups(groups: Group[], year: string): Promise<void> {
  for (const group of groups) await upsertGroup(group, year, { force: true });
}

export async function deleteGroup(id: string, year: string): Promise<void> {
  const group = getGroupsSync(year).find((g) => g.id === id);
  if (!group) return;
  await deleteFile(ypGroup(year, id));
  // The admin's list holds every vak; the reference only filtered the vak's list, so the
  // deleted group stayed on screen (quirk U21).
  for (const key of [listKey(year, group.subject ?? getActiveSubject()), listKey(year, null)]) {
    const list = cache.groups.get(key);
    if (list)
      cache.groups.set(
        key,
        list.filter((g) => g.id !== id),
      );
  }
}
