// SPDX-License-Identifier: AGPL-3.0-or-later

/** A year's students (one shared file) and groups (one file each). */

import { userMessage } from '../bridge/errors';
import { sortStudents, subjectFromGroupName } from '../domain/ids';
import type { Group, Student } from '../domain/types';
import { studentId as asStudentId } from '../domain/v2';
import { cache, cachedFile, listKey, load, refreshOutdated, yearOfKey } from './cache';
import { conflictError, deleteFile, saveEntity, stampMeta, update } from './io';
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
  await refreshOutdated(`${year}/groups/`);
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

export async function upsertGroup(group: Group, year: string): Promise<void> {
  const subj = group.subject ?? subjectFromGroupName(group.name) ?? getActiveSubject() ?? undefined;
  const updated: Group = { ...group, subject: subj };
  delete updated.academic_year;
  if (Array.isArray(updated.student_ids)) {
    updated.student_ids = [...new Set(updated.student_ids.map(asStudentId))]; // C8
  }
  cacheGroup(year, await saveEntity(ypGroup(year, updated.id), updated, updated._meta?.rev));
}

/** Puts a saved group in the vak's list and, when loaded, the admin's list. */
function cacheGroup(year: string, saved: Group): void {
  // The vak's own list exists from now on; the admin's list only when it was loaded.
  const keys = [listKey(year, null)];
  if (saved.subject) {
    const key = listKey(year, saved.subject);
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

/**
 * Bulk import (D34): replaces existing groups with the same id. Each group is written over the
 * `_meta.rev` it carries, the version the teacher saw in the preview (decision 225: no `force`),
 * so a colleague's change since is refused instead of overwritten. Returns the groups that were
 * not written, with the reason; the others are saved.
 */
export async function upsertGroups(
  groups: Group[],
  year: string,
): Promise<{ group: Group; error: unknown }[]> {
  const failed: { group: Group; error: unknown }[] = [];
  for (const group of groups) {
    try {
      await upsertGroup(group, year);
    } catch (error) {
      failed.push({ group, error });
    }
  }
  return failed;
}

/** A change to one group from Groep bewerken: students added and removed, fields set. */
export interface GroupDelta {
  id: string;
  add?: readonly string[];
  remove?: readonly string[];
  fields?: Partial<Group>;
}

/**
 * Applies each delta to its group as it is on disk now (decision 225): only the students the
 * teacher added or removed and the fields they changed, so a colleague's change to the same or
 * another group since the dialog opened stays. A group deleted meanwhile is a conflict. When a
 * write is refused half-way, the deltas already written are undone (in reverse order) and the
 * error is thrown, so a moved student does not end up in two groups or none (review 1.0 m10).
 * When an undo fails too, the error names the groups that stayed changed (ultrareview 1.0 U6).
 */
export async function saveGroupDeltas(year: string, deltas: readonly GroupDelta[]): Promise<void> {
  const undos: GroupDelta[] = [];
  try {
    for (const delta of deltas) undos.push(await applyGroupDelta(year, delta));
  } catch (e) {
    const stuck: string[] = [];
    for (const undo of undos.reverse()) {
      try {
        await applyGroupDelta(year, undo);
      } catch (u) {
        console.warn(`[groepen] ${undo.id} not undone after a refused save`, u);
        stuck.push(groupName(year, undo.id));
      }
    }
    if (!stuck.length) throw e;
    throw new Error(
      `${userMessage(e)} Een deel van de wijziging is wel opgeslagen en kon niet worden ` +
        `teruggezet: controleer de leerlingen en gegevens van ${stuck.reverse().join(', ')}.`,
      { cause: e },
    );
  }
}

/** A group's name from the loaded lists, else its id. */
function groupName(year: string, id: string): string {
  for (const [key, list] of cache.groups) {
    if (yearOfKey(key) !== year) continue;
    const name = list.find((g) => g.id === id)?.name;
    if (name) return name;
  }
  return id;
}

/** Writes one delta over the group on disk; returns the delta that undoes exactly that write. */
async function applyGroupDelta(year: string, delta: GroupDelta): Promise<GroupDelta> {
  let undo: GroupDelta = { id: delta.id };
  const saved = await update<Group | null>(ypGroup(year, delta.id), (_current, onDisk) => {
    if (!onDisk) throw conflictError(null);
    const ids = (onDisk.student_ids ?? []).map(asStudentId);
    const had = new Set(ids);
    const added = [...new Set((delta.add ?? []).map(asStudentId))].filter((s) => !had.has(s));
    const removed = new Set((delta.remove ?? []).map(asStudentId).filter((s) => had.has(s)));
    const fields = delta.fields ?? {};
    undo = {
      id: delta.id,
      add: [...removed],
      remove: added,
      fields: Object.fromEntries(Object.keys(fields).map((k) => [k, onDisk[k]])),
    };
    const next: Group = {
      ...onDisk,
      ...fields,
      student_ids: [...ids.filter((s) => !removed.has(s)), ...added],
    };
    return stampMeta(next, onDisk);
  });
  if (saved) cacheGroup(year, saved);
  return undo;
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
